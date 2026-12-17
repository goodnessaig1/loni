import uuid
import asyncio
from datetime import datetime, timezone
from app.modules.ai_chat.providers import create_chat, get_provider
from app.core.config import settings
from app.core.database import AsyncSessionLocal
from app.core.mongo_db import get_mongo_db
from app.modules.ai_chat import messages as safe_messages
from app.modules.ai_chat import classifier, investigation, lookup, nigerian, safety, signals
from app.modules.ai_chat.context import profile_lines, stage_context, stage_text
from app.modules.ai_chat.prompts import (
    CHECKIN_DIRECTIVE, CHECKIN_INTENSIVE_EXTRA, CONTEXT_TEMPLATE, EMOTIONAL_FLAG_DIRECTIVE, FACTS_TEMPLATE, INFO_ONLY_DIRECTIVE,
    KNOWLEDGE_TEMPLATE,
    LOOKUP_NEEDS_PLACE, LOOKUP_NO_RESULTS, LOOKUP_TEMPLATE, LOOKUP_UNAVAILABLE, MEMORY_TEMPLATE, URGENT_DIRECTIVE,
    build_system_prompt,
)
from app.modules.ai_chat.triage import ANSWER_PATTERNS, StageContext, TriageResult, Urgency, is_personal, triage

async def generate_and_update_title(session_id: str, user_id: str, content: str, client, model: str):
    try:
        response = await client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": "Generate a concise title (maximum 4 words) summarizing the user's message. Output ONLY the title text, without quotes, punctuation, or any other formatting."},
                {"role": "user", "content": content}
            ],
            temperature=0.3,
            max_tokens=15,
            stream=False
        )
        title = response.choices[0].message.content.strip()
        if title.startswith('"') and title.endswith('"'):
            title = title[1:-1]
            
        if title:
            await update_chat_session_title(session_id, user_id, title)
    except Exception as e:
        print(f"Error generating title: {e}")


def _sse(payload: dict) -> str:
    import json
    return f"data: {json.dumps(payload)}\n\n"


def _meta(result: TriageResult) -> dict:
    actions = []
    for a in result.actions:
        a = dict(a)
        if a["type"] == "call_emergency":
            a["phone"] = settings.EMERGENCY_PHONE
        actions.append(a)
    return {"urgency": result.urgency.value, "domain": result.domain, "answer_type": result.answer_type, "actions": actions,
            "rule_ids": list(result.rule_ids)}


def build_llm_messages(history: list, user, stage: StageContext, result: TriageResult, origin: dict | None = None,
                       memory_lines: list | None = None, lookup_block: str | None = None, fact_lines: list | None = None,
                       knowledge_block: str | None = None, user_text: str = "", investigation_note: str | None = None) -> list:
    """System prompt, her profile context, the conversation, and (last, so it carries the most weight) the
    directive for this particular turn."""
    msgs = [
        {"role": "system", "content": build_system_prompt(settings.EMERGENCY_PHONE)},
        {"role": "system", "content": CONTEXT_TEMPLATE.format(lines="\n".join(profile_lines(user, stage)))},
    ]
    if fact_lines:
        msgs.append({"role": "system", "content": FACTS_TEMPLATE.format(lines="\n".join(fact_lines))})
    if memory_lines:
        msgs.append({"role": "system", "content": MEMORY_TEMPLATE.format(lines="\n".join(memory_lines))})
    msgs += [{"role": m["role"], "content": m["content"]} for m in history]
    if lookup_block:
        msgs.append({"role": "system", "content": lookup_block})
    if knowledge_block:
        msgs.append({"role": "system", "content": KNOWLEDGE_TEMPLATE.format(docs=knowledge_block)})

    directives = []
    if result.urgency == Urgency.urgent:
        directives.append(URGENT_DIRECTIVE)
    if result.info_only:
        directives.append(INFO_ONLY_DIRECTIVE)
    if "severe_low_mood" in result.rule_ids:
        directives.append(EMOTIONAL_FLAG_DIRECTIVE)
    if origin and origin.get("type") == "checkin":
        directives.append(CHECKIN_DIRECTIVE.format(
            category=origin.get("category", "general"), level=origin.get("level", "standard"), text=origin.get("text", ""),
            extra=CHECKIN_INTENSIVE_EXTRA if origin.get("level") == "intensive" else ""))
    pattern = ANSWER_PATTERNS.get(result.answer_type, "")
    if pattern and result.urgency != Urgency.urgent:
        directives.append("RESPONSE PATTERN: " + pattern)
    if investigation_note and result.urgency not in (Urgency.urgent, Urgency.emergency):
        directives.append(investigation_note)
    local = nigerian.directive(user_text, serious=result.urgency in (Urgency.urgent, Urgency.emergency))
    if local:
        directives.append(local)
    if directives:
        msgs.append({"role": "system", "content": "\n\n".join(directives)})
    return msgs


