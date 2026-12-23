import asyncio
import itertools

import pytest
from sqlalchemy import select

from app.core.ws_manager import manager
from app.modules.community.models import CommunityBlock, CommunityConversation, CommunityConversationRead, CommunityMessage
from app.modules.users.models import AccountStatusEnum, StatusEnum, User, UserTypeEnum
from app.modules.users.purge import purge_user

pytestmark = pytest.mark.anyio

BASE = "/api/v1/community"
_client_ids = itertools.count(1)


async def _open(c, user, status=200):
    r = await c.post(f"{BASE}/chats", json={"user_id": user.id})
    assert r.status_code == status, r.text
    return r.json().get("data")


async def _send(c, chat_id, body="hello", status=201, **extra):
    payload = {"client_id": f"client-{next(_client_ids)}", "body": body, **extra}
    r = await c.post(f"{BASE}/chats/{chat_id}/messages", json=payload)
    assert r.status_code == status, r.text
    return r.json().get("data")


async def _chats(c, **params):
    r = await c.get(f"{BASE}/chats", params=params)
    assert r.status_code == 200, r.text
    return r.json()["data"]


@pytest.fixture
async def pair(make_user, as_user):
    amaka, bisi = await make_user("Amaka Nwosu"), await make_user("Bisi Ade")
    return amaka, bisi, await as_user(amaka), await as_user(bisi)


@pytest.fixture
def events(monkeypatch):
    sent = []

    async def fake(user_id, event_type, payload):
        sent.append((user_id, event_type, payload))
        return True

    monkeypatch.setattr(manager, "send_to_user", fake)
    return sent


async def test_two_people_share_one_chat_and_empty_ones_are_not_listed(pair):
    amaka, bisi, ca, cb = pair
    chat = await _open(ca, bisi)
    assert (await _open(cb, amaka))["id"] == chat["id"] == (await _open(ca, bisi))["id"]
    assert chat["other"]["name"] == "Bisi"  # never the surname
    assert (await _chats(ca))["items"] == [] and (await _chats(cb))["items"] == []


async def test_send_unread_and_read(pair, events, _no_push):
    amaka, bisi, ca, cb = pair
    chat = await _open(ca, bisi)
    await _send(ca, chat["id"], "  hi Bisi  ")
    second = await _send(ca, chat["id"], "are you there?")

    row = (await _chats(cb))["items"][0]
    assert row["unread_count"] == 2 and row["last_message"]["body"] == "are you there?" and row["other"]["name"] == "Amaka"
    assert (await _chats(ca))["items"][0]["unread_count"] == 0  # her own messages are never unread
    assert (await cb.get(f"{BASE}/chats/unread-count")).json()["data"] == {"count": 1}
    assert len((await _chats(cb, unread=True))["items"]) == 1 and (await _chats(ca, unread=True))["items"] == []

    msgs = (await cb.get(f"{BASE}/chats/{chat['id']}/messages")).json()["data"]["items"]
    assert [m["body"] for m in msgs] == ["are you there?", "hi Bisi"]

    # Live event to both people, a push only to the recipient.
    assert {u for u, t, _ in events if t == "community_message"} == {amaka.id, bisi.id}
    assert [(u, t, d["type"], d["conversation_id"]) for u, t, _, d in _no_push] == [(bisi.id, "Amaka", "community_message", chat["id"])] * 2

    await cb.post(f"{BASE}/chats/{chat['id']}/read", json={"message_id": second["id"]})
    assert (await cb.get(f"{BASE}/chats/unread-count")).json()["data"] == {"count": 0}
    # An older or an impossible "read up to" can't undo it or hide messages still to come.
    await cb.post(f"{BASE}/chats/{chat['id']}/read", json={"message_id": 1})
    await cb.post(f"{BASE}/chats/{chat['id']}/read", json={"message_id": 999999})
    assert (await _chats(cb))["items"][0]["unread_count"] == 0
    await _send(ca, chat["id"], "new one")
    assert (await _chats(cb))["items"][0]["unread_count"] == 1


