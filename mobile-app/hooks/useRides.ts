import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { ridesApi } from '../api/rides';
import { useRideStore } from '../store/rideStore';

const TERMINAL = ['COMPLETED', 'CANCELLED', 'NO_DRIVERS', 'FAILED', 'IDLE'];

/**
 * Keeps the mother's ride fresh:
 *  - rehydrates the in-flight ride on launch / foreground (tracker survives
 *    a restart),
 *  - polls every 5s while a ride is live, as a safety net for when the
 *    WebSocket / FCM push doesn't land (bad wifi, emulator FCM, etc.) - the
 *    ride state transitions and the tracker updates even with no realtime.
 *
 * Mount once, on the home tab.
 */
let inFlight = false;

/** Bring the local ride in line with the server once. Safe to call from anywhere (socket reconnect,
 *  app foreground, the poll): calls never overlap, and an older answer can't overwrite a newer event
 *  (the store compares server versions). */
export async function pullActiveRide(): Promise<void> {
  if (inFlight) return;
  inFlight = true;
  const store = useRideStore.getState();
  const local = store.ride;
  try {
    if (local && !TERMINAL.includes(local.status)) {
      // We have a live ride - fetch that exact one so we still see the
      // COMPLETED / CANCELLED transition (which /active hides).
      const fresh = await ridesApi.get(local.id);
      useRideStore.getState().patchRide(fresh);
    } else {
      const active = await ridesApi.active();
      if (active && !TERMINAL.includes(active.status)) useRideStore.getState().setRide(active);
    }
  } catch {
    /* offline - keep what we have */
  } finally {
    inFlight = false;
  }
}

export function useActiveRideSync(enabled: boolean) {
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!enabled) return;

    pullActiveRide();
    const onState = AppState.addEventListener('change', (s) => { if (s === 'active') pullActiveRide(); });

    timer.current = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      const s = useRideStore.getState().ride;
      if (s && !TERMINAL.includes(s.status)) pullActiveRide();
    }, 5000);

    return () => {
      onState.remove();
      if (timer.current) clearInterval(timer.current);
    };
  }, [enabled]);
}