async def _record_safety_event(db, user_id: str, session_id: str, result: TriageResult, llm_called: bool, notes: list,
                               quality_signals: list | None = None, inv=None):
    """What was decided and why, plus implicit quality signals (she corrected Loni, asked again, said thanks).
    Never the message text: health details stay out of the audit trail."""
    try:
        high_risk = result.urgency in (Urgency.emergency, Urgency.urgent) or result.domain == "mental_health"
        await db["ai_safety_events"].insert_one({
            "id": str(uuid.uuid4()), "needs_review": high_risk, "reviewed_at": None, "reviewed_by": None, "review_note": None,
            "user_id": user_id, "session_id": session_id, "urgency": result.urgency.value,
            "domain": result.domain, "answer_type": result.answer_type, "rule_ids": result.rule_ids,
            "info_only": result.info_only, "llm_called": llm_called, "validator_notes": len(notes),
            "signals": quality_signals or [],
            "investigation": ({"id": inv.id, "turn": inv.turns + 1, "ready": inv.ready} if inv else None),
            "created_at": datetime.now(timezone.utc),
        })
    except Exception as e:  # auditing must never break a chat
        print(f"Could not record safety event: {e}")


def choose_model(result: TriageResult, main: str, fast: str) -> str:
    """Cheapest model that is good enough: greetings and small talk with no health content use the fast model.
    Anything with a symptom, a medicine, a test, emotion or any urgency stays on the main model."""
    if settings.AI_ROUTE_SMALL_TALK and result.answer_type == "greeting" and result.urgency == Urgency.educational and not result.rule_ids:
        return fast
    return main


def _client_and_model():
    """The configured LLM (AI_PROVIDER in .env; Gemini by default) - see providers.py."""
    p = get_provider()
    return p.client, p.model


async def _learn_and_recall(user_id: str, text: str) -> tuple:
    """Note what this message tells us (day tags + structured facts), and return (day lines, fact lines, earlier
    symptom notes) for the AI. Silent on any failure and does nothing if she turned memory off.

    Earlier symptom notes are (symptom key, description) for symptoms first noted BEFORE today, so a repeated
    complaint ("my head is hurting again") is recognised without mistaking today's first mention for history."""
    try:
        from app.modules.checkins import facts as fx, memory as mem, service as cs
        async with AsyncSessionLocal() as db:
            prefs = await cs.get_preferences(db, user_id)
            if not prefs.remember:
                return [], [], []
            today = cs.policy.local_now(datetime.now(timezone.utc), cs.policy.safe_zone(prefs.timezone, settings.CHECKIN_DEFAULT_TZ)).date()
            await mem.remember(db, user_id, text, today)
            await fx.learn(db, user_id, text, today)
            day_lines = mem.context_lines(await mem.recent_notes(db, user_id, today, days=7), today)
            facts = await fx.list_facts(db, user_id)
            earlier = [(f.key, fx.describe(f, today)) for f in facts if f.kind == "symptom" and f.first_noted and f.first_noted < today]
            return day_lines, fx.context_lines(facts, today), earlier
    except Exception as e:
        print(f"Could not use memory: {e}")
        return [], [], []


