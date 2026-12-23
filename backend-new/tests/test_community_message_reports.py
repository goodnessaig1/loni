"""Reporting a private chat message, and what staff can see and do about it."""
import asyncio

import pytest

from app.modules.users.models import User
from app.modules.users.purge import purge_user
from tests.test_admin_staff import API, api, bearer, mail, make_staff, sign_in  # noqa: F401  (fixtures)
from tests.test_community_chats import BASE, _open, _send, pair  # noqa: F401

pytestmark = pytest.mark.anyio


async def _report(c, chat_id, message_id, status=200, **body):
    r = await c.post(f"{BASE}/chats/{chat_id}/messages/{message_id}/report", json={"reason": "harassment", **body})
    assert r.status_code == status, r.text
    return r.json()


@pytest.fixture
async def mod(api, mail, make_staff):
    await make_staff("mod@lonimum.com", ["community.moderate"])
    return bearer(await sign_in(api, mail, "mod@lonimum.com"))


async def test_only_a_received_message_in_your_own_chat_can_be_reported(pair, make_user, as_user):
    amaka, bisi, ca, cb = pair
    chat = (await _open(ca, bisi))["id"]
    msg = (await _send(ca, chat, "rude"))["id"]
    outsider = await make_user("Chi Obi")
    co = await as_user(outsider)
    other_chat = (await _open(co, bisi))["id"]

    await _report(ca, chat, msg, 400)                       # her own message
    await _report(co, chat, msg, 404)                       # not in this chat
    await _report(co, other_chat, msg, 404)                 # a message from someone else's chat
    await _report(cb, chat, 999, 404)
    await _report(cb, chat, msg, 400, reason="nonsense")
    await _report(cb, chat, msg)


async def test_reporting_works_after_blocking_and_twice_updates_the_reason(api, mod, pair):
    amaka, bisi, ca, cb = pair
    chat = (await _open(ca, bisi))["id"]
    msg = (await _send(ca, chat, "rude"))["id"]
    assert (await cb.put(f"{BASE}/blocks/{amaka.id}")).status_code == 200
    await _report(cb, chat, msg)
    assert "updated" in (await _report(cb, chat, msg, reason="spam", note="  sells pills "))["message"]
    data = (await api.get(f"{API}/community/messages", headers=mod)).json()["data"]
    assert data["total"] == 1 and data["items"][0]["reason"] == "spam" and data["counts"]["new"] == 1


async def test_staff_see_the_reported_message_only_and_never_the_reporter(api, mod, pair):
    amaka, bisi, ca, cb = pair
    chat = (await _open(ca, bisi))["id"]
    await _send(ca, chat, "earlier private detail")
    await _send(cb, chat, "my own reply")
    msg = (await _send(ca, chat, "rude words"))["id"]
    await _report(cb, chat, msg, note="please help")
    row = (await api.get(f"{API}/community/messages", headers=mod)).json()["data"]["items"][0]
    r = await api.get(f"{API}/community/messages/{row['id']}", headers=mod)
    d = r.json()["data"]
    assert d["message"]["body"] == "rude words" and d["note"] == "please help" and d["sender_account"]["id"] == amaka.id
    assert d["sender_account"]["reports"] == 1 and d["can_open_account"] is False
    for hidden in ("earlier private detail", "my own reply", bisi.id, "Bisi"):
        assert hidden not in r.text


async def test_decisions_and_permissions(api, mail, make_staff, mod, pair):
    amaka, bisi, ca, cb = pair
    chat = (await _open(ca, bisi))["id"]
    await _report(cb, chat, (await _send(ca, chat, "rude"))["id"])
    rid = (await api.get(f"{API}/community/messages", headers=mod)).json()["data"]["items"][0]["id"]
    url = f"{API}/community/messages/{rid}"
    assert (await api.post(f"{url}/action", headers=mod, json={"action": "resolve"})).status_code == 400  # needs a note
    assert (await api.post(f"{url}/action", headers=mod, json={"action": "resolve", "note": "Suspended"})).status_code == 200
    d = (await api.get(url, headers=mod)).json()["data"]
    assert d["status"] == "resolved" and d["staff_note"] == "Suspended" and d["decided_by"] == "Test Person"
    assert (await api.get(f"{API}/community/messages?tab=new", headers=mod)).json()["data"]["items"] == []

    await make_staff("rides@lonimum.com", ["rides.view"])
    other = bearer(await sign_in(api, mail, "rides@lonimum.com"))
    for r in (await api.get(f"{API}/community/messages", headers=other), await api.get(url, headers=other),
              await api.post(f"{url}/action", headers=other, json={"action": "dismiss"})):
        assert r.status_code == 403
    assert (await cb.get(url)).status_code in (401, 403)  # a member is not staff
    assert (await api.get(f"{API}/community/messages/999", headers=mod)).status_code == 404


async def test_staff_are_notified_once(api, mod, pair):
    amaka, bisi, ca, cb = pair
    chat = (await _open(ca, bisi))["id"]
    msg = (await _send(ca, chat, "rude"))["id"]
    await _report(cb, chat, msg)
    await _report(cb, chat, msg, reason="spam")
    text = (await api.get(f"{API}/notifications", headers=mod)).text
    assert text.count("Chat message reported") == 1 and "/community/messages/" in text


async def test_double_tap_makes_one_report(api, mod, pair, session_factory):
    async with session_factory() as s:
        if s.get_bind().dialect.name != "postgresql":
            pytest.skip("needs TEST_POSTGRES_URL")
    amaka, bisi, ca, cb = pair
    chat = (await _open(ca, bisi))["id"]
    msg = (await _send(ca, chat, "rude"))["id"]
    await asyncio.gather(*[_report(cb, chat, msg) for _ in range(5)])
    assert (await api.get(f"{API}/community/messages", headers=mod)).json()["data"]["total"] == 1


async def test_deleting_an_account_with_a_report(pair, session_factory):
    amaka, bisi, ca, cb = pair
    chat = (await _open(ca, bisi))["id"]
    await _report(cb, chat, (await _send(ca, chat, "rude"))["id"])
    async with session_factory() as s:
        await purge_user(s, await s.get(User, bisi.id))
        await s.commit()