async def test_retry_with_the_same_client_id_sends_once(pair, events, _no_push):
    _, bisi, ca, cb = pair
    chat = await _open(ca, bisi)
    body = {"client_id": "same-client-id", "body": "once"}
    first, again = [(await ca.post(f"{BASE}/chats/{chat['id']}/messages", json=body)).json()["data"] for _ in range(2)]
    assert first["id"] == again["id"] and len(_no_push) == 1
    assert len((await cb.get(f"{BASE}/chats/{chat['id']}/messages")).json()["data"]["items"]) == 1


async def test_outsiders_see_nothing(pair, make_user, as_user):
    _, bisi, ca, _ = pair
    chat = await _open(ca, bisi)
    sent = await _send(ca, chat["id"], "private")
    eve = await as_user(await make_user("Eve"))
    url = f"{BASE}/chats/{chat['id']}"
    assert (await eve.get(url)).status_code == 404
    assert (await eve.get(f"{url}/messages")).status_code == 404
    assert (await eve.post(f"{url}/read", json={"message_id": sent["id"]})).status_code == 404
    await _send(eve, chat["id"], status=404)
    assert (await _chats(eve))["items"] == []


async def test_block_stops_both_until_unblocked(pair):
    amaka, bisi, ca, cb = pair
    chat = await _open(ca, bisi)
    await _send(ca, chat["id"])
    for _ in range(2):  # idempotent
        assert (await cb.put(f"{BASE}/blocks/{amaka.id}")).status_code == 200
    await _send(ca, chat["id"], status=403)
    await _send(cb, chat["id"], status=403)
    mine, hers = [(await c.get(f"{BASE}/chats/{chat['id']}")).json()["data"] for c in (cb, ca)]
    assert (mine["blocked_by_me"], mine["can_message"]) == (True, False)
    assert (hers["blocked_by_me"], hers["can_message"]) == (False, False)
    # The blocked person can't lift it.
    await ca.delete(f"{BASE}/blocks/{bisi.id}")
    await ca.delete(f"{BASE}/blocks/{amaka.id}")
    await _send(ca, chat["id"], status=403)
    await cb.delete(f"{BASE}/blocks/{amaka.id}")
    await _send(ca, chat["id"])


async def test_blocked_member_cannot_open_a_new_chat(pair):
    amaka, bisi, ca, cb = pair
    await cb.put(f"{BASE}/blocks/{amaka.id}")
    await _open(ca, bisi, status=403)


async def test_only_active_mothers(pair, make_user, as_user, session_factory):
    amaka, _, ca, _ = pair
    nurse, gone = await make_user("Nurse Joy"), await make_user("Gone Girl")
    async with session_factory() as s:
        (await s.get(User, nurse.id)).user_type = UserTypeEnum.nurse
        (await s.get(User, gone.id)).account_status = AccountStatusEnum.suspended
        await s.commit()
    await _open(ca, nurse, status=404)
    await _open(ca, gone, status=404)
    await _open(ca, amaka, status=400)
    await _open(await as_user(nurse), amaka, status=403)


async def test_validation(pair, monkeypatch):
    _, bisi, ca, _ = pair
    chat = await _open(ca, bisi)
    await _send(ca, chat["id"], "   ", status=400)
    await _send(ca, chat["id"], "x" * 2001, status=400)
    await _send(ca, chat["id"], "", image_url="https://evil.example/x.png", status=400)
    from app.modules.community import router as router_mod
    monkeypatch.setattr(router_mod.settings, "CLOUDINARY_CLOUD_NAME", "demo")
    voice = await _send(ca, chat["id"], "", audio_url="https://res.cloudinary.com/demo/video/upload/v1/a.m4a", audio_ms=4200)
    assert voice["audio_ms"] == 4200


async def test_stage_is_only_shown_after_she_writes(pair, session_factory):
    _, bisi, ca, cb = pair
    async with session_factory() as s:
        (await s.get(User, bisi.id)).status = StatusEnum.newMom
        await s.commit()
    chat = await _open(ca, bisi)
    await _send(ca, chat["id"])
    assert chat["other_label"] == "Member"
    assert (await _chats(ca))["items"][0]["other_label"] == "Member"
    await _send(cb, chat["id"])
    assert (await _chats(ca))["items"][0]["other_label"].startswith("Mother • Postpartum")


