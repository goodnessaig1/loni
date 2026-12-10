"""
Emergency ride dispatch state machine.

Same shape as app/modules/calls/services/call_service.py:
  * `_emit()` fans every state change out over BOTH the WebSocket
    (ws_manager, instant, foregrounded app) and FCM (NotificationService,
    wakes a backgrounded/killed app). The client dedupes by (ride_id, status).
  * a timeout watchdog runs in its own DB session because the request
    session is closed by the time it fires.
"""
import asyncio
import logging
import time
from datetime import datetime, timezone, timedelta
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import select, or_, desc, func, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.database import AsyncSessionLocal
from app.core.ws_manager import manager as ws_manager
from app.modules.notifications.service import NotificationService
from app.modules.notifications.models import NotificationLog
from app.modules.users.models import (
    User, UserTypeEnum, DriverProfile, EmergencyContact, EmergencyContactStatus,
)
from app.utils.user_enrichment import enrich_user_data
from app.modules.rides.models import (
    Ride, RideEvent, RideOffer, RideStatusEnum, RideOfferStatusEnum,
    ACTIVE_STATUSES, TERMINAL_STATUSES, InvalidTransition, assert_transition,
)
from app.modules.rides.services import dispatch, regions
from app.modules.rides.schemas import (
    RiderInfo, DriverInfo, RouteInfo,
)
from app.modules.rides.services import maps_service
from app.modules.rides.services.fare import estimate_fare, haversine_meters

logger = logging.getLogger("ride_service")


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------
async def _emit(user_id: str, event_type: str, title: str, body: str, data: dict):
    """WS (instant) + FCM (wake-up) fan-out for one recipient."""
    try:
        delivered = await ws_manager.send_to_user(user_id, event_type, data)
    except Exception as e:
        delivered = False
        logger.warning("ride WS emit failed user=%s: %s", user_id, e)
    logger.info("emit %s -> user=%s (ws=%s)", event_type, user_id, delivered)
    asyncio.create_task(
        NotificationService.notify_user(user_id, title, body, {"type": event_type, **data})
    )


def _aware(dt: Optional[datetime]) -> Optional[datetime]:
    """DB timestamps as aware UTC (SQLite hands them back naive)."""
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


async def _const(v):
    return v


async def _within(coro, seconds: float, default):
    """`coro`'s result, or `default` if it takes longer than `seconds` (it is cancelled)."""
    try:
        return await asyncio.wait_for(coro, seconds)
    except asyncio.TimeoutError:
        logger.warning("external lookup over %.1fs budget; using fallback", seconds)
        return default


# (rider_id, needs_location) -> (expires_at, contacts); see _fanout_to_contacts.
_CONTACT_CACHE: dict = {}


def forget_contacts(rider_id: str) -> None:
    """Her sharing or partners changed: next location ping re-reads them."""
    for key in [k for k in _CONTACT_CACHE if k[0] == rider_id]:
        _CONTACT_CACHE.pop(key, None)


async def _fanout_to_contacts(db: AsyncSession, ride: Ride, event_type: str, title: str, body: str,
                               data: dict, *, ws_only: bool = False, log: bool = False,
                               needs_location: bool = False, force: bool = False) -> None:
    """
    Mirror a ride event to every connected emergency contact (the partner
    app), so a mother in an emergency ride is tracked live by whoever she
    asked to be notified - not just the driver's own trip. Only fires when
    she opted in (`ride.notify_contacts`) and only to contacts with
    `emergency` alerts enabled.

    `ws_only` skips FCM entirely - used for the high-frequency location
    heartbeat, where a push per GPS tick would be noisy and wasteful for a
    recipient who isn't even looking at the app. `log` additionally
    persists a NotificationLog row (for events worth keeping in the
    partner's Notification Centre, not just live state).
    """
    if not (ride.notify_contacts or force):
        return
    # Only partners who finished setting up their account, and only what she chose to share with each:
    # emergency alerts always need `emergency`; anything that reveals where she is also needs `location`.
    conds = [
        EmergencyContact.user_id == ride.rider_id,
        EmergencyContact.status == EmergencyContactStatus.connected,
        EmergencyContact.emergency.is_(True),
    ]
    if needs_location:
        conds.append(EmergencyContact.location.is_(True))
    cache_key = (ride.rider_id, needs_location)
    cached = _CONTACT_CACHE.get(cache_key) if ws_only else None
    if cached and cached[0] > time.monotonic():
        contacts = cached[1]
    else:
        contacts = (await db.execute(select(EmergencyContact).where(*conds))).scalars().all()
        if ws_only:
            # Location heartbeats arrive every few seconds per driver; re-read her contacts at most
            # every 30 s instead of on every ping.
            _CONTACT_CACHE[cache_key] = (time.monotonic() + 30, contacts)
    for c in contacts:
        if ws_only:
            try:
                await ws_manager.send_to_user(c.contact_user_id, event_type, data)
            except Exception as e:
                logger.warning("contact fanout WS emit failed: %s", e)
        else:
            await _emit(c.contact_user_id, event_type, title, body, data)
        if log:
            db.add(NotificationLog(
                user_id=c.contact_user_id, type=event_type, title=title, body=body, data=data,
            ))
    if log and contacts:
        await db.commit()


def _rider_info(user: Optional[User]) -> Optional[RiderInfo]:
    if not user:
        return None
    data = enrich_user_data(user)
    return RiderInfo(
        id=data["id"],
        name=data["name"],
        profile_picture=data.get("profile_picture"),
        phone=data.get("phone"),
        trimester=data.get("trimester"),
        pregnancy_week=data.get("pregnancyWeek") or data.get("pregnancy_week"),
    )


def _driver_info(user: Optional[User], profile: Optional[DriverProfile]) -> Optional[DriverInfo]:
    if not user:
        return None
    p = profile or getattr(user, "driver_profile", None)
    return DriverInfo(
        id=user.id,
        name=user.name,
        profile_picture=user.profile_picture,
        phone=user.phone,
        rating_avg=round(float(p.rating_avg or 0), 1) if p else 0,
        rating_count=(p.rating_count or 0) if p else 0,
        total_trips=(p.total_trips or 0) if p else 0,
        vehicle_brand=p.vehicle_brand if p else None,
        vehicle_model=p.vehicle_model if p else None,
        vehicle_color=p.vehicle_color if p else None,
        plate_number=p.plate_number if p else None,
        vehicle_type=p.vehicle_type if p else None,
        current_lat=p.current_lat if p else None,
        current_lng=p.current_lng if p else None,
        heading=p.heading if p else None,
    )


async def _load_user(db: AsyncSession, user_id: str) -> Optional[User]:
    res = await db.execute(
        select(User)
        .options(selectinload(User.driver_profile), selectinload(User.nurse_profile))
        .where(User.id == user_id)
    )
    return res.scalar_one_or_none()


