"""
Emergency ride dispatch models.

Mirrors the `calls` module (see app/modules/calls/models.py): a `Ride` is the
long-lived record with a status state machine, `RideEvent` is an append-only
audit log, and `RideOffer` is the per-driver dispatch fan-out (one row per
driver the ride was offered to) that also backs the driver dashboard's
"Available Emergency Requests" list and makes accept first-come-first-served.

State machine: ALLOWED_TRANSITIONS below is the single source of truth, enforced by
`assert_transition()` on every status change (see app/modules/rides/README.md for the diagram).

`ServiceRegion` is a geographic dispatch area (Abuja FCT, Lagos State, ...): a GeoJSON boundary plus
its own dispatch settings. A ride is pinned to the region its pickup is in; only drivers whose
server-verified GPS fix is in (or within the boundary buffer of) that region are ever offered it.
"""
import enum
from sqlalchemy import (
    Index,
    Column, String, Integer, Float, Boolean, DateTime, Enum, ForeignKey, JSON, Text, UniqueConstraint,
)
from sqlalchemy.orm import relationship as sa_relationship
from sqlalchemy.sql import func
from app.core.database import Base


class RideStatusEnum(str, enum.Enum):
    SEARCHING = 'SEARCHING'
    DRIVER_ASSIGNED = 'DRIVER_ASSIGNED'
    DRIVER_EN_ROUTE = 'DRIVER_EN_ROUTE'
    DRIVER_ARRIVED = 'DRIVER_ARRIVED'
    IN_PROGRESS = 'IN_PROGRESS'
    COMPLETED = 'COMPLETED'
    CANCELLED = 'CANCELLED'
    NO_DRIVERS = 'NO_DRIVERS'
    FAILED = 'FAILED'


class RideOfferStatusEnum(str, enum.Enum):
    OFFERED = 'OFFERED'
    ACCEPTED = 'ACCEPTED'
    DECLINED = 'DECLINED'
    EXPIRED = 'EXPIRED'


# Non-terminal statuses during which the driver's live location is streamed
# to the waiting mother.
ACTIVE_STATUSES = (
    RideStatusEnum.DRIVER_ASSIGNED,
    RideStatusEnum.DRIVER_EN_ROUTE,
    RideStatusEnum.DRIVER_ARRIVED,
    RideStatusEnum.IN_PROGRESS,
)

TERMINAL_STATUSES = (
    RideStatusEnum.COMPLETED,
    RideStatusEnum.CANCELLED,
    RideStatusEnum.NO_DRIVERS,
    RideStatusEnum.FAILED,
)

_S = RideStatusEnum
# Every permitted status change. Anything not listed is refused by the backend, whatever the client sends.
ALLOWED_TRANSITIONS: dict = {
    _S.SEARCHING: {_S.DRIVER_ASSIGNED, _S.CANCELLED, _S.NO_DRIVERS, _S.FAILED},
    # A driver who backs out hands her back to SEARCHING (she is in an emergency: never just cancelled).
    _S.DRIVER_ASSIGNED: {_S.DRIVER_EN_ROUTE, _S.DRIVER_ARRIVED, _S.IN_PROGRESS, _S.CANCELLED, _S.SEARCHING, _S.FAILED},
    _S.DRIVER_EN_ROUTE: {_S.DRIVER_ARRIVED, _S.IN_PROGRESS, _S.CANCELLED, _S.SEARCHING, _S.FAILED},
    _S.DRIVER_ARRIVED: {_S.IN_PROGRESS, _S.CANCELLED, _S.SEARCHING, _S.FAILED},
    _S.IN_PROGRESS: {_S.COMPLETED, _S.FAILED},
    _S.COMPLETED: set(),
    _S.CANCELLED: set(),
    _S.NO_DRIVERS: set(),
    _S.FAILED: set(),
}


class InvalidTransition(Exception):
    def __init__(self, old: RideStatusEnum, new: RideStatusEnum):
        super().__init__(f"{old.value} -> {new.value}")
        self.old, self.new = old, new


def assert_transition(old: RideStatusEnum, new: RideStatusEnum) -> None:
    if new not in ALLOWED_TRANSITIONS.get(old, set()):
        raise InvalidTransition(old, new)


