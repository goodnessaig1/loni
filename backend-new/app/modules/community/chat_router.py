"""
Private one-on-one chats between community members. Mounted at /api/v1/community, stored in Postgres.

REST is the source of truth. The shared `/calls/ws` socket carries `community_message` to both people and
`community_chat_read` to the reader's other devices; a push wakes the recipient's phone.
"""
import asyncio
import logging
from typing import Optional

import cloudinary.uploader
from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Query, UploadFile
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.ratelimit import hit, limit
from app.core.ws_manager import manager as ws_manager
from app.modules.admin.notify import notify_admins
from app.modules.community import chat_service as chats
from app.modules.community.chat_schemas import (
    ChatsOut, MessagesOut, OpenChatIn, ReadIn, SendMessageIn, VOICE_MAX_MS,
)
from app.modules.community.models import CommunityBlock, CommunityConversation
from app.modules.community.router import REPORT_REASONS, ReportIn, _is_own_cloudinary_url, _ok
from app.modules.community.service import first_name
from app.modules.notifications.service import NotificationService
from app.modules.users.models import User

logger = logging.getLogger("community.chat")
router = APIRouter()

MAX_AUDIO_BYTES = 10 * 1024 * 1024
NEW_CHATS_PER_DAY = 30
CANT_MESSAGE = "You can't send messages in this chat"


async def member(current_user: User = Depends(get_current_user)) -> User:
    if not chats.can_chat(current_user):
        raise HTTPException(status_code=403, detail="Community chats are only available on a mother's account")
    return current_user


async def _conversation(db: AsyncSession, chat_id: int, me: User, lock: bool = False) -> CommunityConversation:
    conv = await chats.get_conversation(db, chat_id, me.id, lock=lock)
    if conv is None:  # same answer for "doesn't exist" and "isn't yours"
        raise HTTPException(status_code=404, detail="Chat not found")
    return conv


async def _chat(db: AsyncSession, conv: CommunityConversation, me: User) -> dict:
    return (await chats.serialize(db, [conv], me.id))[0].model_dump(mode="json")


@router.get("/chats")
async def list_chats(cursor: Optional[str] = None, limit: int = Query(20, ge=1, le=50),
                     q: Optional[str] = Query(None, max_length=100), unread: bool = False,
                     me: User = Depends(member), db: AsyncSession = Depends(get_db)):
    items, next_cursor = await chats.list_chats(db, me.id, cursor, limit, q, unread)
    return _ok(ChatsOut(items=items, next_cursor=next_cursor).model_dump(mode="json"))


@router.get("/chats/unread-count")
async def unread_count(me: User = Depends(member), db: AsyncSession = Depends(get_db)):
    """How many chats have something new (the dot on "My Chats")."""
    return _ok({"count": await chats.unread_chats(db, me.id)})


@router.post("/chats")
async def open_chat(payload: OpenChatIn, me: User = Depends(member), db: AsyncSession = Depends(get_db)):
    """The chat with this member, created if there isn't one yet. She isn't told until a message is sent."""
    if payload.user_id == me.id:
        raise HTTPException(status_code=400, detail="You can't start a chat with yourself")
    conv = await chats.find_conversation(db, me.id, payload.user_id)
    if conv is None:
        other = await db.get(User, payload.user_id)
        if not chats.can_chat(other):
            raise HTTPException(status_code=404, detail="This member isn't available to chat")
        if await chats.is_blocked(db, me.id, other.id):
            raise HTTPException(status_code=403, detail=CANT_MESSAGE)
        if settings.RATE_LIMITS_ENABLED and not await hit(f"community.new_chat:{me.id}", NEW_CHATS_PER_DAY, 86400):
            raise HTTPException(status_code=429, detail="You've started a lot of new chats today. Please try again tomorrow.")
        conv = await chats.create_conversation(db, me.id, other.id)
    return _ok(await _chat(db, conv, me))


@router.post("/chats/audio", dependencies=[Depends(limit("community.voice", 40, 3600))])
async def upload_voice(audio: UploadFile = File(...), me: User = Depends(member)):
    """Uploads one voice note; send the returned url and duration as a message."""
    if not (audio.content_type or "").startswith("audio/"):
        raise HTTPException(status_code=400, detail="That isn't a voice recording")
    audio.file.seek(0, 2)
    size = audio.file.tell()
    audio.file.seek(0)
    if not size:
        raise HTTPException(status_code=400, detail="That recording is empty")
    if size > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="That recording is too long")
    # Cloudinary stores audio under its "video" type.
    result = await asyncio.to_thread(cloudinary.uploader.upload, audio.file, folder="loni/community/voice",
                                     resource_type="video")
    ms = int(float(result.get("duration") or 0) * 1000)
    if ms > VOICE_MAX_MS + 2000:
        raise HTTPException(status_code=413, detail="Voice messages can be up to 5 minutes")
    return _ok({"url": result.get("secure_url"), "duration_ms": ms}, "Voice message uploaded")


@router.get("/chats/{chat_id}")
async def get_chat(chat_id: int, me: User = Depends(member), db: AsyncSession = Depends(get_db)):
    return _ok(await _chat(db, await _conversation(db, chat_id, me), me))


