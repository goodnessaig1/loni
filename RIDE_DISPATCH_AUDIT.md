# Ride-hailing audit: geolocation, dispatch, realtime (2026-11-26)

Scope: `backend-new` (FastAPI, rides module), `mobile-app` (mother), `loni-server-app` (driver).
Nothing is committed. Technical reference for the new dispatch: `backend-new/app/modules/rides/README.md`.

## 1. What existed

- **Backend:** `Ride` + `RideOffer` (one row per driver offered) + `RideEvent` audit log. Dispatch loaded
  online/available drivers in a 20 km lat/lng box and sorted by straight-line distance. A per-process
  asyncio watchdog ran 3 rounds of 120 s, and a restart-safe sweeper (`core/timeouts.py`) repeated it.
  Events were sent per user over the WebSocket plus FCM (no broadcast topic for rides). Google
  Directions/Places served routes, with a straight-line fallback.
- **Driver app:** a foreground `watchPositionAsync` (5 s / 25 m) while online, and a background task
  plus foreground service on a trip. Requests arrived by WS, FCM full-screen notification, and a 20 s
  `/available` poll. A react-native-maps navigation screen did turn-by-turn.
- **Mother app:** a single request screen that shows a quote, then one tracker card (`RideTrackerModal`)
  that covers every state. It polls every 5 s and receives WS/FCM events. **It has no map at all**:
  react-native-maps is installed and a key is configured, but nothing renders a map.
- **Database:** Postgres in production, without PostGIS (the local Postgres has no PostGIS either).
  Tests run on SQLite.

## 2. Findings (✅ fixed in this pass · ⏳ not done)

### Critical
1. ✅ **Drivers with no GPS fix were offered every ride nationwide.** `_candidate_drivers` let
   `current_lat IS NULL` through and offered them anyway. An Abuja request could reach a Lagos driver
   whose app hadn't reported a location.
2. ✅ **Any driver could accept any searching ride by ID.** `accept` never checked that the driver had
   been offered it. A hand-built API call from anywhere in the country would assign the ride.
3. ✅ **One driver could take two rides at once.** Only the ride row was locked; two parallel accepts
   on different rides both passed the `active_ride_id IS NULL` check.
4. ✅ **No service regions, and no location freshness.** `is_online` is only cleared when the app
   says so, so a killed or offline app stayed "online" indefinitely and was offered rides from a
   stale position.
5. ✅ **Mother app: when location failed, the request went out with Ibadan as the pickup.** This
   happened on permission denied, GPS off, or no fix (`FALLBACK_PICKUP`), so a driver would be sent
   to the wrong city.
6. ✅ **Driver app: a parked driver sent no location at all** (25 m distance filter, no heartbeat).
   With freshness now enforced, parked drivers would have been dropped from dispatch, so a heartbeat
   was added.

### High
7. ✅ **Offer expiry was not enforced on accept.** The countdown was client-side only, and a late FCM
   push started a fresh 120 s timer for an offer that was already dead.
8. ✅ **Duplicate ride requests.** The double-tap and timeout-retry path relied only on a
   non-atomic "active ride" check, with no idempotency key.
9. ✅ **Mother app: duplicate and late events reopened dismissed rides, or moved a ride
   backwards.** No ordering existed, and FCM's stringified values (`"None"`, `"False"`, `"123"`)
   corrupted the store.
10. ✅ **Mother app: cancel cleared the ride even when the server call failed**, so a driver could
    still be coming. A timeout on request also lost the ride.
11. ✅ **Driver app:**
    - Going online didn't check that location was available.
    - The online/available calls could half-fail and leave the server and app disagreeing.
    - Start/stop races could leak a location watcher.
    - Logout left the driver online.
    - Toggling offline during a trip stopped live tracking.
12. ✅ **Driver app: tapping a request notification from a killed or background app opened a sheet
    that closed itself immediately.**
13. ✅ (built 2026-11-26, see "Mother-app map" below; needs a Maps key fix and phone testing) **Mother app has no map**:
    - no pickup pin or search
    - no hospital choice
    - no live driver marker or route

    This is the largest product gap against the brief; it was not built in this pass (see section 6).

### Medium
14. ✅ **No state machine.** Transitions were hand-checked per endpoint; they are now one table,
    enforced everywhere, with a version counter.
15. ✅ **Search radius widened 8 km → 20 km in one jump with 120 s rounds.** It is now staged
    3/5/8/12/15 km, configurable per region, skips empty stages immediately, and stops at a deadline.
16. ✅ **Admin had no dispatch controls.** Regions, per-driver region restrictions and a per-region
    health overview were added, all permissioned and audited.
17. ✅ **Coordinates weren't validated, and there was no accuracy or jump filtering.**
18. ✅ **Driver app: completing a trip left the foreground location service running**, and the
    overview screen spun forever when loading failed.