class ServiceRegion(Base):
    """A city/state LONI dispatches rides in. Boundaries are GeoJSON (lng, lat order); bbox_* are derived
    from the boundary on save and used as an index-friendly prefilter before the exact polygon test."""
    __tablename__ = 'service_regions'

    id = Column(String(40), primary_key=True)          # stable slug, e.g. "ng-fct", "ng-lagos"
    name = Column(String(120), nullable=False)
    country = Column(String(2), nullable=False, default='NG', server_default='NG')
    state = Column(String(120), nullable=True)
    localities = Column(JSON, nullable=True)            # ["Garki", "Wuse", ...] - display/search only
    boundary = Column(JSON, nullable=False)             # GeoJSON Polygon or MultiPolygon geometry
    bbox_min_lat = Column(Float, nullable=False)
    bbox_max_lat = Column(Float, nullable=False)
    bbox_min_lng = Column(Float, nullable=False)
    bbox_max_lng = Column(Float, nullable=False)
    is_active = Column(Boolean, nullable=False, default=True, server_default='true')
    # Higher wins where two active regions overlap (e.g. a city carved out of its state).
    priority = Column(Integer, nullable=False, default=0, server_default='0')
    # Regions whose drivers may also serve pickups here (metro spill-over across a state line, e.g.
    # Ota in Ogun for Lagos). Still capped by the search radius. null = none.
    adjacent_region_ids = Column(JSON, nullable=True)
    ride_categories = Column(JSON, nullable=True)       # e.g. ["emergency"]; null = all
    radius_stages_km = Column(JSON, nullable=True)      # null = settings.RIDE_RADIUS_STAGES_KM
    max_radius_km = Column(Float, nullable=True)        # hard cap; null = last stage
    stage_seconds = Column(Integer, nullable=True)      # null = settings.RIDE_STAGE_SECONDS
    offer_ttl_seconds = Column(Integer, nullable=True)  # null = settings.RIDE_OFFER_TTL_SECONDS
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class Ride(Base):
    __tablename__ = 'rides'
    __table_args__ = (
        Index('ix_rides_status_requested', 'status', 'requested_at'),
        Index('ix_rides_region_status', 'region_id', 'status'),
        # A retried "request ride" (double tap, flaky network) with the same key returns the same ride.
        UniqueConstraint('rider_id', 'idempotency_key', name='uq_rides_rider_idempotency'),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    rider_id = Column(String(12), ForeignKey('users.id'), index=True, nullable=False)
    driver_id = Column(String(12), ForeignKey('users.id'), index=True, nullable=True)
    status = Column(
        Enum(RideStatusEnum, native_enum=False, length=40),
        default=RideStatusEnum.SEARCHING, nullable=False,
    )

    # Pickup (mother's location at request time)
    pickup_lat = Column(Float, nullable=False)
    pickup_lng = Column(Float, nullable=False)
    pickup_address = Column(String(500), nullable=True)

    # Dropoff (destination hospital)
    dropoff_lat = Column(Float, nullable=False)
    dropoff_lng = Column(Float, nullable=False)
    dropoff_address = Column(String(500), nullable=True)
    dropoff_name = Column(String(255), nullable=True)
    dropoff_place_id = Column(String(255), nullable=True)

    # Route from pickup -> dropoff, computed at request time (Google Directions
    # or haversine fallback). `route_polyline` is Google's encoded polyline.
    distance_meters = Column(Integer, nullable=True)
    duration_seconds = Column(Integer, nullable=True)
    route_polyline = Column(Text, nullable=True)

    fare_estimate = Column(Integer, nullable=True)   # whole Naira
    fare_final = Column(Integer, nullable=True)

    notify_contacts = Column(Boolean, default=False, nullable=False, server_default='false')

    # Dispatch: the region the pickup is in (null = outside every region, radius-only matching), the
    # current radius stage, and when this search (re)started. `version` goes up on every status change
    # and ships in every event, so clients can drop an older event that arrives after a newer one.
    region_id = Column(String(40), ForeignKey('service_regions.id'), nullable=True)
    dispatch_stage = Column(Integer, nullable=False, default=0, server_default='0')
    search_started_at = Column(DateTime(timezone=True), nullable=True)
    stage_started_at = Column(DateTime(timezone=True), nullable=True)
    version = Column(Integer, nullable=False, default=1, server_default='1')
    idempotency_key = Column(String(64), nullable=True)

    requested_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    assigned_at = Column(DateTime(timezone=True), nullable=True)
    arrived_at = Column(DateTime(timezone=True), nullable=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    cancelled_at = Column(DateTime(timezone=True), nullable=True)
    cancelled_by = Column(String(12), nullable=True)
    cancel_reason = Column(String(255), nullable=True)

    rider_rating = Column(Integer, nullable=True)     # mother rates the driver
    rider_feedback = Column(String(1000), nullable=True)
    driver_rating = Column(Integer, nullable=True)    # driver rates the mother

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    rider = sa_relationship("User", foreign_keys=[rider_id])
    driver = sa_relationship("User", foreign_keys=[driver_id])
    events = sa_relationship("RideEvent", back_populates="ride", cascade="all, delete-orphan")
    offers = sa_relationship("RideOffer", back_populates="ride", cascade="all, delete-orphan")


class RideEvent(Base):
    __tablename__ = 'ride_events'

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    ride_id = Column(Integer, ForeignKey('rides.id'), index=True, nullable=False)
    event_type = Column(String(50), nullable=False)
    payload = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    ride = sa_relationship("Ride", back_populates="events")


class RideOffer(Base):
    __tablename__ = 'ride_offers'
    __table_args__ = (
        Index('ix_ride_offers_ride_status', 'ride_id', 'status'),
        Index('ix_ride_offers_driver_status', 'driver_id', 'status'),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    ride_id = Column(Integer, ForeignKey('rides.id'), index=True, nullable=False)
    driver_id = Column(String(12), ForeignKey('users.id'), index=True, nullable=False)
    status = Column(
        Enum(RideOfferStatusEnum, native_enum=False, length=20),
        default=RideOfferStatusEnum.OFFERED, nullable=False,
    )
    # Straight-line distance (metres) from the driver to the pickup at offer
    # time - shown on the dashboard card and used to order the list.
    distance_meters = Column(Integer, nullable=True)
    stage = Column(Integer, nullable=False, default=0, server_default='0')
    offered_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    # After this the offer can't be accepted (checked on accept, not just hidden in the app).
    expires_at = Column(DateTime(timezone=True), nullable=True)
    responded_at = Column(DateTime(timezone=True), nullable=True)

    ride = sa_relationship("Ride", back_populates="offers")
    driver = sa_relationship("User", foreign_keys=[driver_id])