def _ride_payload(ride: Ride, *, rider: Optional[User] = None,
                  driver: Optional[User] = None, driver_profile: Optional[DriverProfile] = None,
                  next_route: Optional[RouteInfo] = None) -> dict:
    """The dict shipped over WS/FCM and returned by the REST endpoints."""
    out = {
        "id": ride.id,
        "ride_id": str(ride.id),  # calls-module clients expect a string id key
        "status": ride.status.value,
        # Goes up on every status change: clients ignore an event older than what they already have.
        "version": ride.version,
        "server_time": datetime.now(timezone.utc).isoformat(),
        "rider_id": ride.rider_id,
        "driver_id": ride.driver_id,
        "pickup": {"lat": ride.pickup_lat, "lng": ride.pickup_lng},
        "pickup_address": ride.pickup_address,
        "dropoff": {"lat": ride.dropoff_lat, "lng": ride.dropoff_lng},
        "dropoff_address": ride.dropoff_address,
        "dropoff_name": ride.dropoff_name,
        "distance_meters": ride.distance_meters,
        "duration_seconds": ride.duration_seconds,
        "route_polyline": ride.route_polyline,
        "fare_estimate": ride.fare_estimate,
        "fare_final": ride.fare_final,
        "notify_contacts": ride.notify_contacts,
        "requested_at": ride.requested_at.isoformat() if ride.requested_at else None,
        "assigned_at": ride.assigned_at.isoformat() if ride.assigned_at else None,
        "arrived_at": ride.arrived_at.isoformat() if ride.arrived_at else None,
        "started_at": ride.started_at.isoformat() if ride.started_at else None,
        "completed_at": ride.completed_at.isoformat() if ride.completed_at else None,
        "rider_rating": ride.rider_rating,
        "driver_rating": ride.driver_rating,
    }
    ri = _rider_info(rider)
    di = _driver_info(driver, driver_profile)
    if ri:
        out["rider"] = ri.model_dump()
    if di:
        out["driver"] = di.model_dump()
    if next_route:
        out["next_route"] = next_route.model_dump()
    return out


# Close enough to tell her to get ready / that she is nearly at the hospital.
NEAR_PICKUP_METERS = 800
NEAR_DROPOFF_METERS = 1500
# Urban driving speed used when no route timing is known (Lagos traffic, ~25 km/h).
FALLBACK_SPEED_MPS = 7.0


def ride_progress(ride: Ride, lat: float, lng: float) -> dict:
    """Where the driver is relative to the current goal: the pickup before the trip starts, the
    hospital once it has. Straight-line distance scaled by the trip's own road/time ratio when known."""
    if ride.status == RideStatusEnum.IN_PROGRESS:
        phase, goal, near = "to_dropoff", (ride.dropoff_lat, ride.dropoff_lng), NEAR_DROPOFF_METERS
    elif ride.status == RideStatusEnum.DRIVER_ARRIVED:
        return {"phase": "at_pickup", "remaining_meters": 0, "eta_seconds": 0, "near": True}
    else:
        phase, goal, near = "to_pickup", (ride.pickup_lat, ride.pickup_lng), NEAR_PICKUP_METERS
    remaining = haversine_meters(lat, lng, goal[0], goal[1])
    speed = FALLBACK_SPEED_MPS
    if ride.distance_meters and ride.duration_seconds:
        speed = max(2.0, ride.distance_meters / ride.duration_seconds)
    return {
        "phase": phase,
        "remaining_meters": int(remaining),
        "eta_seconds": int(remaining * 1.3 / speed),
        "near": remaining <= near,
    }


