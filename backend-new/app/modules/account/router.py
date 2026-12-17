"""Account-level things every role shares: app settings, contacting support. Mounted at /api/v1/account."""
import asyncio
import html
import logging
from typing import Dict, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.ratelimit import limit
from app.core.config import settings
from app.core.database import get_db
from app.modules.account import service
from app.modules.account.models import SupportMessage
from app.modules.users.models import User

router = APIRouter()
logger = logging.getLogger("account")

SUBJECTS = ("General question", "Account & verification", "Calls", "Rides & trips", "Payments", "Report a problem", "Other")


class SettingsIn(BaseModel):
    prefs: Dict[str, bool]


class SupportIn(BaseModel):
    subject: str = Field(min_length=2, max_length=120)
    message: str = Field(min_length=5, max_length=4000)
    name: Optional[str] = Field(default=None, max_length=255)
    email: Optional[str] = Field(default=None, max_length=255)

    @field_validator("message", "subject")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Required")
        return v


@router.get("/settings")
async def get_settings(current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    return {"success": True, "data": {"prefs": await service.get_settings(db, current_user)}}


@router.put("/settings")
async def put_settings(body: SettingsIn, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    prefs = await service.update_settings(db, current_user, body.prefs)
    return {"success": True, "message": "Settings saved", "data": {"prefs": prefs}}


@router.get("/support")
async def support_info(current_user: User = Depends(get_current_user)):
    """How to reach LONI support - served by the API so the numbers change without an app release."""
    return {"success": True, "data": {
        "email": settings.SUPPORT_EMAIL,
        "phone": settings.SUPPORT_PHONE,
        "hours": settings.SUPPORT_HOURS,
        "subjects": list(SUBJECTS),
    }}


@router.post("/support", status_code=201, dependencies=[Depends(limit("account.support", 5, 3600, "You have sent several messages already. Our team will reply by email."))])
async def contact_support(body: SupportIn, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    msg = SupportMessage(
        user_id=current_user.id,
        user_type=current_user.user_type.value if current_user.user_type else None,
        name=(body.name or current_user.name or "").strip() or "LONI user",
        email=(body.email or current_user.email).strip(),
        subject=body.subject,
        message=body.message,
    )
    db.add(msg)
    from app.modules.admin.notify import notify_admins
    notify_admins(db, kind="support_message", permission="support.manage", link="/support",
                  title="Support message received", body=f"{msg.name}: {body.subject}")
    await db.commit()
    await db.refresh(msg)
    asyncio.create_task(_forward(msg))
    return {"success": True, "message": "Message sent. Our team will get back to you by email.", "data": {"id": msg.id}}


async def _forward(msg: SupportMessage) -> None:
    """Copy the message to the support inbox. Stored first, so a failed email loses nothing."""
    try:
        from app.modules.auth.email_service import send_plain_email
        body = (f"<p><b>From:</b> {html.escape(msg.name)} &lt;{html.escape(msg.email)}&gt; ({html.escape(msg.user_type or '')})</p>"
                f"<p><b>Subject:</b> {html.escape(msg.subject)}</p><p>{html.escape(msg.message).replace(chr(10), '<br/>')}</p>")
        await send_plain_email(settings.SUPPORT_EMAIL, f"[LONI support #{msg.id}] {msg.subject}", body, reply_to=msg.email)
    except Exception as e:  # never fail the request because email is down
        logger.warning("support email forward failed for #%s: %s", msg.id, e)


class DeleteAccountIn(BaseModel):
    password: str = Field(min_length=1, max_length=128)


@router.delete("", dependencies=[Depends(limit("account.delete", 5, 3600, "Too many attempts. Please try again later."))])
async def delete_account(body: DeleteAccountIn, current_user: User = Depends(get_current_user),
                         db: AsyncSession = Depends(get_db)):
    """Permanently delete the signed-in account (mother, partner or nurse) after confirming the password.

    Removes every row that references her (maternal records, journal, check-ins, community, calls she placed,
    subscription, devices, settings, notifications) and her Loni AI chats. A mother's support partners exist only
    for her, so their accounts are removed too (they are told and signed out). Existing tokens stop working because
    the account no longer exists."""
    from fastapi import HTTPException
    from sqlalchemy import select
    from app.core.security import verify_password
    from app.modules.users import partner_sync
    from app.modules.users.models import EmergencyContact, UserTypeEnum
    from app.modules.users.purge import purge_user, purge_user_documents

    try:
        ok = verify_password(body.password, current_user.password or "")
    except Exception:  # e.g. an invited partner's placeholder hash
        ok = False
    if not ok:
        raise HTTPException(status_code=400, detail="Incorrect password")

    uid, name = current_user.id, (current_user.name or "Your contact")
    partners, mother_id = [], None
    if current_user.user_type == UserTypeEnum.partner:
        mother_id = (await db.execute(select(EmergencyContact.user_id)
                                      .where(EmergencyContact.contact_user_id == uid))).scalars().first()
    else:
        contacts = (await db.execute(select(EmergencyContact).where(EmergencyContact.user_id == uid))).scalars().all()
        for c in contacts:
            partner = await db.get(User, c.contact_user_id)
            if partner is not None and partner.user_type == UserTypeEnum.partner:
                partners.append(partner)

    for partner in partners:
        await partner_sync.tell(None, partner.id, "partner_removed", "Connection ended",
                                f"{name.split(' ')[0]} closed her LONI account.", {}, log=False)
        await purge_user(db, partner)
    await purge_user(db, current_user)
    if mother_id:
        await partner_sync.tell(db, mother_id, "partner_left", "Support partner left",
                                f"{name} will no longer receive your updates and alerts.", {})
    await db.commit()
    try:
        from app.modules.rides.services.ride_service import forget_contacts
        forget_contacts(uid)
    except Exception:
        pass
    await purge_user_documents(uid)
    return {"success": True, "message": "Your account has been deleted", "data": None}
