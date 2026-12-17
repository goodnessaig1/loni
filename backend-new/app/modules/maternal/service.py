"""Pure rules for the pregnancy / postpartum journey plus the few queries the router needs.

Dates: everything is a calendar date in the mother's day (the app sends `today` when it matters; default is UTC today).
`pregnancy_start_date` stays the single source the rest of the backend reads (user_enrichment computes the live week
from it), so every write here keeps it consistent: edd - 280 days while pregnant, the birth time once postpartum.
"""
from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Optional

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.maternal import content
from app.modules.maternal.models import PostpartumCheckin
from app.modules.users.models import StatusEnum, User
from app.modules.users.stage import recovery_stage_of, trimester_of

GESTATION_DAYS = 280
UNDO_BIRTH_WINDOW = timedelta(hours=72)


def _bad(msg: str) -> HTTPException:
    return HTTPException(status_code=400, detail=msg)


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _midnight(d: date) -> datetime:
    return datetime.combine(d, time.min, tzinfo=timezone.utc)


# ------------------------------------------------------------------------------------------------- pregnancy setup ---
def resolve_edd(method: str, *, edd: Optional[date], edd_latest: Optional[date], weeks: Optional[int],
                lmp: Optional[date], today: date) -> tuple[date, Optional[date]]:
    """Validate one of the four set-up answers and return (edd LONI counts from, latest edd or None)."""
    if method == "single":
        if not edd:
            raise _bad("Choose your due date")
        out, latest = edd, None
    elif method == "range":
        if not edd or not edd_latest:
            raise _bad("Choose both the earliest and the latest due date")
        if edd_latest < edd:
            raise _bad("The latest due date can't be before the earliest one")
        if (edd_latest - edd).days > 28:
            raise _bad("A due date range can be at most 4 weeks wide")
        out, latest = edd, edd_latest
    elif method == "weeks":
        if weeks is None or not 1 <= weeks <= 42:
            raise _bad("Choose how many weeks pregnant you are (1-42)")
        out, latest = today + timedelta(days=GESTATION_DAYS - weeks * 7), None
    elif method == "lmp":
        if not lmp:
            raise _bad("Choose the first day of your last period")
        if lmp > today:
            raise _bad("The first day of your last period can't be in the future")
        if (today - lmp).days > 300:
            raise _bad("That date is more than 42 weeks ago. Please check it")
        out, latest = lmp + timedelta(days=GESTATION_DAYS), None
    else:
        raise _bad("Unknown set-up method")
    if out < today - timedelta(days=14):
        raise _bad("That due date has already passed. If your baby has arrived, record the birth instead")
    if out > today + timedelta(days=GESTATION_DAYS + 7):
        raise _bad("That due date is more than 40 weeks away. Please check it")
    return out, latest