async def _knowledge(text: str, stage: StageContext) -> list:
    """Approved, unexpired knowledge-base documents that match her question and stage ([] on any failure)."""
    try:
        from app.modules.knowledge import service as kb
        async with AsyncSessionLocal() as db:
            return await kb.search(db, text, stage.kind, stage.week, datetime.now(timezone.utc).date())
    except Exception as e:
        print(f"Could not search the knowledge base: {e}")
        return []


async def _save_assistant(db, session_id: str, content: str, meta: dict):
    await db["messages"].insert_one({
        "id": str(uuid.uuid4()), "session_id": session_id, "role": "assistant", "content": content,
        "meta": meta, "created_at": datetime.now(timezone.utc),
    })


async def stream_chat_message(session_id: str, user_id: str, content: str, user=None):
    db = get_mongo_db()
    now = datetime.now(timezone.utc)

    # 1. Save user message to DB
    await db["messages"].insert_one({
        "id": str(uuid.uuid4()), "session_id": session_id, "role": "user", "content": content, "created_at": now,
    })
    await db["sessions"].update_one({"id": session_id}, {"$set": {"updated_at": now}})

    # 2. Triage FIRST, from her words and her profile only. The model never gets a vote on emergencies.
    stage = stage_context(user)
    result = triage(content, stage)
    client, model = _client_and_model()

    # 2b. Second opinion from a small model on anything the rules did not already call an emergency. It can only
    #     raise urgency and fails open (rules only) if it is slow or broken.
    if settings.AI_TRIAGE_CLASSIFIER and result.urgency != Urgency.emergency:
        recent = await get_session_messages(session_id, limit=5)
        result = classifier.merge(result, await classifier.classify(
            client, get_provider().classifier_model, content, stage, recent,
            max_tokens=get_provider().short_max_tokens), content)
    meta = _meta(result)
    yield _sse({"meta": meta})

    # 2c. If this chat began from a check-in notification, remember that, and count this as her answering it.
    sessions = await db["sessions"].find({"id": session_id}).to_list(length=1)
    origin = (sessions[0].get("origin") if sessions else None)
    if origin and origin.get("type") == "checkin":
        try:
            from app.modules.checkins.service import record_response
            await record_response(AsyncSessionLocal, session_id, user_id, content, result.urgency.value)
        except Exception as e:  # tracking must never break a chat
            print(f"Could not record check-in response: {e}")

    # 3. Emergency: fixed message now, model not called. Nothing waits on a network round trip.
    if result.urgency == Urgency.emergency:
        text = safe_messages.emergency_message(result.template, stage_text(stage), settings.EMERGENCY_PHONE)
        yield _sse({"content": text})
        yield "data: [DONE]\n\n"
        await _save_assistant(db, session_id, text, meta)
        await _record_safety_event(db, user_id, session_id, result, False, [])
        return

    # 3c. Facility questions (hours, phone, address) are answered from a live lookup, never from the model's memory.
    lookup_result, lookup_block = None, None
    if lookup.is_facility_lookup(content):
        if lookup.needs_place(content):
            lookup_block = LOOKUP_NEEDS_PLACE
        elif not lookup.configured():
            lookup_block = LOOKUP_UNAVAILABLE
        else:
            lookup_result = await lookup.lookup(content)
            lookup_block = (LOOKUP_TEMPLATE.format(provider=lookup_result.provider, results=lookup.format_for_model(lookup_result))
                            if lookup_result.found else LOOKUP_NO_RESULTS)
            if lookup_result.found:
                meta = {**meta, "sources": lookup_result.sources()}

    # 3d. What she has told Loni lately (tags, not her words) so the chat feels continuous; also learn from this message.
    memory_lines, fact_lines, earlier_symptoms = await _learn_and_recall(user_id, content)

    # 3e. Clinician-approved reference notes for this question and stage (only approved, unexpired documents).
    knowledge_hits = await _knowledge(content, stage)
    knowledge_block = None
    if knowledge_hits:
        from app.modules.knowledge import service as kb
        knowledge_block = kb.format_for_model(knowledge_hits)
        meta = {**meta, "sources": [*meta.get("sources", []), *kb.sources(knowledge_hits)]}

    # 4. Conversation history for context (last 20 messages; it already contains the message just saved)
    history = await get_session_messages(session_id, limit=20)

    # 4b. A symptom she reports (not an emergency, not urgent): what Loni still needs to find out, warning signs first,
    #     so it investigates like a nurse instead of replying "see a nurse". Carries on across turns via the saved meta.
    inv = None
    if result.urgency in (Urgency.routine, Urgency.educational) and not result.info_only:
        inv = investigation.assess(content, stage, history, earlier_symptoms, personal=is_personal(content))
    saved_meta = {**meta, "investigation": investigation.meta(inv)} if inv else meta

    openai_messages = build_llm_messages(history, user, stage, result, origin, memory_lines, lookup_block,
                                         fact_lines, knowledge_block, content,
                                         investigation.directive(inv) if inv else None)

    # 5. Urgent: the fixed "get checked today" line goes out before any model text, so it is there even if the model fails.
    full = ""
    if result.urgency == Urgency.urgent:
        header = safe_messages.urgent_header(result.template, settings.EMERGENCY_PHONE)
        full += header
        yield _sse({"content": header})

    # 6. Stream the model. Small talk goes to the fast (cheaper) model; everything health-related to the main one.
    #    If the main model is overloaded or down before it says anything, the fast one answers.
    backup = get_provider().classifier_model
    model = choose_model(result, model, backup)
    models = [model] + ([backup] if backup != model else [])
    model_text = ""
    for i, m in enumerate(models):
        last = i == len(models) - 1
        try:
            # With a backup waiting, the main model gets one try instead of the client's retry.
            response = await create_chat(client if last else client.with_options(max_retries=0),
                                         model=m, messages=openai_messages, temperature=0.5, stream=True)
            async for chunk in response:
                delta = chunk.choices[0].delta.content if chunk.choices else None
                if delta:
                    model_text += delta
                    yield _sse({"content": delta})
            full += model_text
            break
        except Exception as e:
            print(f"Error calling AI API ({m}): {e}")
            if model_text or last:
                if result.urgency == Urgency.urgent:
                    fallback = "I'm having trouble answering right now, but please don't wait: use **Talk to a Nurse** below or get to a health facility."
                else:
                    fallback = "I'm sorry, I am currently experiencing technical difficulties. Please try again later."
                yield _sse({"content": fallback})
                full += fallback
                model_text = fallback
                break

    # 7. Check what the model said before it is saved as the final answer.
    notes = safety.validate(result.urgency, model_text, result.answer_type,
                            lookup_result.allowed_numbers() if lookup_result is not None else None,
                            reminded_recently=safety.reminded_recently(history))
    for note in notes:
        extra = f"\n\n{note}"
        full += extra
        yield _sse({"content": extra})
    if lookup_result is not None and lookup_result.found:   # the source line is ours, so it is always shown and always right
        footer = lookup.source_footer(lookup_result)
        full += footer
        yield _sse({"content": footer})

    yield "data: [DONE]\n\n"
    await _save_assistant(db, session_id, full, saved_meta)
    await _record_safety_event(db, user_id, session_id, result, True, notes,
                               signals.detect(content, history), inv)


