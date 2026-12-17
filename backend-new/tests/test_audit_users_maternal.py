"""Audit fixes: stage/edd consistency, maternal birth/undo/partners/staff flags, partner invites, account deletion,
nurse applications, registration types and nurse ringing."""
from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import event, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.core.security import get_password_hash
from app.modules.account.models import UserSettings
from app.modules.admin.models import AccountReview, AdminNotification
from app.modules.calls.models import Call, CallStatusEnum
from app.modules.calls.schemas import CallRequest
from app.modules.calls.services.call_service import CallService, _participant_info
from app.modules.checkins.models import CheckinPreference
from app.modules.community.models import CommunityLike, CommunityPost
from app.modules.maternal.models import JournalEntry, MaternalConcern, PostpartumCheckin
from app.modules.notifications.models import NotificationLog
from app.modules.users.models import (AccountStatusEnum, EmergencyContact, EmergencyContactStatus, NurseProfile,
                                      StatusEnum, User, UserTypeEnum)
from tests.test_admin_staff import API, api, bearer, mail, make_staff, sign_in  # noqa: F401  (fixtures)

pytestmark = pytest.mark.anyio
M = "/api/v1/maternal"


@pytest.fixture
async def session_factory():
    """Like conftest's, but SQLite enforces foreign keys, as Postgres does (account deletion must not hit FK errors)."""
    engine = create_async_engine("sqlite+aiosqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})

    @event.listens_for(engine.sync_engine, "connect")
    def _fk_on(conn, _):
        conn.execute("PRAGMA foreign_keys=ON")

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    await engine.dispose()


async def _set(session_factory, user, **fields):
    async with session_factory() as s:
        u = await s.get(User, user.id)
        for k, v in fields.items():
            setattr(u, k, v)
        await s.commit()


async def _get(session_factory, user_id):
    async with session_factory() as s:
        return await s.get(User, user_id)


async def _connect(session_factory, mum, partner, updates=True, status=EmergencyContactStatus.connected):
    await _set(session_factory, partner, user_type=UserTypeEnum.partner)
    async with session_factory() as s:
        s.add(EmergencyContact(user_id=mum.id, contact_user_id=partner.id, relationship="Husband", status=status,
                               updates=updates))
        await s.commit()


# ------------------------------------------------------------------------------------------------- stage -------------
async def test_stage_uses_live_week_not_stale_snapshot(make_user, as_user, session_factory):
    mum = await make_user("Ada")
    start = datetime.now(timezone.utc) - timedelta(weeks=15, days=2)
    await _set(session_factory, mum, status=StatusEnum.pregnant, pregnancy_week="10 weeks", pregnancy_start_date=start)
    c = await as_user(mum)
    u = (await c.patch("/api/v1/users/stage", json={"trimester": 2})).json()["data"]["user"]
    assert u["pregnancyWeek"] == "15 weeks"  # was snapped to 13 from the stale "10 weeks"
    assert (await _get(session_factory, mum.id)).pregnancy_start_date.replace(tzinfo=timezone.utc) == start


async def test_stage_moves_and_clears_due_date(make_user, as_user, session_factory):
    mum = await make_user("Ada")
    c = await as_user(mum)
    await _set(session_factory, mum, status=StatusEnum.pregnant)
    edd = date.today() + timedelta(days=200)
    await c.put(f"{M}/pregnancy", json={"method": "single", "edd": edd.isoformat()})
    await c.patch("/api/v1/users/stage", json={"trimester": 3})
    p = (await c.get(f"{M}/pregnancy")).json()["data"]
    me = (await c.get("/api/v1/users/me")).json()["data"]["user"]
    assert p["week"] == 28 and me["pregnancyWeek"] == "28 weeks" and p["edd"] != edd.isoformat()
    await c.patch("/api/v1/users/stage", json={"status": "ttc"})
    u = await _get(session_factory, mum.id)
    assert u.edd is None and u.edd_method is None
    assert (await c.get(f"{M}/pregnancy")).json()["data"]["setup_complete"] is False


async def test_legacy_rider_is_a_mother(make_user, as_user, session_factory):
    mum = await make_user("Ada")
    await _set(session_factory, mum, user_type=UserTypeEnum.rider, status=StatusEnum.pregnant)
    c = await as_user(mum)
    assert (await c.get(f"{M}/pregnancy")).status_code == 200
    assert (await c.patch("/api/v1/users/stage", json={"trimester": 2})).status_code == 200


# ------------------------------------------------------------------------------------------------- birth -------------
async def test_birth_local_date_edit_keeps_undo_window_and_partners_hear(make_user, as_user, session_factory):
    mum, partner = await make_user("Ada Obi"), await make_user("Chidi")
    await _set(session_factory, mum, status=StatusEnum.pregnant)
    await _connect(session_factory, mum, partner)
    c = await as_user(mum)
    await c.put(f"{M}/pregnancy", json={"method": "single", "edd": (date.today() + timedelta(days=10)).isoformat()})

    # 00:30 local in UTC+1 is 23:30 UTC the day before: her baby's birthday is the local date.
    now = datetime.now(timezone.utc)
    local = (now + timedelta(hours=1) - timedelta(hours=30)).replace(hour=0, minute=30, second=0, microsecond=0)
    born_utc = local - timedelta(hours=1)
    r = await c.post(f"{M}/birth", json={"born_at": born_utc.isoformat(), "utc_offset_minutes": 60})
    assert r.status_code == 200, r.text
    u = await _get(session_factory, mum.id)
    assert u.birth_date == local.date()
    first_recorded = u.birth_recorded_at

    await c.post(f"{M}/birth", json={"hours_ago": 3})  # correcting the time
    assert (await _get(session_factory, mum.id)).birth_recorded_at == first_recorded

    async with session_factory() as s:
        told = (await s.execute(select(NotificationLog.title).where(NotificationLog.user_id == partner.id))).scalars().all()
    assert told.count("Her baby has arrived") == 1

    undo = await c.post(f"{M}/birth/undo", params={"today": date.today().isoformat()})
    assert undo.status_code == 200 and undo.json()["data"]["user"]["status"] == "pregnant"


async def test_undo_without_due_date_goes_back_to_setup(make_user, as_user, session_factory):
    mum = await make_user("Ada")
    await _set(session_factory, mum, status=StatusEnum.pregnant)
    c = await as_user(mum)
    await c.post(f"{M}/birth", json={"hours_ago": 5})
    u = (await c.post(f"{M}/birth/undo")).json()["data"]["user"]
    assert u["status"] == "pregnant" and u["pregnancy_setup_complete"] is False and u["edd"] is None
    assert (await c.get(f"{M}/pregnancy")).json()["data"]["setup_complete"] is False


async def test_bad_answer_types_are_400_not_500(make_user, as_user, session_factory):
    mum = await make_user("Ada")
    await _set(session_factory, mum, status=StatusEnum.pregnant)
    c = await as_user(mum)
    await c.post(f"{M}/birth", json={"hours_ago": 30})
    r = await c.put(f"{M}/postpartum/checkins/physical", json={"answers": {"overall": {"x": 1}, "rest": 3}})
    assert r.status_code == 400
    r = await c.put(f"{M}/postpartum/checkins/physical", json={"answers": {"overall": "about_same", "rest": True}})
    assert r.status_code == 400
    r = await c.put(f"{M}/readiness", json={"antenatal_visit": ["done"]})
    assert r.status_code in (400, 422) and r.status_code != 500


async def test_journal_blank_title_rejected(make_user, as_user, session_factory):
    mum = await make_user("Ada")
    c = await as_user(mum)
    assert (await c.post("/api/v1/journal", json={"title": "   ", "body": "x"})).status_code == 400
    e = (await c.post("/api/v1/journal", json={"title": "  Day 1 ", "body": "x"})).json()["data"]
    assert e["title"] == "Day 1"
    assert (await c.patch(f"/api/v1/journal/{e['id']}", json={"title": " "})).status_code == 400


# ------------------------------------------------------------------------------------------------- staff flags -------
async def test_danger_signs_reach_staff(make_user, as_user, session_factory, api, mail, make_staff):
    mum = await make_user("Ada Obi")
    await _set(session_factory, mum, status=StatusEnum.pregnant)
    c = await as_user(mum)
    assert (await c.post(f"{M}/concerns", json={"text": "I am bleeding heavily and dizzy"})).json()["data"]["level"] == "danger"
    await c.post(f"{M}/concerns", json={"text": "Just a little tired today"})
    await c.post(f"{M}/birth", json={"hours_ago": 30})
    await c.put(f"{M}/postpartum/checkins/physical",
                json={"answers": {"overall": "about_same", "symptoms": ["heavy_bleeding"], "rest": 3}})
    async with session_factory() as s:
        notes = (await s.execute(select(AdminNotification))).scalars().all()
    assert len(notes) == 2 and all(n.permission == "support.manage" and "bleeding" not in (n.body or "") for n in notes)

    await make_staff("care@lonimum.com", ["support.manage"])
    await make_staff("nope@lonimum.com", ["users.view"])
    h = bearer(await sign_in(api, mail, "care@lonimum.com"))
    data = (await api.get(f"{API}/maternal/concerns", headers=h)).json()["data"]
    assert data["total"] == 2 and {i["type"] for i in data["items"]} == {"concern", "checkin"}
    assert all(i["user_id"] == mum.id and i["user_name"] == "Ada Obi" for i in data["items"])
    page = (await api.get(f"{API}/maternal/concerns?page_size=1&page=2", headers=h)).json()["data"]
    assert len(page["items"]) == 1 and page["pages"] == 2
    mine = (await api.get(f"{API}/maternal/concerns?user={mum.id}", headers=h)).json()["data"]
    assert mine["total"] == 2
    other = (await api.get(f"{API}/maternal/concerns?user=nobody", headers=h)).json()["data"]
    assert other["total"] == 0 and other["items"] == []
    nope = bearer(await sign_in(api, mail, "nope@lonimum.com"))
    assert (await api.get(f"{API}/maternal/concerns", headers=nope)).status_code == 403


async def test_kyc_reviewer_can_open_nurse_tabs(make_user, session_factory, api, mail, make_staff):
    nurse = await make_user("Aisha")
    await _set(session_factory, nurse, user_type=UserTypeEnum.nurse)
    await make_staff("kyc2@lonimum.com", ["kyc.review"])
    h = bearer(await sign_in(api, mail, "kyc2@lonimum.com"))
    assert (await api.get(f"{API}/accounts/{nurse.id}/activity", headers=h)).status_code == 200
    assert (await api.get(f"{API}/accounts/{nurse.id}/reviews", headers=h)).status_code == 200


# ------------------------------------------------------------------------------------------------- partners ----------
async def test_invite_partner_rules(make_user, as_user, session_factory):
    mum = await make_user("Ada")
    await _set(session_factory, mum, status=StatusEnum.pregnant)
    c = await as_user(mum)
    assert (await c.post("/api/v1/users/invite-partner", json={"email": "Chidi.O@Example.com"})).status_code == 200
    async with session_factory() as s:
        p = (await s.execute(select(User).where(User.email == "chidi.o@example.com"))).scalar_one()
    assert p.status is None and p.user_type == UserTypeEnum.partner
    again = await c.post("/api/v1/users/invite-partner", json={"email": "CHIDI.o@example.com"})
    assert again.status_code == 200 and again.json()["message"] == "Invite sent again"

    other = await make_user("Bola")
    await _set(session_factory, other, status=StatusEnum.pregnant)
    r = await (await as_user(other)).post("/api/v1/users/invite-partner", json={"email": "chidi.o@example.com"})
    assert r.status_code == 400  # someone else's partner

    pc = await as_user(p)
    assert (await pc.post("/api/v1/users/invite-partner", json={"email": "x@example.com"})).status_code == 403


async def test_removing_a_partner_who_used_the_app_survives_foreign_keys(make_user, as_user, session_factory):
    mum, partner = await make_user("Ada"), await make_user("Chidi")
    await _connect(session_factory, mum, partner)
    async with session_factory() as s:
        post = CommunityPost(author_id=mum.id, body="hello")
        s.add(post)
        await s.flush()
        s.add_all([CommunityLike(post_id=post.id, user_id=partner.id), CheckinPreference(user_id=partner.id),
                   CommunityPost(author_id=partner.id, body="me too")])
        await s.commit()
        contact = (await s.execute(select(EmergencyContact))).scalar_one()
    r = await (await as_user(mum)).delete(f"/api/v1/users/emergency-contacts/{contact.id}")
    assert r.status_code == 200, r.text
    assert await _get(session_factory, partner.id) is None


async def test_delete_my_account(make_user, as_user, session_factory):
    mum, partner, nurse = await make_user("Ada"), await make_user("Chidi"), await make_user("Aisha")
    await _set(session_factory, mum, status=StatusEnum.pregnant, password=get_password_hash("secret-pass"))
    await _set(session_factory, nurse, user_type=UserTypeEnum.nurse)
    await _connect(session_factory, mum, partner)
    c = await as_user(mum)
    await c.post("/api/v1/journal", json={"title": "Day 1"})
    await c.post(f"{M}/concerns", json={"text": "feeling low"})
    async with session_factory() as s:
        s.add_all([Call(caller_id=mum.id, receiver_id=nurse.id, status=CallStatusEnum.ENDED, room_name="r", kind="nurse"),
                   CheckinPreference(user_id=mum.id)])
        await s.commit()

    assert (await c.request("DELETE", "/api/v1/account", json={"password": "wrong"})).status_code == 400
    r = await c.request("DELETE", "/api/v1/account", json={"password": "secret-pass"})
    assert r.status_code == 200, r.text
    assert await _get(session_factory, mum.id) is None and await _get(session_factory, partner.id) is None
    assert await _get(session_factory, nurse.id) is not None
    async with session_factory() as s:
        for model in (JournalEntry, MaternalConcern, Call, EmergencyContact):
            assert (await s.execute(select(model))).first() is None


# ------------------------------------------------------------------------------------------------- nurses ------------
async def test_nurse_application_gate(make_user, as_user, session_factory):
    files = {"photo": ("p.jpg", b"x"), "license": ("l.pdf", b"x"), "id": ("i.pdf", b"x")}
    form = {"years_of_experience": "3", "gender": "Female", "licenseNumber": "RN-1"}
    mum = await make_user("Ada")
    await _set(session_factory, mum, status=StatusEnum.pregnant)
    assert (await (await as_user(mum)).post("/api/v1/users/profile/nurse", data=form, files=files)).status_code == 403
    partner = await make_user("Chidi")
    await _set(session_factory, partner, user_type=UserTypeEnum.partner)
    assert (await (await as_user(partner)).post("/api/v1/users/profile/nurse", data=form, files=files)).status_code == 403
    approved = await make_user("Aisha")
    await _set(session_factory, approved, user_type=UserTypeEnum.nurse, account_status=AccountStatusEnum.active)
    assert (await (await as_user(approved)).post("/api/v1/users/profile/nurse", data=form, files=files)).status_code == 403


async def test_nurse_resubmission_after_rejection_goes_back_to_pending(make_user, as_user, session_factory, monkeypatch):
    import cloudinary.uploader
    monkeypatch.setattr(cloudinary.uploader, "upload", lambda *a, **k: {"secure_url": "https://res.cloudinary.com/x/y.jpg"})
    files = {"photo": ("p.jpg", b"x"), "license": ("l.pdf", b"x"), "id": ("i.pdf", b"x")}
    form = {"years_of_experience": "3", "gender": "Female", "licenseNumber": "RN-1"}
    nurse = await make_user("Aisha")
    await _set(session_factory, nurse, user_type=UserTypeEnum.nurse, account_status=AccountStatusEnum.suspended)
    async with session_factory() as s:
        s.add(AccountReview(user_id=nurse.id, action="rejected", reason="Blurry licence"))
        await s.commit()
    c = await as_user(nurse)
    me = (await c.get("/api/v1/users/me")).json()["data"]["user"]
    assert me["review"] == {"state": "rejected", "reason": "Blurry licence"}
    r = await c.post("/api/v1/users/profile/nurse", data=form, files=files)
    assert r.status_code == 200, r.text
    assert (await _get(session_factory, nurse.id)).account_status == AccountStatusEnum.pending
    assert (await c.get("/api/v1/users/me")).json()["data"]["user"]["review"] == {"state": "pending", "reason": None}
    async with session_factory() as s:  # the rejection is closed by a "resubmitted" record (admin shows it pending)
        actions = (await s.execute(select(AccountReview.action).where(AccountReview.user_id == nurse.id)
                                   .order_by(AccountReview.id))).scalars().all()
    assert actions == ["rejected", "resubmitted"]
    # Changes requested on a pending application: /me says so with the reason, until she resubmits.
    async with session_factory() as s:
        s.add(AccountReview(user_id=nurse.id, action="changes_requested", reason="Re-upload ID"))
        await s.commit()
    assert (await c.get("/api/v1/users/me")).json()["data"]["user"]["review"] == {"state": "changes_requested", "reason": "Re-upload ID"}
    fresh = await make_user("New Nurse")  # signed up with no maternal stage
    assert (await (await as_user(fresh)).post("/api/v1/users/profile/nurse", data=form, files=files)).status_code == 200


async def test_register_cannot_pick_admin(api):
    body = {"name": "X", "email": "x1@example.com", "password": "password123"}
    assert (await api.post("/api/v1/auth/register", json={**body, "userType": "admin"})).status_code == 400


async def test_ringing_respects_incoming_calls_setting_and_rides_off(make_user, session_factory, monkeypatch):
    from app.core.config import settings
    a, b = await make_user("On"), await make_user("Off")
    for n in (a, b):
        await _set(session_factory, n, user_type=UserTypeEnum.nurse, is_online=True, account_status=AccountStatusEnum.active)
    async with session_factory() as s:
        s.add(UserSettings(user_id=b.id, prefs={"incoming_calls": False}))
        await s.commit()
        assert await CallService._available_nurses(s) == [a.id]
        monkeypatch.setattr(settings, "RIDES_ENABLED", False)
        with pytest.raises(Exception) as e:
            await CallService._resolve_receiver(s, a.id, CallRequest(ride_id=1))
        assert getattr(e.value, "status_code", None) == 404


async def test_nurse_photo_falls_back_to_application_photo(make_user, session_factory):
    nurse = await make_user("Aisha")
    await _set(session_factory, nurse, user_type=UserTypeEnum.nurse)
    async with session_factory() as s:
        s.add(NurseProfile(user_id=nurse.id, years_of_experience=2, hospital_affiliation="H",
                           verification_documents={"photo": "https://res.cloudinary.com/x/me.jpg"}))
        await s.commit()
    from sqlalchemy.orm import selectinload
    async with session_factory() as s:
        u = (await s.execute(select(User).options(selectinload(User.nurse_profile), selectinload(User.driver_profile))
                             .where(User.id == nurse.id))).scalar_one()
    assert _participant_info(u).profile_picture == "https://res.cloudinary.com/x/me.jpg"


async def test_suspended_mother_is_locked_out(make_user, session_factory, api):
    from fastapi import HTTPException
    from fastapi.security import HTTPAuthorizationCredentials
    from app.api.deps import get_current_user
    from app.core.security import create_access_token
    mum, nurse = await make_user("Ada"), await make_user("Aisha")
    await _set(session_factory, mum, status=StatusEnum.pregnant, account_status=AccountStatusEnum.suspended,
               password=get_password_hash("secret-pass"), email="ada.s@example.com")
    await _set(session_factory, nurse, user_type=UserTypeEnum.nurse, account_status=AccountStatusEnum.suspended)
    async with session_factory() as s:
        with pytest.raises(HTTPException) as e:
            await get_current_user(HTTPAuthorizationCredentials(scheme="Bearer", credentials=create_access_token(subject=mum.id)), s)
        assert e.value.status_code == 403
        assert (await get_current_user(HTTPAuthorizationCredentials(
            scheme="Bearer", credentials=create_access_token(subject=nurse.id)), s)).id == nurse.id
    r = await api.post("/api/v1/auth/login", json={"email": "ada.s@example.com", "password": "secret-pass"})
    assert r.status_code == 403
