"""Calls carried by Agora (the default provider): tokens per side, and the call state driven by what
the phones see in the channel (POST /calls/{id}/media) instead of LiveKit's webhooks."""
import pytest

from app.core.config import settings
from app.modules.calls.models import Call, CallParticipant, CallStatusEnum
from app.modules.calls.services import call_service
from app.modules.calls.services.call_service import CallService
from app.modules.calls.services.livekit_service import LiveKitService
from app.modules.users.models import AccountStatusEnum, User, UserTypeEnum
from sqlalchemy import select

pytestmark = pytest.mark.anyio

API = "/api/v1/calls"
APP_ID = "970CA35de60c44645bbae8a215061b33"
APP_CERT = "5CFd2fd1755d40ecb72977518be15d3b"

_REAL_LIVENESS = CallService._liveness_watchdog


@pytest.fixture(autouse=True)
def agora(monkeypatch):
    monkeypatch.setattr(settings, "CALL_PROVIDER", "agora")
    monkeypatch.setattr(settings, "AGORA_APP_ID", APP_ID)
    monkeypatch.setattr(settings, "AGORA_APP_CERTIFICATE", APP_CERT)

    async def _noop(*a, **k):
        return None

    async def _never(*a, **k):
        raise AssertionError("an Agora call must not touch LiveKit")

    monkeypatch.setattr(LiveKitService, "create_room", staticmethod(_never))
    monkeypatch.setattr(LiveKitService, "delete_room", staticmethod(_never))
    monkeypatch.setattr(CallService, "_ring_timeout_watchdog", staticmethod(_noop))
    monkeypatch.setattr(CallService, "_reconnect_watchdog", staticmethod(_noop))
    monkeypatch.setattr(CallService, "_liveness_watchdog", staticmethod(_noop))
    sent = []

    async def _emit(user_id, event_type, title, body, data):
        sent.append((user_id, event_type, data))

    async def _ws(user_id, event_type, data):
        sent.append((user_id, event_type, data))
        return True

    monkeypatch.setattr(call_service, "_emit", _emit)
    monkeypatch.setattr(call_service.ws_manager, "send_to_user", _ws)
    call_service._heartbeats.clear()
    call_service._liveness_watched.clear()
    return sent


@pytest.fixture
def person(make_user, session_factory):
    async def _make(name, user_type=UserTypeEnum.user, online=False):
        u = await make_user(name)
        async with session_factory() as s:
            row = await s.get(User, u.id)
            row.user_type = user_type
            row.is_online = online
            row.account_status = AccountStatusEnum.active
            await s.commit()
            return row
    return _make


async def _answered_call(person, as_user):
    mum = await person("Amara")
    nurse = await person("Nurse Joy", UserTypeEnum.nurse, online=True)
    m, n = await as_user(mum), await as_user(nurse)
    call = (await m.post(f"{API}/request", json={})).json()
    accepted = await n.post(f"{API}/{call['id']}/accept")
    assert accepted.status_code == 200, accepted.text
    return mum, nurse, m, n, call["id"], accepted.json()


async def test_answering_gives_each_side_its_own_agora_token(person, as_user, agora):
    mum, nurse, m, n, call_id, accepted = await _answered_call(person, as_user)

    assert accepted["provider"] == "agora"
    assert accepted["agora_app_id"] == APP_ID and accepted["agora_uid"] == 2
    assert accepted["token"].startswith("007") and accepted["livekit_url"] is None
    room = accepted["channel"]

    told = [d for u, ev, d in agora if u == mum.id and ev == "call_accepted"]
    assert told and told[0]["provider"] == "agora"

    joined = (await m.post(f"{API}/{call_id}/join")).json()
    assert joined["provider"] == "agora" and joined["agora_uid"] == 1 and joined["channel"] == room
    assert joined["token"] != accepted["token"]


