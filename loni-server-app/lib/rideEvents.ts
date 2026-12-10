/**
 * Single place that turns a server-sent `ride_*` event (WebSocket or a
 * foreground FCM data message) into ride-store mutations + navigation for
 * the DRIVER app. Same role as lib/callEvents.ts for calls.
 *
 * Double delivery (WS + push both fire for every state change by design -
 * see backend rides `_emit()`) is expected, so every handler is idempotent
 * and checks the store before acting.
 */
import { router } from 'expo-router';
import { Alert } from 'react-native';
import { apiClient } from '../api/client';
import { offerSecondsLeft, useRideStore, RideOffer, Ride } from '../store/rideStore';

export type ServerRideEventType =
  | 'ride_request'
  | 'ride_taken'
  | 'ride_cancelled'
  | 'ride_accepted'
  | 'ride_driver_arrived'
  | 'ride_started'
  | 'ride_completed'
  | 'ride_no_drivers'
  | 'ride_driver_location';

/**
 * FCM data payloads arrive with every value stringified (see backend
 * notifications/service.py `_stringify`), while the WebSocket delivers real
 * objects. Normalise the nested fields so the rest of this file doesn't
 * care which transport it came from.
 */
export function parseRideData(data: any): any {
  if (!data) return data;
  const out = { ...data };
  for (const key of ['rider', 'driver', 'pickup', 'dropoff', 'next_route']) {
    if (typeof out[key] === 'string') {
      try { out[key] = JSON.parse(out[key]); } catch { /* leave */ }
    }
  }
  return out;
}

