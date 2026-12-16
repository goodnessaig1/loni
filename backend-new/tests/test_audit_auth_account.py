"""Auth hardening: verify-email never hands out a token without a real code, OTP guessing is capped,
emails match case-insensitively, and an already-set-up partner can't be re-announced with a bad code."""
import pytest
from sqlalchemy import select

from app.core.security import get_password_hash
from app.modules.auth import router as auth_router
from app.modules.auth import service as auth_service
from app.modules.auth.models import Otp
from app.modules.notifications.models import NotificationLog
from app.modules.users.models import EmergencyContact, User, UserTypeEnum

pytestmark = pytest.mark.anyio


@pytest.fixture(autouse=True)
def _no_email(monkeypatch):
    async def _noop(*a, **k):
        return None
    monkeypatch.setattr(auth_service, "send_otp_email", _noop)
    monkeypatch.setattr(auth_router, "send_inviter_connection_success_email", _noop)
    monkeypatch.setattr(auth_router, "send_partner_connection_success_email", _noop)


async def _code(session_factory, email, type_):
    async with session_factory() as s:
        return (await s.execute(select(Otp.otp).where(Otp.email == email, Otp.type == type_))).scalars().first()


async def test_verify_email_with_wrong_code_on_verified_account_gives_no_token(make_user, as_user, session_factory):
    victim = await make_user("Victim")
    async with session_factory() as s:
        (await s.get(User, victim.id)).is_email_verified = True
        await s.commit()
    c = await as_user(victim)
    r = await c.post("/api/v1/auth/verify-email", json={"email": victim.email, "otp": "0000", "type": "email_verification"})
    assert r.status_code == 200
    assert not (r.json().get("data") or {}).get("token")


async def test_verify_email_with_real_code_signs_in(make_user, as_user, session_factory):
    user = await make_user("New")
    c = await as_user(user)
    assert (await c.post("/api/v1/auth/resend-otp", json={"email": user.email, "type": "email_verification"})).status_code == 200
    code = await _code(session_factory, user.email, "email_verification")
    r = await c.post("/api/v1/auth/verify-email", json={"email": user.email, "otp": code, "type": "email_verification"})
    assert r.status_code == 200 and r.json()["data"]["token"]


async def test_nurse_sign_up_verifies_email_and_signs_in(make_user, as_user, session_factory):
    """A new nurse's code check must not crash: /auth/verify-email reads her nurse profile when it builds the user."""
    c = await as_user(await make_user("Anyone"))   # any client; register / verify need no sign-in
    email = "new.nurse@example.com"
    r = await c.post("/api/v1/auth/register", json={"name": "New Nurse", "email": email, "password": "nurse-pass-1",
                                                   "phone": "+15550001111", "userType": "nurse"})
    assert r.status_code == 200
    code = await _code(session_factory, email, "email_verification")
    r = await c.post("/api/v1/auth/verify-email", json={"email": email, "otp": code, "type": "email_verification"})
    assert r.status_code == 200, r.text
    user = r.json()["data"]["user"]
    assert r.json()["data"]["token"] and user["user_type"] == "nurse" and user["account_status"] == "pending"


async def test_reset_password_code_cannot_be_brute_forced(make_user, as_user, session_factory):
    user = await make_user("Target")
    c = await as_user(user)
    assert (await c.post("/api/v1/auth/forgot-password", json={"email": user.email})).status_code == 200
    real = await _code(session_factory, user.email, "reset_password")
    wrong = [f"{i:04d}" for i in range(10_000) if f"{i:04d}" != real]
    statuses = []
    for guess in wrong[:6]:
        statuses.append((await c.post("/api/v1/auth/reset-password",
                                      json={"email": user.email, "otp": guess, "newPassword": "hacked-pass-1"})).status_code)
    assert statuses[:5] == [400] * 5 and statuses[5] == 429
    # the code was thrown away: even the right one no longer works
    r = await c.post("/api/v1/auth/reset-password", json={"email": user.email, "otp": real, "newPassword": "hacked-pass-1"})
    assert r.status_code in (400, 429)
    async with session_factory() as s:
        assert (await s.get(User, user.id)).password == "x"


async def test_login_and_register_ignore_email_case(make_user, as_user, session_factory):
    user = await make_user("Mixed")
    async with session_factory() as s:
        u = await s.get(User, user.id)
        u.email = "Nurse.Joy@Example.com"   # an account stored before emails were lower-cased
        u.password = get_password_hash("correct-horse-1")
        await s.commit()
    c = await as_user(user)
    r = await c.post("/api/v1/auth/login", json={"email": "nurse.joy@example.com", "password": "correct-horse-1"})
    assert r.status_code == 200 and r.json()["data"]["token"]
    r = await c.post("/api/v1/auth/register", json={"name": "Dup", "email": "NURSE.JOY@example.com", "password": "another-pass"})
    assert r.status_code == 400


async def test_partner_setup_matches_invited_email_whatever_the_case(make_user, as_user, session_factory):
    mum = await make_user("Amara")
    partner = await make_user("Invited")
    async with session_factory() as s:
        p = await s.get(User, partner.id)
        p.user_type = UserTypeEnum.partner
        p.email = "David.O@Example.com"
        s.add(EmergencyContact(user_id=mum.id, contact_user_id=partner.id, relationship="Husband"))
        await s.commit()
    c = await as_user(partner)
    r = await c.post("/api/v1/auth/setup-partner", json={"email": "david.o@example.com", "password": "brand-new-pass"})
    assert r.status_code == 200  # phone is optional now
    code = await _code(session_factory, "david.o@example.com", "phone_verification")
    r = await c.post("/api/v1/auth/verify-partner-setup", json={"email": "david.o@example.com", "otp": code})
    assert r.status_code == 200

    # Already set up: a wrong code is rejected, and she is not told "partner joined" again.
    r = await c.post("/api/v1/auth/verify-partner-setup", json={"email": "david.o@example.com", "otp": "0000" if code != "0000" else "1111"})
    assert r.status_code == 400
    async with session_factory() as s:
        logs = (await s.execute(select(NotificationLog.type).where(NotificationLog.user_id == mum.id))).scalars().all()
        assert logs == ["partner_connected"]