19. ⏳ **Driver app:**
    - Off-route detection only measures distance to step endpoints.
    - The camera fights panning.
    - The trip screen runs two GPS streams.
    - Ride state isn't resynced on socket reconnect (the 20 s poll covers it).
20. ⏳ **FCM ride events are notification+data at default priority**, which causes duplicate tray
    notifications on Android. They should be data-only, high priority, with a TTL.
21. ⏳ **The onboarding "allow location" buttons in both apps only flip UI state.** The first real
    permission prompt appears mid-emergency.

### Low
22. ⏳ Some `any` types remain in older driver-app files (`MapsCompat`, route casts). The new and
    changed code is typed.
23. ⏳ The mother app has unused ride-history and hospital APIs, plus a stray empty
    `mobile-app/app_ride_request.tsx`.

## 3. Changes

### Backend (`backend-new`)
- **`ServiceRegion` model:** GeoJSON boundary, bbox, priority, per-region stages, timeouts and offer
  TTL. Starter regions (Abuja FCT and Lagos) are seeded with **approximate** outlines.
- **Regions service and candidate service:** listed in the README file table.
- **Ride flow:**
  - Requests lock the mother's user row and honour the `Idempotency-Key` header.
  - `advance_search` is one stage-by-stage search step, shared by the request, the watchdog, declines
    and the sweeper.
  - Offers carry `expires_at`.
  - Accept requires a valid offer plus a region re-check and two conditional `UPDATE` claims.
- **Location heartbeat:** validates coordinates, accepts `accuracy`, ignores jumps, and sets the
  driver's region server-side.
- **State machine:** `ALLOWED_TRANSITIONS`; every status change goes through it, and `version` is
  included in every payload.
- **Logs:** each ride logs its id plus stage, radius, number scanned, number offered and exclusion
  reasons. No coordinates are logged.
- **Admin:** `/admin/dispatch/*` endpoints and the new `dispatch.manage` permission (added to the
  default "Operations Manager" role).
- **Migration:** `a3e7d1c9f204`, purely additive.
- **Test harness:** `tests/conftest.py` now authenticates each test client as its own user. Before
  this, all clients in a test acted as whoever signed in last.

### Driver app (`loni-server-app`)
- **`lib/driverLocation.ts`:**
  - serialised start/stop with a generation counter
  - 15 s fixes plus a 30 s heartbeat that only re-sends a fix under 45 s old
  - sends `accuracy`
  - drops out-of-order fixes
  - reports whether location is blocked, and why
- **Dashboard:**
  - refuses to go online without location (offers an Open Settings action)
  - rolls back a half-failed toggle
  - can't go offline during a trip
  - shows "online" during a trip
- **Logout and session expiry:** go offline on the server, stop location and clear the ride.
- **Request sheet:**
  - counts down to the server's `expires_at`
  - fetches the offer when opened from a notification
  - drops dead offers on 409
  - shows the ETA to pickup
- **Trip screens:** complete stores the COMPLETED ride (which stops the foreground service), and the
  overview shows its error state.

### Mother app (`mobile-app`)
- **Request screen:**
  - no fallback pickup
  - clear "location off / denied / not found" states with Retry and Open Settings
  - trusts a last-known fix only if under 60 s old and within 200 m accuracy
  - the button is usable as soon as a fix exists (address and fare load in the background)
  - ref guard plus `Idempotency-Key`
  - on timeout or 409, picks up the ride that was actually created
  - "Call 112" (was "Call 911") and it dials
- **Ride store:**
  - compares versions
  - never builds a ride from a partial event
  - never revives a dismissed ride
  - ignores driver-location events for other rides, out-of-order ones and non-finite ones
  - FCM payloads are parsed back into real types
- **Sync:** a single, non-overlapping `pullActiveRide`, also run on socket reconnect; polling pauses
  in the background.
- **Cancel:** asks for confirmation and only clears on success, or when the server says the ride is
  already over.
- **Logout:** clears the ride.

## 4. Testing

