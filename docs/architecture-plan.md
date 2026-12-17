# LONI — MVP architecture & phased plan

Source of truth for screens: `docs/figma-inventory.md`. Code gaps: `docs/app-audit.md`.

## 1. Product shape (MVP)

| App | Who | Entry |
|---|---|---|
| `mobile-app` (Expo) | **Mother – pregnant**, **Mother – postpartum (newMom)**, **Just a girl (general / ttc)**, **Partner** | Welcome → Get started (mother) / Partner Login |
| `loni-server-app` (Expo) | **Nurse** only | Welcome → Create Account / Sign In |
| `backend-new` (FastAPI) | All | `/api/v1` |

Riders/drivers are **out of the MVP**: no screens, no routes, no dispatch, no background location.

## 2. Role model

One `users` table. Two orthogonal axes:

- `user_type` — *what app & permissions*: `user` (mother), `partner`, `nurse`, `admin` (`driver`/`rider` kept in the enum for
  data compatibility only; unreachable in MVP).
- `status` (mother only) — *which journey*: `pregnant` | `newMom` | `general` | `ttc`.

The mobile app resolves one **experience** from these at boot (`lib/experience.ts`):

```
partner            → (partner) stack: Home | Profile
user + pregnant    → (tabs) with pregnancy home variant
user + newMom      → (tabs) with postpartum home variant
user + general/ttc → (tabs) with "just a girl" home variant
nurse/driver/admin → "use the LONI Server app" screen + sign out (never crash, never half-render)
```

Everything role-specific on a screen goes through that one resolver. Screens never check `status` strings ad hoc.

## 3. Journey state machine (mother)

```
general/ttc ──(profile: I'm pregnant)──▶ pregnant(setup pending)
pregnant(setup pending) ──Pregnancy setup (single | range | no date)──▶ pregnant(EDD known)
pregnant ──"I've given birth" → confirm → Record baby's arrival──▶ newMom(birth_date)
newMom ──"I haven't given birth yet" (≤72h, no postpartum check-in yet)──▶ pregnant (undo)
pregnant ──"Something else has happened" → free text → triage──▶ sensitive | danger response (status unchanged)
```

Derived values are computed **server-side** from stored facts so every client agrees:
- `edd` = single date, or earliest of range, or LMP+280d, or today+(40−weeks)·7d.
- `pregnancy_week`, `days`, `trimester`, `remaining_weeks`, `progress_pct` from `edd`.
- postpartum `day` = today − `birth_date`; recovery window 42 days; next check-in = week 1, 2, 6 milestones.

## 4. Backend additions (`backend-new/app/modules/maternal/`)

| Area | Endpoints | Storage |
|---|---|---|
| Pregnancy setup | `GET/PUT /maternal/pregnancy` (`method: single|range|weeks|lmp`, dates/weeks) | `users.edd`, `edd_latest`, `edd_method`, `lmp_date` |
| Birth | `POST /maternal/birth` (exact datetime or "hours ago"), `POST /maternal/birth/undo` | `users.birth_date`; status→newMom |
| Concern report | `POST /maternal/concerns` free text → `{level: routine|sensitive|danger}` | `maternal_concerns` (+ notifies nurses on danger) |
| Readiness | `GET/PUT /maternal/readiness` (antenatal visit, delivery place, transport) | `maternal_readiness` |
| Postpartum check-in | `GET /maternal/postpartum`, `PUT /maternal/postpartum/checkins/{section}` (physical, baby, wellbeing, routine), `GET …/summary` | `postpartum_checkins` (one row per user×week×section, JSON answers, server-computed flags) |
| Journal | `GET/POST /journal`, `GET/PATCH/DELETE /journal/{id}` (title, body, style {color,font,weight,size,align}) | `journal_entries` (owner-only, never shared with partner) |
| Hospitals | `GET /maternal/hospitals`, `POST` (place_id or manual name+address), `DELETE /{id}`, `PUT /{id}/primary`; search reuses Places proxy moved out of `rides` | `user_hospitals` |

Rules: owner-scoped queries only; Pydantic length limits; idempotent PUTs; danger keywords evaluated server-side
(heavy bleeding, severe pain, no movement, self-harm) — client copy is never the source of truth for safety.

## 5. Phases

1. **Rider out** — delete driver code in loni-server-app; nurse-only post-auth routing; unregister `rides`/`driver_training`
   routers behind `settings.RIDES_ENABLED=False`; calls no longer accept driver; mobile-app removes Emergency-ride card and
   `ride/*` routes.
2. **Backend maternal + journal** — module above, migration, tests.
3. **Mother app** — role-aware home (3 variants + set-up-pending), Pregnancy setup sheets, Your Baby, given-birth flow,
   birth record, warning signs, birth readiness, something-else-happened + responses, hospitals, journal (intro/empty/list/
   editor), postpartum status + 4-step check-in + completion, invite sheet (email + message).
4. **Partner in mobile-app** — partner sign-up (setup-partner / verify), routing, dashboard, The Baby, profile, notifications,
   settings, support; Partner Login replaces the website link.
5. **Nurse polish** — Messages / App Updates toggles (+ `app_updates` key), support counter, driver copy removed from legal.
6. **Verify** — pytest, tsc, eslint both apps, simulator walkthrough per role.

## 6. Edge cases tracked

- Session expires mid-flow → 401 interceptor → login, then resume route.
- Partner opens app before mother approves → "pending" state, not an error.
- Mother switches to postpartum while partner is viewing → partner dashboard reflects via refetch-on-focus.
- Due date in the past / >42 weeks out → validation error with friendly copy.
- Birth recorded then undone → postpartum check-ins blocked from being created (undo refused once any exist).
- Journal unsaved edits on back → confirm discard.
- Offline: React Query retries; mutations show toasts; journal drafts kept locally until saved.
- Wrong app for role → explicit screen, never a blank tab bar.

## Status (2026-12-16)
- Phase 1 done: `RIDES_ENABLED=false` (backend) and `FEATURES.rides=false` (mobile-app) keep rides dormant; loni-server-app is nurse-only.
- Phase 2 done: `app/modules/maternal` (+ migration `d1e5a7c3b920`), `/maternal/*` and `/journal`, 16 tests.
- Phase 3 done: role-aware home (`lib/experience.ts`), pregnancy set-up, Your Baby, birth flow, readiness, warning signs, concern triage,
  hospitals, journal, postpartum status + 4-step check-in, Edit Profile / Change Password / My Subscription.
- Phase 4 done: partner lives in mobile-app (`(partner)`, `partner/*`, `loni://partner-setup`); removed from loni-server-app.
- Open: bottom nav (Figma: Community tab; app: Upgrade tab); real illustrations (fetal, mother+baby, journal); payment method /
  invoices await a billing provider; partner sees no ride/location while rides are off; https universal link for partner invites.