async def test_paging_search_and_order(make_user, as_user):
    me = await make_user("Me Myself")
    c = await as_user(me)
    ids = []
    for name in ("Ada Obi", "Bola Ada", "Chi Eze"):
        chat = await _open(c, await make_user(name))
        await _send(c, chat["id"], f"note for {name.split()[0]}")
        ids.append(chat["id"])
    page = await _chats(c, limit=2)
    assert [i["id"] for i in page["items"]] == ids[:0:-1]
    rest = await _chats(c, limit=2, cursor=page["next_cursor"])
    assert [i["id"] for i in rest["items"]] == ids[:1] and rest["next_cursor"] is None
    assert [i["id"] for i in (await _chats(c, q="chi"))["items"]] == [ids[2]]
    assert [i["id"] for i in (await _chats(c, q="for bola"))["items"]] == [ids[1]]
    assert (await _chats(c, q="eze"))["items"] == []  # surnames are not searchable
    assert (await _chats(c, q="%"))["items"] == []

    for n in range(5):
        await _send(c, ids[0], f"m{n}")
    seen, cursor = [], None
    while True:
        r = (await c.get(f"{BASE}/chats/{ids[0]}/messages", params={"limit": 2, **({"cursor": cursor} if cursor else {})})).json()["data"]
        seen += [m["body"] for m in r["items"]]
        cursor = r["next_cursor"]
        if not cursor:
            break
    assert seen == ["m4", "m3", "m2", "m1", "m0", "note for Ada"]


async def test_deleting_an_account_removes_its_chats(pair, session_factory):
    amaka, bisi, ca, cb = pair
    chat = await _open(ca, bisi)
    sent = await _send(ca, chat["id"])
    await _send(cb, chat["id"])
    await cb.post(f"{BASE}/chats/{chat['id']}/read", json={"message_id": sent["id"]})
    await cb.put(f"{BASE}/blocks/{amaka.id}")
    async with session_factory() as s:
        await purge_user(s, await s.get(User, amaka.id))
        await s.commit()
    async with session_factory() as s:
        assert await s.get(User, amaka.id) is None
        for model in (CommunityConversation, CommunityBlock):
            assert (await s.execute(select(model))).first() is None
        if s.get_bind().dialect.name == "postgresql":  # SQLite doesn't apply ON DELETE here
            for model in (CommunityMessage, CommunityConversationRead):
                assert (await s.execute(select(model))).first() is None
    assert (await _chats(cb))["items"] == []


async def test_simultaneous_requests(pair, session_factory):
    """Needs real row locks, so it only runs against Postgres (TEST_POSTGRES_URL)."""
    async with session_factory() as s:
        if s.get_bind().dialect.name != "postgresql":
            pytest.skip("Postgres only")
    amaka, bisi, ca, cb = pair
    opened = await asyncio.gather(*[_open(c, u) for c, u in [(ca, bisi), (cb, amaka)] * 5])
    assert len({o["id"] for o in opened}) == 1
    chat_id = opened[0]["id"]
    retry = {"client_id": "retry-race-1", "body": "race"}
    results = await asyncio.gather(*[ca.post(f"{BASE}/chats/{chat_id}/messages", json=retry) for _ in range(6)],
                                   *[_send(c, chat_id, f"n{i}") for i, c in enumerate([ca, cb] * 8)])
    assert len({r.json()["data"]["id"] for r in results[:6]}) == 1
    msgs = (await ca.get(f"{BASE}/chats/{chat_id}/messages", params={"limit": 100})).json()["data"]["items"]
    assert len(msgs) == 17
    assert (await _chats(ca))["items"][0]["last_message"]["id"] == max(m["id"] for m in msgs)
    reads = await asyncio.gather(*[cb.post(f"{BASE}/chats/{chat_id}/read", json={"message_id": m["id"]}) for m in msgs])
    assert {r.status_code for r in reads} == {200}
    assert (await _chats(cb))["items"][0]["unread_count"] == 0
