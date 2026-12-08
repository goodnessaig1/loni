# Emergency Ride Dispatch (`rides`)

Real-time, region-bound driver dispatch for the "Emergency Ride" flow. Same `_emit()` dual-transport
pattern as `calls` (WebSocket for an open app + FCM to wake a backgrounded one).

**The rule everything below protects:** a ride is only ever offered to, listed for, or accepted by a
driver whose *server-verified* GPS fix is in the ride's service region and within the current search
radius. Nothing the driver app says about itself (city, flags, timestamps) decides that.

## Files

| file | what |
|---|---|
| `models.py` | `Ride`, `RideOffer`, `RideEvent`, `ServiceRegion`, `ALLOWED_TRANSITIONS` / `assert_transition` |
| `services/regions.py` | GeoJSON point-in-polygon, distance to boundary, cached region lookup |
| `services/dispatch.py` | `find_candidates`: who may be offered a ride, with exclusion reasons |
| `services/ride_service.py` | request, staged search (`advance_search`), accept/decline, trip lifecycle, location heartbeat |
| `seed_regions.py`, `data/ng_states.geojson` | all 36 states + FCT, official boundaries (geoBoundaries / GRID3, CC BY 4.0), metro adjacency |
| `../admin/dispatch.py` | admin: regions, driver region restrictions, per-region overview |
| `../../core/timeouts.py` | restart-safe sweeper; runs the same `advance_search` |

## Request → dispatch → acceptance

```
mother  POST /rides/request  (Idempotency-Key header)
   │  lock her user row · same key? return that ride · active ride? 409
   │  validate pickup (range, not 0,0) · region = polygon containing pickup
   │  (no region: RIDE_OUTSIDE_REGION_POLICY = radius | deny)
   ▼
Ride SEARCHING (region_id, dispatch_stage 0, search_started_at, version 1)
   │
   ▼  advance_search  ◀── watchdog every stage_seconds ── sweeper (if the process died) ── all offers declined
   │   1. expire offers past expires_at (driver told ride_taken{reason:expired})
   │   2. searching longer than RIDE_SEARCH_MAX_SECONDS → NO_DRIVERS
   │   3. stage due (timer, or nobody left to wait on) → next radius stage
   │   4. offer to NEW eligible drivers in range; none? widen again at once
   │   5. last stage, nobody new, nobody pending → NO_DRIVERS
   ▼
RideOffer(driver, stage, expires_at) + ride_request{expires_at} to each
   │
driver  POST /rides/{id}/accept
   │  must hold an OFFERED, unexpired offer · ride region still matches driver's fix
   │  UPDATE driver_profiles SET active_ride_id WHERE active_ride_id IS NULL   (one ride per driver)
   │  UPDATE rides SET driver, DRIVER_ASSIGNED WHERE SEARCHING AND driver IS NULL (one driver per ride)
   │  (plus SELECT … FOR UPDATE on Postgres) — first valid accept wins, everyone else 409
   ▼
DRIVER_ASSIGNED → DRIVER_ARRIVED → IN_PROGRESS → COMPLETED
```

### Candidate rules (`dispatch.find_candidates`)

active driver account · `is_online` · `is_available` · no `active_ride_id` · GPS fix received within
`RIDE_DRIVER_LOCATION_MAX_AGE_SECONDS` (server clock) · accuracy ≤ `RIDE_LOCATION_MAX_ACCURACY_M` ·
within the stage radius · inside the ride's region, in one of its `adjacent_region_ids` (metro
spill-over: Lagos↔Ogun, FCT↔Nasarawa, FCT↔Niger), or within `RIDE_REGION_BOUNDARY_BUFFER_M` of it ·
allowed for that region if ops restricted them · not already offered this ride.

Ranking: SQL returns the nearest 300 rows by planar distance; exact checks run on those. When more
drivers qualify than get offers (15 per stage), the nearest 25 are ranked by **traffic-aware road ETA**
from the Google Routes API (`computeRouteMatrix`, one call, 2.5 s budget) and the offer carries that
ETA; otherwise (or if the matrix is unavailable) straight-line order and a straight-line ETA estimate.
Offers go out without waiting on Google when ranking can't change who gets them.

A driver with **no GPS fix is never offered anything** (previously they got every ride nationwide).
Because the fix must be fresh, a killed/offline app drops out of dispatch within 2 minutes even if
`is_online` was never cleared.

### State machine (`ALLOWED_TRANSITIONS`)