async def test_without_agora_credentials_the_call_fails_cleanly(person, as_user, agora, monkeypatch):
    monkeypatch.setattr(settings, "AGORA_APP_CERTIFICATE", "")
    mum = await person("Amara")
    nurse = await person("Nurse Joy", UserTypeEnum.nurse, online=True)
    call = (await (await as_user(mum)).post(f"{API}/request", json={})).json()
    r = await (await as_user(nurse)).post(f"{API}/{call['id']}/accept")
    assert r.status_code == 502
    assert {u for u, ev, _ in agora if ev == "call_failed"} == {mum.id, nurse.id}


async def test_both_in_the_channel_connects_the_call_once(person, as_user, session_factory, agora):
    mum, nurse, m, n, call_id, _ = await _answered_call(person, as_user)

    r = await n.post(f"{API}/{call_id}/media", json={"event": "both_in"})
    assert r.status_code == 200 and r.json()["status"] == "CONNECTED"
    async with session_factory() as s:
        first = (await s.get(Call, call_id)).started_at
        assert first is not None
    assert {u for u, ev, d in agora if ev == "call_state" and d["status"] == "CONNECTED"} == {mum.id, nurse.id}

    # The other phone says the same a moment later: nothing changes, talk time keeps its start.
    await m.post(f"{API}/{call_id}/media", json={"event": "both_in"})
    async with session_factory() as s:
        assert (await s.get(Call, call_id)).started_at == first


async def test_a_drop_reconnects_and_a_return_keeps_talk_time(person, as_user, session_factory, agora, monkeypatch):
    started = []
    async def _watch(call_id):
        started.append(call_id)
    monkeypatch.setattr(CallService, "_reconnect_watchdog", staticmethod(_watch))

    mum, nurse, m, n, call_id, _ = await _answered_call(person, as_user)
    await n.post(f"{API}/{call_id}/media", json={"event": "both_in"})
    async with session_factory() as s:
        first = (await s.get(Call, call_id)).started_at

    r = await n.post(f"{API}/{call_id}/media", json={"event": "peer_left"})
    assert r.json()["status"] == "RECONNECTING" and started == [call_id]
    async with session_factory() as s:
        gone = (await s.execute(select(CallParticipant).where(
            CallParticipant.call_id == call_id, CallParticipant.user_id == mum.id))).scalar_one()
        assert gone.left_at is not None

    r = await n.post(f"{API}/{call_id}/media", json={"event": "both_in"})
    assert r.json()["status"] == "CONNECTED"
    async with session_factory() as s:
        assert (await s.get(Call, call_id)).started_at == first


async def test_only_the_calls_own_participants_can_report(person, as_user, agora):
    mum, nurse, m, n, call_id, _ = await _answered_call(person, as_user)
    stranger = await person("Stranger")
    r = await (await as_user(stranger)).post(f"{API}/{call_id}/media", json={"event": "both_in"})
    assert r.status_code == 403
    bad = await n.post(f"{API}/{call_id}/media", json={"event": "connected_for_ages"})
    assert bad.status_code in (400, 422)  # the app reports validation errors as 400


async def test_a_ringing_call_cannot_be_marked_connected(person, as_user, session_factory, agora):
    mum = await person("Amara")
    await person("Nurse Joy", UserTypeEnum.nurse, online=True)
    m = await as_user(mum)
    call = (await m.post(f"{API}/request", json={})).json()
    r = await m.post(f"{API}/{call['id']}/media", json={"event": "both_in"})
    assert r.status_code == 200
    async with session_factory() as s:
        c = await s.get(Call, call["id"])
        assert c.status != CallStatusEnum.CONNECTED and c.started_at is None


async def test_a_call_whose_phones_went_silent_is_ended(person, session_factory, monkeypatch, agora):
    from datetime import datetime, timedelta, timezone
    monkeypatch.setattr(call_service, "AsyncSessionLocal", session_factory)
    monkeypatch.setattr(call_service, "MEDIA_LIVENESS_CHECK_SECONDS", 0)
    monkeypatch.setattr(call_service, "MEDIA_HEARTBEAT_TIMEOUT_SECONDS", 0)
    mum = await person("Amara")
    nurse = await person("Nurse Joy", UserTypeEnum.nurse)
    async with session_factory() as s:
        c = Call(caller_id=mum.id, receiver_id=nurse.id, room_name="r-silent", status=CallStatusEnum.CONNECTED,
                 started_at=datetime.now(timezone.utc) - timedelta(minutes=5))
        s.add(c)
        await s.commit()
        call_id = c.id
    await _REAL_LIVENESS(call_id)
    async with session_factory() as s:
        c = await s.get(Call, call_id)
        assert c.status == CallStatusEnum.ENDED and c.duration_seconds >= 299
    assert {u for u, ev, _ in agora if ev == "call_ended"} == {mum.id, nurse.id}