# --------------------------------------------------------------------------
# service
# --------------------------------------------------------------------------
class RideService:

    # ---- quote / hospital lookup ----------------------------------------
    @staticmethod
    async def resolve_dropoff(payload) -> tuple[float, float, Optional[str], Optional[str], Optional[str]]:
        """Returns (lat, lng, address, name, place_id). Picks the nearest
        hospital when the caller asked for it and gave no explicit dropoff."""
        if payload.dropoff:
            return (
                payload.dropoff.lat, payload.dropoff.lng,
                payload.dropoff_address, payload.dropoff_name, payload.dropoff_place_id,
            )
        if payload.nearest_hospital:
            hospitals = await maps_service.nearest_hospitals(payload.pickup.lat, payload.pickup.lng, limit=1)
            if hospitals:
                h = hospitals[0]
                return h.location.lat, h.location.lng, h.address, h.name, h.place_id
            # Dev / no-Google-key fallback so the flow still works end to end:
            # a synthetic destination ~2 km north-east of the pickup.
            logger.warning("No hospital results for (%s, %s) - using synthetic fallback destination",
                           payload.pickup.lat, payload.pickup.lng)
            return (
                payload.pickup.lat + 0.018, payload.pickup.lng + 0.006,
                None, "Nearest hospital", None,
            )
        raise HTTPException(status_code=400, detail="A destination hospital is required")

    @staticmethod
    async def quote(payload) -> dict:
        d_lat, d_lng, d_addr, d_name, d_place = await RideService.resolve_dropoff(payload)
        route = await maps_service.get_directions(
            payload.pickup.lat, payload.pickup.lng, d_lat, d_lng
        )
        fare = estimate_fare(route.distance_meters, route.duration_seconds)
        return {
            "pickup": {"lat": payload.pickup.lat, "lng": payload.pickup.lng},
            "pickup_address": payload.pickup_address,
            "dropoff": {"lat": d_lat, "lng": d_lng},
            "dropoff_address": d_addr,
            "dropoff_name": d_name,
            "dropoff_place_id": d_place,
            "route": route.model_dump(),
            "fare_estimate": fare,
        }

    # ---- request + dispatch -------------------------------------------
    @staticmethod
    async def request_ride(db: AsyncSession, rider_id: str, body, idempotency_key: Optional[str] = None) -> Ride:
        if not regions.valid_coordinate(body.pickup.lat, body.pickup.lng):
            raise HTTPException(status_code=422, detail="We couldn't read your location. Turn on location and try again.")
        # Serialise this mother's requests (row lock on her user row): two taps / a retry on a slow
        # network can't both pass the "no active ride" check and create two rides.
        rider = (await db.execute(
            select(User).options(selectinload(User.driver_profile), selectinload(User.nurse_profile))
            .where(User.id == rider_id).with_for_update()
        )).scalar_one_or_none()
        if not rider:
            raise HTTPException(status_code=404, detail="Rider not found")

        if idempotency_key:
            same = (await db.execute(select(Ride).where(
                Ride.rider_id == rider_id, Ride.idempotency_key == idempotency_key,
            ))).scalar_one_or_none()
            if same:
                rid = same.id
                await db.rollback()
                logger.info("ride=%s request replayed (idempotency key)", rid)
                return await db.get(Ride, rid)

        # One active ride per mother at a time.
        existing = (await db.execute(
            select(Ride).where(Ride.rider_id == rider_id, Ride.status.notin_(list(TERMINAL_STATUSES)))
        )).scalars().first()
        if existing:
            await db.rollback()
            raise HTTPException(status_code=409, detail="You already have an active ride request")

        region = await regions.resolve(db, body.pickup.lat, body.pickup.lng)
        if region is None and settings.RIDE_OUTSIDE_REGION_POLICY == "deny":
            await db.rollback()
            raise HTTPException(status_code=422, detail="LONI rides aren't available in your area yet. Please call 112 in an emergency.")

        # Google lookups gate dispatch, so they run in parallel and under a hard budget: a slow
        # Google answer falls back to a straight-line estimate rather than delaying her driver.
        # (The app normally sends the quote's hospital and address, so most requests skip both, and
        # the quote already warmed the directions cache.)
        dropoff_t = RideService.resolve_dropoff(body)
        addr_t = (_const(body.pickup_address) if body.pickup_address
                  else _within(maps_service.reverse_geocode(body.pickup.lat, body.pickup.lng), 3.0, None))
        (d_lat, d_lng, d_addr, d_name, d_place), pickup_addr = await asyncio.gather(dropoff_t, addr_t)
        if not regions.valid_coordinate(d_lat, d_lng):
            await db.rollback()
            raise HTTPException(status_code=422, detail="That destination isn't a valid location")
        route = await _within(maps_service.get_directions(body.pickup.lat, body.pickup.lng, d_lat, d_lng), 4.0,
                              None) or maps_service._fallback_route(body.pickup.lat, body.pickup.lng, d_lat, d_lng)
        fare = estimate_fare(route.distance_meters, route.duration_seconds)

        now = datetime.now(timezone.utc)
        ride = Ride(
            rider_id=rider_id,
            status=RideStatusEnum.SEARCHING,
            pickup_lat=body.pickup.lat,
            pickup_lng=body.pickup.lng,
            pickup_address=pickup_addr,
            dropoff_lat=d_lat,
            dropoff_lng=d_lng,
            dropoff_address=d_addr,
            dropoff_name=d_name,
            dropoff_place_id=d_place,
            distance_meters=route.distance_meters,
            duration_seconds=route.duration_seconds,
            route_polyline=route.polyline,
            fare_estimate=fare,
            notify_contacts=bool(body.notify_contacts),
            region_id=region.id if region else None,
            dispatch_stage=0,
            search_started_at=now,
            stage_started_at=now,
            version=1,
            idempotency_key=idempotency_key,
        )
        db.add(ride)
        await db.flush()
        db.add(RideEvent(ride_id=ride.id, event_type="RideRequested",
                         payload={"fare_estimate": fare, "region_id": ride.region_id}))
        await db.commit()
        await db.refresh(ride)
        logger.info("ride=%s requested region=%s", ride.id, ride.region_id or "-")

        # Lock again for the first dispatch (same code path as every later stage).
        ride = (await db.execute(select(Ride).where(Ride.id == ride.id).with_for_update())).scalar_one()
        await RideService.advance_search(db, ride, reason="requested")
        await db.commit()
        if ride.status == RideStatusEnum.SEARCHING:
            asyncio.create_task(RideService._offer_timeout_watchdog(ride.id))

        if ride.notify_contacts:
            asyncio.create_task(RideService._alert_contacts(rider_id, ride.id))

        await db.refresh(ride)
        return ride

    @staticmethod
    def _bump(ride: Ride, new: RideStatusEnum) -> None:
        """The only way a ride's status changes: checks the transition table and bumps `version`."""
        try:
            assert_transition(ride.status, new)
        except InvalidTransition:
            raise HTTPException(status_code=409, detail=f"This ride is {ride.status.value.replace('_', ' ').lower()}; that can't be done now")
        ride.status = new
        ride.version = (ride.version or 0) + 1

    @staticmethod
    async def _region_of(db: AsyncSession, ride: Ride) -> Optional[regions.RegionView]:
        return await regions.by_id(db, ride.region_id)

    @staticmethod
    async def _dispatch(db: AsyncSession, ride: Ride, region: Optional[regions.RegionView], stage: int) -> int:
        """Offer the ride to new eligible drivers within stage `stage`'s radius. Caller holds the ride
        lock and commits. Returns how many drivers were offered."""
        stages = regions.stages_for(region)
        radius = stages[min(stage, len(stages) - 1)]
        already = await db.execute(select(RideOffer.driver_id).where(RideOffer.ride_id == ride.id))
        exclude = set(already.scalars().all())
        limit = settings.RIDE_MAX_OFFERS_PER_ROUND
        # Fetch a few more than we offer: when there are more drivers in range than offers, the
        # nearest by ROAD (traffic-aware, Routes API) win, not the nearest as the crow flies - across
        # a lagoon or a highway those differ a lot. When everyone in range gets the offer anyway,
        # skip the extra call: ranking changes nothing and dispatch stays instant.
        search = await dispatch.find_candidates(db, ride, region, radius, exclude, limit + 10)
        etas: dict[str, int] = {}
        if len(search.candidates) > limit:
            matrix = await maps_service.route_matrix(
                [(c.profile.current_lat, c.profile.current_lng) for c in search.candidates[:25]],
                (ride.pickup_lat, ride.pickup_lng),
            )
            if matrix:
                for c, m in zip(search.candidates, matrix):
                    if m:
                        etas[c.user.id] = m[0]
                search.candidates.sort(key=lambda c: (c.user.id not in etas, etas.get(c.user.id, 0), c.distance_m))
        search.candidates = search.candidates[:limit]
        logger.info(
            "ride=%s dispatch stage=%s radius_km=%s region=%s scanned=%s offered=%s road_ranked=%s excluded=%s",
            ride.id, stage, radius, ride.region_id or "-", search.scanned, len(search.candidates), bool(etas),
            dict(search.excluded) or "{}",
        )
        if not search.candidates:
            return 0

        ttl = region.offer_ttl_seconds if region else settings.RIDE_OFFER_TTL_SECONDS
        now = datetime.now(timezone.utc)
        expires = now + timedelta(seconds=ttl)
        for c in search.candidates:
            db.add(RideOffer(
                ride_id=ride.id, driver_id=c.user.id, status=RideOfferStatusEnum.OFFERED,
                distance_meters=c.distance_m, stage=stage, offered_at=now, expires_at=expires,
            ))
        db.add(RideEvent(ride_id=ride.id, event_type="RideOffered",
                         payload={"stage": stage, "radius_km": radius, "drivers": len(search.candidates)}))
        await db.flush()

        rider = await _load_user(db, ride.rider_id)
        ri = _rider_info(rider)
        payload = {
            "ride_id": str(ride.id),
            "id": ride.id,
            "status": ride.status.value,
            "version": ride.version,
            "pickup": {"lat": ride.pickup_lat, "lng": ride.pickup_lng},
            "pickup_address": ride.pickup_address,
            "dropoff": {"lat": ride.dropoff_lat, "lng": ride.dropoff_lng},
            "dropoff_name": ride.dropoff_name,
            "dropoff_address": ride.dropoff_address,
            "trip_distance_meters": ride.distance_meters,
            "trip_duration_seconds": ride.duration_seconds,
            "fare_estimate": ride.fare_estimate,
            "rider": ri.model_dump() if ri else None,
            "expires_in_seconds": ttl,
            "expires_at": expires.isoformat(),
        }
        for c in search.candidates:
            body_txt = f"{ride.pickup_address or 'A mother'} -> {ride.dropoff_name or 'hospital'}"
            asyncio.create_task(_emit(
                c.user.id, "ride_request", "Emergency Transport Request",
                f"{body_txt} - {round(c.distance_m / 1000, 1)}km away",
                {**payload, "driver_distance_meters": c.distance_m,
                 "pickup_eta_seconds": etas.get(c.user.id, int(c.distance_m * 1.3 / FALLBACK_SPEED_MPS))},
            ))
        return len(search.candidates)

    @staticmethod
    async def advance_search(db: AsyncSession, ride: Ride, *, reason: str) -> None:
        """One step of the search for a ride that is locked by the caller (who commits):
        expire answered-too-late offers, give up after RIDE_SEARCH_MAX_SECONDS, otherwise widen the
        radius one stage when the stage is due (or right away when there is nobody left to wait on),
        skipping stages that find nobody. Used by the request, the in-process watchdog, every decline,
        and the restart-safe timeout sweeper, so they all behave the same."""
        if ride.status != RideStatusEnum.SEARCHING:
            return
        region = await RideService._region_of(db, ride)
        stages = regions.stages_for(region)
        stage_seconds = region.stage_seconds if region else settings.RIDE_STAGE_SECONDS
        now = datetime.now(timezone.utc)

        await RideService._expire_offers(db, ride, now)

        started = _aware(ride.search_started_at) or now
        if (now - started).total_seconds() >= settings.RIDE_SEARCH_MAX_SECONDS:
            await RideService._no_drivers(db, ride, "search_timeout")
            return

        pending = await RideService._pending_offers(db, ride.id)
        stage_started = _aware(ride.stage_started_at) or started
        due = reason == "requested" or (now - stage_started).total_seconds() >= stage_seconds or pending == 0

        if reason == "requested":
            stage = ride.dispatch_stage or 0
        elif due:
            stage = min((ride.dispatch_stage or 0) + 1, len(stages) - 1)
        else:
            return

        # Offer at this stage; if nobody new is in range, widen straight away instead of making her wait.
        while True:
            offered = await RideService._dispatch(db, ride, region, stage)
            if offered or stage >= len(stages) - 1:
                break
            stage += 1
        if stage != ride.dispatch_stage or offered:
            ride.dispatch_stage = stage
            ride.stage_started_at = now

        if not offered and await RideService._pending_offers(db, ride.id) == 0:
            # Every stage tried and nobody is left to wait on: tell her now rather than at the deadline.
            await RideService._no_drivers(db, ride, "no_eligible_drivers")

    @staticmethod
    async def _expire_offers(db: AsyncSession, ride: Ride, now: datetime) -> list[str]:
        """Offers past their expires_at die (and leave those drivers' screens). Caller commits."""
        told = []
        for o in (await db.execute(select(RideOffer).where(
            RideOffer.ride_id == ride.id, RideOffer.status == RideOfferStatusEnum.OFFERED,
        ))).scalars().all():
            exp = _aware(o.expires_at)
            if exp is not None and exp <= now:
                o.status = RideOfferStatusEnum.EXPIRED
                o.responded_at = now
                told.append(o.driver_id)
        payload = {"ride_id": str(ride.id), "id": ride.id, "status": ride.status.value, "reason": "expired"}
        for d in told:
            asyncio.create_task(_emit(d, "ride_taken", "Request expired", "This request is no longer available.", payload))
        return told

    @staticmethod
    async def _no_drivers(db: AsyncSession, ride: Ride, why: str) -> None:
        """Locked ride -> NO_DRIVERS; caller commits first if it needs to, this commits and tells everyone."""
        if ride.status != RideStatusEnum.SEARCHING:
            return
        RideService._bump(ride, RideStatusEnum.NO_DRIVERS)
        db.add(RideEvent(ride_id=ride.id, event_type="RideNoDrivers", payload={"why": why, "stage": ride.dispatch_stage}))
        await RideService._withdraw_offers(db, ride, "ride_taken")
        await db.commit()
        logger.info("ride=%s no drivers (%s) after stage=%s region=%s", ride.id, why, ride.dispatch_stage, ride.region_id or "-")
        data = {"ride_id": str(ride.id), "id": ride.id, "status": ride.status.value, "version": ride.version}
        await _emit(
            ride.rider_id, "ride_no_drivers", "No drivers available",
            "We couldn't reach a driver right now. Please try again, call a nurse, or call 112.", data,
        )
        await _fanout_to_contacts(db, ride, "ride_no_drivers", "No driver found",
                                  "No driver could be found for her emergency ride.", data, log=True)

    @staticmethod
    async def _mark_no_drivers(db: AsyncSession, ride_id: int):
        ride = (await db.execute(select(Ride).where(Ride.id == ride_id).with_for_update())).scalar_one_or_none()
        if ride:
            await RideService._no_drivers(db, ride, "forced")

    @staticmethod
    async def _withdraw_offers(db: AsyncSession, ride: Ride, event: str, *, keep: Optional[str] = None) -> list[str]:
        """Close every open offer for this ride and tell those drivers so it leaves their screen.
        Caller commits. Returns the drivers told."""
        q = select(RideOffer).where(RideOffer.ride_id == ride.id, RideOffer.status == RideOfferStatusEnum.OFFERED)
        told = []
        now = datetime.now(timezone.utc)
        for o in (await db.execute(q)).scalars().all():
            if o.driver_id == keep:
                continue
            o.status = RideOfferStatusEnum.EXPIRED
            o.responded_at = o.responded_at or now
            told.append(o.driver_id)
        payload = {"ride_id": str(ride.id), "id": ride.id, "status": ride.status.value}
        title = "Ride cancelled" if event == "ride_cancelled" else "Request closed"
        body = "The mother cancelled the request." if event == "ride_cancelled" else "This request is no longer available."
        for d in told:
            asyncio.create_task(_emit(d, event, title, body, payload))
        return told

    @staticmethod
    async def _pending_offers(db: AsyncSession, ride_id: int) -> int:
        await db.flush()
        return (await db.execute(
            select(func.count(RideOffer.id)).where(
                RideOffer.ride_id == ride_id, RideOffer.status == RideOfferStatusEnum.OFFERED,
            )
        )).scalar() or 0

    @staticmethod
    async def _offer_timeout_watchdog(ride_id: int):
        """Keeps a search moving between stages while this process is alive. If it dies (deploy,
        crash) the timeout sweeper (app/core/timeouts.py) runs the same `advance_search`."""
        while True:
            async with AsyncSessionLocal() as db:
                ride = (await db.execute(select(Ride).where(Ride.id == ride_id))).scalar_one_or_none()
                if not ride or ride.status != RideStatusEnum.SEARCHING:
                    return
                region = await RideService._region_of(db, ride)
                wait = region.stage_seconds if region else settings.RIDE_STAGE_SECONDS
                await db.rollback()
            await asyncio.sleep(max(1, wait))
            async with AsyncSessionLocal() as db:
                ride = (await db.execute(select(Ride).where(Ride.id == ride_id).with_for_update())).scalar_one_or_none()
                if not ride or ride.status != RideStatusEnum.SEARCHING:
                    return
                await RideService.advance_search(db, ride, reason="stage_timer")
                await db.commit()

    @staticmethod
    async def _alert_contacts(rider_id: str, ride_id: int):
        async with AsyncSessionLocal() as db:
            rider = await _load_user(db, rider_id)
            ride = (await db.execute(select(Ride).where(Ride.id == ride_id))).scalar_one_or_none()
            if not rider or not ride:
                return
            data = {
                "ride_id": str(ride.id),
                "id": ride.id,
                "status": ride.status.value,
                "rider_name": rider.name,
                "pickup_address": ride.pickup_address,
                "dropoff_name": ride.dropoff_name,
                "requested_at": ride.requested_at.isoformat() if ride.requested_at else None,
            }
            await _fanout_to_contacts(
                db, ride, "ride_contact_alert", "Emergency alert",
                f"{rider.name} may need your help.", data, log=True,
            )

    # ---- driver: available offers ------------------------------------
    @staticmethod
    async def available_offers(db: AsyncSession, driver_id: str) -> list[dict]:
        """Open, unexpired offers made to THIS driver - never a list of rides in an area, so a driver
        can't see (or enumerate) requests they were not dispatched."""
        now = datetime.now(timezone.utc)
        res = await db.execute(
            select(RideOffer, Ride)
            .join(Ride, Ride.id == RideOffer.ride_id)
            .where(
                RideOffer.driver_id == driver_id,
                RideOffer.status == RideOfferStatusEnum.OFFERED,
                RideOffer.expires_at >= dispatch.db_cutoff(db, 0),
                Ride.status == RideStatusEnum.SEARCHING,
            )
            .order_by(RideOffer.distance_meters.asc().nulls_last())
        )
        out = []
        for offer, ride in res.all():
            rider = await _load_user(db, ride.rider_id)
            ri = _rider_info(rider)
            expires = _aware(offer.expires_at)
            out.append({
                "ride_id": ride.id,
                "offer_id": offer.id,
                "version": ride.version,
                "pickup_address": ride.pickup_address,
                "dropoff_name": ride.dropoff_name,
                "dropoff_address": ride.dropoff_address,
                "pickup": {"lat": ride.pickup_lat, "lng": ride.pickup_lng},
                "dropoff": {"lat": ride.dropoff_lat, "lng": ride.dropoff_lng},
                "distance_meters": offer.distance_meters,
                "pickup_eta_seconds": int((offer.distance_meters or 0) * 1.3 / FALLBACK_SPEED_MPS),
                "trip_distance_meters": ride.distance_meters,
                "trip_duration_seconds": ride.duration_seconds,
                "fare_estimate": ride.fare_estimate,
                "rider": ri.model_dump() if ri else None,
                "offered_at": _aware(offer.offered_at).isoformat() if offer.offered_at else None,
                "expires_at": expires.isoformat() if expires else None,
                "expires_in_seconds": max(0, int((expires - now).total_seconds())) if expires else 0,
            })
        return out

    # ---- accept / decline -------------------------------------------
    @staticmethod
    async def accept_ride(db: AsyncSession, ride_id: int, driver_id: str) -> dict:
        """First valid accept wins. Safe under concurrency on every database we run on:
          * the ride row is locked (Postgres) AND claimed with a conditional UPDATE
            (status = SEARCHING and no driver) - only one UPDATE can match;
          * the driver is claimed the same way (active_ride_id IS NULL), so one driver can't take two
            rides at once by accepting both in parallel;
          * the driver must hold an open, unexpired offer for this ride - which only dispatch creates,
            only for eligible drivers in the ride's region - and must still be in that region now.
        Errors are deliberately generic: they never say where the ride is or who has it."""
        gone = HTTPException(status_code=409, detail="This request is no longer available")
        ride = (await db.execute(select(Ride).where(Ride.id == ride_id).with_for_update())).scalar_one_or_none()
        if not ride:
            raise HTTPException(status_code=404, detail="Ride not found")

        driver = await _load_user(db, driver_id)
        if not driver or driver.user_type != UserTypeEnum.driver:
            raise HTTPException(status_code=403, detail="Only drivers can accept rides")
        if driver.account_status != "active":
            raise HTTPException(status_code=403, detail="Your driver account isn't approved yet")
        profile = driver.driver_profile
        if not profile:
            raise HTTPException(status_code=403, detail="Only drivers can accept rides")

        now = datetime.now(timezone.utc)
        offer = (await db.execute(select(RideOffer).where(
            RideOffer.ride_id == ride.id, RideOffer.driver_id == driver_id,
        ).order_by(RideOffer.id.desc()))).scalars().first()
        if offer is None:
            logger.warning("ride=%s accept refused: driver=%s was never offered it", ride.id, driver_id)
            raise gone
        expires = _aware(offer.expires_at)
        if offer.status != RideOfferStatusEnum.OFFERED or expires is None or expires <= now:
            raise gone
        if ride.status != RideStatusEnum.SEARCHING or ride.driver_id:
            raise gone
        if profile.active_ride_id:
            raise HTTPException(status_code=409, detail="Finish your current trip first")
        region = await RideService._region_of(db, ride)
        if region is not None and (not dispatch.driver_in_region(profile, region, exact_from=await regions.active_regions(db))
                                   or not dispatch.driver_allowed_in(profile, region)):
            logger.warning("ride=%s accept refused: driver=%s outside region %s", ride.id, driver_id, region.id)
            raise gone

        # Atomic claims (the lock above already serialises on Postgres; these hold on SQLite too).
        claimed_driver = await db.execute(
            update(DriverProfile)
            .where(DriverProfile.id == profile.id, DriverProfile.active_ride_id.is_(None))
            .values(active_ride_id=ride.id, is_available=False)
        )
        if claimed_driver.rowcount != 1:
            await db.rollback()
            raise HTTPException(status_code=409, detail="Finish your current trip first")
        try:
            assert_transition(ride.status, RideStatusEnum.DRIVER_ASSIGNED)
        except InvalidTransition:
            await db.rollback()
            raise gone
        claimed_ride = await db.execute(
            update(Ride)
            .where(Ride.id == ride.id, Ride.status == RideStatusEnum.SEARCHING, Ride.driver_id.is_(None))
            .values(driver_id=driver_id, status=RideStatusEnum.DRIVER_ASSIGNED, assigned_at=now,
                    version=Ride.version + 1)
            .execution_options(synchronize_session=False)
        )
        if claimed_ride.rowcount != 1:
            await db.rollback()
            raise gone

        # Resolve offers: this driver ACCEPTED, everyone else EXPIRED.
        offers = (await db.execute(select(RideOffer).where(RideOffer.ride_id == ride.id))).scalars().all()
        for o in offers:
            if o.driver_id == driver_id and o.id == offer.id:
                o.status = RideOfferStatusEnum.ACCEPTED
            elif o.status == RideOfferStatusEnum.OFFERED:
                o.status = RideOfferStatusEnum.EXPIRED
            o.responded_at = o.responded_at or now

        offered_at = _aware(offer.offered_at)
        db.add(RideEvent(ride_id=ride.id, event_type="RideAccepted", payload={
            "driver_id": driver_id, "stage": offer.stage,
            "seconds_to_accept": int((now - offered_at).total_seconds()) if offered_at else None,
        }))
        await db.commit()
        await db.refresh(ride)
        await db.refresh(profile)
        logger.info("ride=%s accepted by driver=%s stage=%s", ride.id, driver_id, offer.stage)

        rider = await _load_user(db, ride.rider_id)
        to_pickup = None
        if profile.current_lat is not None:
            to_pickup = await maps_service.get_directions(
                profile.current_lat, profile.current_lng, ride.pickup_lat, ride.pickup_lng
            )

        payload = _ride_payload(ride, rider=rider, driver=driver, driver_profile=profile, next_route=to_pickup)
        await _emit(
            ride.rider_id, "ride_accepted", "Driver on the way",
            f"{driver.name} accepted your request and is heading to you.", payload,
        )
        await _fanout_to_contacts(
            db, ride, "ride_accepted", "A driver is on the way",
            f"{driver.name} is heading to {rider.name if rider else 'her'}.", payload,
        )
        for o in offers:
            if o.driver_id != driver_id:
                asyncio.create_task(_emit(
                    o.driver_id, "ride_taken", "Request taken",
                    "Another driver accepted that request.",
                    {"ride_id": str(ride.id), "id": ride.id, "status": ride.status.value, "reason": "taken"},
                ))
        return payload

    @staticmethod
    async def decline_ride(db: AsyncSession, ride_id: int, driver_id: str) -> None:
        ride = (await db.execute(select(Ride).where(Ride.id == ride_id).with_for_update())).scalar_one_or_none()
        offer = (await db.execute(
            select(RideOffer).where(RideOffer.ride_id == ride_id, RideOffer.driver_id == driver_id,
                                    RideOffer.status == RideOfferStatusEnum.OFFERED)
        )).scalars().first()
        if not ride or not offer:
            await db.rollback()
            return
        offer.status = RideOfferStatusEnum.DECLINED
        offer.responded_at = datetime.now(timezone.utc)
        db.add(RideEvent(ride_id=ride.id, event_type="RideDeclined", payload={"driver_id": driver_id}))
        # Everyone offered said no: look wider straight away rather than waiting out the stage.
        if ride.status == RideStatusEnum.SEARCHING and await RideService._pending_offers(db, ride_id) == 0:
            await RideService.advance_search(db, ride, reason="all_declined")
        await db.commit()

    # ---- trip lifecycle --------------------------------------------
    @staticmethod
    async def _transition(db: AsyncSession, ride_id: int, driver_id: str,
                          new: RideStatusEnum, ts_field: str, event: str) -> Ride:
        res = await db.execute(select(Ride).where(Ride.id == ride_id).with_for_update())
        ride = res.scalar_one_or_none()
        if not ride:
            raise HTTPException(status_code=404, detail="Ride not found")
        if ride.driver_id != driver_id:
            raise HTTPException(status_code=403, detail="Not your ride")
        RideService._bump(ride, new)
        setattr(ride, ts_field, datetime.now(timezone.utc))
        db.add(RideEvent(ride_id=ride.id, event_type=event))
        await db.commit()
        await db.refresh(ride)
        logger.info("ride=%s -> %s", ride.id, new.value)
        return ride

    @staticmethod
    async def driver_arrived(db: AsyncSession, ride_id: int, driver_id: str) -> dict:
        ride = await RideService._transition(
            db, ride_id, driver_id, RideStatusEnum.DRIVER_ARRIVED, "arrived_at", "DriverArrived",
        )
        rider = await _load_user(db, ride.rider_id)
        driver = await _load_user(db, driver_id)
        payload = _ride_payload(ride, rider=rider, driver=driver)
        await _emit(ride.rider_id, "ride_driver_arrived", "Your driver has arrived",
                    "Your driver is waiting outside.", payload)
        await _fanout_to_contacts(
            db, ride, "ride_driver_arrived", "Driver has arrived",
            f"{driver.name if driver else 'The driver'} is waiting for {rider.name if rider else 'her'}.", payload,
        )
        return payload

    @staticmethod
    async def start_trip(db: AsyncSession, ride_id: int, driver_id: str) -> dict:
        ride = await RideService._transition(
            db, ride_id, driver_id, RideStatusEnum.IN_PROGRESS, "started_at", "TripStarted",
        )
        rider = await _load_user(db, ride.rider_id)
        driver = await _load_user(db, driver_id)
        to_dest = await maps_service.get_directions(
            ride.pickup_lat, ride.pickup_lng, ride.dropoff_lat, ride.dropoff_lng
        )
        payload = _ride_payload(ride, rider=rider, driver=driver, next_route=to_dest)
        await _emit(ride.rider_id, "ride_started", "On the way to hospital",
                    f"Heading to {ride.dropoff_name or 'the hospital'}.", payload)
        await _fanout_to_contacts(
            db, ride, "ride_started", "On the way to the hospital",
            f"{rider.name if rider else 'She'} is heading to {ride.dropoff_name or 'the hospital'}.", payload,
        )
        return payload

    @staticmethod
    async def complete_trip(db: AsyncSession, ride_id: int, driver_id: str) -> dict:
        res = await db.execute(select(Ride).where(Ride.id == ride_id).with_for_update())
        ride = res.scalar_one_or_none()
        if not ride:
            raise HTTPException(status_code=404, detail="Ride not found")
        if ride.driver_id != driver_id:
            raise HTTPException(status_code=403, detail="Not your ride")
        if ride.status == RideStatusEnum.COMPLETED:
            return _ride_payload(ride)  # a retried "complete" is fine
        RideService._bump(ride, RideStatusEnum.COMPLETED)
        ride.completed_at = datetime.now(timezone.utc)
        ride.fare_final = ride.fare_estimate
        db.add(RideEvent(ride_id=ride.id, event_type="TripCompleted", payload={"fare": ride.fare_final}))

        driver = await _load_user(db, driver_id)
        profile = driver.driver_profile if driver else None
        if profile:
            profile.active_ride_id = None
            profile.is_available = True
            profile.total_trips = (profile.total_trips or 0) + 1
            profile.total_earnings = (profile.total_earnings or 0) + (ride.fare_final or 0)
        await db.commit()
        await db.refresh(ride)

        rider = await _load_user(db, ride.rider_id)
        payload = _ride_payload(ride, rider=rider, driver=driver, driver_profile=profile)
        await _emit(ride.rider_id, "ride_completed", "You've arrived",
                    f"Trip complete. Fare: ₦{ride.fare_final:,}", payload)
        await _fanout_to_contacts(
            db, ride, "ride_completed", "Trip completed",
            f"{rider.name if rider else 'She'} has arrived safely.", payload, log=True,
        )
        return payload

    @staticmethod
    async def cancel_ride(db: AsyncSession, ride_id: int, user_id: str, reason: Optional[str]) -> dict:
        res = await db.execute(select(Ride).where(Ride.id == ride_id).with_for_update())
        ride = res.scalar_one_or_none()
        if not ride:
            raise HTTPException(status_code=404, detail="Ride not found")
        if user_id not in (ride.rider_id, ride.driver_id):
            raise HTTPException(status_code=403, detail="Not your ride")
        if ride.status in TERMINAL_STATUSES:
            return _ride_payload(ride)
        if ride.status == RideStatusEnum.IN_PROGRESS:
            raise HTTPException(status_code=409, detail="A trip in progress can't be cancelled")

        if user_id == ride.driver_id:
            return await RideService._driver_withdraws(db, ride, reason)

        RideService._bump(ride, RideStatusEnum.CANCELLED)
        ride.cancelled_at = datetime.now(timezone.utc)
        ride.cancelled_by = user_id
        ride.cancel_reason = reason
        db.add(RideEvent(ride_id=ride.id, event_type="RideCancelled",
                         payload={"by": user_id, "reason": reason}))

        # free the driver
        if ride.driver_id:
            drv = await _load_user(db, ride.driver_id)
            if drv and drv.driver_profile and drv.driver_profile.active_ride_id == ride.id:
                drv.driver_profile.active_ride_id = None
                drv.driver_profile.is_available = True
        # Drivers still looking at the request: take it off their screens.
        await RideService._withdraw_offers(db, ride, "ride_cancelled")
        await db.commit()
        await db.refresh(ride)

        other = ride.driver_id if user_id == ride.rider_id else ride.rider_id
        payload = _ride_payload(ride)
        if other:
            await _emit(other, "ride_cancelled", "Ride cancelled",
                        "The ride was cancelled." + (f" ({reason})" if reason else ""), payload)
        await _fanout_to_contacts(
            db, ride, "ride_cancelled", "Ride cancelled",
            "The emergency ride was cancelled.", payload, log=True,
        )
        return payload

    @staticmethod
    async def _driver_withdraws(db: AsyncSession, ride: Ride, reason: Optional[str]) -> dict:
        """The assigned driver can't make it. She is in an emergency, so instead of cancelling her
        ride it goes back to searching (without that driver) and she is told what is happening."""
        driver_id = ride.driver_id
        drv = await _load_user(db, driver_id)
        if drv and drv.driver_profile and drv.driver_profile.active_ride_id == ride.id:
            drv.driver_profile.active_ride_id = None
            drv.driver_profile.is_available = True
        for o in (await db.execute(select(RideOffer).where(
            RideOffer.ride_id == ride.id, RideOffer.driver_id == driver_id,
        ))).scalars().all():
            o.status = RideOfferStatusEnum.DECLINED
        RideService._bump(ride, RideStatusEnum.SEARCHING)
        ride.driver_id = None
        ride.assigned_at = None
        ride.arrived_at = None
        # A fresh search, from the first stage, without the driver who backed out (their offer stays DECLINED).
        now = datetime.now(timezone.utc)
        ride.dispatch_stage = 0
        ride.search_started_at = now
        ride.stage_started_at = now
        db.add(RideEvent(ride_id=ride.id, event_type="DriverWithdrew", payload={"driver_id": driver_id, "reason": reason}))
        await db.commit()
        await db.refresh(ride)

        payload = _ride_payload(ride)
        await _emit(ride.rider_id, "ride_driver_cancelled", "Finding you another driver",
                    "Your driver couldn't make it. We're finding you another one now.", payload)
        await _fanout_to_contacts(db, ride, "ride_driver_cancelled", "Finding another driver",
                                  "Her driver couldn't make it; LONI is finding another one.", payload)
        ride = (await db.execute(select(Ride).where(Ride.id == ride.id).with_for_update())).scalar_one()
        await RideService.advance_search(db, ride, reason="requested")
        await db.commit()
        if ride.status == RideStatusEnum.SEARCHING:
            asyncio.create_task(RideService._offer_timeout_watchdog(ride.id))
        await db.refresh(ride)
        return _ride_payload(ride)

    # ---- driver location heartbeat --------------------------------
    @staticmethod
    async def update_driver_location(db: AsyncSession, driver: User, lat: float, lng: float,
                                     heading: Optional[float], accuracy: Optional[float] = None) -> dict:
        """Driver GPS heartbeat. Freshness is judged on the SERVER clock (a client timestamp is never
        trusted for eligibility). The fix is always streamed to her during a ride; it only becomes the
        driver's dispatch location when it is plausible: valid, accurate enough, and not a jump faster
        than a car can travel since the last stored fix (GPS glitch or spoofing)."""
        profile = (await db.execute(select(DriverProfile).where(DriverProfile.user_id == driver.id))).scalar_one_or_none()
        if not profile:
            raise HTTPException(status_code=403, detail="Not a driver")
        if not regions.valid_coordinate(lat, lng):
            raise HTTPException(status_code=422, detail="Invalid coordinates")
        now = datetime.now(timezone.utc)
        last = _aware(profile.location_updated_at)
        moved = (haversine_meters(profile.current_lat, profile.current_lng, lat, lng)
                 if profile.current_lat is not None else None)

        usable = accuracy is None or accuracy <= settings.RIDE_LOCATION_MAX_ACCURACY_M
        jump = False
        if usable and moved is not None and last is not None:
            elapsed = max((now - last).total_seconds(), 1.0)
            # Only small elapsed times say much: after a long gap any distance is believable.
            if moved > 1000 and moved / elapsed > settings.RIDE_LOCATION_MAX_SPEED_MPS:
                jump = True
                logger.warning("driver=%s location jump %.0f m in %.0f s ignored for dispatch", driver.id, moved, elapsed)

        # Every ping is streamed live below; the DB copy (used for dispatch and page loads) is only
        # rewritten every DRIVER_LOCATION_PERSIST_SECONDS or after a real move.
        persisted = False
        if usable and not jump and (
                last is None or moved is None
                or (now - last).total_seconds() >= settings.DRIVER_LOCATION_PERSIST_SECONDS
                or moved >= settings.DRIVER_LOCATION_PERSIST_METERS):
            region = await regions.resolve(db, lat, lng)
            profile.current_lat = lat
            profile.current_lng = lng
            profile.heading = heading
            profile.location_accuracy_m = accuracy
            profile.location_updated_at = now
            if (profile.region_id or None) != (region.id if region else None):
                logger.info("driver=%s region %s -> %s", driver.id, profile.region_id or "-", region.id if region else "-")
            profile.region_id = region.id if region else None
            await db.commit()
            persisted = True

        result = {"persisted": persisted, "used_for_dispatch": usable and not jump,
                  "region_id": profile.region_id}
        if not profile.active_ride_id:
            return result
        ride = (await db.execute(select(Ride).where(Ride.id == profile.active_ride_id))).scalar_one_or_none()
        if ride and ride.status in ACTIVE_STATUSES and not jump:
            location_data = {
                "ride_id": str(ride.id),
                "id": ride.id,
                "status": ride.status.value,
                "version": ride.version,
                "lat": lat, "lng": lng, "heading": heading, "accuracy": accuracy,
                "ts": now.isoformat(),
                **ride_progress(ride, lat, lng),
            }
            # WS only - high frequency, no FCM.
            try:
                await ws_manager.send_to_user(ride.rider_id, "ride_driver_location", location_data)
            except Exception as e:
                logger.warning("driver location WS emit failed: %s", e)
            await _fanout_to_contacts(db, ride, "ride_driver_location", "", "", location_data,
                                      ws_only=True, needs_location=True)
        return result

    # ---- the mother tells her support circle -----------------------
    @staticmethod
    async def notify_contacts(db: AsyncSession, ride_id: int, rider_id: str, kind: str) -> int:
        """'share' = share the live trip with her connected partners (turns contact updates on for the
        rest of the ride); 'arrived' = tell them she arrived safely. Returns how many were told."""
        res = await db.execute(select(Ride).where(Ride.id == ride_id).with_for_update())
        ride = res.scalar_one_or_none()
        if not ride or ride.rider_id != rider_id:
            raise HTTPException(status_code=404, detail="Ride not found")
        rider = await _load_user(db, rider_id)
        name = rider.name if rider else "She"
        if kind == "share":
            if ride.status in TERMINAL_STATUSES:
                raise HTTPException(status_code=409, detail="This ride has ended")
            ride.notify_contacts = True
            db.add(RideEvent(ride_id=ride.id, event_type="TripShared"))
            await db.commit()
            event, title, body = "ride_contact_alert", "Live trip shared", f"{name} shared her emergency ride with you."
        elif kind == "arrived":
            if ride.status != RideStatusEnum.COMPLETED:
                raise HTTPException(status_code=409, detail="The trip has not ended yet")
            event, title, body = "ride_arrived_safely", "Arrived safely", f"{name} has arrived safely at {ride.dropoff_name or 'the hospital'}."
        else:
            raise HTTPException(status_code=400, detail="Unknown notification")
        conds = [EmergencyContact.user_id == rider_id, EmergencyContact.status == EmergencyContactStatus.connected,
                 EmergencyContact.emergency.is_(True)]
        count = len((await db.execute(select(EmergencyContact.id).where(*conds))).scalars().all())
        data = {**_ride_payload(ride), "rider_name": name}
        await _fanout_to_contacts(db, ride, event, title, body, data, log=True, force=True)
        return count

    # ---- rating / history / stats --------------------------------
    @staticmethod
    async def rate_ride(db: AsyncSession, ride_id: int, user_id: str,
                        rating: int, feedback: Optional[str]) -> None:
        res = await db.execute(select(Ride).where(Ride.id == ride_id).with_for_update())
        ride = res.scalar_one_or_none()
        if not ride:
            raise HTTPException(status_code=404, detail="Ride not found")
        if user_id not in (ride.rider_id, ride.driver_id):
            raise HTTPException(status_code=403, detail="Not your ride")

        if user_id == ride.rider_id:
            ride.rider_rating = rating
            ride.rider_feedback = feedback
            if ride.driver_id:
                drv = await _load_user(db, ride.driver_id)
                p = drv.driver_profile if drv else None
                if p:
                    total = (p.rating_avg or 0) * (p.rating_count or 0) + rating
                    p.rating_count = (p.rating_count or 0) + 1
                    p.rating_avg = round(total / p.rating_count, 2)
        else:
            ride.driver_rating = rating
        await db.commit()

    @staticmethod
    async def get_ride(db: AsyncSession, ride_id: int, user_id: str) -> Ride:
        res = await db.execute(
            select(Ride)
            .options(
                selectinload(Ride.rider).selectinload(User.driver_profile),
                selectinload(Ride.rider).selectinload(User.nurse_profile),
                selectinload(Ride.driver).selectinload(User.driver_profile),
                selectinload(Ride.driver).selectinload(User.nurse_profile),
            )
            .where(Ride.id == ride_id)
        )
        ride = res.scalar_one_or_none()
        if not ride:
            raise HTTPException(status_code=404, detail="Ride not found")
        if user_id not in (ride.rider_id, ride.driver_id):
            if not (ride.notify_contacts and await RideService._is_connected_partner(db, ride.rider_id, user_id)):
                raise HTTPException(status_code=403, detail="Not your ride")
        return ride

    @staticmethod
    async def _is_connected_partner(db: AsyncSession, rider_id: str, viewer_id: str) -> bool:
        """True when `viewer_id` is an emergency contact of `rider_id` with
        emergency alerts enabled - lets a connected partner track a ride the
        mother chose to notify contacts about (see `_alert_contacts`)."""
        res = await db.execute(
            select(EmergencyContact.id).where(
                EmergencyContact.user_id == rider_id,
                EmergencyContact.contact_user_id == viewer_id,
                EmergencyContact.status == EmergencyContactStatus.connected,
                EmergencyContact.emergency.is_(True),
            )
        )
        return res.scalar_one_or_none() is not None

    @staticmethod
    async def partner_sees_location(db: AsyncSession, rider_id: str, viewer_id: str) -> bool:
        res = await db.execute(
            select(EmergencyContact.location).where(
                EmergencyContact.user_id == rider_id, EmergencyContact.contact_user_id == viewer_id,
            )
        )
        return bool(res.scalar_one_or_none())

    @staticmethod
    async def active_ride(db: AsyncSession, user_id: str) -> Optional[Ride]:
        res = await db.execute(
            select(Ride)
            .options(
                selectinload(Ride.rider).selectinload(User.driver_profile),
                selectinload(Ride.rider).selectinload(User.nurse_profile),
                selectinload(Ride.driver).selectinload(User.driver_profile),
                selectinload(Ride.driver).selectinload(User.nurse_profile),
            )
            .where(
                or_(Ride.rider_id == user_id, Ride.driver_id == user_id),
                Ride.status.notin_(list(TERMINAL_STATUSES)),
            )
            .order_by(desc(Ride.created_at))
        )
        return res.scalars().first()

    @staticmethod
    async def get_history(db: AsyncSession, user_id: str, limit: int, offset: int) -> list[dict]:
        res = await db.execute(
            select(Ride)
            .options(
                selectinload(Ride.rider),
                selectinload(Ride.driver),
            )
            .where(or_(Ride.rider_id == user_id, Ride.driver_id == user_id))
            .order_by(desc(Ride.created_at))
            .limit(limit).offset(offset)
        )
        out = []
        for ride in res.scalars().all():
            counterpart = ride.driver if user_id == ride.rider_id else ride.rider
            out.append({
                "id": ride.id,
                "status": ride.status.value,
                "pickup_address": ride.pickup_address,
                "dropoff_name": ride.dropoff_name,
                "dropoff_address": ride.dropoff_address,
                "fare_final": ride.fare_final,
                "fare_estimate": ride.fare_estimate,
                "distance_meters": ride.distance_meters,
                "created_at": ride.created_at.isoformat() if ride.created_at else None,
                "completed_at": ride.completed_at.isoformat() if ride.completed_at else None,
                "counterpart_name": counterpart.name if counterpart else None,
                "counterpart_photo": counterpart.profile_picture if counterpart else None,
            })
        return out

    @staticmethod
    async def driver_stats(db: AsyncSession, driver: User) -> dict:
        p = driver.driver_profile
        start_of_day = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
        today = await db.execute(
            select(func.count(Ride.id), func.coalesce(func.sum(Ride.fare_final), 0))
            .where(
                Ride.driver_id == driver.id,
                Ride.status == RideStatusEnum.COMPLETED,
                Ride.completed_at >= start_of_day,
            )
        )
        trips_today, earnings_today = today.one()
        return {
            "rating_avg": round(float(p.rating_avg or 0), 1) if p else 0,
            "rating_count": (p.rating_count or 0) if p else 0,
            "total_earnings": (p.total_earnings or 0) if p else 0,
            "total_trips": (p.total_trips or 0) if p else 0,
            "trips_today": int(trips_today or 0),
            "earnings_today": int(earnings_today or 0),
            "is_online": bool(driver.is_online),
            "is_available": bool(p.is_available) if p else False,
        }

    @staticmethod
    async def set_availability(db: AsyncSession, driver: User, is_available: bool) -> None:
        if not driver.driver_profile:
            raise HTTPException(status_code=403, detail="Not a driver")
        if is_available and driver.driver_profile.active_ride_id:
            raise HTTPException(status_code=409, detail="You're on a trip")
        driver.driver_profile.is_available = is_available
        await db.commit()