| kind | what | result |
|---|---|---|
| unit | geometry (polygons, holes, multipolygons, boundary distance, bad GeoJSON, coordinate validation), every pair of the 9×9 transition table | pass |
| integration, SQLite | `tests/test_geo_dispatch.py`: Abuja↔Lagos isolation (even with a 1000 km radius), list/view/accept isolation, radius, boundary + buffer, stale / offline / unavailable / busy / inaccurate / restricted / no-GPS drivers, staged widening, outside-region policy, expiry, cancelled, double accept, idempotent retry, version ordering, deadline, sweeper recovery, location validation / jump / accuracy, driver-only location | pass |
| integration, **real Postgres** | `tests/test_dispatch_concurrency_pg.py`: two drivers racing for one ride (5 rounds), one driver racing for two rides, cancel racing accept, double tap without a key, same key twice concurrently | pass |
| integration | `tests/test_admin_dispatch.py`: permissions, validation, audit, driver restriction | pass |
| migration | upgrade / downgrade / upgrade on a scratch Postgres; seeded regions resolve Abuja, Gwagwalada, Ikeja and Lekki correctly; Ota (Ogun) and Benin resolve to no region | pass |
| full backend suite | `pytest tests` | **759 passed, 8 skipped** (the 8 are the live-AI tone tests, which need an API quota) |
| static | `tsc --noEmit` in both apps: clean. ESLint on changed files: no new errors (3 pre-existing apostrophe errors in request.tsx copy). Ruff on changed backend files: clean | pass |
| device / real network | **none** | not run. GPS, background location, notifications, maps and battery all need real phones |

The Postgres concurrency tests use a scratch database `loni_dispatch_test` on the local server from
`DATABASE_URL`, created and dropped by the test. They are skipped if that isn't a local Postgres.

## 5. Performance

Candidate search on local Postgres with 10,000 online drivers (5,000 in Lagos), median of 30 runs:

| stage | rows scanned | median | p95 |
|---|---|---|---|
| 3 km | 138 | 5.9 ms | 6.9 ms |
| 8 km | 948 | 25.8 ms | 31.4 ms |
| 15 km | 2,878 | 69.4 ms | 133 ms |

No "before" number is comparable: the old query scanned the whole 20 km box every round regardless of
stage. Expected battery effect of the driver changes: idle online fixes drop from every 5 s to every
15 s, plus a 30 s heartbeat; trip mode is unchanged. This hasn't been measured on a device.

## 6. Deployment

1. Deploy the backend code, then run `alembic upgrade head` (migration `a3e7d1c9f204`). Open offers at
   that moment are closed, and the sweeper re-offers those rides within about 30 s.
2. Optional `.env` keys: see the Config table in the README. Remove `RIDE_SEARCH_RADIUS_KM`,
   `RIDE_SEARCH_RADIUS_MAX_KM`, `RIDE_OFFER_TIMEOUT_SECONDS` and `RIDE_DISPATCH_ANYWHERE`; they are
   ignored if left.
3. **Load official boundaries** for FCT and Lagos, and add any other launch states, via
   `POST/PUT /api/v1/admin/dispatch/regions`.
4. Ship both apps together with the backend. Old driver apps still work, but:
   - they don't send a heartbeat, so a parked old-app driver goes stale after 2 minutes and gets no
     offers until they move;
   - they count down from 30 s while the server allows 45 s.
5. Emulators must have their location set inside Lagos or Abuja (or `RIDE_OUTSIDE_REGION_POLICY=radius`
   with the drivers nearby).
6. Rollback: `alembic downgrade f2c6a9d4e811` and the previous build.

## 7. Not done, and what to do next

- **Mother-app map experience** (biggest gap):
  - pickup pin with drag-to-adjust and search
  - hospital choice
  - live driver marker with smooth interpolation and heading
  - a route polyline that doesn't remount the map

  It needs a Maps key on device and real-phone testing. Recommended as its own piece of work.
- **Driver-app navigation polish:** polyline-based off-route detection, camera follow mode, one shared
  GPS stream, and a ride resync on reconnect.
- **FCM ride events:** make them data-only, high priority, with a TTL equal to the offer TTL.
- **Real onboarding permission requests** in both apps.
- **Official region boundaries**, plus a decision on states outside FCT/Lagos (the current policy is
  radius-only matching).
- **Device testing** of everything above: two phones in the same city, one far away, background,
  killed app, flight mode during a trip.

---

# Pass 2: coverage, speed, accuracy (same day)

## Is it Lagos and Abuja only?
No. Before this pass, only Abuja and Lagos had region rules, and those outlines were hand-drawn.
Everywhere else, rides still worked, matched by distance alone (capped at 15 km). Now:
- **All 36 states and the FCT are service regions**, using official boundaries: geoBoundaries gbOpen
  NGA ADM1, sourced from GRID3, CC BY 4.0.
- **Region lookups verified:**

  | Place | Region |
  |---|---|
  | Abuja, Mararaba | FCT |
  | Suleja | Niger |
  | Ikeja, Lekki, Ikorodu, Badagry, Epe | Lagos |
  | Ota | Ogun |
  | Port Harcourt | Rivers |
  | Kano | Kano |
  | Benin City | Edo |
  | Ibadan | Oyo |
  | Enugu | Enugu |
  | Gulf of Guinea | none |

- **Metro spill-over:** some cities cross state lines. Drivers in Ogun can serve Lagos pickups, and
  drivers in Nasarawa or Niger can serve FCT pickups (Ota, Mowe, Mararaba, Suleja). This only applies
  within the 15 km search cap. Ops can edit the links per region, and Abuja and Lagos are never
  linked.

