"""Pregnancy / postpartum journey API (mounted at /api/v1/maternal) and the private journal (/api/v1/journal).

Mother accounts only. Partners read derived summaries through /users/partner-*; nurses never see these rows."""
from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.ratelimit import limit
from app.modules.maternal import content, service
from app.modules.maternal.models import (BirthReadiness, JournalEntry, MaternalConcern, PostpartumCheckin,
                                         UserHospital)
from app.modules.admin.notify import notify_admins
from app.modules.staff.deps import require_permission
from app.modules.users import partner_sync
from app.modules.users.models import User
from app.modules.users.stage import is_mother
from app.utils.user_enrichment import enrich_user_data

router = APIRouter()
journal_router = APIRouter()


def _ok(data: Any, message: Optional[str] = None) -> dict:
    return {"success": True, "message": message, "data": data}


async def mother(current_user: User = Depends(get_current_user)) -> User:
    if not is_mother(current_user):
        raise HTTPException(status_code=403, detail="This is only available on a mother's account")
    return current_user


async def _tell_partners(db: AsyncSession, user: User, event: str, title: str, body: str, data: dict) -> None:
    """Connected partners she shares updates with hear about it (live + push + Notification Centre). Caller commits."""
    for c in await partner_sync.partners_of(db, user.id):
        if c.updates:
            await partner_sync.tell(db, c.contact_user_id, event, title, body, data)


def _first(user: User) -> str:
    return (user.name or "She").split(" ")[0]


# Staff see that a mother needs follow-up; never her own words (those stay in the record, behind the permission).
CARE_PERMISSION = "support.manage"


def _flag_for_staff(db: AsyncSession, user: User, what: str) -> None:
    notify_admins(db, kind="maternal_danger", category="operational", permission=CARE_PERMISSION,
                  title=f"Danger sign reported by a mother ({what})",
                  body="Open the maternal concerns list and follow up with her.",
                  link=f"/maternal/concerns?user={user.id}")


# ------------------------------------------------------------------------------------------------- pregnancy ---------
class PregnancySetupIn(BaseModel):
    method: Literal["single", "range", "weeks", "lmp"]
    edd: Optional[date] = None
    edd_latest: Optional[date] = None
    weeks: Optional[int] = Field(None, ge=1, le=42)
    lmp: Optional[date] = None
    today: Optional[date] = None


@router.get("/pregnancy")
async def get_pregnancy(today: Optional[date] = None, user: User = Depends(mother)):
    return _ok(service.pregnancy_summary(user, service.today_or(today)))


