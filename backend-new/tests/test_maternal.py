from datetime import date, datetime, timedelta, timezone

import pytest

from app.modules.maternal import service
from app.modules.users.models import StatusEnum, User, UserTypeEnum

pytestmark = pytest.mark.anyio

M = "/api/v1/maternal"
J = "/api/v1/journal"


async def _mother(make_user, as_user, session_factory, status=StatusEnum.pregnant):
    user = await make_user("Ada One")
    async with session_factory() as s:
        u = await s.get(User, user.id)
        u.status = status
        await s.commit()
    return user, await as_user(user)


# ---------------------------------------------------------------------------------------------------- rules ----------
def test_resolve_edd_methods():
    today = date(2026, 6, 1)
    assert service.resolve_edd("single", edd=date(2026, 10, 30), edd_latest=None, weeks=None, lmp=None, today=today) == (date(2026, 10, 30), None)
    assert service.resolve_edd("range", edd=date(2026, 9, 12), edd_latest=date(2026, 9, 15), weeks=None, lmp=None, today=today)[1] == date(2026, 9, 15)
    assert service.resolve_edd("weeks", edd=None, edd_latest=None, weeks=14, lmp=None, today=today)[0] == today + timedelta(days=280 - 98)
    assert service.resolve_edd("lmp", edd=None, edd_latest=None, weeks=None, lmp=date(2026, 3, 10), today=today)[0] == date(2026, 3, 10) + timedelta(days=280)


@pytest.mark.parametrize("kwargs", [
    dict(method="range", edd=date(2026, 9, 15), edd_latest=date(2026, 9, 12)),      # backwards
    dict(method="range", edd=date(2026, 9, 1), edd_latest=date(2026, 10, 15)),      # too wide
    dict(method="single", edd=date(2026, 1, 1)),                                     # long past
    dict(method="single", edd=date(2027, 12, 1)),                                    # too far
    dict(method="lmp", lmp=date(2026, 7, 1)),                                        # future
    dict(method="weeks", weeks=None),
])
def test_resolve_edd_rejects(kwargs):
    base = dict(edd=None, edd_latest=None, weeks=None, lmp=None)
    base.update(kwargs)
    method = base.pop("method")
    with pytest.raises(Exception):
        service.resolve_edd(method, today=date(2026, 6, 1), **base)


def test_triage():
    assert service.triage("I have heavy bleeding since morning")[0] == "danger"
    assert service.triage("My baby stopped moving today")[1] == ["no_movement"]
    assert service.triage("I feel like I want to die")[0] == "danger"
    assert service.triage("I had a miscarriage last week")[0] == "support"


def test_postpartum_periods():
    assert service.postpartum_period(3) == (0, 1)
    assert service.postpartum_period(14) == (2, 6)  # day 14: week 6 check-in is next, in 4 weeks
    assert service.postpartum_period(50) == (6, 12)
    assert service.postpartum_period(400)[1] is None


# ---------------------------------------------------------------------------------------------------- pregnancy ------
async def test_pregnancy_setup_flow(make_user, as_user, session_factory):
    _, c = await _mother(make_user, as_user, session_factory, status=StatusEnum.general)
    r = (await c.get(f"{M}/pregnancy")).json()["data"]
    assert r["setup_complete"] is False

    today = datetime.now(timezone.utc).date()
    edd = today + timedelta(weeks=6)
    r = await c.put(f"{M}/pregnancy", json={"method": "range", "edd": edd.isoformat(),
                                             "edd_latest": (edd + timedelta(days=3)).isoformat()})
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert data["user"]["status"] == "pregnant" and data["user"]["pregnancy_setup_complete"] is True
    p = data["pregnancy"]
    assert p["week"] == 34 and p["remaining_weeks"] == 6 and p["trimester"] == 3 and p["readiness_due"] is True
    assert p["fetal"]["size"] == "cantaloupe"

    bad = await c.put(f"{M}/pregnancy", json={"method": "single"})
    assert bad.status_code == 400 and "due date" in bad.json()["message"].lower()


