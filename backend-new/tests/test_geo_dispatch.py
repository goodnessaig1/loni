"""
Geographic dispatch: a ride is only ever visible to / actionable by eligible drivers in its region.

Unit + integration tests against the real FastAPI app and an in-memory SQLite database (no PostGIS,
no real network, no real GPS). Push/WS delivery is captured, not sent.
"""
import asyncio
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.core.config import settings
from app.modules.rides.models import (
    ALLOWED_TRANSITIONS, InvalidTransition, Ride, RideOffer, RideStatusEnum,
    ServiceRegion, assert_transition,
)
from app.modules.rides.seed_regions import SEED
from app.modules.rides.services import regions, ride_service
from app.modules.rides.services.ride_service import RideService
from app.modules.users.models import AccountStatusEnum, DriverProfile, User, UserTypeEnum

pytestmark = pytest.mark.anyio

ABUJA = (9.0765, 7.3986)        # Central Business District
LAGOS = (6.5244, 3.3792)        # Yaba / Ebute Metta
HOSPITAL_LAGOS = {"lat": 6.455, "lng": 3.384}
HOSPITAL_ABUJA = {"lat": 9.05, "lng": 7.49}


@pytest.fixture(autouse=True)
def heard(monkeypatch, session_factory):
    out = []

    async def _emit(user_id, event_type, title, body, data):
        out.append((user_id, event_type, data))

    async def _ws(user_id, event_type, data):
        out.append((user_id, event_type, data))
        return True

    async def _noop(*a, **k):
        return None

    monkeypatch.setattr(ride_service, "_emit", _emit)
    monkeypatch.setattr(ride_service.ws_manager, "send_to_user", _ws)
    monkeypatch.setattr(ride_service, "AsyncSessionLocal", session_factory)
    monkeypatch.setattr(RideService, "_offer_timeout_watchdog", staticmethod(_noop))
    monkeypatch.setattr(RideService, "_alert_contacts", staticmethod(_noop))
    return out


def told(heard, event):
    return {u for u, e, _ in heard if e == event}


@pytest.fixture
async def seeded(session_factory):
    async with session_factory() as s:
        for rid, (name, state, boundary) in SEED.items():
            mn_lat, mx_lat, mn_lng, mx_lng = regions.bbox_of(boundary)
            s.add(ServiceRegion(id=rid, name=name, state=state, boundary=boundary, bbox_min_lat=mn_lat,
                                bbox_max_lat=mx_lat, bbox_min_lng=mn_lng, bbox_max_lng=mx_lng, is_active=True))
        await s.commit()
    regions.invalidate()


@pytest.fixture
def driver(make_user, session_factory):
    async def _make(name, at, *, online=True, available=True, age_s=5, accuracy=10.0, busy=None, allowed=None):
        u = await make_user(name)
        async with session_factory() as s:
            row = await s.get(User, u.id)
            row.user_type = UserTypeEnum.driver
            row.account_status = AccountStatusEnum.active
            row.is_online = online
            region = await regions.resolve(s, at[0], at[1]) if at else None
            s.add(DriverProfile(
                user_id=u.id, is_available=available,
                current_lat=at[0] if at else None, current_lng=at[1] if at else None,
                location_accuracy_m=accuracy, active_ride_id=busy, allowed_region_ids=allowed,
                location_updated_at=datetime.now(timezone.utc) - timedelta(seconds=age_s),
                region_id=region.id if region else None,
            ))
            await s.commit()
        return u
    return _make


@pytest.fixture
def mum(make_user):
    async def _make(name="Amara"):
        return await make_user(name)
    return _make


async def request(as_user, who, at, dropoff, **headers):
    body = {"pickup": {"lat": at[0], "lng": at[1]}, "dropoff": dropoff, "dropoff_name": "Hospital"}
    return await (await as_user(who)).post("/api/v1/rides/request", json=body, headers=headers)


async def ride_row(session_factory, ride_id) -> Ride:
    async with session_factory() as s:
        return await s.get(Ride, ride_id)