def apply_pregnancy_setup(user: User, method: str, edd: date, edd_latest: Optional[date], today: date) -> None:
    start = edd - timedelta(days=GESTATION_DAYS)
    week = max((today - start).days // 7, 0)
    user.status = StatusEnum.pregnant
    user.edd, user.edd_latest, user.edd_method = edd, edd_latest, method
    user.pregnancy_start_date = _midnight(start)
    user.pregnancy_week = f"{week} weeks"
    user.trimester = {1: '1st Trimester', 2: '2nd Trimester', 3: '3rd Trimester'}[trimester_of(max(week, 1))]
    user.baby_age = None
    user.birth_recorded_at = None
    user.birth_date = None


def effective_edd(user: User) -> Optional[date]:
    if user.status != StatusEnum.pregnant:  # no live pregnancy: a kept edd is history (e.g. for undoing a birth)
        return None
    if user.edd:
        return user.edd
    if user.pregnancy_start_date:  # accounts from before pregnancy set-up
        return _as_utc(user.pregnancy_start_date).date() + timedelta(days=GESTATION_DAYS)
    return None


def pregnancy_summary(user: User, today: date) -> dict[str, Any]:
    edd = effective_edd(user)
    base = {
        "status": user.status.value if user.status else None,
        "setup_complete": edd is not None,
        "method": user.edd_method or ("legacy" if edd else None),
        "edd": edd.isoformat() if edd else None,
        "edd_latest": user.edd_latest.isoformat() if user.edd_latest else None,
    }
    if edd is None:
        return base
    days = (today - (edd - timedelta(days=GESTATION_DAYS))).days
    days = min(max(days, 0), 44 * 7)
    week, day = divmod(days, 7)
    return {
        **base,
        "week": week,
        "day": day,
        "trimester": trimester_of(max(week, 1)),
        "completed_weeks": week,
        "remaining_weeks": max(40 - week, 0),
        "days_to_due": (edd - today).days,
        "progress_pct": min(round(days / GESTATION_DAYS * 100), 100),
        "fetal": content.fetal_stats(week),
        "readiness_due": week >= content.READINESS_FROM_WEEK,
    }


# ---------------------------------------------------------------------------------------------------------- birth ---
def record_birth(user: User, born_at: datetime, now: datetime, utc_offset_minutes: Optional[int] = None) -> None:
    """`utc_offset_minutes` is her phone's offset (UTC+1 = 60) so the birthday is her local date; when absent the
    offset carried by an aware `born_at` is used, else UTC."""
    if utc_offset_minutes is None and born_at.tzinfo is not None and born_at.utcoffset() is not None:
        utc_offset_minutes = int(born_at.utcoffset().total_seconds() // 60)
    born_at = _as_utc(born_at).astimezone(timezone.utc)
    if born_at > now + timedelta(minutes=5):
        raise _bad("The birth time can't be in the future")
    if born_at < now - timedelta(weeks=12):
        raise _bad("That is more than 12 weeks ago. Please check the date")
    weeks = (now - born_at).days // 7
    editing = user.status == StatusEnum.newMom and user.birth_recorded_at is not None
    user.status = StatusEnum.newMom
    user.pregnancy_start_date = born_at
    user.birth_date = (born_at + timedelta(minutes=utc_offset_minutes or 0)).date()
    user.baby_age = str(weeks)
    user.pregnancy_week = None
    user.trimester = {'early': 'Early', 'active': 'Subacute', 'extended': 'Ongoing'}[recovery_stage_of(max(weeks, 1))]
    if not editing:  # correcting the time must not restart the 72h undo window
        user.birth_recorded_at = now


async def undo_birth(db: AsyncSession, user: User, now: datetime, today: date) -> None:
    if user.status != StatusEnum.newMom or not user.birth_recorded_at:
        raise _bad("There is no recent birth to undo")
    if now - _as_utc(user.birth_recorded_at) > UNDO_BIRTH_WINDOW:
        raise _bad("The birth was recorded more than 3 days ago. Contact support to change it")
    has_checkins = await db.scalar(select(func.count()).select_from(PostpartumCheckin).where(PostpartumCheckin.user_id == user.id))
    if has_checkins:
        raise _bad("You have already started postpartum check-ins, so this can't be undone here")
    if user.edd is None:  # no due date on record: back to pregnant, waiting for pregnancy set-up
        user.status = StatusEnum.pregnant
        user.pregnancy_start_date = None
        user.pregnancy_week = user.trimester = user.baby_age = None
        user.edd_latest = user.edd_method = None
        user.birth_recorded_at = user.birth_date = None
        return
    apply_pregnancy_setup(user, user.edd_method or "single", user.edd, user.edd_latest, today)


# ------------------------------------------------------------------------------------------------------ postpartum ---
def postpartum_period(days: int) -> tuple[int, Optional[int]]:
    weeks = days // 7
    current = max(m for m in content.CHECKIN_MILESTONES if m <= weeks) if weeks <= content.CHECKIN_MILESTONES[-1] \
        else content.CHECKIN_MILESTONES[-1]
    nxt = next((m for m in content.CHECKIN_MILESTONES if m > weeks), None)
    return current, nxt


def birth_date_of(user: User) -> date:
    if user.status != StatusEnum.newMom or not user.pregnancy_start_date:
        raise HTTPException(status_code=409, detail="Postpartum tracking starts once you record your baby's arrival")
    return user.birth_date or _as_utc(user.pregnancy_start_date).date()


async def postpartum_summary(db: AsyncSession, user: User, today: date) -> dict[str, Any]:
    born = birth_date_of(user)
    days = max((today - born).days, 0)
    period, nxt = postpartum_period(days)
    rows = (await db.execute(select(PostpartumCheckin).where(
        PostpartumCheckin.user_id == user.id, PostpartumCheckin.period_week == period))).scalars().all()
    done = {r.section: r for r in rows}
    weeks = days // 7
    return {
        "birth_date": born.isoformat(),
        "day": days,
        "weeks": weeks,
        "recovery_day": min(days, content.RECOVERY_DAYS),
        "recovery_total": content.RECOVERY_DAYS,
        "progress_pct": min(round(days / content.RECOVERY_DAYS * 100), 100),
        "recovery_stage": recovery_stage_of(max(weeks, 1)),
        "period_week": period,
        "next_checkin_week": nxt,
        "next_checkin_date": (born + timedelta(weeks=nxt)).isoformat() if nxt is not None else None,
        "sections": [{**s, "done": s["key"] in done, "level": done[s["key"]].level if s["key"] in done else None}
                     for s in content.SECTIONS],
        "completed": len(done),
        "total": len(content.SECTIONS),
        "level": overall_level([r.level for r in rows]),
        "flags": sorted({f for r in rows for f in (r.flags or [])}),
    }


def overall_level(levels: list[str]) -> str:
    return "danger" if "danger" in levels else "attention" if "attention" in levels else "ok"


def validate_checkin(section: str, answers: dict[str, Any]) -> tuple[dict[str, Any], list[str], str]:
    if section not in content.QUESTIONS:
        raise HTTPException(status_code=404, detail="Unknown check-in section")
    spec = content.QUESTIONS[section]
    clean: dict[str, Any] = {}
    for key, value in answers.items():
        if key not in spec:
            raise _bad(f"Unknown question: {key}")
        kind, allowed = spec[key]
        if value in (None, "", []):
            continue
        if kind == "one":
            if not isinstance(value, str) or value not in allowed:
                raise _bad(f"Invalid answer for {key}")
        elif kind == "many":
            if not isinstance(value, list) or not value or any(not isinstance(v, str) or v not in allowed for v in value):
                raise _bad(f"Invalid answers for {key}")
            value = sorted(set(value))
        elif kind == "scale":
            if isinstance(value, bool) or not isinstance(value, int) or value not in allowed:
                raise _bad(f"Invalid answer for {key}")
        else:  # text
            if not isinstance(value, str):
                raise _bad(f"Invalid answer for {key}")
            value = value.strip()[:1000]
            if not value:
                continue
        clean[key] = value
    missing = content.REQUIRED[section] - clean.keys()
    if missing:
        raise _bad("Please answer every question")
    flags, levels = [], []
    for sec, key, answer, flag, level in content.FLAG_RULES:
        if sec != section or key not in clean:
            continue
        given = clean[key]
        if given == answer or (isinstance(given, list) and answer in given):
            flags.append(flag)
            levels.append(level)
    if section == "physical" and clean.get("rest") == 1:
        flags.append("no_rest")
        levels.append("attention")
    notes = clean.get("notes")
    if isinstance(notes, str):
        level, signals = triage(notes)
        if level == "danger":
            flags.extend(f"notes_{s}" for s in signals)
            levels.append("danger")
    return clean, flags, overall_level(levels)


# ---------------------------------------------------------------------------------------------------- concerns -------
def triage(text: str) -> tuple[str, list[str]]:
    low = re.sub(r"\s+", " ", text.lower().replace("’", "'"))
    signals = [name for name, phrases in content.DANGER_SIGNALS.items() if any(p in low for p in phrases)]
    return ("danger" if signals else "support"), signals


# ---------------------------------------------------------------------------------------------------- readiness ------
def validate_readiness(answers: dict[str, Any]) -> dict[str, Any]:
    clean: dict[str, Any] = {}
    for key, allowed in content.READINESS.items():
        v = answers.get(key)
        if v is None:
            continue
        if not isinstance(v, str) or v not in allowed:
            raise _bad(f"Invalid answer for {key}")
        clean[key] = v
    place = answers.get("delivery_place")
    if isinstance(place, str) and place.strip():
        clean["delivery_place"] = place.strip()[:200]
    return clean


def today_or(day: Optional[date]) -> date:
    today = datetime.now(timezone.utc).date()
    if day is None:
        return today
    if abs((day - today).days) > 1:  # the phone's local date can only be a day either side of UTC
        raise _bad("Invalid date")
    return day
