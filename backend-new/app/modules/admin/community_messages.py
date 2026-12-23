"""
/admin/community/messages: chat messages that members reported (community.moderate).

These are private conversations, so staff see the reported message and its sender, never the rest of the chat.
The reporter stays anonymous, as with posts. To stop a sender, staff suspend the account from Users & Partners.
"""
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.modules.admin.common import ok, page_of, require, short_ref
from app.modules.admin.community import _author
from app.modules.community.models import CommunityMessage, CommunityMessageReport as Report
from app.modules.community.router import REPORT_REASONS
from app.modules.staff.deps import ClientInfo, StaffContext, client_info, get_current_staff
from app.modules.staff.models import Staff
from app.modules.staff.service import audit
from app.modules.users.models import User

router = APIRouter()

STATUSES = ("new", "under_review", "escalated", "dismissed", "resolved")
ACTION_STATUS = {"review": "under_review", "escalate": "escalated", "dismiss": "dismissed", "resolve": "resolved"}


def _content_type(m: CommunityMessage) -> str:
    return "Voice" if m.audio_url else "Photo" if m.image_url else "Text"


def _row(report: Report, message: CommunityMessage, sender: str) -> dict:
    return {"id": report.id, "ref": short_ref("MSG", message.id), "excerpt": message.body[:80],
            "content_type": _content_type(message), "sender": _author(sender), "reason": report.reason,
            "reason_label": REPORT_REASONS.get(report.reason, "Reported"), "reported_at": report.created_at,
            "status": report.status}


@router.get("/community/messages")
async def list_message_reports(tab: str = Query("all", pattern="^(all|new|under_review|escalated|dismissed|resolved)$"),
                               page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100),
                               staff: StaffContext = Depends(get_current_staff), db: AsyncSession = Depends(get_db)):
    require(staff, "community.moderate")
    query = (select(Report, CommunityMessage, User.name).join(CommunityMessage, CommunityMessage.id == Report.message_id)
             .join(User, User.id == CommunityMessage.sender_id))
    if tab != "all":
        query = query.where(Report.status == tab)
    rows, meta = await page_of(db, query.order_by(Report.created_at.desc(), Report.id.desc()), page, page_size)
    by_status = dict((await db.execute(select(Report.status, func.count()).group_by(Report.status))).tuples().all())
    counts = {"all": sum(by_status.values()), **{s: by_status.get(s, 0) for s in STATUSES}}
    return ok({"items": [_row(*r) for r in rows], **meta, "counts": counts})


async def _load(db: AsyncSession, report_id: int, lock: bool = False) -> Report:
    report = await db.get(Report, report_id, with_for_update=lock)
    if report is None:
        raise HTTPException(status_code=404, detail="Report not found")
    return report


@router.get("/community/messages/{report_id}")
async def message_report(report_id: int, staff: StaffContext = Depends(get_current_staff), db: AsyncSession = Depends(get_db)):
    require(staff, "community.moderate")
    report = await _load(db, report_id)
    message = await db.get(CommunityMessage, report.message_id)
    sender = await db.get(User, message.sender_id)
    decider = await db.get(Staff, report.decided_by) if report.decided_by else None
    # A pattern across chats matters more than one message.
    sender_reports = (await db.execute(select(func.count()).select_from(Report)
                                       .join(CommunityMessage, CommunityMessage.id == Report.message_id)
                                       .where(CommunityMessage.sender_id == sender.id))).scalar_one()
    return ok({
        **_row(report, message, sender.name), "note": report.note,
        "message": {"body": message.body, "image_url": message.image_url, "audio_url": message.audio_url,
                    "created_at": message.created_at},
        "sender_account": {"id": sender.id, "name": sender.name, "profile_picture": sender.profile_picture,
                           "status": sender.account_status, "reports": sender_reports},
        "can_open_account": staff.can("users.view"),
        "staff_note": report.staff_note, "decided_by": decider.name if decider else None, "decided_at": report.decided_at,
    })


class MessageActionIn(BaseModel):
    action: str = Field(..., pattern="^(review|escalate|dismiss|resolve)$")
    note: Optional[str] = Field(None, max_length=1000)


@router.post("/community/messages/{report_id}/action")
async def decide(report_id: int, data: MessageActionIn, staff: StaffContext = Depends(get_current_staff),
                 db: AsyncSession = Depends(get_db), client: ClientInfo = Depends(client_info)):
    require(staff, "community.moderate")
    note = (data.note or "").strip()
    if data.action in ("escalate", "resolve") and not note:
        raise HTTPException(status_code=400, detail="Add a short note explaining this decision.")
    report = await _load(db, report_id, lock=True)
    before, report.status = report.status, ACTION_STATUS[data.action]
    report.staff_note = note or report.staff_note
    report.decided_by, report.decided_at = staff.id, datetime.now(timezone.utc)
    await audit(db, f"community.message_{report.status}", staff.id, client, "message_report", str(report_id),
                {"before": before, "after": report.status, "note": data.note})
    await db.commit()
    return {"success": True, "message": {
        "review": "Kept under review.", "escalate": "Escalated to the safety team.",
        "dismiss": "Report dismissed.", "resolve": "Report resolved.",
    }[data.action]}