# --------------------------------------------------------------------------
# geometry (unit)
# --------------------------------------------------------------------------
async def test_point_in_region_boundaries():
    _, _, fct = SEED["ng-fct"]
    _, _, lagos = SEED["ng-lagos"]
    assert regions.contains(fct, *ABUJA) and not regions.contains(fct, *LAGOS)
    assert regions.contains(lagos, *LAGOS) and not regions.contains(lagos, *ABUJA)
    assert regions.contains(lagos, 6.43, 3.42)          # Victoria Island
    assert not regions.contains(lagos, 6.6894, 3.2306)  # Ota, Ogun State
    assert regions.distance_to_boundary_m(lagos, *LAGOS) == 0
    assert 700 < regions.distance_to_boundary_m(lagos, 6.692, 3.30) < 1500   # just north of the Lagos-Ogun line
    assert regions.distance_to_boundary_m(lagos, 6.712, 3.30) > 2500


async def test_holes_and_multipolygons():
    square = [[0.5, 0.5], [1.5, 0.5], [1.5, 1.5], [0.5, 1.5], [0.5, 0.5]]
    hole = [[0.9, 0.9], [1.1, 0.9], [1.1, 1.1], [0.9, 1.1], [0.9, 0.9]]
    poly = {"type": "Polygon", "coordinates": [square, hole]}
    assert regions.contains(poly, 0.6, 0.6) and not regions.contains(poly, 1.0, 1.0)
    other = [[10, 10], [11, 10], [11, 11], [10, 11], [10, 10]]
    multi = {"type": "MultiPolygon", "coordinates": [[square], [other]]}
    assert regions.contains(multi, 10.5, 10.5) and regions.contains(multi, 0.6, 0.6)


@pytest.mark.parametrize("bad", [{"type": "Point", "coordinates": [3, 6]}, {"type": "Polygon", "coordinates": [[[0, 0], [1, 1]]]},
                                 {"type": "Polygon", "coordinates": [[[0, 0], [500, 0], [1, 1], [0, 0]]]}, "nope"])
async def test_bad_boundaries_are_rejected(bad):
    with pytest.raises(regions.BoundaryError):
        regions.polygons_of(bad)


@pytest.mark.parametrize("lat,lng,ok", [(6.5, 3.4, True), (0, 0, False), (91, 3, False), (6, 181, False),
                                        (float("nan"), 3, False), (None, 3, False)])
async def test_coordinate_validation(lat, lng, ok):
    assert regions.valid_coordinate(lat, lng) is ok


# --------------------------------------------------------------------------
# A. regional isolation (integration)
# --------------------------------------------------------------------------
async def test_abuja_request_never_reaches_lagos_driver_even_with_a_huge_radius(seeded, as_user, mum, driver, heard, monkeypatch, session_factory):
    # Radius alone would cover Lagos from Abuja (1000 km): the region boundary is what keeps it out.
    monkeypatch.setattr(settings, "RIDE_RADIUS_STAGES_KM", [1000.0])
    near, lagos_d = await driver("Abuja driver", (9.07, 7.40)), await driver("Lagos driver", LAGOS)
    r = await request(as_user, await mum(), ABUJA, HOSPITAL_ABUJA)
    assert r.status_code == 200, r.text
    assert r.json()["region_id"] == "ng-fct"
    assert told(heard, "ride_request") == {near.id}
    async with session_factory() as s:
        offered = set((await s.execute(select(RideOffer.driver_id))).scalars().all())
    assert lagos_d.id not in offered


async def test_lagos_request_never_reaches_abuja_driver(seeded, as_user, mum, driver, heard, monkeypatch):
    monkeypatch.setattr(settings, "RIDE_RADIUS_STAGES_KM", [1000.0])
    abuja_d, lagos_d = await driver("Abuja driver", ABUJA), await driver("Lagos driver", (6.53, 3.38))
    r = await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)
    assert r.status_code == 200 and r.json()["region_id"] == "ng-lagos"
    assert told(heard, "ride_request") == {lagos_d.id}
    assert abuja_d.id not in told(heard, "ride_request")


