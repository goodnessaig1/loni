"""The Agora token builder must produce byte-for-byte what Agora's own builder does: these are the
fixed tokens from Agora's test suite (AgoraIO/Tools, python3/test/AccessToken2Test.py), built with
the same app id, certificate, channel, uid, timestamp and salt."""
import pytest

from app.modules.calls.services.agora_token import build_rtc_token, PRIVILEGE_JOIN_CHANNEL

APP_ID = "970CA35de60c44645bbae8a215061b33"
APP_CERT = "5CFd2fd1755d40ecb72977518be15d3b"
CHANNEL = "7d72365eb983485397e3e3f9d460bdda"


def _build(uid):
    return build_rtc_token(APP_ID, APP_CERT, CHANNEL, uid, token_expire=600, issue_ts=1111111, salt=1,
                           privileges={PRIVILEGE_JOIN_CHANNEL: 600})


def test_matches_agoras_token_for_a_numeric_uid():
    assert _build(2882341273) == (
        "007eJxTYBBbsMMnKq7p9Hf/HcIX5kce9b518kCiQgSr5Zrp4X1Tu6UUGCzNDZwdjU1TUs0Mkk1MzExMk5ISUy0SjQxNDcwMk4yN3b8IM"
        "EQwMTAwMoAwBIL4CgzmKeZGxmamqUmWFsYmFqbGluapxqnGaZYpJmYGSSkpiVwMRhYWRsYmhkbmxgDCaiTj"
    )


def test_matches_agoras_token_for_uid_0():
    assert _build(0) == (
        "007eJxTYLhzZP08Lxa1Pg57+TcXb/3cZ3wi4V6kbpbOog0G2dOYk20UGCzNDZwdjU1TUs0Mkk1MzExMk5ISUy0SjQxNDcwMk4yN3b8IM"
        "EQwMTAwMoAwBIL4CgzmKeZGxmamqUmWFsYmFqbGluapxqnGaZYpJmYGSSkpiQwMADacImo="
    )


def test_publisher_tokens_differ_per_call_and_start_with_the_version():
    a = build_rtc_token(APP_ID, APP_CERT, "room-a", 1)
    b = build_rtc_token(APP_ID, APP_CERT, "room-a", 1)
    assert a.startswith("007") and b.startswith("007")
    assert a != b  # random salt


@pytest.mark.parametrize("app_id,cert", [("", APP_CERT), (APP_ID, ""), ("x" * 32, APP_CERT)])
def test_rejects_credentials_that_are_not_agora_ids(app_id, cert):
    with pytest.raises(ValueError):
        build_rtc_token(app_id, cert, "room", 1)