async def create_chat_session(user_id: str, title: str = "New Chat"):
    db = get_mongo_db()
    session_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    
    session_doc = {
        "id": session_id,
        "user_id": user_id,
        "title": title,
        "created_at": now,
        "updated_at": now
    }
    
    await db["sessions"].insert_one(session_doc)
    session_doc.pop("_id", None)
    return session_doc

async def get_user_sessions(user_id: str):
    db = get_mongo_db()
    cursor = db["sessions"].find({"user_id": user_id}).sort("updated_at", -1)
    sessions = await cursor.to_list(length=100)
    for s in sessions:
        s.pop("_id", None)
    return sessions

async def owns_session(user_id: str, session_id: str) -> bool:
    """Is this chat hers? A direct lookup: the session list is capped (100 newest), so checking membership in
    it wrongly refused her older chats."""
    found = await get_mongo_db()["sessions"].find({"id": session_id, "user_id": user_id}).limit(1).to_list(length=1)
    return bool(found)

async def delete_chat_session(session_id: str, user_id: str) -> bool:
    db = get_mongo_db()
    result = await db["sessions"].delete_one({"id": session_id, "user_id": user_id})
    if result.deleted_count > 0:
        await db["messages"].delete_many({"session_id": session_id})
        return True
    return False

async def clear_user_sessions(user_id: str) -> bool:
    db = get_mongo_db()
    # Find all sessions to get their IDs
    cursor = db["sessions"].find({"user_id": user_id})
    sessions = await cursor.to_list(length=None)
    session_ids = [s["id"] for s in sessions]
    
    if session_ids:
        await db["messages"].delete_many({"session_id": {"$in": session_ids}})
        await db["sessions"].delete_many({"user_id": user_id})
    return True