async def test_driver_of_another_region_cannot_list_view_or_accept(seeded, as_user, mum, driver, session_factory):
    lagos_d = await driver("Lagos driver", (6.53, 3.38))
    abuja_d = await driver("Abuja driver", ABUJA)
    ride = (await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)).json()
    c = await as_user(abuja_d)
    assert (await c.get("/api/v1/rides/available")).json()["count"] == 0
    assert (await c.get(f"/api/v1/rides/{ride['id']}")).status_code == 403
    r = await c.post(f"/api/v1/rides/{ride['id']}/accept")
    assert r.status_code == 409 and "Lagos" not in r.text          # generic, leaks nothing
    assert (await ride_row(session_factory, ride["id"])).driver_id is None
    # and the Lagos driver it WAS offered to sees it
    assert (await (await as_user(lagos_d)).get("/api/v1/rides/available")).json()["count"] == 1


async def test_abuja_driver_cannot_see_lagos_only_requests_and_vice_versa(seeded, as_user, mum, driver):
    lagos_d, abuja_d = await driver("L", (6.53, 3.38)), await driver("A", (9.07, 7.40))
    await request(as_user, await mum("Lagos mum"), LAGOS, HOSPITAL_LAGOS)
    await request(as_user, await mum("Abuja mum"), ABUJA, HOSPITAL_ABUJA)
    lagos_list = (await (await as_user(lagos_d)).get("/api/v1/rides/available")).json()["offers"]
    abuja_list = (await (await as_user(abuja_d)).get("/api/v1/rides/available")).json()["offers"]
    assert [o["pickup"]["lat"] for o in lagos_list] == [LAGOS[0]]
    assert [o["pickup"]["lat"] for o in abuja_list] == [ABUJA[0]]


async def test_driver_outside_the_dispatch_radius_is_not_offered(seeded, as_user, mum, driver, heard):
    # ~30 km away but still in Lagos: past the last 15 km stage.
    far = await driver("Epe driver", (6.58, 3.98))
    r = await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)
    assert r.json()["status"] == "NO_DRIVERS"
    assert far.id not in told(heard, "ride_request")


async def test_forged_offer_for_a_driver_now_in_another_region_cannot_be_accepted(seeded, as_user, mum, driver, session_factory):
    lagos_d = await driver("L", (6.53, 3.38))
    ride = (await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)).json()
    async with session_factory() as s:   # the offered driver has since flown to Abuja
        p = (await s.execute(select(DriverProfile).where(DriverProfile.user_id == lagos_d.id))).scalar_one()
        p.current_lat, p.current_lng = ABUJA
        await s.commit()
    assert (await (await as_user(lagos_d)).post(f"/api/v1/rides/{ride['id']}/accept")).status_code == 409


async def test_boundary_is_decided_by_the_configured_polygon_and_buffer(seeded, as_user, mum, driver, heard, monkeypatch):
    monkeypatch.setattr(settings, "RIDE_REGION_BOUNDARY_BUFFER_M", 2000.0)
    pickup = (6.665, 3.30)                                  # just inside Lagos, near Ogun
    just_outside = await driver("Edge", (6.692, 3.30))      # ~1.1 km outside: within the buffer
    in_ogun = await driver("Deeper", (6.712, 3.30))         # ~3.2 km into Ogun: outside the buffer
    r = await request(as_user, await mum(), pickup, HOSPITAL_LAGOS)
    assert r.json()["region_id"] == "ng-lagos"
    assert just_outside.id in told(heard, "ride_request")
    assert in_ogun.id not in told(heard, "ride_request")


@pytest.mark.parametrize("kwargs,why", [
    ({"age_s": 600}, "stale GPS"),
    ({"online": False}, "offline"),
    ({"available": False}, "not accepting"),
    ({"busy": 999}, "already on a trip"),
    ({"accuracy": 2000.0}, "inaccurate fix"),
    ({"allowed": ["ng-fct"]}, "ops restricted to another region"),
])
async def test_ineligible_drivers_are_never_offered(seeded, as_user, mum, driver, heard, kwargs, why):
    bad = await driver("Bad", (6.53, 3.38), **kwargs)
    good = await driver("Good", (6.535, 3.385))
    await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)
    assert told(heard, "ride_request") == {good.id}, why
    assert bad.id not in told(heard, "ride_request")


async def test_driver_with_no_gps_fix_is_never_offered(seeded, as_user, mum, driver, heard):
    ghost = await driver("No GPS", None)
    r = await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)
    assert r.json()["status"] == "NO_DRIVERS"
    assert ghost.id not in told(heard, "ride_request")


