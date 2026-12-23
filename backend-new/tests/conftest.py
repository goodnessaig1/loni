"""Shared fixtures: an in-memory SQLite database and an ASGI client that authenticates as a chosen user."""
import itertools
import os

# Ride dispatch is off in the MVP but the code stays tested so it can be switched back on.
os.environ.setdefault("RIDES_ENABLED", "true")

import httpx
from sqlalchemy.orm import selectinload
from fastapi import Request
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.api.deps import get_current_user
from app.core.database import Base, get_db
from app.main import app as fastapi_app
from app.modules.notifications.service import NotificationService
from app.modules.users.models import User

import app.modules.auth.models  # noqa: F401  (register every table on Base.metadata)
import app.modules.account.models  # noqa: F401
import app.modules.calls.models  # noqa: F401
import app.modules.care.models  # noqa: F401
import app.modules.checkins.models  # noqa: F401
import app.modules.knowledge.models  # noqa: F401
import app.modules.maternal.models  # noqa: F401
import app.modules.subscriptions.models  # noqa: F401
import app.modules.community.models  # noqa: F401
import app.modules.driver_training.models  # noqa: F401
import app.modules.health.models  # noqa: F401
import app.modules.notifications.models  # noqa: F401
import app.modules.rides.models  # noqa: F401
import app.modules.staff.models  # noqa: F401
import app.modules.admin.models  # noqa: F401

_ids = itertools.count(1)


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def session_factory():
    # TEST_POSTGRES_URL (postgresql+asyncpg://..., a THROWAWAY database: its tables are dropped) runs the tests
    # on the real engine instead.
    pg = os.environ.get("TEST_POSTGRES_URL")
    engine = create_async_engine(pg) if pg else create_async_engine(
        "sqlite+aiosqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    async with engine.begin() as conn:
        if pg:
            await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    yield async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    await engine.dispose()


@pytest.fixture
async def make_user(session_factory):
    async def _make(name: str) -> User:
        n = next(_ids)
        async with session_factory() as s:
            user = User(id=f"u{n:010d}", name=name, email=f"u{n}@example.com", password="x", referral_code=f"REF{n}")
            s.add(user)
            await s.commit()
            return user
    return _make


@pytest.fixture(autouse=True)
def _fresh_regions():
    """Service regions are cached per process; every test starts from its own database."""
    from app.modules.rides.services import regions
    regions.invalidate()
    yield
    regions.invalidate()


@pytest.fixture(autouse=True)
def _no_redis(monkeypatch):
    """Tests never touch a real Redis (a developer's .env may set REDIS_URL): limits count in memory."""
    from app.core import ratelimit
    from app.core.config import settings
    monkeypatch.setattr(settings, "REDIS_URL", None)
    monkeypatch.setattr(ratelimit, "_redis", None)
    monkeypatch.setattr(ratelimit, "_local", {})


@pytest.fixture(autouse=True)
def _livekit_calls_by_default(monkeypatch):
    """The call tests written for LiveKit (rooms, webhooks) run against LiveKit whatever the .env
    says; tests/test_calls_agora.py switches to Agora itself."""
    from app.core.config import settings
    monkeypatch.setattr(settings, "CALL_PROVIDER", "livekit")


@pytest.fixture(autouse=True)
def _no_push(monkeypatch):
    """Pushes go through Firebase/Mongo; the tests only care that the service is asked to send one."""
    sent = []

    async def fake_notify(user_id, title, body, data=None):
        sent.append((user_id, title, body, data))

    monkeypatch.setattr(NotificationService, "notify_user", staticmethod(fake_notify))
    return sent


@pytest.fixture
async def client_for(session_factory):
    """`client = await client_for(user)` -> an httpx client whose requests are authenticated as `user`."""
    clients = []

    async def _client(user: User) -> httpx.AsyncClient:
        async def _db():
            async with session_factory() as s:
                yield s

        async def _me(request: Request):
            # Each client carries its own user, so tests can interleave several people's requests
            # (or fire them concurrently) and each is authenticated as the right one.
            async with session_factory() as s:
                # Same eager loads as the real get_current_user, so /users/me can read the profiles.
                return await s.get(User, request.headers.get("x-test-user", user.id),
                                   options=[selectinload(User.nurse_profile), selectinload(User.driver_profile)])

        fastapi_app.dependency_overrides[get_db] = _db
        fastapi_app.dependency_overrides[get_current_user] = _me
        c = httpx.AsyncClient(transport=httpx.ASGITransport(app=fastapi_app), base_url="http://test",
                              headers={"x-test-user": user.id})
        clients.append(c)
        return c

    yield _client
    for c in clients:
        await c.aclose()
    fastapi_app.dependency_overrides.clear()


@pytest.fixture
def as_user(client_for):
    async def _as(user: User):
        return await client_for(user)
    return _as