@router.put("/pregnancy")
async def set_pregnancy(body: PregnancySetupIn, user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    today = service.today_or(body.today)
    edd, latest = service.resolve_edd(body.method, edd=body.edd, edd_latest=body.edd_latest, weeks=body.weeks,
                                      lmp=body.lmp, today=today)
    service.apply_pregnancy_setup(user, body.method, edd, latest, today)
    db.add(user)
    await _tell_partners(db, user, "partner_stage_changed", "Her journey was updated",
                         f"{_first(user)} is now sharing her pregnancy journey.", {"status": "pregnant"})
    await db.commit()
    await db.refresh(user)
    return _ok({"pregnancy": service.pregnancy_summary(user, today), "user": enrich_user_data(user)}, "Pregnancy set up")


# ------------------------------------------------------------------------------------------------- birth -------------
class BirthIn(BaseModel):
    born_at: Optional[datetime] = None
    hours_ago: Optional[int] = Field(None, ge=0, le=24 * 7 * 12)
    # Her phone's UTC offset in minutes (UTC+1 = 60) so the birthday is her local date.
    utc_offset_minutes: Optional[int] = Field(None, ge=-840, le=840)

    @model_validator(mode="after")
    def one_of(self):
        if (self.born_at is None) == (self.hours_ago is None):
            raise ValueError("Send either born_at or hours_ago")
        return self


@router.post("/birth")
async def record_birth(body: BirthIn, user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    now = datetime.now(timezone.utc)
    born_at = body.born_at if body.born_at else now - timedelta(hours=body.hours_ago)
    first_time = user.birth_recorded_at is None or user.status != service.StatusEnum.newMom
    service.record_birth(user, born_at, now, body.utc_offset_minutes)
    db.add(user)
    if first_time:
        await _tell_partners(db, user, "partner_stage_changed", "Her baby has arrived",
                             f"{_first(user)}'s baby has arrived. She is now sharing her recovery after birth.",
                             {"status": "newMom"})
    await db.commit()
    await db.refresh(user)
    return _ok({"user": enrich_user_data(user)}, "Congratulations!")


@router.post("/birth/undo")
async def undo_birth(today: Optional[date] = None, user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    now = datetime.now(timezone.utc)
    await service.undo_birth(db, user, now, service.today_or(today))
    db.add(user)
    await _tell_partners(db, user, "partner_stage_changed", "Her journey was updated",
                         f"{_first(user)} is sharing her pregnancy journey again.", {"status": "pregnant"})
    await db.commit()
    await db.refresh(user)
    return _ok({"user": enrich_user_data(user)}, "Back to your pregnancy")


# ------------------------------------------------------------------------------------------------- concerns ----------
class ConcernIn(BaseModel):
    text: str = Field(..., min_length=3, max_length=2000)


@router.post("/concerns", status_code=201,
             dependencies=[Depends(limit("maternal.concerns", 10, 3600, "You have shared several updates already. Please call a nurse."))])
async def report_concern(body: ConcernIn, user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    level, signals = service.triage(body.text)
    row = MaternalConcern(user_id=user.id, text=body.text.strip(), level=level, signals=signals)
    db.add(row)
    if level == "danger":
        _flag_for_staff(db, user, "concern")
    await db.commit()
    return _ok({"id": row.id, "level": level, "signals": signals})


# ------------------------------------------------------------------------------------------------- readiness ---------
class ReadinessIn(BaseModel):
    antenatal_visit: Optional[str] = None
    delivery_place: Optional[str] = Field(None, max_length=200)
    transport_plan: Optional[str] = None
    done: bool = False


def _readiness_out(row: Optional[BirthReadiness]) -> dict:
    return {"answers": row.answers if row else {}, "completed": bool(row and row.completed_at),
            "completed_at": row.completed_at.isoformat() if row and row.completed_at else None}


@router.get("/readiness")
async def get_readiness(user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    return _ok(_readiness_out(await db.get(BirthReadiness, user.id)))


@router.put("/readiness")
async def put_readiness(body: ReadinessIn, user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    answers = service.validate_readiness(body.model_dump(exclude={"done"}))
    if body.done and set(content.READINESS) - answers.keys():
        raise HTTPException(status_code=400, detail="Please answer every question")
    row = await db.get(BirthReadiness, user.id)
    if row is None:
        row = BirthReadiness(user_id=user.id, answers=answers)
        db.add(row)
    else:
        row.answers = answers
    if body.done:
        row.completed_at = row.completed_at or datetime.now(timezone.utc)
    await db.commit()
    return _ok(_readiness_out(row))


# ------------------------------------------------------------------------------------------------- postpartum --------
class CheckinIn(BaseModel):
    answers: dict[str, Any]
    today: Optional[date] = None


@router.get("/postpartum")
async def get_postpartum(today: Optional[date] = None, user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    return _ok(await service.postpartum_summary(db, user, service.today_or(today)))


@router.get("/postpartum/questions")
async def postpartum_questions(user: User = Depends(mother)):
    return _ok({"sections": content.SECTIONS, "required": {k: sorted(v) for k, v in content.REQUIRED.items()}})


@router.put("/postpartum/checkins/{section}")
async def put_checkin(section: str, body: CheckinIn, user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    today = service.today_or(body.today)
    born = service.birth_date_of(user)
    period, _ = service.postpartum_period(max((today - born).days, 0))
    answers, flags, level = service.validate_checkin(section, body.answers)
    row = (await db.execute(select(PostpartumCheckin).where(
        PostpartumCheckin.user_id == user.id, PostpartumCheckin.period_week == period,
        PostpartumCheckin.section == section))).scalar_one_or_none()
    if row is None:
        db.add(PostpartumCheckin(user_id=user.id, period_week=period, section=section, answers=answers, flags=flags, level=level))
    else:  # answering again in the same period replaces the earlier answers
        row.answers, row.flags, row.level = answers, flags, level
    if level == "danger":
        _flag_for_staff(db, user, f"postpartum {section} check-in")
    await db.commit()
    return _ok({"section": section, "level": level, "flags": flags,
                "summary": await service.postpartum_summary(db, user, today)})


# ------------------------------------------------------------------------------------------------- hospitals ---------
class HospitalIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    address: Optional[str] = Field(None, max_length=300)
    place_id: Optional[str] = Field(None, max_length=200)
    lat: Optional[float] = Field(None, ge=-90, le=90)
    lng: Optional[float] = Field(None, ge=-180, le=180)


MAX_HOSPITALS = 5


def _hospital_out(h: UserHospital) -> dict:
    return {"id": h.id, "name": h.name, "address": h.address, "place_id": h.place_id,
            "lat": float(h.lat) if h.lat else None, "lng": float(h.lng) if h.lng else None, "is_primary": h.is_primary}


async def _hospitals(db: AsyncSession, user_id: str) -> list[dict]:
    rows = (await db.execute(select(UserHospital).where(UserHospital.user_id == user_id)
                             .order_by(UserHospital.is_primary.desc(), UserHospital.created_at))).scalars().all()
    return [_hospital_out(h) for h in rows]


@router.get("/hospitals")
async def list_hospitals(user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    return _ok({"hospitals": await _hospitals(db, user.id)})


@router.get("/hospitals/search", dependencies=[Depends(limit("maternal.hospital_search", 60, 60))])
async def search_hospitals(lat: float = Query(..., ge=-90, le=90), lng: float = Query(..., ge=-180, le=180),
                           q: Optional[str] = Query(None, max_length=120), user: User = Depends(mother)):
    """Nearby hospitals, or a text search biased to her position. Empty list when Maps is not configured."""
    from app.modules.rides.services import maps_service  # the Places proxy lives with the (dormant) ride module
    if q and len(q.strip()) >= 3:
        results = await maps_service.search_places(q.strip(), lat, lng)
    else:
        results = await maps_service.nearest_hospitals(lat, lng, limit=10)
    return _ok({"hospitals": [{"name": h.name, "address": h.address, "place_id": h.place_id,
                               "lat": h.location.lat, "lng": h.location.lng, "distance_meters": h.distance_meters}
                              for h in results]})


@router.post("/hospitals", status_code=201)
async def add_hospital(body: HospitalIn, user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    count = await db.scalar(select(func.count()).select_from(UserHospital).where(UserHospital.user_id == user.id))
    if body.place_id:
        dup = await db.scalar(select(UserHospital.id).where(UserHospital.user_id == user.id, UserHospital.place_id == body.place_id))
        if dup:
            return _ok({"hospitals": await _hospitals(db, user.id)}, "Already added")
    if count >= MAX_HOSPITALS:
        raise HTTPException(status_code=400, detail=f"You can save up to {MAX_HOSPITALS} hospitals")
    db.add(UserHospital(user_id=user.id, name=body.name.strip(), address=(body.address or "").strip() or None,
                        place_id=body.place_id, lat=str(body.lat) if body.lat is not None else None,
                        lng=str(body.lng) if body.lng is not None else None, is_primary=count == 0))
    await db.commit()
    return _ok({"hospitals": await _hospitals(db, user.id)}, "Hospital added")


@router.put("/hospitals/{hospital_id}/primary")
async def make_primary(hospital_id: int, user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    h = await db.get(UserHospital, hospital_id)
    if not h or h.user_id != user.id:
        raise HTTPException(status_code=404, detail="Hospital not found")
    await db.execute(update(UserHospital).where(UserHospital.user_id == user.id).values(is_primary=False))
    h.is_primary = True
    await db.commit()
    return _ok({"hospitals": await _hospitals(db, user.id)})


@router.delete("/hospitals/{hospital_id}")
async def remove_hospital(hospital_id: int, user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    h = await db.get(UserHospital, hospital_id)
    if not h or h.user_id != user.id:
        raise HTTPException(status_code=404, detail="Hospital not found")
    was_primary = h.is_primary
    await db.delete(h)
    await db.flush()
    if was_primary:  # keep exactly one primary while any remain
        nxt = (await db.execute(select(UserHospital).where(UserHospital.user_id == user.id)
                                .order_by(UserHospital.created_at).limit(1))).scalar_one_or_none()
        if nxt:
            nxt.is_primary = True
    await db.commit()
    return _ok({"hospitals": await _hospitals(db, user.id)})


# ------------------------------------------------------------------------------------------------- journal -----------
class JournalStyle(BaseModel):
    color: Literal["default", "white", "blue", "teal", "yellow", "orange"] = "default"
    font: Literal["Nunito", "System", "Serif"] = "Nunito"
    weight: Literal["Regular", "Medium", "Bold"] = "Medium"
    size: int = Field(16, ge=12, le=28)
    align: Literal["left", "center", "right", "justify"] = "left"


def _title(v: Optional[str]) -> Optional[str]:
    if v is None:
        return v
    v = v.strip()
    if not v:
        raise ValueError("Give your note a title")
    return v


class JournalIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)
    body: str = Field("", max_length=20000)
    style: Optional[JournalStyle] = None

    _strip_title = field_validator("title")(_title)


class JournalPatch(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=120)
    body: Optional[str] = Field(None, max_length=20000)
    style: Optional[JournalStyle] = None

    _strip_title = field_validator("title")(_title)


def _entry_out(e: JournalEntry, full: bool = True) -> dict:
    out = {"id": e.id, "title": e.title, "created_at": e.created_at.isoformat() if e.created_at else None,
           "updated_at": e.updated_at.isoformat() if e.updated_at else None,
           "preview": (e.body or "")[:140]}
    if full:
        out.update({"body": e.body or "", "style": e.style or JournalStyle().model_dump()})
    return out


async def _own_entry(db: AsyncSession, user: User, entry_id: int) -> JournalEntry:
    e = await db.get(JournalEntry, entry_id)
    if not e or e.user_id != user.id:
        raise HTTPException(status_code=404, detail="Note not found")
    return e


@journal_router.get("")
async def list_entries(q: Optional[str] = Query(None, max_length=100), sort: Literal["newest", "oldest"] = "newest",
                       limit_: int = Query(50, alias="limit", ge=1, le=100), offset: int = Query(0, ge=0),
                       user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    stmt = select(JournalEntry).where(JournalEntry.user_id == user.id)
    if q and q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(JournalEntry.title.ilike(like), JournalEntry.body.ilike(like)))
    total = await db.scalar(select(func.count()).select_from(stmt.subquery()))
    order = JournalEntry.created_at.desc() if sort == "newest" else JournalEntry.created_at.asc()
    rows = (await db.execute(stmt.order_by(order, JournalEntry.id.desc()).limit(limit_).offset(offset))).scalars().all()
    return _ok({"entries": [_entry_out(e, full=False) for e in rows], "total": total})


@journal_router.post("", status_code=201, dependencies=[Depends(limit("journal.create", 60, 3600))])
async def create_entry(body: JournalIn, user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    e = JournalEntry(user_id=user.id, title=body.title.strip(), body=body.body,
                     style=(body.style or JournalStyle()).model_dump())
    db.add(e)
    await db.commit()
    await db.refresh(e)
    return _ok(_entry_out(e), "Saved")


@journal_router.get("/{entry_id}")
async def get_entry(entry_id: int, user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    return _ok(_entry_out(await _own_entry(db, user, entry_id)))


@journal_router.patch("/{entry_id}")
async def update_entry(entry_id: int, body: JournalPatch, user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    e = await _own_entry(db, user, entry_id)
    if body.title is not None:
        e.title = body.title.strip()
    if body.body is not None:
        e.body = body.body
    if body.style is not None:
        e.style = body.style.model_dump()
    await db.commit()
    await db.refresh(e)
    return _ok(_entry_out(e), "Saved")


@journal_router.delete("/{entry_id}", status_code=204)
async def delete_entry(entry_id: int, user: User = Depends(mother), db: AsyncSession = Depends(get_db)):
    e = await _own_entry(db, user, entry_id)
    await db.delete(e)
    await db.commit()
    return Response(status_code=204)


# ------------------------------------------------------------------------------------------------- staff -------------
# Mounted at /api/v1/admin/maternal. Read-only list of what needs a nurse's follow-up.
admin_router = APIRouter()


@admin_router.get("/concerns")
async def staff_concerns(kind: Literal["all", "concern", "checkin"] = "all",
                         level: Literal["danger", "flagged"] = "danger",
                         page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
                         user: str | None = Query(None, max_length=64),
                         staff=Depends(require_permission(CARE_PERMISSION)), db: AsyncSession = Depends(get_db)):
    """Concerns she wrote and postpartum check-ins, newest first. `level=danger` (default) lists danger signs only;
    `flagged` adds check-ins at "attention". Concern text is included (staff with this permission follow up)."""
    levels = ["danger"] if level == "danger" else ["danger", "attention"]
    # `user` narrows to one mother (the admin notification links here with ?user=<id>).
    c_where = [MaternalConcern.level == "danger"] + ([MaternalConcern.user_id == user] if user else [])
    p_where = [PostpartumCheckin.level.in_(levels)] + ([PostpartumCheckin.user_id == user] if user else [])
    items: list[dict] = []
    total = 0
    take = page * page_size  # merge the two newest-first lists, then cut the page
    if kind in ("all", "concern"):
        cq = select(MaternalConcern, User.name).join(User, User.id == MaternalConcern.user_id) \
            .where(*c_where)
        total += await db.scalar(select(func.count()).select_from(MaternalConcern).where(*c_where))
        for c, name in (await db.execute(cq.order_by(MaternalConcern.created_at.desc(), MaternalConcern.id.desc())
                                         .limit(take))).all():
            items.append({"type": "concern", "id": c.id, "user_id": c.user_id, "user_name": name, "level": c.level,
                          "signals": c.signals or [], "text": c.text, "status": c.status, "section": None,
                          "period_week": None, "created_at": c.created_at.isoformat() if c.created_at else None})
    if kind in ("all", "checkin"):
        pq = select(PostpartumCheckin, User.name).join(User, User.id == PostpartumCheckin.user_id) \
            .where(*p_where)
        total += await db.scalar(select(func.count()).select_from(PostpartumCheckin).where(*p_where))
        for r, name in (await db.execute(pq.order_by(PostpartumCheckin.updated_at.desc(), PostpartumCheckin.id.desc())
                                         .limit(take))).all():
            at = r.updated_at or r.created_at
            items.append({"type": "checkin", "id": r.id, "user_id": r.user_id, "user_name": name, "level": r.level,
                          "signals": r.flags or [], "text": None, "status": None, "section": r.section,
                          "period_week": r.period_week, "created_at": at.isoformat() if at else None})
    items.sort(key=lambda i: i["created_at"] or "", reverse=True)
    start = (page - 1) * page_size
    return _ok({"items": items[start:start + page_size], "total": total, "page": page,
                "pages": max(1, -(-total // page_size))})