async def test_search_widens_stage_by_stage(seeded, as_user, mum, driver, heard, session_factory):
    near = await driver("2km", (6.54, 3.38))
    far = await driver("10km", (6.61, 3.40))
    ride = (await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)).json()
    assert told(heard, "ride_request") == {near.id}                 # stage 0: 3 km
    heard.clear()
    assert (await (await as_user(near)).post(f"/api/v1/rides/{ride['id']}/decline")).status_code == 200
    assert told(heard, "ride_request") == {far.id}                  # widened straight to the 12 km stage
    row = await ride_row(session_factory, ride["id"])
    assert row.status == RideStatusEnum.SEARCHING and row.dispatch_stage == 3


async def test_outside_every_region_policy(seeded, as_user, mum, driver, heard, monkeypatch):
    benin = (6.335, 5.6037)
    d = await driver("Benin driver", (6.34, 5.61))
    r = await request(as_user, await mum(), benin, {"lat": 6.33, "lng": 5.62})
    assert r.status_code == 200 and r.json()["region_id"] is None
    assert told(heard, "ride_request") == {d.id}                    # radius-only, still capped
    monkeypatch.setattr(settings, "RIDE_OUTSIDE_REGION_POLICY", "deny")
    r = await request(as_user, await mum("Other"), benin, {"lat": 6.33, "lng": 5.62})
    assert r.status_code == 422


async def test_invalid_pickup_coordinates_are_refused(seeded, as_user, mum):
    m = await mum()
    assert (await request(as_user, m, (0.0, 0.0), HOSPITAL_LAGOS)).status_code == 422
    assert (await request(as_user, m, (95.0, 3.0), HOSPITAL_LAGOS)).status_code in (400, 422)


# --------------------------------------------------------------------------
# B. expiry and idempotency (true concurrency runs on Postgres: test_dispatch_concurrency_pg.py)
# --------------------------------------------------------------------------
async def test_expired_offer_cannot_be_accepted_through_a_stale_screen(seeded, as_user, mum, driver, session_factory):
    d = await driver("D", (6.53, 3.38))
    ride = (await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)).json()
    async with session_factory() as s:
        o = (await s.execute(select(RideOffer))).scalar_one()
        o.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        await s.commit()
    c = await as_user(d)
    assert (await c.get("/api/v1/rides/available")).json()["count"] == 0
    assert (await c.post(f"/api/v1/rides/{ride['id']}/accept")).status_code == 409


async def test_cancelled_ride_cannot_be_accepted(seeded, as_user, mum, driver):
    d = await driver("D", (6.53, 3.38))
    m = await mum()
    ride = (await request(as_user, m, LAGOS, HOSPITAL_LAGOS)).json()
    await (await as_user(m)).post(f"/api/v1/rides/{ride['id']}/cancel", json={})
    assert (await (await as_user(d)).post(f"/api/v1/rides/{ride['id']}/accept")).status_code == 409


async def test_accepting_twice_is_refused_the_second_time(seeded, as_user, mum, driver):
    d = await driver("D", (6.53, 3.38))
    ride = (await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)).json()
    c = await as_user(d)
    assert (await c.post(f"/api/v1/rides/{ride['id']}/accept")).status_code == 200
    assert (await c.post(f"/api/v1/rides/{ride['id']}/accept")).status_code == 409


async def test_retried_request_with_same_key_returns_the_same_ride(seeded, as_user, mum, driver, session_factory):
    await driver("D", (6.53, 3.38))
    m = await mum()
    a = await request(as_user, m, LAGOS, HOSPITAL_LAGOS, **{"Idempotency-Key": "k-123"})
    b = await request(as_user, m, LAGOS, HOSPITAL_LAGOS, **{"Idempotency-Key": "k-123"})
    assert a.status_code == b.status_code == 200 and a.json()["id"] == b.json()["id"]
    async with session_factory() as s:
        assert len((await s.execute(select(Ride))).scalars().all()) == 1