```
SEARCHING ──▶ DRIVER_ASSIGNED ──▶ DRIVER_ARRIVED ──▶ IN_PROGRESS ──▶ COMPLETED
    │              │  ▲ (driver backs out: back to        │
    │              │  │  SEARCHING, new search)           └──▶ FAILED
    │              ├──┴──▶ DRIVER_EN_ROUTE ─┘
    │              └──▶ IN_PROGRESS (start without "arrived")
    ├──▶ NO_DRIVERS        any pre-trip state ──▶ CANCELLED / FAILED
    └──▶ CANCELLED
COMPLETED, CANCELLED, NO_DRIVERS, FAILED: terminal (nothing leaves them)
```

Every change goes through `RideService._bump` (checks the table, `version += 1`). Payloads carry
`version`; apps ignore any event/response with a lower version than what they hold.

### Location heartbeat

`POST /rides/location {lat, lng, heading?, accuracy?}` (drivers only). Invalid coordinates → 422.
A fix is used for dispatch only if accurate enough and not an impossible jump
(> `RIDE_LOCATION_MAX_SPEED_MPS` since the last stored fix); otherwise it is still streamed to her
during a ride but not stored. The server sets `driver_profiles.region_id` from the fix. The driver
app sends every ~15 s / 25 m plus a 30 s heartbeat while online, 4 s / 20 m on a trip.

## API

All under `/api/v1/rides`, Bearer auth. Errors are `{"detail": "..."}` and never reveal where a ride is
or who took it.

| method | path | who | notes |
|---|---|---|---|
| POST | `/request` | mother | body `{pickup, pickup_address?, dropoff?, nearest_hospital?, notify_contacts?}`; header `Idempotency-Key` (≤64). 409 active ride · 422 invalid location / outside service (deny policy). Response includes `version`, `region_id`. Rate limit 5/5 min |
| GET | `/places?q&lat&lng` | mother | pickup search on the request map: Google Places text search biased to her position (30 km, region `ng`). `data.places[]` has the hospital shape. Empty on no key / Google error. 60/min |
| GET | `/hospitals?lat&lng` | mother | nearest 5 by distance (Places Nearby, `type=hospital`) |
| GET | `/available` | driver | only THIS driver's open, unexpired offers: `offers[].expires_at`, `expires_in_seconds`, `pickup_eta_seconds`, `distance_meters` |
| POST | `/{id}/accept` | driver | 200 ride · 409 "no longer available" (taken, cancelled, expired, never offered, out of region) · 409 "Finish your current trip first" · 403 unapproved. 20/min |
| POST | `/{id}/decline` | driver | idempotent; all declined → search widens immediately. 30/min |
| POST | `/{id}/arrived` `/start` `/complete` | assigned driver | 403 not yours · 409 invalid transition |
| POST | `/{id}/cancel` | mother or driver | driver cancel re-searches for her |
| POST | `/location` | driver | see above; response `data: {persisted, used_for_dispatch, region_id}`. 120/min |
| PATCH | `/availability` | driver | 409 while on a trip |
| GET | `/active`, `/{id}`, `/history`, `/stats` | participants | unchanged |

WebSocket/FCM events (unchanged names): `ride_request` (now with `expires_at`, `pickup_eta_seconds`,
`version`), `ride_taken` (`reason: taken | expired`), `ride_accepted`, `ride_driver_arrived`,
`ride_started`, `ride_completed`, `ride_cancelled`, `ride_no_drivers`, `ride_driver_cancelled`,
`ride_driver_location` (WS only, `version`, `accuracy`). Only ever sent to named users — there is no
broadcast topic for rides, so a WS subscription can't reveal another region's requests.

### Admin (`/api/v1/admin/dispatch`, staff auth)

| method | path | permission |
|---|---|---|
| GET | `/regions` | `rides.view` |
| POST | `/regions` `{id (slug), name, boundary (GeoJSON Polygon/MultiPolygon), state?, localities?, priority?, radius_stages_km?, max_radius_km?, stage_seconds?, offer_ttl_seconds?, ride_categories?, is_active?}` | `dispatch.manage` |
| PUT | `/regions/{id}` (partial) | `dispatch.manage` |
| PUT | `/drivers/{user_id}/regions` `{allowed_region_ids: [..] or null}` | `dispatch.manage` |
| GET | `/overview?hours=24` — per region: drivers available, drivers online with stale GPS, searching, active trips, requests, no-driver-found, failed, avg seconds to accept | `rides.view` |

Every change is written to the staff audit log. Regions are switched off, never deleted.

## Config (`app/core/config.py` / `.env`)

