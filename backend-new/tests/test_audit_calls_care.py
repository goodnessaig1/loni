"""Regression tests for bugs found in the calls / ai_chat / subscriptions audit."""
import asyncio
from datetime import datetime, timedelta, timezone

import pytest

from app.core.ws_manager import ConnectionManager
from app.modules.ai_chat import service as ai_service
from app.modules.subscriptions import service as sub_service
from tests.fakes import FakeDb

pytestmark = pytest.mark.anyio


# ── ws_manager: a socket added/dropped while a send is awaited must not crash delivery ──────────────

class _Sock:
    def __init__(self, on_send=None):
        self.sent, self.on_send = [], on_send

    async def accept(self):
        pass

    async def send_text(self, text):
        self.sent.append(text)
        if self.on_send:
            cb, self.on_send = self.on_send, None
            await cb()


async def test_deliver_survives_a_socket_connecting_mid_send():
    m = ConnectionManager()
    late = _Sock()

    async def reconnect():  # the same user opens a second socket while the first send is in flight
        await asyncio.sleep(0)
        await m.connect("u1", late)

    first = _Sock(on_send=reconnect)
    await m.connect("u1", first)
    assert await m.send_to_user("u1", "call_state", {"call_id": "1"}) is True
    assert len(first.sent) == 1
    assert m.is_online("u1")


# ── call history paging is bounded and validated ────────────────────────────────────────────────────

async def test_call_history_rejects_bad_paging(make_user, as_user):
    c = await as_user(await make_user("Ada One"))
    assert (await c.get("/api/v1/calls/history", params={"limit": -1})).status_code == 400
    assert (await c.get("/api/v1/calls/history", params={"offset": -5})).status_code == 400
    assert (await c.get("/api/v1/calls/history", params={"limit": 100000})).status_code == 400
    assert (await c.get("/api/v1/calls/history")).status_code == 200


# ── ai_chat: ownership is checked directly, not against the capped list of 100 newest chats ─────────

async def test_old_chat_session_is_still_hers(monkeypatch, make_user, as_user):
    db = FakeDb()
    monkeypatch.setattr(ai_service, "get_mongo_db", lambda: db)
    user = await make_user("Ada One")
    other = await make_user("Bea Two")
    base = datetime(2026, 1, 1, tzinfo=timezone.utc)
    for i in range(105):  # her oldest chat falls outside the 100 newest
        await db["sessions"].insert_one({"id": f"s{i}", "user_id": user.id, "title": "t",
                                         "created_at": base + timedelta(minutes=i), "updated_at": base + timedelta(minutes=i)})
    await db["messages"].insert_one({"id": "m1", "session_id": "s0", "role": "user", "content": "hi",
                                     "created_at": base})
    c = await as_user(user)
    r = await c.get("/api/v1/ai-chat/sessions/s0/messages")
    assert r.status_code == 200
    assert [m["id"] for m in r.json()["data"]["messages"]] == ["m1"]
    # Someone else's session is still refused.
    assert (await (await as_user(other)).get("/api/v1/ai-chat/sessions/s0/messages")).status_code == 403
    assert await ai_service.owns_session(user.id, "s0") is True
    assert await ai_service.owns_session(other.id, "s0") is False


# ── subscriptions: a double-tapped trial start is a 409, not a 500 ─────────────────────────────────

async def test_trial_start_race_is_trial_already_used(make_user, session_factory, monkeypatch):
    user = await make_user("Ada One")
    async with session_factory() as s:
        await sub_service.start_trial(s, user.id, "monthly")
    # The second request passed its "do I have one?" check before the first one committed.
    monkeypatch.setattr(sub_service, "get_subscription", lambda db, uid: _none())
    async with session_factory() as s:
        with pytest.raises(sub_service.TrialAlreadyUsed):
            await sub_service.start_trial(s, user.id, "annual")


async def _none():
    return None
