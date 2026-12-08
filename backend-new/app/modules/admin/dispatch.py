"""
Admin: service regions and dispatch health.

  GET  /admin/dispatch/regions                    rides.view       every region (active or not)
  POST /admin/dispatch/regions                    dispatch.manage  create a region
  PUT  /admin/dispatch/regions/{id}               dispatch.manage  edit boundary / settings / on-off
  PUT  /admin/dispatch/drivers/{user_id}/regions  dispatch.manage  restrict a driver to regions (null = any)
  GET  /admin/dispatch/overview?hours=24          rides.view       per-region live numbers

Regions are never deleted (rides reference them); switch one off with is_active=false.
"""
from __future__ import annotations

import re
from collections import defaultdict
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.modules.admin.common import require
from app.modules.rides.models import Ride, RideEvent, RideStatusEnum, ServiceRegion
from app.modules.rides.services import regions
from app.modules.rides.services.dispatch import db_cutoff
from app.modules.staff.deps import ClientInfo, StaffContext, client_info, get_current_staff
from app.modules.staff.service import audit
from app.modules.users.models import AccountStatusEnum, DriverProfile, User, UserTypeEnum

router = APIRouter()

SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{1,38}$")


class RegionIn(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=120)
    country: Optional[str] = Field(None, min_length=2, max_length=2)
    state: Optional[str] = Field(None, max_length=120)
    localities: Optional[List[str]] = None
    boundary: Optional[dict] = None
    is_active: Optional[bool] = None
    priority: Optional[int] = Field(None, ge=-100, le=100)
    ride_categories: Optional[List[str]] = None
    adjacent_region_ids: Optional[List[str]] = None
    radius_stages_km: Optional[List[float]] = None
    max_radius_km: Optional[float] = Field(None, gt=0, le=50)
    stage_seconds: Optional[int] = Field(None, ge=5, le=600)
    offer_ttl_seconds: Optional[int] = Field(None, ge=10, le=600)

    @field_validator("radius_stages_km")
    @classmethod
    def _stages(cls, v):
        if v is None:
            return v
        if not v or any(s <= 0 or s > 50 for s in v) or list(v) != sorted(v) or len(set(v)) != len(v):
            raise ValueError("radius stages must be increasing values between 0 and 50 km")
        return v


class RegionCreate(RegionIn):
    id: str
    name: str = Field(..., min_length=2, max_length=120)
    boundary: dict

    @field_validator("id")
    @classmethod
    def _slug(cls, v):
        if not SLUG.match(v):
            raise ValueError("id must be a lowercase slug, e.g. ng-rivers")
        return v


class DriverRegionsIn(BaseModel):
    allowed_region_ids: Optional[List[str]] = None


def _out(r: ServiceRegion) -> dict:
    return {
        "id": r.id, "name": r.name, "country": r.country, "state": r.state, "localities": r.localities,
        "boundary": r.boundary, "bbox": [r.bbox_min_lat, r.bbox_max_lat, r.bbox_min_lng, r.bbox_max_lng],
        "is_active": r.is_active, "priority": r.priority, "ride_categories": r.ride_categories,
        "adjacent_region_ids": r.adjacent_region_ids,
        "radius_stages_km": r.radius_stages_km or settings.RIDE_RADIUS_STAGES_KM,
        "max_radius_km": r.max_radius_km, "stage_seconds": r.stage_seconds or settings.RIDE_STAGE_SECONDS,
        "offer_ttl_seconds": r.offer_ttl_seconds or settings.RIDE_OFFER_TTL_SECONDS,
        "updated_at": r.updated_at,
    }


