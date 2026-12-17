from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from sqlalchemy import delete, func
from app.modules.users.models import User
from app.modules.auth.models import Otp
from app.core.security import verify_password, create_access_token, get_password_hash
from fastapi import HTTPException, status
from app.utils.generateId import generate_id
from app.modules.auth.schemas import RegisterRequest
from app.modules.auth.email_service import send_otp_email
from app.utils.user_enrichment import calculate_pregnancy_start_date, enrich_user_data
from datetime import datetime, timedelta, timezone
import secrets
from app.core import ratelimit
from app.core.config import settings

# A 4-digit code has 10,000 values: without a cap on wrong guesses, anyone could reset any password by trying
# them all within the 10 minutes a code lives. After this many wrong codes the code is thrown away.
OTP_MAX_FAILURES = 5
OTP_FAILURE_WINDOW_SECONDS = 15 * 60


def _new_code() -> str:
    return f"{secrets.randbelow(10_000):04d}"


def _dev_print(email: str, code: str) -> None:
    # Codes are printed only where no email provider is configured (local development), never into production logs.
    if not settings.BREVO_API_KEY:
        print(f"\n==========================================\n   OTP FOR {email} IS: {code}\n==========================================\n")


async def get_user_by_email(db: AsyncSession, email: str):
    """Exact match first, then case-insensitive (accounts created before emails were lower-cased).

    The nurse / driver profiles are loaded up front: enrich_user_data reads them, and a lazy load on an
    async session raises MissingGreenlet (it broke /auth/verify-email for every nurse sign-up)."""
    profiles = (selectinload(User.nurse_profile), selectinload(User.driver_profile))
    user = (await db.execute(select(User).where(User.email == email).options(*profiles))).scalars().first()
    if user is None and email:
        user = (await db.execute(
            select(User).where(func.lower(User.email) == email.strip().lower()).options(*profiles)
        )).scalars().first()
    return user

async def authenticate_user(db: AsyncSession, email: str, password: str) -> dict:
    user = await get_user_by_email(db, email)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if not verify_password(password, str(user.password)): # type: ignore
        raise HTTPException(status_code=401, detail="Invalid email or password")
    from app.api.deps import is_suspended_member
    if is_suspended_member(user):
        raise HTTPException(status_code=403, detail="Your account has been suspended. Please contact LONI support.")
    
    token = create_access_token(subject=user.id)
    return {"token": token}

# Account types anyone may sign up as. Staff live in their own tables (never `admin` here), partners only come from a
# mother's invite, and drivers only while ride dispatch is on. Nurses still need admin approval to take calls.
def _self_signup_types():
    from app.core.config import settings
    allowed = {None, "user", "rider", "nurse"}
    if settings.RIDES_ENABLED:
        allowed.add("driver")
    return allowed


async def register_new_user(db: AsyncSession, data: RegisterRequest) -> dict:
    requested = data.userType.value if data.userType else None
    if requested not in _self_signup_types():
        raise HTTPException(status_code=400, detail="This account type can't be created by signing up")
    existing_user = await get_user_by_email(db, data.email)
    if existing_user:
        raise HTTPException(status_code=400, detail="User with this email already exists")
    
    start_date = None
    if data.status:
        start_date = calculate_pregnancy_start_date(
            status=data.status.value,
            pregnancy_week=data.pregnancyWeek,
            baby_age=data.babyAge
        )

    new_user = User(
        id=generate_id(),
        name=data.name,
        email=data.email,
        password=get_password_hash(data.password),
        status=data.status,
        trimester=data.trimester,
        pregnancy_week=data.pregnancyWeek,
        pregnancy_start_date=start_date,
        baby_age=data.babyAge,
        phone=data.phone,
        gender=data.gender,
        user_type=data.userType or "user",
        referral_code=generate_id(8),
        referred_by=data.referredBy
    )
    db.add(new_user)
    
    # Generate OTP
    otp_code = _new_code()
    new_otp = Otp(
        email=data.email,
        otp=otp_code,
        type="email_verification",
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10)
    )
    db.add(new_otp)
    
    await db.commit()
    await db.refresh(new_user)
    
    # Send email with Brevo API
    await send_otp_email(data.email, otp_code, "Verification")
    _dev_print(data.email, otp_code)
    
    token = create_access_token(subject=new_user.id)
    return {"token": token}

async def verify_otp(db: AsyncSession, email: str, otp: str, type: str) -> bool:
    """True when this code was valid and has now been used. False (no error) when the code doesn't match but the
    email/phone is already verified, so a retried request is harmless. Callers must NOT treat False as proof
    the caller owns the email (e.g. never issue a login token for it)."""
    user = await get_user_by_email(db, email)

    otp_record = (await db.execute(select(Otp).where(Otp.email == email, Otp.otp == otp, Otp.type == type))).scalars().first()
    expired = otp_record is not None and otp_record.expires_at.replace(tzinfo=timezone.utc) < datetime.now(timezone.utc)
    if otp_record is None or expired:
        if user and ((type == "email_verification" and user.is_email_verified)
                     or (type == "phone_verification" and user.is_phone_verified)):
            return False
        if not await ratelimit.hit(f"otp.fail:{type}:{email}", OTP_MAX_FAILURES, OTP_FAILURE_WINDOW_SECONDS):
            await db.execute(delete(Otp).where(Otp.email == email, Otp.type == type))
            await db.commit()
            raise HTTPException(status_code=429, detail="Too many wrong codes. Please request a new code and try again in a few minutes.")
        raise HTTPException(status_code=400, detail="Invalid or expired OTP")

    if user:
        if type == "email_verification":
            user.is_email_verified = True  # type: ignore
        elif type == "phone_verification":
            user.is_phone_verified = True  # type: ignore
        db.add(user)

    await db.delete(otp_record)
    await db.commit()
    return True

async def resend_otp(db: AsyncSession, email: str, type: str):
    user = await get_user_by_email(db, email)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
        
    # A resend keeps any pending change that waits on this code (e.g. a partner's new password).
    prev = (await db.execute(select(Otp.payload).where(Otp.email == email, Otp.type == type))).scalars().first()
    await db.execute(delete(Otp).where(Otp.email == email, Otp.type == type))

    otp_code = _new_code()
    new_otp = Otp(
        email=email,
        otp=otp_code,
        type=type,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        payload=prev,
    )
    db.add(new_otp)
    await db.commit()
    
    await send_otp_email(email, otp_code, "Verification")
    _dev_print(email, otp_code)

    return True

async def reset_password(db: AsyncSession, email: str, new_password: str):
    user = await get_user_by_email(db, email)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
        
    user.password = get_password_hash(new_password) # type: ignore
    db.add(user)
    await db.commit()
    return True