| var | default | meaning |
|---|---|---|
| `RIDE_RADIUS_STAGES_KM` | `[3,5,8,12,15]` | default search stages (a region can override) |
| `RIDE_STAGE_SECONDS` | 30 | time per stage |
| `RIDE_OFFER_TTL_SECONDS` | 45 | how long a driver has to answer |
| `RIDE_SEARCH_MAX_SECONDS` | 300 | give up → NO_DRIVERS |
| `RIDE_DRIVER_LOCATION_MAX_AGE_SECONDS` | 120 | older fix ⇒ not offered |
| `RIDE_LOCATION_MAX_ACCURACY_M` | 500 | coarser fix ⇒ not used for dispatch |
| `RIDE_LOCATION_MAX_SPEED_MPS` | 70 | faster "movement" ⇒ GPS jump, ignored |
| `RIDE_REGION_BOUNDARY_BUFFER_M` | 2000 | edge tolerance for drivers |
| `RIDE_OUTSIDE_REGION_POLICY` | `radius` | `radius` (distance-capped matching) or `deny` |
| `RIDE_MAX_OFFERS_PER_ROUND` | 15 | drivers offered per stage |
| `GOOGLE_MAPS_API_KEY` | unset | Directions/Places/Geocoding; unset ⇒ straight-line estimates |
| `RIDE_BASE_FARE`, `RIDE_PER_KM`, `RIDE_PER_MIN`, `RIDE_MIN_FARE` | 1500, 200, 50, 2000 | ₦ fare model |

Removed: `RIDE_SEARCH_RADIUS_KM`, `RIDE_SEARCH_RADIUS_MAX_KM`, `RIDE_OFFER_TIMEOUT_SECONDS`,
`RIDE_DISPATCH_ANYWHERE` (ignored if still in `.env`). For emulator testing, set the emulator's
location inside Lagos or Abuja — there is no "dispatch anywhere" switch any more.

## Migration and rollback

`a3e7d1c9f204_geo_dispatch_regions.py` (after `f2c6a9d4e811`): adds `service_regions` (seeded with
Abuja FCT and Lagos), dispatch columns on `rides` / `ride_offers` / `driver_profiles`, indexes, and a
unique `(rider_id, idempotency_key)`. It closes offers that were open at deploy time (they had no
expiry); the sweeper re-dispatches those rides within a stage. `alembic upgrade head`; rollback with
`alembic downgrade f2c6a9d4e811` plus the previous code.

`c8b2e4f6a913_all_nigerian_states_regions.py` (after `a3e7d1c9f204`) replaces the first hand-drawn
Abuja/Lagos outlines with official boundaries, adds the other 35 states (all active) and the
`adjacent_region_ids` column. Ops-changed settings on existing regions are kept. Boundaries:
geoBoundaries gbOpen NGA ADM1 (GRID3 2022), CC BY 4.0 - credit "Boundaries: geoBoundaries / GRID3"
wherever they are shown (see `data/README.md`).

## Google Maps usage and speed

- One pooled `httpx.AsyncClient` for every Google call (keep-alive; connect 3 s / read 5 s timeouts).
- In-process TTL caches on rounded coordinates: directions 5 min, nearest hospitals 10 min, reverse
  geocode 1 h - the quote and the request for the same trip cost one Directions call.
- The ride request never waits long on Google: hospital + address lookups run in parallel (address
  capped at 3 s) and directions are capped at 4 s, falling back to a straight-line estimate. A test
  with Google hanging for 30 s still dispatches in under 9 s.
- Road-ETA ranking needs the **Routes API** enabled on `GOOGLE_MAPS_API_KEY` (in addition to
  Directions, Places, Geocoding). If it isn't, the first 403 switches the matrix off for 10 minutes and
  dispatch carries on with straight-line ranking.

## Push delivery (FCM)

`ride_request` / `ride_taken` (drivers): Android data-only, high priority, TTL = offer time left - the
driver app draws its own full-screen request and removes it when the offer expires (no duplicate tray
notification); iOS a visible alert (priority 10, expires with the offer). Her and her partners' ride
updates: visible, high priority, 10-minute TTL.

## Scaling note

Candidate search: bounding-box SQL prefilter (`ix_driver_profiles_lat_lng`), nearest-first ORDER BY
with a 300-row cap, then exact distance and region checks in Python (the server-set
`driver_profiles.region_id` answers most region checks without geometry). Measured on local Postgres,
10,000 online drivers (5,000 in Lagos), median / p95: 3 km 5.5 / 6.3 ms, 8 km 9.5 / 14 ms,
15 km 12.3 / 17.6 ms (was 69 / 133 ms before the SQL ordering). Region lookup per location ping with
the 37 official boundaries: ~0.2 ms. Beyond this scale, move `boundary` and driver positions to
PostGIS `geography` + GiST; callers don't change.
