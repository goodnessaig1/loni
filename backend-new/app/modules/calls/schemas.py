from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any, Literal
from datetime import datetime
from app.modules.calls.models import CallStatusEnum, ParticipantRoleEnum


class CallRequest(BaseModel):
    # If nurse_id is provided, calls that nurse. Else rings every online nurse.
    nurse_id: Optional[str] = None
    # During an emergency ride, rider and driver call each other with the ride id;
    # the server works out who the other party is (nurse_id is ignored).
    ride_id: Optional[int] = None


class CallRatingRequest(BaseModel):
    rating: int = Field(ge=1, le=5)
    feedback: Optional[str] = Field(default=None, max_length=1000)


class CallParticipantSchema(BaseModel):
    user_id: str
    role: ParticipantRoleEnum
    joined_at: Optional[datetime] = None
    left_at: Optional[datetime] = None


class ParticipantInfo(BaseModel):
    """
    Everything the *other* side of a call needs to render participant info
    (Issue 6, Issue 7). Built from `user_enrichment.enrich_user_data`, which
    already computes trimester / pregnancy week - it just wasn't being
    reused by the calls module before.
    """
    id: str
    name: str
    user_type: Optional[str] = None
    profile_picture: Optional[str] = None
    # Mother-specific
    trimester: Optional[str] = None
    pregnancy_week: Optional[str] = None
    # Nurse-specific
    hospital_affiliation: Optional[str] = None
    years_of_experience: Optional[int] = None


class CallResponse(BaseModel):
    id: int
    caller_id: str
    receiver_id: Optional[str] = None
    status: CallStatusEnum
    room_name: str
    started_at: Optional[datetime] = None
    answered_at: Optional[datetime] = None
    ended_at: Optional[datetime] = None
    duration_seconds: int
    rating: Optional[int] = None
    feedback: Optional[str] = None
    kind: str = "nurse"
    ride_id: Optional[int] = None
    created_at: datetime
    caller: Optional[ParticipantInfo] = None
    receiver: Optional[ParticipantInfo] = None

    class Config:
        from_attributes = True


class CallActionResponse(BaseModel):
    success: bool
    message: str
    # Which service carries the audio ("agora" or "livekit") and the token for it.
    provider: Optional[str] = None
    token: Optional[str] = None
    livekit_url: Optional[str] = None
    # Agora only: the project's App ID, this person's uid in the channel, and the channel name.
    agora_app_id: Optional[str] = None
    agora_uid: Optional[int] = None
    channel: Optional[str] = None
    call: Optional[CallResponse] = None
    # The *other* participant's info (Issue 6, Issue 7) - who to display
    # depends on who's asking, so this is resolved server-side per request
    # rather than trying to eagerly nest both sides on every Call row.
    participant: Optional[ParticipantInfo] = None


class CallClientReport(BaseModel):
    """A problem a phone hit during a call (LiveKit connect timeout, disconnect reason, mic error).
    Free text is truncated and must never contain names or medical details - the apps send SDK
    error codes/messages only."""
    kind: str = Field(min_length=1, max_length=40)
    detail: Optional[str] = Field(default=None, max_length=500)
    platform: Optional[str] = Field(default=None, max_length=20)
    app_version: Optional[str] = Field(default=None, max_length=40)


class CallMediaEvent(BaseModel):
    """What a phone sees in an Agora channel (the server's only view of it - Agora has no webhooks
    configured here):
    - both_in: this phone and the other person are both in the channel;
    - peer_left: the other person dropped out of the channel;
    - alive: heartbeat while this phone is in the channel."""
    event: Literal["both_in", "peer_left", "alive"]


class CallHistoryFilter(BaseModel):
    limit: int = Field(20, ge=1, le=100)
    offset: int = Field(0, ge=0)


class CallStatsResponse(BaseModel):
    total_calls: int
    total_duration_seconds: int
    total_duration_formatted: str
    today_calls: int = 0
    rating_avg: Optional[float] = None
    rating_count: int = 0