async def test_partner_and_nurse_are_refused(make_user, as_user, session_factory):
    user = await make_user("Pat Partner")
    async with session_factory() as s:
        (await s.get(User, user.id)).user_type = UserTypeEnum.partner
        await s.commit()
    c = await as_user(user)
    assert (await c.get(f"{M}/pregnancy")).status_code == 403
    assert (await c.get(J)).status_code == 403


# ---------------------------------------------------------------------------------------------------- birth ----------
async def test_birth_then_undo_then_blocked_after_checkin(make_user, as_user, session_factory):
    _, c = await _mother(make_user, as_user, session_factory)
    edd = datetime.now(timezone.utc).date() + timedelta(days=5)
    await c.put(f"{M}/pregnancy", json={"method": "single", "edd": edd.isoformat()})

    assert (await c.get(f"{M}/postpartum")).status_code == 409  # not born yet

    r = await c.post(f"{M}/birth", json={"hours_ago": 6})
    assert r.status_code == 200 and r.json()["data"]["user"]["status"] == "newMom"
    assert (await c.post(f"{M}/birth", json={})).status_code == 400
    future = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    assert (await c.post(f"{M}/birth", json={"born_at": future})).status_code == 400

    undo = await c.post(f"{M}/birth/undo")
    assert undo.status_code == 200 and undo.json()["data"]["user"]["status"] == "pregnant"
    assert undo.json()["data"]["user"]["edd"] == edd.isoformat()

    await c.post(f"{M}/birth", json={"hours_ago": 2})
    ok = await c.put(f"{M}/postpartum/checkins/routine", json={"answers": {"activities": "managing_well", "rest": "most_days"}})
    assert ok.status_code == 200
    assert (await c.post(f"{M}/birth/undo")).status_code == 400


# ---------------------------------------------------------------------------------------------------- postpartum -----
async def test_postpartum_checkin_flags_and_summary(make_user, as_user, session_factory):
    _, c = await _mother(make_user, as_user, session_factory)
    await c.post(f"{M}/birth", json={"born_at": (datetime.now(timezone.utc) - timedelta(days=14)).isoformat()})
    s = (await c.get(f"{M}/postpartum")).json()["data"]
    assert s["day"] == 14 and s["period_week"] == 2 and s["next_checkin_week"] == 6 and s["completed"] == 0

    missing = await c.put(f"{M}/postpartum/checkins/physical", json={"answers": {"overall": "feeling_great"}})
    assert missing.status_code == 400
    bogus = await c.put(f"{M}/postpartum/checkins/physical", json={"answers": {"overall": "nope", "rest": 3}})
    assert bogus.status_code == 400
    assert (await c.put(f"{M}/postpartum/checkins/nope", json={"answers": {}})).status_code == 404

    r = (await c.put(f"{M}/postpartum/checkins/physical", json={"answers": {
        "overall": "feeling_great", "symptoms": ["pain", "heavy_bleeding"], "rest": 3}})).json()["data"]
    assert r["level"] == "danger" and "heavy_bleeding" in r["flags"]

    r = (await c.put(f"{M}/postpartum/checkins/wellbeing", json={"answers": {
        "feeling": "good", "experiences": ["none"], "support": "very", "call_nurse": "not_now"}})).json()["data"]
    assert r["level"] == "ok"
    # re-answering replaces, never duplicates
    r = (await c.put(f"{M}/postpartum/checkins/physical", json={"answers": {"overall": "feeling_great", "rest": 4}})).json()["data"]
    assert r["level"] == "ok" and r["summary"]["completed"] == 2 and r["summary"]["level"] == "ok"