async def test_every_status_change_bumps_version_for_client_ordering(seeded, as_user, mum, driver):
    d = await driver("D", (6.53, 3.38))
    ride = (await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)).json()
    c = await as_user(d)
    v = [ride["version"]]
    for step in ("accept", "arrived", "start", "complete"):
        r = await c.post(f"/api/v1/rides/{ride['id']}/{step}")
        assert r.status_code == 200, (step, r.text)
        v.append(r.json()["version"])
    assert v == sorted(v) and len(set(v)) == len(v)


async def test_search_gives_up_at_the_deadline_and_expires_offers(seeded, as_user, mum, driver, heard, session_factory, monkeypatch):
    d = await driver("D", (6.53, 3.38))
    ride = (await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)).json()
    monkeypatch.setattr(settings, "RIDE_SEARCH_MAX_SECONDS", 0)
    async with session_factory() as s:
        row = (await s.execute(select(Ride).where(Ride.id == ride["id"]).with_for_update())).scalar_one()
        await RideService.advance_search(s, row, reason="stage_timer")
        await s.commit()
    assert (await ride_row(session_factory, ride["id"])).status == RideStatusEnum.NO_DRIVERS
    assert d.id in told(heard, "ride_taken")


async def test_sweeper_continues_a_search_whose_watchdog_died(seeded, as_user, mum, driver, heard, session_factory, monkeypatch):
    from app.core import timeouts
    near = await driver("Near", (6.53, 3.38))
    ride = (await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)).json()
    far = await driver("Far", (6.61, 3.40))      # came online after the first stage
    async with session_factory() as s:
        row = await s.get(Ride, ride["id"])
        old = datetime.now(timezone.utc) - timedelta(seconds=settings.RIDE_STAGE_SECONDS + 30)
        row.stage_started_at = old
        row.updated_at = old.replace(tzinfo=None)
        await s.commit()
    heard.clear()
    done = await timeouts.sweep_once(session_factory)
    assert done["rides_redispatched"] == 1
    assert told(heard, "ride_request") == {far.id}
    assert near.id not in told(heard, "ride_request")    # never re-offered to the same driver


# --------------------------------------------------------------------------
# C. location heartbeat
# --------------------------------------------------------------------------
async def test_location_ping_sets_region_server_side(seeded, as_user, driver, session_factory):
    d = await driver("D", None, age_s=10_000)
    c = await as_user(d)
    r = await c.post("/api/v1/rides/location", json={"lat": 6.53, "lng": 3.38, "heading": 90, "accuracy": 12})
    assert r.status_code == 200 and r.json()["data"]["region_id"] == "ng-lagos"
    async with session_factory() as s:
        p = (await s.execute(select(DriverProfile).where(DriverProfile.user_id == d.id))).scalar_one()
    assert p.region_id == "ng-lagos" and p.location_accuracy_m == 12


async def test_inaccurate_or_impossible_fixes_are_not_used_for_dispatch(seeded, as_user, driver, session_factory):
    d = await driver("D", (6.53, 3.38), age_s=5)
    c = await as_user(d)
    r = await c.post("/api/v1/rides/location", json={"lat": 6.54, "lng": 3.39, "accuracy": 3000})
    assert r.json()["data"]["used_for_dispatch"] is False
    r = await c.post("/api/v1/rides/location", json={"lat": ABUJA[0], "lng": ABUJA[1], "accuracy": 5})
    assert r.json()["data"]["used_for_dispatch"] is False          # Lagos -> Abuja in seconds
    async with session_factory() as s:
        p = (await s.execute(select(DriverProfile).where(DriverProfile.user_id == d.id))).scalar_one()
    assert (p.current_lat, p.current_lng) == (6.53, 3.38)


@pytest.mark.parametrize("body", [{"lat": 0, "lng": 0}, {"lat": 100, "lng": 3}, {"lat": 6.5, "lng": 3.4, "accuracy": -1}])
async def test_invalid_location_pings_are_rejected(seeded, as_user, driver, body):
    d = await driver("D", (6.53, 3.38))
    assert (await (await as_user(d)).post("/api/v1/rides/location", json=body)).status_code in (400, 422)


async def test_only_drivers_can_post_locations(as_user, mum):
    assert (await (await as_user(await mum())).post("/api/v1/rides/location", json={"lat": 6.5, "lng": 3.4})).status_code == 403


