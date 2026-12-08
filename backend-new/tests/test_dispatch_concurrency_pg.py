"""
Concurrency tests for ride acceptance and requests, on a REAL Postgres (row locks, separate
connections per session) - the in-memory SQLite used elsewhere shares one connection between
sessions, so it cannot show a race.

Integration tests: real FastAPI app, real Postgres, concurrent HTTP requests via asyncio.gather.
Uses a scratch database `loni_dispatch_test` on the SAME local server as DATABASE_URL, created and
dropped by the fixture. Skipped when DATABASE_URL isn't a local Postgres (never touches a remote one).
"""
import asyncio
from urllib.parse import urlsplit, urlunsplit

import pytest
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.database import Base
from app.modules.rides.models import Ride, RideStatusEnum
from app.modules.users.models import DriverProfile
from tests import test_geo_dispatch as geo

# Same fixtures and helpers as the SQLite suite; only the database underneath differs.
driver, heard, mum, seeded = geo.driver, geo.heard, geo.mum, geo.seeded
HOSPITAL_LAGOS, LAGOS, request, ride_row = geo.HOSPITAL_LAGOS, geo.LAGOS, geo.request, geo.ride_row

pytestmark = pytest.mark.anyio

SCRATCH = "loni_dispatch_test"


def _local_pg_urls():
    url = settings.DATABASE_URL or ""
    if not url.startswith(("postgres://", "postgresql://", "postgresql+asyncpg://")):
        return None
    parts = urlsplit(url.replace("postgres://", "postgresql://", 1).replace("postgresql+asyncpg://", "postgresql://", 1))
    if parts.hostname not in ("localhost", "127.0.0.1", "::1"):
        return None
    base = parts._replace(scheme="postgresql+asyncpg")
    return urlunsplit(base._replace(path="/postgres")), urlunsplit(base._replace(path=f"/{SCRATCH}"))


@pytest.fixture
async def session_factory():
    urls = _local_pg_urls()
    if not urls:
        pytest.skip("needs a local Postgres in DATABASE_URL")
    admin_url, scratch_url = urls
    admin = create_async_engine(admin_url, isolation_level="AUTOCOMMIT", poolclass=NullPool)
    try:
        async with admin.connect() as c:
            await c.execute(text(f'DROP DATABASE IF EXISTS "{SCRATCH}" WITH (FORCE)'))
            await c.execute(text(f'CREATE DATABASE "{SCRATCH}"'))
    except Exception as e:  # server down, no rights
        await admin.dispose()
        pytest.skip(f"local Postgres unavailable: {e}")
    engine = create_async_engine(scratch_url, pool_size=10)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    await engine.dispose()
    async with admin.connect() as c:
        await c.execute(text(f'DROP DATABASE IF EXISTS "{SCRATCH}" WITH (FORCE)'))
    await admin.dispose()


async def test_two_drivers_accepting_at_once_exactly_one_wins(seeded, as_user, mum, driver, session_factory):
    for _ in range(5):  # repeat: a race that only loses sometimes must still never double-assign
        a, b = await driver("A", (6.53, 3.38)), await driver("B", (6.531, 3.381))
        ride = (await request(as_user, await mum(), LAGOS, HOSPITAL_LAGOS)).json()
        ca, cb = await as_user(a), await as_user(b)
        ra, rb = await asyncio.gather(ca.post(f"/api/v1/rides/{ride['id']}/accept"),
                                      cb.post(f"/api/v1/rides/{ride['id']}/accept"))
        assert sorted([ra.status_code, rb.status_code]) == [200, 409], (ra.text, rb.text)
        winner = a if ra.status_code == 200 else b
        row = await ride_row(session_factory, ride["id"])
        assert row.driver_id == winner.id and row.status == RideStatusEnum.DRIVER_ASSIGNED
        async with session_factory() as s:
            busy = (await s.execute(select(DriverProfile.user_id).where(
                DriverProfile.active_ride_id == ride["id"]))).scalars().all()
        assert busy == [winner.id]
        # free both for the next round
        async with session_factory() as s:
            for p in (await s.execute(select(DriverProfile))).scalars().all():
                p.is_available = False
            await s.commit()


async def test_one_driver_cannot_take_two_rides_at_once(seeded, as_user, mum, driver, session_factory):
    d = await driver("D", (6.53, 3.38))
    r1 = (await request(as_user, await mum("One"), LAGOS, HOSPITAL_LAGOS)).json()
    r2 = (await request(as_user, await mum("Two"), (6.525, 3.38), HOSPITAL_LAGOS)).json()
    c1, c2 = await as_user(d), await as_user(d)
    x, y = await asyncio.gather(c1.post(f"/api/v1/rides/{r1['id']}/accept"), c2.post(f"/api/v1/rides/{r2['id']}/accept"))
    assert sorted([x.status_code, y.status_code]) == [200, 409], (x.text, y.text)
    assigned = [(await ride_row(session_factory, i)).driver_id for i in (r1["id"], r2["id"])]
    assert assigned.count(d.id) == 1


async def test_cancel_racing_accept_never_leaves_a_stuck_driver(seeded, as_user, mum, driver, session_factory):
    d = await driver("D", (6.53, 3.38))
    m = await mum()
    ride = (await request(as_user, m, LAGOS, HOSPITAL_LAGOS)).json()
    cancel, accept = await asyncio.gather(
        (await as_user(m)).post(f"/api/v1/rides/{ride['id']}/cancel", json={}),
        (await as_user(d)).post(f"/api/v1/rides/{ride['id']}/accept"),
    )
    assert cancel.status_code == 200
    row = await ride_row(session_factory, ride["id"])
    async with session_factory() as s:
        prof = (await s.execute(select(DriverProfile).where(DriverProfile.user_id == d.id))).scalar_one()
    assert row.status == RideStatusEnum.CANCELLED          # her cancel always lands (before or after the accept)
    assert prof.active_ride_id is None and prof.is_available


async def test_double_tap_without_a_key_creates_one_ride(seeded, as_user, mum, session_factory):
    m = await mum()
    x, y = await asyncio.gather(request(as_user, m, LAGOS, HOSPITAL_LAGOS), request(as_user, m, LAGOS, HOSPITAL_LAGOS))
    assert sorted([x.status_code, y.status_code]) == [200, 409], (x.text, y.text)
    async with session_factory() as s:
        assert len((await s.execute(select(Ride))).scalars().all()) == 1


async def test_same_key_retried_concurrently_creates_one_ride(seeded, as_user, mum, session_factory):
    m = await mum()
    h = {"Idempotency-Key": "tap-1"}
    x, y = await asyncio.gather(request(as_user, m, LAGOS, HOSPITAL_LAGOS, **h), request(as_user, m, LAGOS, HOSPITAL_LAGOS, **h))
    assert x.status_code == y.status_code == 200 and x.json()["id"] == y.json()["id"]