function num(v: unknown): number | null {
  if (v == null || v === 'None' || v === 'null' || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toOffer(raw: any): RideOffer {
  const data = parseRideData(raw);
  // Absolute deadline from the server. Older payloads only had a duration: anchor it to when the
  // offer was made if we know, else to now (the server still refuses an expired accept).
  const ttl = num(data.expires_in_seconds) ?? 30;
  const anchor = data.offered_at && data.offered_at !== 'None' ? Date.parse(data.offered_at) : Date.now();
  const expiresAt = data.expires_at && data.expires_at !== 'None'
    ? String(data.expires_at)
    : new Date((Number.isFinite(anchor) ? anchor : Date.now()) + ttl * 1000).toISOString();
  return {
    ride_id: Number(data.ride_id ?? data.id),
    offer_id: num(data.offer_id) ?? undefined,
    pickup_address: data.pickup_address ?? null,
    dropoff_name: data.dropoff_name ?? null,
    dropoff_address: data.dropoff_address ?? null,
    pickup: data.pickup,
    dropoff: data.dropoff,
    distance_meters: num(data.driver_distance_meters) ?? num(data.distance_meters),
    trip_distance_meters: num(data.trip_distance_meters),
    trip_duration_seconds: num(data.trip_duration_seconds),
    fare_estimate: num(data.fare_estimate),
    pickup_eta_seconds: num(data.pickup_eta_seconds),
    rider: data.rider ?? null,
    offered_at: data.offered_at ?? null,
    expires_at: expiresAt,
    expires_in_seconds: ttl,
  };
}

function httpStatus(e: unknown): number | undefined {
  return (e as { response?: { status?: number } })?.response?.status;
}

/** Accept a ride from anywhere (notification action, request screen). */
export async function acceptRideDirect(rideId: number): Promise<Ride> {
  try {
    const res = await apiClient.post(`/rides/${rideId}/accept`);
    const ride = res.data as Ride;
    useRideStore.getState().setRide(ride);
    useRideStore.getState().removeOffer(rideId);
    return ride;
  } catch (e) {
    // Taken, cancelled, expired or no longer yours: it can't come back, so drop it everywhere.
    const st = httpStatus(e);
    if (st === 404 || st === 409 || st === 403) useRideStore.getState().removeOffer(rideId);
    throw e;
  }
}

export async function declineRideDirect(rideId: number): Promise<void> {
  try {
    await apiClient.post(`/rides/${rideId}/decline`);
    useRideStore.getState().removeOffer(rideId);
  } catch (e) {
    // Only forget it locally when the server agrees it's gone; otherwise the next poll would bring it back.
    const st = httpStatus(e);
    if (st === 404 || st === 409) useRideStore.getState().removeOffer(rideId);
    throw e;
  }
}

// `ride_request` is delivered over BOTH the WebSocket and FCM (by design),
// so without this guard the request sheet gets pushed twice.
let lastPushedRideId = 0;
let lastPushedAt = 0;

/** Open the request sheet for a ride, at most once per ride per minute. */
export function openRideRequest(rideId: number) {
  if (!rideId) return;
  const now = Date.now();
  if (lastPushedRideId === rideId && now - lastPushedAt < 60_000) return;
  lastPushedRideId = rideId;
  lastPushedAt = now;
  router.push(`/driver/request/${rideId}`);
}

export function applyServerRideEvent(type: string, raw: any) {
  const store = useRideStore.getState();
  const data = parseRideData(raw);
  const rideId = Number(data?.ride_id ?? data?.id);

  switch (type) {
    case 'ride_request': {
      if (!rideId) return;
      // Already on a trip? ignore new offers.
      if (store.ride && store.ride.status !== 'IDLE' && store.ride.status !== 'COMPLETED'
          && store.ride.status !== 'CANCELLED') {
        return;
      }
      const offer = toOffer(data);
      // A late push (phone was offline) for an offer that already expired: nothing to show.
      if (offerSecondsLeft(offer) <= 0) return;
      store.upsertOffer(offer);
      // Emergency: surface the request immediately when the app is open.
      openRideRequest(rideId);
      return;
    }

    case 'ride_taken': {
      if (!rideId) return;
      store.removeOffer(rideId);
      return;
    }

    case 'ride_cancelled': {
      if (!rideId) return;
      store.removeOffer(rideId);
      if (store.ride?.id === rideId) {
        store.clear('CANCELLED');
        router.replace('/(driver)');
        // Say why the trip vanished (WS and FCM both deliver this; clear() above makes the second a no-op).
        Alert.alert('Ride cancelled', 'The mother cancelled this ride. You are available for new requests.');
      }
      return;
    }

    // The driver's own accept/arrived/start/complete go through the REST
    // response, not WS - but handle echoes defensively.
    case 'ride_accepted':
    case 'ride_driver_arrived':
    case 'ride_started': {
      if (!rideId || store.isStale(rideId)) return;
      store.patchRide({ id: rideId, status: statusForEvent(type), ...(data as Partial<Ride>) });
      return;
    }

    case 'ride_completed': {
      if (!rideId || store.isStale(rideId)) return;
      store.patchRide({ id: rideId, status: 'COMPLETED', ...(data as Partial<Ride>) });
      return;
    }

    default:
      return;
  }
}

function statusForEvent(type: string): Ride['status'] {
  switch (type) {
    case 'ride_accepted': return 'DRIVER_ASSIGNED';
    case 'ride_driver_arrived': return 'DRIVER_ARRIVED';
    case 'ride_started': return 'IN_PROGRESS';
    default: return 'DRIVER_ASSIGNED';
  }
}

let resyncing = false;

/** After a reconnect: the authoritative trip and open offers from the server (events can be lost
 *  while the socket is down; the server state never is). Never runs twice at once. */
export async function resyncDriverRides(): Promise<void> {
  if (resyncing) return;
  resyncing = true;
  try {
    const store = useRideStore.getState();
    const [active, available] = await Promise.all([
      apiClient.get('/rides/active').then((r) => r.data as Ride | null).catch(() => undefined),
      apiClient.get('/rides/available').then((r) => r.data as { offers: RideOffer[] }).catch(() => undefined),
    ]);
    if (active && active.driver_id) store.setRide(active);
    else if (active === null && store.ride && !['COMPLETED', 'IDLE'].includes(store.ride.status)) store.clear('IDLE');
    if (available) store.setOffers(available.offers.filter((o) => offerSecondsLeft(o) > 0));
  } finally {
    resyncing = false;
  }
}