def _apply(r: ServiceRegion, data: RegionIn) -> dict:
    changes = data.model_dump(exclude_unset=True, exclude={"id"})
    if "boundary" in changes:
        try:
            r.bbox_min_lat, r.bbox_max_lat, r.bbox_min_lng, r.bbox_max_lng = regions.bbox_of(changes["boundary"])
        except regions.BoundaryError as e:
            raise HTTPException(status_code=422, detail=str(e))
    for k, v in changes.items():
        setattr(r, k, v)
    if r.max_radius_km and r.radius_stages_km and r.max_radius_km < min(r.radius_stages_km):
        raise HTTPException(status_code=422, detail="max_radius_km is below the first radius stage")
    return {k: v for k, v in changes.items() if k != "boundary"} | ({"boundary": "changed"} if "boundary" in changes else {})


async def _check_adjacent(db: AsyncSession, data: RegionIn, self_id: str) -> None:
    ids = data.adjacent_region_ids
    if not ids:
        return
    if self_id in ids:
        raise HTTPException(status_code=422, detail="A region can't be adjacent to itself")
    known = set((await db.execute(select(ServiceRegion.id).where(ServiceRegion.id.in_(ids)))).scalars().all())
    unknown = [i for i in ids if i not in known]
    if unknown:
        raise HTTPException(status_code=422, detail=f"Unknown region(s): {', '.join(unknown)}")


@router.get("/dispatch/regions")
async def list_regions(staff: StaffContext = Depends(get_current_staff), db: AsyncSession = Depends(get_db)):
    require(staff, "rides.view")
    rows = (await db.execute(select(ServiceRegion).order_by(ServiceRegion.name))).scalars().all()
    return {"success": True, "data": {"regions": [_out(r) for r in rows]}}


@router.post("/dispatch/regions", status_code=201)
async def create_region(data: RegionCreate, staff: StaffContext = Depends(get_current_staff),
                        db: AsyncSession = Depends(get_db), client: ClientInfo = Depends(client_info)):
    require(staff, "dispatch.manage")
    if await db.get(ServiceRegion, data.id):
        raise HTTPException(status_code=409, detail="A region with that id already exists")
    await _check_adjacent(db, data, data.id)
    r = ServiceRegion(id=data.id, name=data.name, bbox_min_lat=0, bbox_max_lat=0, bbox_min_lng=0, bbox_max_lng=0,
                      boundary={}, country=data.country or "NG", is_active=True if data.is_active is None else data.is_active,
                      priority=data.priority or 0)
    changes = _apply(r, data)
    db.add(r)
    await audit(db, "dispatch.region_created", staff.id, client, "region", r.id, changes)
    await db.commit()
    regions.invalidate()
    return {"success": True, "data": _out(r)}


@router.put("/dispatch/regions/{region_id}")
async def update_region(region_id: str, data: RegionIn, staff: StaffContext = Depends(get_current_staff),
                        db: AsyncSession = Depends(get_db), client: ClientInfo = Depends(client_info)):
    require(staff, "dispatch.manage")
    r = await db.get(ServiceRegion, region_id)
    if not r:
        raise HTTPException(status_code=404, detail="Region not found")
    await _check_adjacent(db, data, region_id)
    changes = _apply(r, data)
    await audit(db, "dispatch.region_updated", staff.id, client, "region", r.id, changes)
    await db.commit()
    await db.refresh(r)
    regions.invalidate()
    return {"success": True, "data": _out(r)}


@router.put("/dispatch/drivers/{user_id}/regions")
async def set_driver_regions(user_id: str, data: DriverRegionsIn, staff: StaffContext = Depends(get_current_staff),
                             db: AsyncSession = Depends(get_db), client: ClientInfo = Depends(client_info)):
    require(staff, "dispatch.manage")
    profile = (await db.execute(select(DriverProfile).where(DriverProfile.user_id == user_id))).scalar_one_or_none()
    if not profile:
        raise HTTPException(status_code=404, detail="Driver not found")
    ids = sorted(set(data.allowed_region_ids)) if data.allowed_region_ids else None
    if ids:
        known = set((await db.execute(select(ServiceRegion.id).where(ServiceRegion.id.in_(ids)))).scalars().all())
        unknown = [i for i in ids if i not in known]
        if unknown:
            raise HTTPException(status_code=422, detail=f"Unknown region(s): {', '.join(unknown)}")
    before = profile.allowed_region_ids
    profile.allowed_region_ids = ids
    await audit(db, "dispatch.driver_regions", staff.id, client, "driver", user_id, {"before": before, "after": ids})
    await db.commit()
    return {"success": True, "data": {"user_id": user_id, "allowed_region_ids": ids}}