# --------------------------------------------------------------------------
# D. state machine
# --------------------------------------------------------------------------
ALL = list(RideStatusEnum)


@pytest.mark.parametrize("old", ALL)
@pytest.mark.parametrize("new", ALL)
async def test_transition_table(old, new):
    allowed = new in ALLOWED_TRANSITIONS[old]
    if allowed:
        assert_transition(old, new)
    else:
        with pytest.raises(InvalidTransition):
            assert_transition(old, new)


async def test_key_rules_hold():
    S = RideStatusEnum
    assert S.SEARCHING not in ALLOWED_TRANSITIONS[S.COMPLETED]
    assert S.IN_PROGRESS not in ALLOWED_TRANSITIONS[S.CANCELLED]
    assert S.DRIVER_ASSIGNED not in ALLOWED_TRANSITIONS[S.NO_DRIVERS]
    assert S.COMPLETED not in ALLOWED_TRANSITIONS[S.DRIVER_ASSIGNED]
    assert S.CANCELLED not in ALLOWED_TRANSITIONS[S.IN_PROGRESS]


async def test_driver_cannot_complete_before_starting_or_start_a_cancelled_ride(seeded, as_user, mum, driver):
    d = await driver("D", (6.53, 3.38))
    m = await mum()
    ride = (await request(as_user, m, LAGOS, HOSPITAL_LAGOS)).json()
    c = await as_user(d)
    await c.post(f"/api/v1/rides/{ride['id']}/accept")
    assert (await c.post(f"/api/v1/rides/{ride['id']}/complete")).status_code == 409
    await (await as_user(m)).post(f"/api/v1/rides/{ride['id']}/cancel", json={})
    assert (await c.post(f"/api/v1/rides/{ride['id']}/start")).status_code == 409


async def test_another_driver_cannot_drive_someone_elses_ride(seeded, as_user, mum, driver):
    d, other = await driver("D", (6.53, 3.38)), await driver("O", (6.531, 3.381))
    ride = (await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)).json()
    await (await as_user(d)).post(f"/api/v1/rides/{ride['id']}/accept")
    for step in ("arrived", "start", "complete"):
        assert (await (await as_user(other)).post(f"/api/v1/rides/{ride['id']}/{step}")).status_code == 403



# --------------------------------------------------------------------------
# E. every state, official boundaries, metro adjacency
# --------------------------------------------------------------------------
@pytest.fixture
async def nationwide(session_factory):
    from app.modules.rides.seed_regions import ADJACENT, seed
    async with session_factory() as s:
        for rid, (name, state, boundary) in seed().items():
            mn_lat, mx_lat, mn_lng, mx_lng = regions.bbox_of(boundary)
            s.add(ServiceRegion(id=rid, name=name, state=state, boundary=boundary, bbox_min_lat=mn_lat,
                                bbox_max_lat=mx_lat, bbox_min_lng=mn_lng, bbox_max_lng=mx_lng, is_active=True,
                                adjacent_region_ids=ADJACENT.get(rid)))
        await s.commit()
    regions.invalidate()


@pytest.mark.parametrize("place,at,region", [
    ("Abuja CBD", (9.0765, 7.3986), "ng-fct"), ("Ikeja", (6.6018, 3.3515), "ng-lagos"),
    ("Badagry", (6.4316, 2.8876), "ng-lagos"), ("Ota", (6.6894, 3.2306), "ng-ogun"),
    ("Suleja", (9.1806, 7.1794), "ng-niger"), ("Port Harcourt", (4.8156, 7.0498), "ng-rivers"),
    ("Kano", (12.0022, 8.5920), "ng-kano"), ("Benin City", (6.3350, 5.6037), "ng-edo"),
    ("Ibadan", (7.3775, 3.9470), "ng-oyo"), ("Enugu", (6.4584, 7.5464), "ng-enugu"),
    ("Gulf of Guinea", (5.5, 3.0), None),
])
async def test_every_state_resolves(nationwide, session_factory, place, at, region):
    async with session_factory() as s:
        r = await regions.resolve(s, *at)
    assert (r.id if r else None) == region, place


