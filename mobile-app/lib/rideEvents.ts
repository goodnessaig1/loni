/**
 * MOTHER-side handler for server `ride_*` events (WebSocket or foreground
 * FCM data message). Store-only: it never navigates - the ride tracker UI
 * (components/RideTrackerModal.tsx + app/ride/[id].tsx) renders purely from
 * `useRideStore`.
 *
 * FCM data payloads arrive with every value stringified (backend
 * notifications/service.py `_stringify`); the WebSocket delivers real
 * objects. `parseRideData` normalises both.
 */
import { useRideStore, Ride, RideProgress } from '../store/rideStore';

type Raw = Record<string, unknown>;

const JSON_KEYS = ['rider', 'driver', 'pickup', 'dropoff', 'next_route'];
const NUMBER_KEYS = ['id', 'version', 'distance_meters', 'duration_seconds', 'fare_estimate', 'fare_final',
  'rider_rating', 'driver_rating', 'lat', 'lng', 'heading', 'accuracy', 'remaining_meters', 'eta_seconds'];
const BOOL_KEYS = ['notify_contacts', 'near', 'rematching'];

/** FCM delivers every value as a string ("None", "False", "123", JSON): turn it back into real values. */
export function parseRideData(data: unknown): Raw {
  if (!data || typeof data !== 'object') return {};
  const out: Raw = { ...(data as Raw) };
  for (const [k, v] of Object.entries(out)) {
    if (v === 'None' || v === 'null') out[k] = null;
  }
  for (const key of JSON_KEYS) {
    if (typeof out[key] === 'string') {
      try { out[key] = JSON.parse(out[key] as string); } catch { /* leave */ }
    }
  }
  for (const key of NUMBER_KEYS) {
    if (typeof out[key] === 'string' && out[key] !== '') {
      const n = Number(out[key]);
      out[key] = Number.isFinite(n) ? n : null;
    }
  }
  for (const key of BOOL_KEYS) {
    if (out[key] === 'True' || out[key] === 'true') out[key] = true;
    else if (out[key] === 'False' || out[key] === 'false') out[key] = false;
  }
  return out;
}

const STATUS_BY_EVENT: Record<string, Ride['status']> = {
  ride_accepted: 'DRIVER_ASSIGNED',
  ride_driver_arrived: 'DRIVER_ARRIVED',
  ride_started: 'IN_PROGRESS',
  ride_completed: 'COMPLETED',
  ride_cancelled: 'CANCELLED',
  ride_no_drivers: 'NO_DRIVERS',
  ride_driver_cancelled: 'SEARCHING',
};

export function applyServerRideEvent(type: string, raw: unknown) {
  const store = useRideStore.getState();
  const data = parseRideData(raw);
  const rideId = Number(data.ride_id ?? data.id);
  if (!rideId) return;

  if (type === 'ride_driver_location') {
    // Only for the ride she is actually tracking.
    if (store.ride?.id !== rideId) return;
    const progress: RideProgress | null = typeof data.phase === 'string'
      ? {
          phase: data.phase as RideProgress['phase'],
          remaining_meters: Number(data.remaining_meters ?? 0),
          eta_seconds: Number(data.eta_seconds ?? 0),
          near: data.near === true,
        }
      : null;
    store.setDriverLocation({
      lat: Number(data.lat),
      lng: Number(data.lng),
      heading: typeof data.heading === 'number' ? data.heading : null,
      accuracy: typeof data.accuracy === 'number' ? data.accuracy : null,
      ts: typeof data.ts === 'string' ? data.ts : undefined,
    }, progress);
    return;
  }

  const status = STATUS_BY_EVENT[type];
  if (!status) return;
  // Events only update the ride she has; a ride she doesn't have yet is fetched by useActiveRideSync.
  if (store.ride?.id !== rideId) return;

  const patch = { ...(data as Partial<Ride>), id: rideId, status };
  if (type === 'ride_driver_cancelled') {
    // Her driver backed out and LONI is finding another: drop the old driver everywhere.
    store.patchRide({ ...patch, driver: null, driver_id: null, next_route: null, rematching: true });
    return;
  }
  store.patchRide(patch);
}
