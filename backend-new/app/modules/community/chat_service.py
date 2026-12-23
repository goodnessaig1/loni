"""One-on-one community chats: who may talk to whom, the chat list, messages and read state (all Postgres)."""
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

from sqlalchemy import and_, exists, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.api.deps import is_suspended_member
from app.modules.community.chat_schemas import ChatOut, MessageOut, SendMessageIn
from app.modules.community.models import (
    CommunityBlock, CommunityConversation as Conversation, CommunityConversationRead as Read,
    CommunityMessage as Message, CommunityMessageReport as Report,
)
from app.modules.community.service import _escape_like, author_out
from app.modules.users.models import StatusEnum, User
from app.modules.users.stage import _live_weeks, is_mother


def can_chat(user: Optional[User]) -> bool:
    return user is not None and is_mother(user) and not is_suspended_member(user)


def label_of(user: Optional[User], show_stage: bool) -> str:
    """The line under her name. Only pregnancy and postpartum are ever named, never e.g. "trying to conceive"."""
    if user is None or not show_stage or user.status not in (StatusEnum.pregnant, StatusEnum.newMom):
        return 'Member'
    stage = 'Pregnant' if user.status == StatusEnum.pregnant else 'Postpartum'
    weeks = _live_weeks(user, datetime.now(timezone.utc))
    if not weeks:
        return f'Mother • {stage}'
    return f"Mother • {stage} ({weeks} week{'' if weeks == 1 else 's'})"


def message_out(m: Message) -> MessageOut:
    return MessageOut(id=m.id, conversation_id=m.conversation_id, sender_id=m.sender_id, client_id=m.client_id,
                      body=m.body, image_url=m.image_url, audio_url=m.audio_url, audio_ms=m.audio_ms,
                      created_at=m.created_at)


def other_id(conv: Conversation, me_id: str) -> str:
    return conv.user_b_id if conv.user_a_id == me_id else conv.user_a_id


# ── conversations ────────────────────────────────────────────────────────────

async def get_conversation(db: AsyncSession, conversation_id: int, me_id: str, lock: bool = False) -> Optional[Conversation]:
    """None unless `me` is one of the two people in it."""
    stmt = select(Conversation).where(
        Conversation.id == conversation_id, or_(Conversation.user_a_id == me_id, Conversation.user_b_id == me_id))
    if lock:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    return (await db.execute(stmt)).scalar_one_or_none()


async def find_conversation(db: AsyncSession, me_id: str, user_id: str) -> Optional[Conversation]:
    a, b = sorted((me_id, user_id))
    return (await db.execute(select(Conversation).where(
        Conversation.user_a_id == a, Conversation.user_b_id == b))).scalar_one_or_none()


async def create_conversation(db: AsyncSession, me_id: str, user_id: str) -> Conversation:
    a, b = sorted((me_id, user_id))
    conv = Conversation(user_a_id=a, user_b_id=b)
    try:
        async with db.begin_nested():
            db.add(conv)
            await db.flush()
    except IntegrityError:  # both opened the chat at the same moment: use the one that won
        return await find_conversation(db, me_id, user_id)
    await db.commit()
    return conv


def _unread(me_id: str):
    """The other person's messages after the last one `me` read, correlated to Conversation."""
    last_read = func.coalesce(
        select(Read.last_read_message_id).where(Read.conversation_id == Conversation.id, Read.user_id == me_id)
        .correlate(Conversation).scalar_subquery(), 0)
    return and_(Message.conversation_id == Conversation.id, Message.sender_id != me_id, Message.id > last_read)


async def serialize(db: AsyncSession, convs: List[Conversation], me_id: str) -> List[ChatOut]:
    if not convs:
        return []
    ids = [c.id for c in convs]
    others = {c.id: other_id(c, me_id) for c in convs}
    users: Dict[str, User] = {u.id: u for u in (await db.execute(
        select(User).where(User.id.in_(others.values())))).scalars()}
    last = {m.id: m for m in (await db.execute(
        select(Message).where(Message.id.in_([c.last_message_id for c in convs if c.last_message_id])))).scalars()}
    unread = dict((await db.execute(
        select(Conversation.id, select(func.count()).select_from(Message).where(_unread(me_id))
               .correlate(Conversation).scalar_subquery())
        .where(Conversation.id.in_(ids)))).tuples().all())
    has_written = set((await db.execute(
        select(Conversation.id).where(Conversation.id.in_(ids), exists().where(
            Message.conversation_id == Conversation.id, Message.sender_id != me_id)))).scalars())
    blocks = (await db.execute(select(CommunityBlock.blocker_id, CommunityBlock.blocked_id).where(or_(
        and_(CommunityBlock.blocker_id == me_id, CommunityBlock.blocked_id.in_(others.values())),
        and_(CommunityBlock.blocked_id == me_id, CommunityBlock.blocker_id.in_(others.values())))))).all()
    mine = {blocked for blocker, blocked in blocks if blocker == me_id}
    theirs = {blocker for blocker, _ in blocks if blocker != me_id}

    out = []
    for c in convs:
        uid = others[c.id]
        user = users.get(uid)
        message = last.get(c.last_message_id)
        out.append(ChatOut(
            id=c.id, other=author_out(user), other_label=label_of(user, c.id in has_written),
            blocked_by_me=uid in mine, can_message=can_chat(user) and uid not in mine and uid not in theirs,
            unread_count=unread.get(c.id, 0), last_message=message_out(message) if message else None))
    return out


