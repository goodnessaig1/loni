from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field, field_validator

from app.modules.community.schemas import AuthorOut

MESSAGE_MAX = 2000
VOICE_MAX_MS = 5 * 60 * 1000


class MessageOut(BaseModel):
    id: int
    conversation_id: int
    sender_id: str
    # Made by the sending phone, so it can match this row to the bubble it already drew.
    client_id: str
    body: str
    image_url: Optional[str] = None
    audio_url: Optional[str] = None
    audio_ms: Optional[int] = None
    created_at: datetime


class ChatOut(BaseModel):
    id: int
    other: AuthorOut
    # "Mother • Postpartum (8 weeks)". The stage is only included once she has written in this chat.
    other_label: str
    blocked_by_me: bool
    can_message: bool
    unread_count: int
    last_message: Optional[MessageOut] = None


class ChatsOut(BaseModel):
    items: List[ChatOut]
    next_cursor: Optional[str] = None


class MessagesOut(BaseModel):
    items: List[MessageOut]  # newest first
    next_cursor: Optional[str] = None


class OpenChatIn(BaseModel):
    user_id: str = Field(min_length=1, max_length=12)


class SendMessageIn(BaseModel):
    client_id: str = Field(min_length=8, max_length=64)
    body: str = Field(default='', max_length=MESSAGE_MAX)
    image_url: Optional[str] = Field(default=None, max_length=500)
    audio_url: Optional[str] = Field(default=None, max_length=500)
    audio_ms: Optional[int] = Field(default=None, ge=0, le=VOICE_MAX_MS + 2000)

    @field_validator('body')
    @classmethod
    def _strip_body(cls, v: str) -> str:
        return v.replace('\x00', '').strip()  # Postgres text cannot hold NUL


class ReadIn(BaseModel):
    message_id: int = Field(ge=1, le=2_147_483_647)