@router.get("/chats/{chat_id}/messages")
async def list_messages(chat_id: int, cursor: Optional[str] = None, limit: int = Query(30, ge=1, le=100),
                        me: User = Depends(member), db: AsyncSession = Depends(get_db)):
    await _conversation(db, chat_id, me)
    items, next_cursor = await chats.list_messages(db, chat_id, cursor, limit)
    return _ok(MessagesOut(items=items, next_cursor=next_cursor).model_dump(mode="json"))


async def _push(user_id: str, title: str, body: str, data: dict) -> None:
    try:
        await NotificationService.notify_user(user_id, title, body, data)
    except Exception as e:  # the message is saved and shown in the app either way
        logger.warning("chat push failed: %s", e)


@router.post("/chats/{chat_id}/messages", status_code=201,
             dependencies=[Depends(limit("community.message", 60, 60, "You're sending messages very quickly. Please wait a moment."))])
async def send_message(chat_id: int, payload: SendMessageIn, background: BackgroundTasks,
                       me: User = Depends(member), db: AsyncSession = Depends(get_db)):
    if not (payload.body or payload.image_url or payload.audio_url):
        raise HTTPException(status_code=400, detail="Write a message first")
    if any(url and not _is_own_cloudinary_url(url) for url in (payload.image_url, payload.audio_url)):
        raise HTTPException(status_code=400, detail="Invalid attachment")

    conv = await _conversation(db, chat_id, me, lock=True)
    to_id = chats.other_id(conv, me.id)
    if not chats.can_chat(await db.get(User, to_id)) or await chats.is_blocked(db, me.id, to_id):
        raise HTTPException(status_code=403, detail=CANT_MESSAGE)

    message, created = await chats.add_message(db, conv, me.id, payload)
    out = chats.message_out(message).model_dump(mode="json")
    if created:
        name = first_name(me.name)
        for uid in (to_id, me.id):  # her own other devices too
            await ws_manager.send_to_user(uid, "community_message", {**out, "sender_name": name, "incoming": uid == to_id})
        text = payload.body or ("Sent a voice message" if payload.audio_url else "Sent a photo")
        background.add_task(_push, to_id, name, text if len(text) <= 120 else text[:117] + "...",
                            {"type": "community_message", "conversation_id": conv.id, "message_id": message.id})
    return _ok(out, "Message sent")


@router.post("/chats/{chat_id}/read")
async def mark_read(chat_id: int, payload: ReadIn, me: User = Depends(member), db: AsyncSession = Depends(get_db)):
    conv = await _conversation(db, chat_id, me)
    await chats.mark_read(db, conv, me.id, payload.message_id)
    await ws_manager.send_to_user(me.id, "community_chat_read", {"conversation_id": chat_id})
    return _ok({"conversation_id": chat_id})


@router.post("/chats/{chat_id}/messages/{message_id}/report", dependencies=[Depends(limit("community.report", 20, 3600))])
async def report_message(chat_id: int, message_id: int, body: ReportIn, me: User = Depends(member),
                         db: AsyncSession = Depends(get_db)):
    """Flag a message she received. Staff see that message only, not the rest of the chat; the sender isn't told.
    Still possible after blocking. Reporting the same message again just updates the reason."""
    if body.reason not in REPORT_REASONS:
        raise HTTPException(status_code=400, detail="Choose a reason for the report")
    await _conversation(db, chat_id, me)
    message = await chats.get_message(db, chat_id, message_id)
    if message is None:
        raise HTTPException(status_code=404, detail="Message not found")
    if message.sender_id == me.id:
        raise HTTPException(status_code=400, detail="You can't report your own message")
    report, created = await chats.report_message(db, message, me.id, body.reason, (body.note or "").strip() or None)
    if created:
        notify_admins(db, kind="community_report", permission="community.moderate",
                      link=f"/community/messages/{report.id}", title="Chat message reported",
                      body=f"A private message was reported for {REPORT_REASONS[body.reason].lower()}.")
    await db.commit()
    return _ok({"message_id": message_id}, "Thanks for letting us know. Our team will review this message." if created
               else "Thanks, we've updated your report")


@router.put("/blocks/{user_id}")
async def block_user(user_id: str, me: User = Depends(member), db: AsyncSession = Depends(get_db)):
    """Neither can message the other until it is undone. The blocked person is not notified."""
    if user_id == me.id:
        raise HTTPException(status_code=400, detail="You can't block yourself")
    if await db.get(User, user_id) is None:
        raise HTTPException(status_code=404, detail="Member not found")
    await chats.block(db, me.id, user_id)
    return _ok({"user_id": user_id, "blocked": True}, "Blocked")


@router.delete("/blocks/{user_id}")
async def unblock_user(user_id: str, me: User = Depends(member), db: AsyncSession = Depends(get_db)):
    await db.execute(delete(CommunityBlock).where(CommunityBlock.blocker_id == me.id, CommunityBlock.blocked_id == user_id))
    await db.commit()
    return _ok({"user_id": user_id, "blocked": False}, "Unblocked")