@router.get("/dispatch/overview")
async def overview(hours: int = Query(24, ge=1, le=24 * 30), staff: StaffContext = Depends(get_current_staff),
                   db: AsyncSession = Depends(get_db)):
    """Per region: drivers ready to take a ride now, drivers 'online' whose GPS has gone stale (app
    killed / no signal - they get no offers), live requests and trips, and over the window: rides,
    rides nobody took, and how long acceptance took."""
    require(staff, "rides.view")
    fresh = db_cutoff(db, settings.RIDE_DRIVER_LOCATION_MAX_AGE_SECONDS)
    since = db_cutoff(db, hours * 3600)
    stats: dict = defaultdict(lambda: defaultdict(int))

    drivers = (await db.execute(
        select(DriverProfile.region_id, DriverProfile.location_updated_at >= fresh, func.count())
        .join(User, User.id == DriverProfile.user_id)
        .where(User.user_type == UserTypeEnum.driver, User.account_status == AccountStatusEnum.active,
               User.is_online.is_(True), DriverProfile.is_available.is_(True), DriverProfile.active_ride_id.is_(None))
        .group_by(DriverProfile.region_id, DriverProfile.location_updated_at >= fresh)
    )).all()
    for region_id, is_fresh, n in drivers:
        stats[region_id or "unregioned"]["drivers_available" if is_fresh else "drivers_online_stale_gps"] += n

    live = (await db.execute(
        select(Ride.region_id, Ride.status, func.count())
        .where(Ride.status.in_([RideStatusEnum.SEARCHING, RideStatusEnum.DRIVER_ASSIGNED, RideStatusEnum.DRIVER_EN_ROUTE,
                                RideStatusEnum.DRIVER_ARRIVED, RideStatusEnum.IN_PROGRESS]))
        .group_by(Ride.region_id, Ride.status)
    )).all()
    for region_id, status, n in live:
        stats[region_id or "unregioned"]["searching" if status == RideStatusEnum.SEARCHING else "active_trips"] += n

    window = (await db.execute(
        select(Ride.region_id, Ride.status, func.count()).where(Ride.requested_at >= since)
        .group_by(Ride.region_id, Ride.status)
    )).all()
    for region_id, status, n in window:
        s = stats[region_id or "unregioned"]
        s["requests"] += n
        if status == RideStatusEnum.NO_DRIVERS:
            s["no_driver_found"] += n
        elif status == RideStatusEnum.FAILED:
            s["failed"] += n

    accepts = (await db.execute(
        select(Ride.region_id, RideEvent.payload).join(Ride, Ride.id == RideEvent.ride_id)
        .where(RideEvent.event_type == "RideAccepted", RideEvent.created_at >= since)
    )).all()
    secs: dict = defaultdict(list)
    for region_id, payload in accepts:
        v = (payload or {}).get("seconds_to_accept")
        if isinstance(v, (int, float)):
            secs[region_id or "unregioned"].append(v)

    names = dict((await db.execute(select(ServiceRegion.id, ServiceRegion.name))).all())
    out = []
    for key in sorted(set(stats) | set(names)):
        row = {"region_id": None if key == "unregioned" else key, "name": names.get(key, "Outside any region"),
               **{k: stats[key][k] for k in ("drivers_available", "drivers_online_stale_gps", "searching",
                                             "active_trips", "requests", "no_driver_found", "failed")}}
        row["avg_seconds_to_accept"] = round(sum(secs[key]) / len(secs[key]), 1) if secs[key] else None
        out.append(row)
    return {"success": True, "data": {"hours": hours, "regions": out,
                                      "generated_at": datetime.now(timezone.utc).isoformat()}}