async def test_heartbeats_keep_a_live_call_going(person, session_factory, monkeypatch, agora):
    import asyncio
    monkeypatch.setattr(call_service, "AsyncSessionLocal", session_factory)
    monkeypatch.setattr(call_service, "MEDIA_LIVENESS_CHECK_SECONDS", 0.01)
    mum = await person("Amara")
    nurse = await person("Nurse Joy", UserTypeEnum.nurse)
    async with session_factory() as s:
        c = Call(caller_id=mum.id, receiver_id=nurse.id, room_name="r-alive", status=CallStatusEnum.CONNECTED)
        s.add(c)
        await s.commit()
        call_id = c.id
    import time
    call_service._heartbeats[call_id] = {mum.id: time.monotonic()}
    task = asyncio.create_task(_REAL_LIVENESS(call_id))
    await asyncio.sleep(0.05)
    async with session_factory() as s:
        assert (await s.get(Call, call_id)).status == CallStatusEnum.CONNECTED
    task.cancel()


# --------------------------------------------------------------------------- durable sweep (core/timeouts.py)

async def _age(session_factory, call_id, seconds):
    from datetime import datetime, timedelta, timezone
    async with session_factory() as s:
        c = await s.get(Call, call_id)
        c.updated_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(seconds=seconds)
        await s.commit()


async def _status(session_factory, call_id):
    async with session_factory() as s:
        return (await s.get(Call, call_id)).status


async def test_a_heartbeat_keeps_a_connected_call_fresh_for_the_sweep(person, as_user, session_factory, monkeypatch):
    """The sweep used to ask LiveKit about every stale connected call: for an Agora call LiveKit has
    no room, said "nobody there", and a healthy call was ended after CALL_STALE_CHECK_SECONDS."""
    from app.core import timeouts

    async def _ask(*a, **k):
        raise AssertionError("the sweep must not ask LiveKit about an Agora call")
    monkeypatch.setattr(LiveKitService, "room_occupancy", staticmethod(_ask))

    mum, nurse, m, n, call_id, _ = await _answered_call(person, as_user)
    await n.post(f"{API}/{call_id}/media", json={"event": "both_in"})
    await _age(session_factory, call_id, settings.CALL_STALE_CHECK_SECONDS + 60)
    await n.post(f"{API}/{call_id}/media", json={"event": "both_in"})  # the 15s heartbeat

    await timeouts.sweep_once(session_factory)
    assert await _status(session_factory, call_id) == CallStatusEnum.CONNECTED


async def test_the_sweep_ends_an_agora_call_nobody_has_reported_on(person, as_user, session_factory, monkeypatch,
                                                                   agora):
    from app.core import timeouts

    async def _ask(*a, **k):
        raise AssertionError("the sweep must not ask LiveKit about an Agora call")
    monkeypatch.setattr(LiveKitService, "room_occupancy", staticmethod(_ask))

    mum, nurse, m, n, call_id, _ = await _answered_call(person, as_user)
    await n.post(f"{API}/{call_id}/media", json={"event": "both_in"})
    await _age(session_factory, call_id, settings.CALL_STALE_CHECK_SECONDS + 60)  # both phones went silent

    done = await timeouts.sweep_once(session_factory)
    assert done["calls_stale_ended"] == 1
    assert await _status(session_factory, call_id) == CallStatusEnum.ENDED
    assert {u for u, ev, _ in agora if ev == "call_ended"} == {mum.id, nurse.id}