async def test_all_37_states_load(nationwide, session_factory):
    async with session_factory() as s:
        assert len(await regions.active_regions(s)) == 37


async def test_ota_driver_serves_a_lagos_border_pickup_but_lagos_never_reaches_abuja(
        nationwide, as_user, mum, driver, heard, monkeypatch):
    monkeypatch.setattr(settings, "RIDE_REGION_BOUNDARY_BUFFER_M", 0.0)      # adjacency alone, no buffer
    ota = await driver("Ota driver", (6.6894, 3.2306))                       # Ogun, ~6 km from the pickup
    abuja = await driver("Abuja driver", (9.0765, 7.3986))
    r = await request(as_user, await mum(), (6.6450, 3.2800), HOSPITAL_LAGOS)  # Alagbado-ish, Lagos
    assert r.json()["region_id"] == "ng-lagos"
    assert ota.id in told(heard, "ride_request")
    assert abuja.id not in told(heard, "ride_request")


async def test_non_adjacent_neighbour_is_not_served(nationwide, as_user, mum, driver, heard, monkeypatch):
    # Oyo touches Ogun, not Lagos: an Oyo driver never serves a Lagos pickup, whatever the radius.
    monkeypatch.setattr(settings, "RIDE_REGION_BOUNDARY_BUFFER_M", 0.0)
    monkeypatch.setattr(settings, "RIDE_RADIUS_STAGES_KM", [500.0])
    oyo = await driver("Ibadan driver", (7.3775, 3.9470))
    await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)
    assert oyo.id not in told(heard, "ride_request")


async def test_road_eta_decides_who_is_offered_when_there_are_more_drivers_than_offers(
        seeded, as_user, mum, driver, heard, monkeypatch):
    from app.modules.rides.services import maps_service
    monkeypatch.setattr(settings, "RIDE_MAX_OFFERS_PER_ROUND", 1)
    near_crow = await driver("Across the lagoon", (6.526, 3.381))    # nearest straight line
    near_road = await driver("Same side", (6.530, 3.386))

    async def matrix(origins, dest, timeout=2.5):
        # the straight-line-nearest driver is 25 min away by road, the other 4 min
        return [(1500, 9000) if abs(o[0] - 6.526) < 1e-6 else (240, 1200) for o in origins]
    monkeypatch.setattr(maps_service, "route_matrix", matrix)
    await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)
    assert told(heard, "ride_request") == {near_road.id}
    eta = [d for u, e, d in heard if e == "ride_request"][0]["pickup_eta_seconds"]
    assert eta == 240 and near_crow.id not in told(heard, "ride_request")


async def test_matrix_unavailable_falls_back_to_straight_line(seeded, as_user, mum, driver, heard, monkeypatch):
    from app.modules.rides.services import maps_service
    monkeypatch.setattr(settings, "RIDE_MAX_OFFERS_PER_ROUND", 1)
    near = await driver("Near", (6.526, 3.381))
    await driver("Far", (6.540, 3.390))

    async def none(*a, **k):
        return None
    monkeypatch.setattr(maps_service, "route_matrix", none)
    await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)
    assert told(heard, "ride_request") == {near.id}


async def test_slow_google_never_delays_dispatch(seeded, as_user, mum, driver, heard, monkeypatch):
    import time as _t
    from app.modules.rides.services import maps_service
    monkeypatch.setattr(settings, "GOOGLE_MAPS_API_KEY", "test-key")
    d = await driver("D", (6.53, 3.38))

    async def slow(*a, **k):
        await asyncio.sleep(30)
    monkeypatch.setattr(maps_service, "get_directions", slow)
    monkeypatch.setattr(maps_service, "reverse_geocode", slow)
    t = _t.perf_counter()
    m = await mum()
    body = {"pickup": {"lat": LAGOS[0], "lng": LAGOS[1]}, "dropoff": HOSPITAL_LAGOS}
    r = await (await as_user(m)).post("/api/v1/rides/request", json=body)
    assert r.status_code == 200 and _t.perf_counter() - t < 9      # 3 s + 4 s budgets, not 60 s
    assert told(heard, "ride_request") == {d.id}
    assert r.json()["distance_meters"] > 0                          # straight-line estimate filled in
