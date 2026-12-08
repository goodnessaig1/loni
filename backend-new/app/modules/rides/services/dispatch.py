"""
Who may be offered a ride. Server-side only: nothing the driver app sends about itself (city,
availability flags it can't set, timestamps) decides eligibility.

A driver is a candidate for a ride when ALL of these hold:
  * an active, online driver account, marked available, with no active ride;
  * a GPS fix received by the server within RIDE_DRIVER_LOCATION_MAX_AGE_SECONDS (server clock),
    reported at least as accurate as RIDE_LOCATION_MAX_ACCURACY_M;
  * within the current stage radius of the pickup (straight line - only for filtering; ETAs and
    trip distance come from the routing service);
  * when the pickup is in a service region: physically in that region, or within the boundary
    buffer of it (GPS error / edge of town), and allowed to serve it if ops restricted them;
  * not already offered this ride.

Every exclusion is counted by reason, so a "no drivers" ride can be explained from the logs
without logging anyone's coordinates.
"""
from __future__ import annotations

import math
from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.modules.rides.models import Ride
from app.modules.rides.services.fare import haversine_meters
from app.modules.rides.services.regions import RegionView, pick
from app.modules.users.models import AccountStatusEnum, DriverProfile, User, UserTypeEnum


# Rows examined per stage, nearest first. Far more than the offers made per stage (15), so excluded
# drivers (inaccurate fix, out of region...) can't starve the search.
SCAN_LIMIT = 300


@dataclass
class Candidate:
    user: User
    profile: DriverProfile
    distance_m: int


@dataclass
class CandidateSearch:
    radius_km: float
    candidates: list[Candidate] = field(default_factory=list)
    excluded: Counter = field(default_factory=Counter)
    scanned: int = 0


def db_cutoff(db: AsyncSession, seconds: float) -> datetime:
    """`seconds` ago, naive UTC on SQLite (which stores timestamps without a zone)."""
    t = datetime.now(timezone.utc) - timedelta(seconds=seconds)
    bind = db.get_bind()
    return t.replace(tzinfo=None) if bind.dialect.name == "sqlite" else t


def driver_allowed_in(profile: DriverProfile, region: Optional[RegionView]) -> bool:
    allowed = profile.allowed_region_ids
    if not allowed:
        return True
    return region is not None and region.id in allowed


def driver_in_region(profile: DriverProfile, region: Optional[RegionView],
                     exact_from: Optional[tuple[RegionView, ...]] = None) -> bool:
    """For a ride pinned to `region`: is this driver's last fix in it, in a neighbouring metro region,
    or within the boundary buffer of it? `profile.region_id` is set by the server from that same fix
    (see update_driver_location), so the common case needs no geometry at all."""
    if region is None:
        return True
    if profile.current_lat is None or profile.current_lng is None:
        return False
    lat, lng = profile.current_lat, profile.current_lng
    if exact_from is not None:
        # Security-critical callers (accept) recompute the region from the coordinates themselves
        # instead of trusting the stored label.
        here = pick(exact_from, lat, lng)
        if here is not None and (here.id == region.id or here.id in region.adjacent):
            return True
    elif profile.region_id and (profile.region_id == region.id or profile.region_id in region.adjacent):
        return True
    return region.near(lat, lng, settings.RIDE_REGION_BOUNDARY_BUFFER_M)


async def find_candidates(db: AsyncSession, ride: Ride, region: Optional[RegionView], radius_km: float,
                          exclude: set[str], limit: int) -> CandidateSearch:
    out = CandidateSearch(radius_km=radius_km)
    # Index-friendly box around the pickup sized to THIS stage's radius: a Lagos pickup never even
    # loads an Abuja driver row.
    k = max(math.cos(math.radians(ride.pickup_lat)), 0.01)
    dlat = radius_km / 111.0
    dlng = radius_km / (111.0 * k)
    rows = (await db.execute(
        select(User, DriverProfile)
        .join(DriverProfile, DriverProfile.user_id == User.id)
        .where(
            User.user_type == UserTypeEnum.driver,
            User.account_status == AccountStatusEnum.active,
            User.is_online.is_(True),
            DriverProfile.is_available.is_(True),
            DriverProfile.active_ride_id.is_(None),
            DriverProfile.current_lat.is_not(None),
            DriverProfile.current_lng.is_not(None),
            DriverProfile.location_updated_at >= db_cutoff(db, settings.RIDE_DRIVER_LOCATION_MAX_AGE_SECONDS),
            and_(
                DriverProfile.current_lat.between(ride.pickup_lat - dlat, ride.pickup_lat + dlat),
                DriverProfile.current_lng.between(ride.pickup_lng - dlng, ride.pickup_lng + dlng),
            ),
        )
        # Nearest first in SQL (planar approximation, exact enough to order within 15 km) and only a
        # bounded number of rows back: a dense city no longer ships thousands of drivers to Python.
        .order_by(
            (DriverProfile.current_lat - ride.pickup_lat) * (DriverProfile.current_lat - ride.pickup_lat)
            + (DriverProfile.current_lng - ride.pickup_lng) * (DriverProfile.current_lng - ride.pickup_lng) * (k * k)
        )
        .limit(SCAN_LIMIT + len(exclude))
    )).all()
    out.scanned = len(rows)
    for user, profile in rows:
        if user.id in exclude:
            out.excluded["already_offered"] += 1
            continue
        if profile.location_accuracy_m is not None and profile.location_accuracy_m > settings.RIDE_LOCATION_MAX_ACCURACY_M:
            out.excluded["inaccurate_fix"] += 1
            continue
        dist = haversine_meters(ride.pickup_lat, ride.pickup_lng, profile.current_lat, profile.current_lng)
        if dist > radius_km * 1000:
            out.excluded["out_of_radius"] += 1
            continue
        if not driver_in_region(profile, region):
            out.excluded["out_of_region"] += 1
            continue
        if not driver_allowed_in(profile, region):
            out.excluded["not_authorised_for_region"] += 1
            continue
        out.candidates.append(Candidate(user, profile, int(dist)))
    # Nearest first; equal distance -> the fresher fix. No other ranking factor (acceptance rate
    # etc.) is used: nothing fair and reliable exists to rank on yet.
    out.candidates.sort(key=lambda c: (c.distance_m, -(c.profile.location_updated_at.timestamp()
                                                      if c.profile.location_updated_at else 0)))
    out.candidates = out.candidates[:limit]
    return out