async def update_chat_session_title(session_id: str, user_id: str, title: str) -> bool:
    db = get_mongo_db()
    result = await db["sessions"].update_one(
        {"id": session_id, "user_id": user_id},
        {"$set": {"title": title, "updated_at": datetime.now(timezone.utc)}}
    )
    return result.modified_count > 0

async def get_session_messages(session_id: str, limit: int = 1000, skip: int = 0):
    db = get_mongo_db()
    # Sort by created_at DESC so we can paginate from newest to oldest
    cursor = db["messages"].find({"session_id": session_id}).sort("created_at", -1).skip(skip).limit(limit)
    messages = await cursor.to_list(length=limit)
    for m in messages:
        m.pop("_id", None)
    
    # Reverse so they are returned in chronological order
    messages.reverse()
    return messages




# ── explicit feedback on an answer ("was this helpful?") ─────────────────────────────────────────────

async def record_feedback(user_id: str, session_id: str, message_id: str, helpful: bool, reason: str | None) -> bool:
    """One rating per answer (a new rating replaces the old). Stores what Loni decided for that answer (urgency,
    question type, investigation pathway), not the words, so patterns can be studied without health text."""
    db = get_mongo_db()
    found = await db["messages"].find({"id": message_id, "session_id": session_id, "role": "assistant"}).to_list(length=1)
    if not found:
        return False
    m = found[0].get("meta") or {}
    doc = {
        "id": str(uuid.uuid4()), "user_id": user_id, "session_id": session_id, "message_id": message_id,
        "helpful": bool(helpful), "reason": reason, "urgency": m.get("urgency"), "answer_type": m.get("answer_type"),
        "investigation": (m.get("investigation") or {}).get("id"), "created_at": datetime.now(timezone.utc),
    }
    await db["ai_feedback"].delete_many({"message_id": message_id, "user_id": user_id})
    await db["ai_feedback"].insert_one(doc)
    return True


# ── human review of high-risk conversations (admins only; see router) ───────────────────────────────

async def list_safety_events(needs_review: bool = True, limit: int = 50, skip: int = 0):
    db = get_mongo_db()
    query = {"needs_review": True, "reviewed_at": None} if needs_review else {}
    cursor = db["ai_safety_events"].find(query).sort("created_at", -1).skip(skip).limit(limit)
    events = await cursor.to_list(length=limit)
    for e in events:
        e.pop("_id", None)
    return events


async def get_safety_event(event_id: str):
    db = get_mongo_db()
    events = await db["ai_safety_events"].find({"id": event_id}).to_list(length=1)
    if not events:
        return None
    events[0].pop("_id", None)
    return events[0]