## Found and fixed
1. **Slow dispatch when Google is slow.** The request made up to 3 sequential Google calls, each with a
   10 s timeout, before any driver was told; a new client was opened for every call. Now:
   - one pooled client is reused;
   - the lookups run in parallel under hard limits (address 3 s, route 4 s), with a straight-line
     fallback;
   - quote and request share cached directions.

   Tested: with Google hanging for 30 s, the driver is still notified in under 9 s.
2. **Ranking by straight line.** Ranking used straight-line distance, which is wrong across the lagoon
   or a highway. When more drivers qualify than get offers, they are now ranked by traffic-aware road
   ETA from the Google Routes API `computeRouteMatrix` (the successor of the legacy Distance Matrix).
   The offer shows that ETA.
3. **Slow candidate scan in dense areas.** The 15 km stage was scanning about 2,900 rows in Python.
   The query now orders nearest-first with a 300-row cap, and the server-set region label skips the
   geometry check. Result: 15 km went from 69 ms to 12 ms median (p95 from 133 ms to 18 ms), and 8 km
   from 26 ms to 9.5 ms.
4. **Ride pushes.** They were notification+data at default priority, giving duplicate Android
   notifications and possible delays. Requests are now data-only, high priority, with a TTL equal to
   the offer's remaining life; the driver's request notification removes itself when the offer
   expires; her updates are visible, high priority, with a 10 min TTL. A cold start from a request
   notification now opens it.
5. **Driver navigation:**
   - off-route is measured against the route line and ignores inaccurate fixes;
   - re-routing retries every 10 s while still off route (previously it could stay stuck on
     "Re-routing…");
   - the camera stops following when the driver pans, and the recenter button resumes it;
   - offers and the trip resync from the server on every socket reconnect.
6. **Onboarding location.** In both apps, onboarding now actually requests location permission, with
   Try Again and Open Settings, instead of a button that only changed its own label.
7. **Accept checks geometry.** Accept recomputes the driver's region from coordinates instead of
   trusting the stored label.

## Tests (this pass)
- **Integration:**
  - all 37 states load;
  - 11 real places resolve correctly;
  - an Ota driver serves a Lagos border pickup;
  - an Oyo driver never serves Lagos, even with a 500 km radius;
  - road ETA changes who is offered the ride;
  - the matrix-unavailable fallback works;
  - a slow Google still dispatches fast.
- **Migration:** up / down / up on a scratch Postgres.
- **Full backend suite:** 778 passed, 1 failed, 8 skipped. The failure was the map session's new
  places test, which faked the old per-call HTTP client. After a one-line fix to that test, its file
  passes 3/3; the full suite was not re-run afterwards.
- **Static checks:** `tsc` is clean in the driver app. In the mother app, the only error is in
  `app/ride/request.tsx`, which the map session is still editing.
- **Device / real network:** still none.

## Needs action outside the code
- Enable **Routes API** on the server Google key. Until then, ranking falls back to straight line
  automatically.
- Credit "Boundaries: geoBoundaries / GRID3 (CC BY 4.0)" wherever region maps are shown, for example
  in the admin.
- The mother-app map is being built in its own session. Phone testing is still outstanding for
  everything.

## Mother-app map (follow-up, 2026-11-26)

- **Request screen (`app/ride/request.tsx`):**
  - a map starting on her GPS fix, with a draggable pickup pin (tap the map to move it too)
  - the address is always reverse-geocoded for the pin's current point
  - place search via the new `GET /rides/places`, falling back to on-device geocoding
  - hospital choice from `/rides/hospitals`, defaulting to the nearest
  - the quote's route polyline
  - pin moves further than 30 km from her fix are refused
  - unchanged safeguards: no fallback pickup, the blocked states, the idempotency key and active-ride recovery
- **Live map (`app/ride/track.tsx`, opened after a request and from the card's map icon):**
  - pickup and hospital markers
  - the driver marker glides between fixes and rests on the last one
  - a chip shows when the driver's fix is over 30 s old
  - route: the pushed `next_route` when it ends at this leg's target, otherwise `GET /rides/{id}/route` once per leg
  - the camera frames once per phase
- **Logic** lives in `lib/geo.ts`, `lib/driverMotion.ts`, `lib/rideMapPhase.ts` and `hooks/use{RidePickup,LiveRideMap,SmoothDriverPose,PhaseCamera}.ts`.
- **Blocker:** the Google Maps key in `mobile-app/.env` is rejected by the Maps SDK for Android (client-parameters RPC returns HTTP 400), so tiles and markers do not draw. Enable "Maps SDK for Android" on the key's project, and allow `com.loni.app` with the debug and release SHA-1s.
