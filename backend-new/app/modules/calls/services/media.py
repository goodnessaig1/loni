"""Which service carries a call's audio, behind one small interface.

`settings.CALL_PROVIDER` picks it: "agora" (the default) or "livekit". Everything else about a call
(ringing, accept, push, history, the WebSocket events) is the same for both. What differs:

- LiveKit: the server makes a room before anyone joins, deletes it afterwards, and learns who is in
  the room from LiveKit's webhooks (webhook_router.py).
- Agora: a channel exists while someone is in it, so there is nothing to make or delete. The phones
  tell the server when both people are in (and when the other one drops out) through
  POST /calls/{id}/media, and keep a heartbeat going while they are in the channel (see
  CallService.media_presence).

The response the apps get carries `provider` plus that provider's fields, so an app knows which SDK
to start. The LiveKit fields keep their old names, so app builds from before Agora still work as long
as the server stays on LiveKit.
"""
from app.core.config import settings
from app.modules.calls.services.agora_token import build_rtc_token, ROLE_PUBLISHER
from app.modules.calls.services.livekit_service import LiveKitService

AGORA = "agora"
LIVEKIT = "livekit"

# One fixed Agora uid per side of a 1:1 call (the channel is unique per call). A phone that
# reconnects comes back with the same uid, so the other side sees the same person return.
AGORA_UID_CALLER = 1
AGORA_UID_RECEIVER = 2

# An Agora token only has to outlive joining; the app renews it (POST /join) when the SDK warns
# that it is about to expire, so a call can last longer than this.
AGORA_TOKEN_TTL_SECONDS = 60 * 60


class MediaConfigError(Exception):
    """The chosen provider is not configured (missing credentials)."""


def provider() -> str:
    return LIVEKIT if (settings.CALL_PROVIDER or "").strip().lower() == LIVEKIT else AGORA


def _agora_credentials() -> tuple[str, str]:
    app_id, cert = settings.AGORA_APP_ID.strip(), settings.AGORA_APP_CERTIFICATE.strip()
    if not app_id or not cert:
        raise MediaConfigError(
            "AGORA_APP_ID / AGORA_APP_CERTIFICATE are not set. Add them to backend-new/.env "
            "(Agora Console > Projects > your project)."
        )
    return app_id, cert


def agora_uid(call, user_id: str) -> int:
    return AGORA_UID_CALLER if user_id == call.caller_id else AGORA_UID_RECEIVER


async def prepare_room(room_name: str) -> None:
    """Before an answered call is joined. Raises if the call cannot be carried."""
    if provider() == LIVEKIT:
        await LiveKitService.create_room(room_name)
    else:
        _agora_credentials()


async def close_room(room_name: str) -> None:
    """After a call is over. Best effort, never raises."""
    if provider() == LIVEKIT:
        await LiveKitService.delete_room(room_name)
    # Agora: the channel goes away by itself when the last person leaves.


def public_info() -> dict:
    """What the other side needs to know about the media before it asks for its own token
    (sent in `call_accepted`)."""
    if provider() == LIVEKIT:
        return {"provider": LIVEKIT, "livekit_url": LiveKitService.get_public_url()}
    return {"provider": AGORA, "livekit_url": None}


def credentials(call, user_id: str, display_name: str) -> dict:
    """Everything one participant's app needs to join this call's audio."""
    if provider() == LIVEKIT:
        return {
            "provider": LIVEKIT,
            "token": LiveKitService.create_token(
                room_name=call.room_name, participant_identity=user_id, participant_name=display_name,
            ),
            "livekit_url": LiveKitService.get_public_url(),
        }
    app_id, cert = _agora_credentials()
    uid = agora_uid(call, user_id)
    return {
        "provider": AGORA,
        "token": build_rtc_token(
            app_id, cert, call.room_name, uid, role=ROLE_PUBLISHER,
            token_expire=AGORA_TOKEN_TTL_SECONDS, privilege_expire=AGORA_TOKEN_TTL_SECONDS,
        ),
        "agora_app_id": app_id,
        "agora_uid": uid,
        "channel": call.room_name,
    }