async def mark_safety_event_reviewed(event_id: str, admin_id: str, note: str | None) -> bool:
    db = get_mongo_db()
    result = await db["ai_safety_events"].update_one(
        {"id": event_id},
        {"$set": {"reviewed_at": datetime.now(timezone.utc), "reviewed_by": admin_id, "review_note": (note or "").strip() or None}},
    )
    return result.matched_count > 0


# ── nurse handoff (she chooses to share a summary with the nurse she calls) ─────────────────────────

async def _handoff_inputs(user, session_id: str | None):
    from app.modules.checkins import facts as fx, service as cs
    messages = []
    if session_id:
        cutoff = datetime.now(timezone.utc).timestamp() - 24 * 3600
        messages = [m for m in await get_session_messages(session_id, limit=60)
                    if (m.get("created_at") is None or _ts(m["created_at"]) >= cutoff)]
    async with AsyncSessionLocal() as db:
        prefs = await cs.get_preferences(db, user.id)
        today = cs.policy.local_now(datetime.now(timezone.utc), cs.policy.safe_zone(prefs.timezone, settings.CHECKIN_DEFAULT_TZ)).date()
        facts = await fx.list_facts(db, user.id) if prefs.remember else []
    return messages, facts, today


def _ts(dt) -> float:
    return (dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)).timestamp()


async def preview_handoff(user, session_id: str | None, include_messages: bool) -> dict:
    from app.modules.ai_chat import handoff
    messages, facts, today = await _handoff_inputs(user, session_id)
    return handoff.build_summary(user, messages, facts, today, include_messages)


async def share_handoff(user, session_id: str | None, include_messages: bool) -> dict:
    from app.modules.ai_chat import audit, handoff
    summary = await preview_handoff(user, session_id, include_messages)
    rec = handoff.new_record(user.id, session_id, summary, include_messages)
    await get_mongo_db()["nurse_handoffs"].insert_one(dict(rec))
    await audit.record("handoff.shared", actor=user.id, subject=user.id, handoff_id=rec["id"], includes_messages=include_messages)
    return handoff.public(rec)


async def my_handoffs(user_id: str) -> list:
    cursor = get_mongo_db()["nurse_handoffs"].find({"user_id": user_id}).sort("created_at", -1).limit(20)
    return [{k: v for k, v in d.items() if k != "_id"} for d in await cursor.to_list(length=20)]


async def withdraw_handoff(user_id: str, handoff_id: str) -> bool:
    from app.modules.ai_chat import audit
    db = get_mongo_db()
    found = await db["nurse_handoffs"].find({"id": handoff_id, "user_id": user_id}).to_list(length=1)
    if not found:
        return False
    await db["nurse_handoffs"].delete_many({"id": handoff_id, "user_id": user_id})
    await audit.record("handoff.withdrawn", actor=user_id, subject=user_id, handoff_id=handoff_id)
    return True


async def handoffs_for_nurse(nurse_id: str, mother_id: str) -> list:
    """Only shared, unexpired summaries; the router has already checked the nurse is on a call with her."""
    from app.modules.ai_chat import audit
    now = datetime.now(timezone.utc)
    db = get_mongo_db()
    docs = await db["nurse_handoffs"].find({"user_id": mother_id}).sort("created_at", -1).limit(5).to_list(length=5)
    out = []
    for d in docs:
        if d.get("expires_at") and _ts(d["expires_at"]) < now.timestamp():
            continue
        if d.get("status") == "awaiting_nurse":
            await db["nurse_handoffs"].update_one({"id": d["id"]}, {"$set": {"status": "viewed_by_nurse", "viewed_by": nurse_id, "viewed_at": now}})
            d.update(status="viewed_by_nurse", viewed_by=nurse_id, viewed_at=now)
        await audit.record("handoff.viewed", actor=nurse_id, subject=mother_id, handoff_id=d["id"])
        out.append({k: v for k, v in d.items() if k != "_id"})
    return out
