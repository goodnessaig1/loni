"""Agora RTC token builder (AccessToken2, the "007..." tokens).

The RTC part of Agora's own Python 3 builder (github.com/AgoraIO/Tools,
DynamicKey/AgoraDynamicKey/python3/src: AccessToken2.py, RtcTokenBuilder2.py, Packer.py),
ported here so the backend needs no extra package. Agora's code is MIT licensed:
Copyright (c) 2023 Agora Community. tests/test_agora_token.py checks this against the fixed
tokens in Agora's own test suite.
"""
import base64
import hmac
import secrets
import struct
import time
import zlib
from hashlib import sha256

VERSION = "007"

SERVICE_RTC = 1
PRIVILEGE_JOIN_CHANNEL = 1
PRIVILEGE_PUBLISH_AUDIO = 2
PRIVILEGE_PUBLISH_VIDEO = 3
PRIVILEGE_PUBLISH_DATA = 4

ROLE_PUBLISHER = 1
ROLE_SUBSCRIBER = 2


def _u16(x: int) -> bytes:
    return struct.pack("<H", int(x))


def _u32(x: int) -> bytes:
    return struct.pack("<I", int(x))


def _string(b: bytes | str) -> bytes:
    if isinstance(b, str):
        b = b.encode("utf-8")
    return _u16(len(b)) + b


def _is_hex32(s: str) -> bool:
    if len(s) != 32:
        return False
    try:
        bytes.fromhex(s)
    except ValueError:
        return False
    return True


def build_rtc_token(
    app_id: str,
    app_certificate: str,
    channel_name: str,
    uid: int,
    *,
    role: int = ROLE_PUBLISHER,
    token_expire: int = 3600,
    privilege_expire: int = 3600,
    issue_ts: int | None = None,
    salt: int | None = None,
    privileges: dict[int, int] | None = None,
) -> str:
    """A token that lets `uid` join `channel_name` (and publish, for a publisher) for
    `token_expire` seconds. `issue_ts`, `salt` and `privileges` exist for tests only.
    Raises ValueError for credentials that are not Agora's 32-character hex ids."""
    if not _is_hex32(app_id) or not _is_hex32(app_certificate):
        raise ValueError("AGORA_APP_ID and AGORA_APP_CERTIFICATE must each be 32 hex characters")

    issue_ts = int(time.time()) if issue_ts is None else issue_ts
    salt = secrets.SystemRandom().randint(1, 99999999) if salt is None else salt

    if privileges is None:
        privileges = {PRIVILEGE_JOIN_CHANNEL: privilege_expire}
        if role == ROLE_PUBLISHER:
            for p in (PRIVILEGE_PUBLISH_AUDIO, PRIVILEGE_PUBLISH_VIDEO, PRIVILEGE_PUBLISH_DATA):
                privileges[p] = privilege_expire

    uid_bytes = b"" if uid == 0 else str(uid).encode("utf-8")
    service = (
        _u16(SERVICE_RTC)
        + _u16(len(privileges))
        + b"".join(_u16(k) + _u32(v) for k, v in sorted(privileges.items()))
        + _string(channel_name)
        + _string(uid_bytes)
    )

    signing_info = _string(app_id) + _u32(issue_ts) + _u32(token_expire) + _u32(salt) + _u16(1) + service
    key = hmac.new(_u32(issue_ts), app_certificate.encode("utf-8"), sha256).digest()
    key = hmac.new(_u32(salt), key, sha256).digest()
    signature = hmac.new(key, signing_info, sha256).digest()

    return VERSION + base64.b64encode(zlib.compress(_string(signature) + signing_info)).decode("utf-8")
