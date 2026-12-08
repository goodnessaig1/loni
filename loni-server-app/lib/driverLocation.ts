/**
 * Driver location broadcaster.
 *
 * While the driver is online (accepting rides) or on an active trip, we stream GPS fixes to the
 * backend (`POST /rides/location`). The backend only offers rides to drivers whose last fix is
 * recent (RIDE_DRIVER_LOCATION_MAX_AGE_SECONDS, 2 min) and accurate, and decides their service
 * region from it - so a parked, online driver must keep reporting too.
 *
 * Two modes:
 *   - foreground (online, no trip): `watchPositionAsync` every ~15 s or 25 m, plus a 30 s heartbeat
 *     that re-reports a recent fix when the phone hasn't moved (iOS sends nothing while stationary).
 *   - trip: `startLocationUpdatesAsync` with an Android foreground-service notification, 4 s / 20 m.
 *
 * Start/stop calls are serialised through one queue with a generation counter, so a quick
 * online -> offline -> online (or a screen and DriverRuntime both asking) can never leave a
 * forgotten watcher posting after the driver went offline.
 *
 * The background task runs headless (no React tree), so it reads the auth token straight from
 * SecureStore and posts with `fetch`.
 */
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as SecureStore from 'expo-secure-store';
import { API_URL } from '../api/client';

export const DRIVER_LOCATION_TASK = 'loni-driver-location';

const HEARTBEAT_MS = 30_000;
const HEARTBEAT_MAX_FIX_AGE_MS = 45_000;

export type LocationStartResult = 'ok' | 'denied' | 'services_off' | 'error';

let watcher: Location.LocationSubscription | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let mode: 'off' | 'foreground' | 'background' = 'off';
let generation = 0;
let queue: Promise<unknown> = Promise.resolve();
let lastSentAt = 0;          // device clock, ms
let lastFixTime = 0;         // timestamp of the newest fix sent: never send an older one after it

function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

async function postFix(loc: Location.LocationObject): Promise<void> {
  if (loc.timestamp && loc.timestamp < lastFixTime) return;   // out of order
  lastFixTime = loc.timestamp || Date.now();
  lastSentAt = Date.now();
  try {
    const token = await SecureStore.getItemAsync('userToken');
    if (!token) return;
    const { latitude, longitude, heading, accuracy } = loc.coords;
    await fetch(`${API_URL}/rides/location`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        lat: latitude,
        lng: longitude,
        heading: heading != null && heading >= 0 ? heading : null,
        accuracy: accuracy ?? null,
      }),
    });
  } catch {
    // best-effort; the next fix or heartbeat retries
  }
}

// Guarded: on a build that predates the expo-task-manager / expo-location native modules,
// `defineTask` at import time would throw and take down every screen that imports this file.
try {
  TaskManager.defineTask(DRIVER_LOCATION_TASK, async ({ data, error }) => {
    if (error || !data) return;
    const { locations } = data as { locations: Location.LocationObject[] };
    const last = locations?.[locations.length - 1];
    if (last) await postFix(last);
  });
} catch (e) {
  console.warn('[driverLocation] task registration unavailable', e);
}

/** Why the driver can't share location right now, or null when they can. */
export async function locationBlocker(background = false): Promise<Exclude<LocationStartResult, 'ok' | 'error'> | null> {
  if (!(await Location.hasServicesEnabledAsync().catch(() => false))) return 'services_off';
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return 'denied';
  if (background) {
    const bg = await Location.requestBackgroundPermissionsAsync();
    if (bg.status !== 'granted') return 'denied';
  }
  return null;
}

export async function ensureLocationPermission(background = false): Promise<boolean> {
  return (await locationBlocker(background)) === null;
}

async function stopInternal(): Promise<void> {
  mode = 'off';
  if (heartbeat) {
    clearInterval(heartbeat);
    heartbeat = null;
  }
  if (watcher) {
    try { watcher.remove(); } catch { /* ignore */ }
    watcher = null;
  }
  try {
    const started = await Location.hasStartedLocationUpdatesAsync(DRIVER_LOCATION_TASK);
    if (started) await Location.stopLocationUpdatesAsync(DRIVER_LOCATION_TASK);
  } catch {
    /* ignore */
  }
}

async function startWatch(gen: number): Promise<LocationStartResult> {
  try {
    const sub = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, timeInterval: 15_000, distanceInterval: 25 },
      (loc) => { void postFix(loc); },
    );
    if (gen !== generation) { sub.remove(); return 'ok'; }
    watcher = sub;
    mode = 'foreground';
    heartbeat = setInterval(() => {
      if (Date.now() - lastSentAt < HEARTBEAT_MS - 1000) return;
      // Re-report only a genuinely recent fix: if GPS has gone quiet the server should see the
      // driver go stale (and stop offering them rides), not a cached position kept "fresh".
      Location.getLastKnownPositionAsync({ maxAge: HEARTBEAT_MAX_FIX_AGE_MS, requiredAccuracy: 500 })
        .then((loc) => (loc ? postFix({ ...loc, timestamp: Math.max(loc.timestamp, lastFixTime) }) : undefined))
        .catch(() => undefined);
    }, HEARTBEAT_MS);
    return 'ok';
  } catch (e) {
    mode = 'off';
    console.warn('[driverLocation] foreground start failed', e);
    return 'error';
  }
}

/** Foreground streaming + heartbeat - used while the driver is online without a trip. */
export function startForegroundLocation(): Promise<LocationStartResult> {
  return serial(async () => {
    if (mode === 'foreground') return 'ok';
    const gen = ++generation;
    await stopInternal();
    const blocker = await locationBlocker(false);
    if (gen !== generation) return 'ok';            // superseded while waiting for permission
    if (blocker) return blocker;
    return startWatch(gen);
  });
}

/** Background streaming with a foreground service - used during an active trip. */
export function startTripLocation(): Promise<LocationStartResult> {
  return serial(async () => {
    if (mode === 'background') return 'ok';
    const gen = ++generation;
    await stopInternal();
    const blocker = await locationBlocker(true);
    if (gen !== generation) return 'ok';
    if (blocker) {
      // Background denied: keep her tracking working at least while the app is open.
      return startWatch(gen);
    }
    try {
      const already = await Location.hasStartedLocationUpdatesAsync(DRIVER_LOCATION_TASK).catch(() => false);
      if (!already) {
        await Location.startLocationUpdatesAsync(DRIVER_LOCATION_TASK, {
          accuracy: Location.Accuracy.High,
          timeInterval: 4000,
          distanceInterval: 20,
          showsBackgroundLocationIndicator: true,
          pausesUpdatesAutomatically: false,
          foregroundService: {
            notificationTitle: 'Loni — trip in progress',
            notificationBody: 'Sharing your live location with the passenger.',
            notificationColor: '#D62D88',
          },
          activityType: Location.ActivityType.AutomotiveNavigation,
        });
      }
      if (gen !== generation) { await stopInternal(); return 'ok'; }
      mode = 'background';
      return 'ok';
    } catch (e) {
      mode = 'off';
      console.warn('[driverLocation] trip start failed', e);
      return 'error';
    }
  });
}

export function stopDriverLocation(): Promise<void> {
  generation += 1;
  return serial(stopInternal);
}

export function locationMode() {
  return mode;
}