async def list_chats(db: AsyncSession, me_id: str, cursor: Optional[str], limit: int, query: Optional[str],
                     unread_only: bool) -> Tuple[List[ChatOut], Optional[str]]:
    """Most recent first. The cursor is the last chat's newest message id (unique, so pages never overlap)."""
    stmt = select(Conversation).where(
        or_(Conversation.user_a_id == me_id, Conversation.user_b_id == me_id), Conversation.last_message_id.isnot(None))
    if unread_only:
        stmt = stmt.where(exists().where(_unread(me_id)))
    if query and query.strip():
        term = _escape_like(query.strip())
        other, latest = aliased(User), aliased(Message)
        # Names match from the start: only first names are shown, so a surname must not be searchable.
        first = func.split_part(func.ltrim(other.name), ' ', 1) if db.get_bind().dialect.name == 'postgresql' else other.name
        stmt = (stmt.join(other, and_(other.id != me_id, or_(other.id == Conversation.user_a_id, other.id == Conversation.user_b_id)))
                .join(latest, latest.id == Conversation.last_message_id)
                .where(or_(first.ilike(f'{term}%', escape='\\'), latest.body.ilike(f'%{term}%', escape='\\'))))
    if cursor and cursor.isdigit() and len(cursor) < 10:
        stmt = stmt.where(Conversation.last_message_id < int(cursor))
    rows = list((await db.execute(stmt.order_by(Conversation.last_message_id.desc()).limit(limit + 1))).scalars())
    has_more, rows = len(rows) > limit, rows[:limit]
    return await serialize(db, rows, me_id), (str(rows[-1].last_message_id) if has_more and rows else None)


async def unread_chats(db: AsyncSession, me_id: str) -> int:
    return (await db.execute(select(func.count()).select_from(Conversation).where(
        or_(Conversation.user_a_id == me_id, Conversation.user_b_id == me_id), exists().where(_unread(me_id))))).scalar_one()


# ── messages ─────────────────────────────────────────────────────────────────

async def list_messages(db: AsyncSession, conversation_id: int, cursor: Optional[str],
                        limit: int) -> Tuple[List[MessageOut], Optional[str]]:
    stmt = select(Message).where(Message.conversation_id == conversation_id)
    if cursor and cursor.isdigit() and len(cursor) < 10:
        stmt = stmt.where(Message.id < int(cursor))
    rows = list((await db.execute(stmt.order_by(Message.id.desc()).limit(limit + 1))).scalars())
    has_more, rows = len(rows) > limit, rows[:limit]
    return [message_out(m) for m in rows], (str(rows[-1].id) if has_more and rows else None)


async def add_message(db: AsyncSession, conv: Conversation, me_id: str, payload: SendMessageIn) -> Tuple[Message, bool]:
    """Returns (message, created). `conv` must be locked: that keeps ids in sending order within a chat, so
    `last_message_id` and "read up to" are exact, and makes a retried client_id find the first attempt."""
    existing = (await db.execute(select(Message).where(
        Message.conversation_id == conv.id, Message.sender_id == me_id, Message.client_id == payload.client_id))).scalar_one_or_none()
    if existing:
        return existing, False
    message = Message(conversation_id=conv.id, sender_id=me_id, client_id=payload.client_id, body=payload.body,
                      image_url=payload.image_url, audio_url=payload.audio_url,
                      audio_ms=payload.audio_ms if payload.audio_url else None, created_at=datetime.now(timezone.utc))
    db.add(message)
    await db.flush()
    conv.last_message_id = message.id
    await db.commit()
    return message, True


async def mark_read(db: AsyncSession, conv: Conversation, me_id: str, message_id: int) -> None:
    """Moves forward only, and never past the newest message (that would hide ones still to come)."""
    target = min(message_id, conv.last_message_id or 0)
    if not target:
        return
    try:
        async with db.begin_nested():
            db.add(Read(conversation_id=conv.id, user_id=me_id, last_read_message_id=target))
            await db.flush()
    except IntegrityError:
        await db.execute(update(Read).where(
            Read.conversation_id == conv.id, Read.user_id == me_id, Read.last_read_message_id < target)
            .values(last_read_message_id=target).execution_options(synchronize_session=False))
    await db.commit()


# ── reporting ────────────────────────────────────────────────────────────────

async def get_message(db: AsyncSession, conversation_id: int, message_id: int) -> Optional[Message]:
    return (await db.execute(select(Message).where(
        Message.id == message_id, Message.conversation_id == conversation_id))).scalar_one_or_none()


async def report_message(db: AsyncSession, message: Message, reporter_id: str, reason: str,
                         note: Optional[str]) -> Tuple[Report, bool]:
    """Returns (report, created). The caller commits."""
    report = Report(message_id=message.id, reporter_id=reporter_id, reason=reason, note=note)
    try:
        async with db.begin_nested():
            db.add(report)
            await db.flush()
        return report, True
    except IntegrityError:  # already reported (or a double tap)
        existing = (await db.execute(select(Report).where(Report.message_id == message.id))).scalar_one()
        existing.reason, existing.note = reason, note
        return existing, False


# ── blocking ─────────────────────────────────────────────────────────────────

async def is_blocked(db: AsyncSession, one: str, two: str) -> bool:
    return (await db.execute(select(exists().where(or_(
        and_(CommunityBlock.blocker_id == one, CommunityBlock.blocked_id == two),
        and_(CommunityBlock.blocker_id == two, CommunityBlock.blocked_id == one)))))).scalar_one()


async def block(db: AsyncSession, me_id: str, user_id: str) -> None:
    try:
        async with db.begin_nested():
            db.add(CommunityBlock(blocker_id=me_id, blocked_id=user_id))
            await db.flush()
    except IntegrityError:
        pass  # already blocked
    await db.commit()