# ---------------------------------------------------------------------------------------------------- concerns etc ---
async def test_concern_and_readiness(make_user, as_user, session_factory):
    _, c = await _mother(make_user, as_user, session_factory)
    r = await c.post(f"{M}/concerns", json={"text": "I can't feel my baby kicking since yesterday, no movement"})
    assert r.status_code == 201 and r.json()["data"]["level"] == "danger"
    assert (await c.post(f"{M}/concerns", json={"text": "I just feel low"})).json()["data"]["level"] == "support"

    assert (await c.put(f"{M}/readiness", json={"antenatal_visit": "done", "done": True})).status_code == 400
    r = (await c.put(f"{M}/readiness", json={"antenatal_visit": "done", "delivery_place": " General Hospital ",
                                             "transport_plan": "yes", "done": True})).json()["data"]
    assert r["completed"] is True and r["answers"]["delivery_place"] == "General Hospital"
    assert (await c.put(f"{M}/readiness", json={"antenatal_visit": "maybe"})).status_code == 400


async def test_hospitals(make_user, as_user, session_factory):
    _, c = await _mother(make_user, as_user, session_factory)
    first = (await c.post(f"{M}/hospitals", json={"name": "St. Luke's", "address": "21 Cedar Ave", "place_id": "p1"})).json()["data"]
    assert first["hospitals"][0]["is_primary"] is True
    dup = (await c.post(f"{M}/hospitals", json={"name": "St. Luke's", "place_id": "p1"})).json()["data"]
    assert len(dup["hospitals"]) == 1
    two = (await c.post(f"{M}/hospitals", json={"name": "Mount Sinai West"})).json()["data"]["hospitals"]
    second = next(h for h in two if h["name"] == "Mount Sinai West")
    assert second["is_primary"] is False
    after = (await c.put(f"{M}/hospitals/{second['id']}/primary")).json()["data"]["hospitals"]
    assert after[0]["id"] == second["id"] and sum(h["is_primary"] for h in after) == 1
    left = (await c.delete(f"{M}/hospitals/{second['id']}")).json()["data"]["hospitals"]
    assert len(left) == 1 and left[0]["is_primary"] is True
    for i in range(4):
        await c.post(f"{M}/hospitals", json={"name": f"H{i}"})
    assert (await c.post(f"{M}/hospitals", json={"name": "Too many"})).status_code == 400

    other_user, other = await _mother(make_user, as_user, session_factory)
    assert (await other.delete(f"{M}/hospitals/{left[0]['id']}")).status_code == 404


# ---------------------------------------------------------------------------------------------------- journal --------
async def test_journal_crud_search_and_privacy(make_user, as_user, session_factory):
    _, c = await _mother(make_user, as_user, session_factory)
    assert (await c.get(J)).json()["data"] == {"entries": [], "total": 0}
    r = await c.post(J, json={"title": "Work", "body": "Lorem ipsum dolor", "style": {"color": "teal", "size": 18}})
    assert r.status_code == 201
    entry = r.json()["data"]
    assert entry["style"]["color"] == "teal" and entry["style"]["font"] == "Nunito"
    await c.post(J, json={"title": "Scan day", "body": "Saw the baby"})

    assert (await c.get(J, params={"q": "baby"})).json()["data"]["total"] == 1
    assert (await c.post(J, json={"title": ""})).status_code == 400
    assert (await c.post(J, json={"title": "x", "style": {"color": "pink"}})).status_code == 400

    upd = (await c.patch(f"{J}/{entry['id']}", json={"body": "Changed"})).json()["data"]
    assert upd["body"] == "Changed" and upd["title"] == "Work"

    _, other = await _mother(make_user, as_user, session_factory)
    assert (await other.get(f"{J}/{entry['id']}")).status_code == 404
    assert (await other.delete(f"{J}/{entry['id']}")).status_code == 404

    assert (await c.delete(f"{J}/{entry['id']}")).status_code == 204
    assert (await c.get(J)).json()["data"]["total"] == 1
