/**
 * State for the request screen's map: the pickup pin's address, pickup search, the hospital choice
 * and the fare/route quote. Each answer is tagged with the exact input it was computed for, and an
 * answer for an input that is no longer current is never shown — so the address on screen always
 * belongs to where the pin is now, and the route always joins this pin to this hospital.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import * as Location from 'expo-location';
import { ridesApi, type Hospital, type Quote } from '../api/rides';
import type { LatLng } from '../store/rideStore';
import { distanceMeters, formatAddress, toMap } from '../lib/geo';

export type Place = Hospital;

export const pointKey = (p: LatLng | null | undefined) => (p ? `${p.lat.toFixed(6)},${p.lng.toFixed(6)}` : '');
export const hospitalKey = (h: Hospital | null | undefined) =>
  (h ? h.place_id || `${h.name}@${pointKey(h.location)}` : '');

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

/* ── the pin's address ─────────────────────────────────────────────────────────── */

interface AddressState { key: string; text: string | null; done: boolean }

/**
 * Reverse-geocodes `pin` whenever it moves (drag end, tap, search pick). `known` lets a caller supply
 * an address it already has for an exact point (a search result's own address).
 * `address` is null until the address for THIS point is known; it is never a previous point's.
 */
export function usePinAddress(pin: LatLng | null) {
  const key = pointKey(pin);
  const [state, setState] = useState<AddressState>({ key: '', text: null, done: false });
  const known = useRef(new Map<string, string>());

  useEffect(() => {
    if (!pin) return;
    const k = pointKey(pin);
    const preset = known.current.get(k);
    if (preset) { setState({ key: k, text: preset, done: true }); return; }
    let alive = true;
    setState({ key: k, text: null, done: false });
    withTimeout(Location.reverseGeocodeAsync({ latitude: pin.lat, longitude: pin.lng }), 6000)
      .then((rev) => { if (alive) setState({ key: k, text: formatAddress(rev[0]) || null, done: true }); })
      .catch(() => { if (alive) setState({ key: k, text: null, done: true }); });
    return () => { alive = false; };
    // the key captures the pin's value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const current = state.key === key;
  return {
    /** the address of the pin's current point, or null (still resolving / not found) */
    address: current ? state.text : null,
    resolving: !!pin && (!current || !state.done),
    /** remember the address of a point we got from search, so it's shown without a lookup */
    remember: (p: LatLng, label: string) => { known.current.set(pointKey(p), label); },
  };
}

/* ── pickup search ─────────────────────────────────────────────────────────────── */

const SEARCH_DEBOUNCE_MS = 350;

/** Places matching `query` near `near`. Server search first (Google Places); if that has nothing
 *  (no key on the server, or no match), the phone's own geocoder. */
export function usePlaceSearch(query: string, near: LatLng | null) {
  const [results, setResults] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);
  const q = query.trim();
  const nearKey = pointKey(near);

  useEffect(() => {
    if (q.length < 3 || !near) { setResults([]); setLoading(false); return; }
    const ctrl = new AbortController();
    let alive = true;
    setLoading(true);
    const t = setTimeout(async () => {
      let found: Place[] = [];
      try {
        found = await ridesApi.places(q, near.lat, near.lng, ctrl.signal);
      } catch { /* fall back below */ }
      if (!found.length && alive) {
        try {
          const geo = await withTimeout(Location.geocodeAsync(q), 6000);
          found = geo.slice(0, 3).map((g) => ({
            name: q, address: null, place_id: null,
            location: { lat: g.latitude, lng: g.longitude },
            distance_meters: distanceMeters(toMap(near), g),
          }));
        } catch { /* nothing found */ }
      }
      if (alive) { setResults(found); setLoading(false); }
    }, SEARCH_DEBOUNCE_MS);
    return () => { alive = false; clearTimeout(t); ctrl.abort(); };
    // near is captured by nearKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, nearKey]);

  return { results, loading };
}

/* ── hospitals ─────────────────────────────────────────────────────────────────── */

/** Refetch the list only when the pin has moved this far from where it was last fetched. */
const HOSPITAL_REFETCH_M = 1000;

/**
 * Hospitals nearest the pin, nearest first, and her choice among them. Until she picks one the
 * nearest is selected (and follows the pin); once she picks, her choice stays.
 */
export function useHospitalChoice(pin: LatLng | null) {
  const [list, setList] = useState<{ center: LatLng; hospitals: Hospital[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<Hospital | null>(null);
  const seq = useRef(0);

  const needFetch = !!pin && (!list || distanceMeters(toMap(list.center), toMap(pin)) > HOSPITAL_REFETCH_M);
  const key = pointKey(pin);

  useEffect(() => {
    if (!pin || !needFetch) return;
    const my = ++seq.current;
    setLoading(true);
    withTimeout(ridesApi.hospitals(pin.lat, pin.lng), 12_000)
      .then((hospitals) => { if (my === seq.current) setList({ center: pin, hospitals }); })
      .catch(() => { if (my === seq.current) setList({ center: pin, hospitals: [] }); })
      .finally(() => { if (my === seq.current) setLoading(false); });
    // key captures the pin; needFetch gates it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, needFetch]);

  const hospitals = useMemo(() => {
    if (!list) return [];
    if (!pin) return list.hospitals;
    const here = toMap(pin);
    return list.hospitals
      .map((h) => ({ ...h, distance_meters: Math.round(distanceMeters(here, toMap(h.location))) }))
      .sort((a, b) => (a.distance_meters ?? 0) - (b.distance_meters ?? 0));
    // key captures the pin
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, key]);

  // A picked hospital that is no longer in the list stays selected (it is still a real hospital).
  const selected = picked ?? hospitals[0] ?? null;
  return {
    hospitals,
    selected,
    isDefault: !picked,
    /** the first list for this area hasn't come back yet */
    loading: loading || (!!pin && !list),
    pick: setPicked,
  };
}

/* ── quote ─────────────────────────────────────────────────────────────────────── */

/**
 * Fare + road route from the pin to `hospital` (or, with no hospital list, the backend's nearest).
 * `quote` is only returned while it matches the current pin and hospital.
 */
export function useRideQuote(pin: LatLng | null, hospital: Hospital | null, enabled: boolean) {
  const key = `${pointKey(pin)}>${hospitalKey(hospital)}`;
  const [state, setState] = useState<{ key: string; quote: Quote | null; done: boolean }>({ key: '', quote: null, done: false });

  useEffect(() => {
    if (!pin || !enabled) return;
    let alive = true;
    setState({ key, quote: null, done: false });
    const body = hospital
      ? { pickup: pin, dropoff: hospital.location, dropoff_name: hospital.name, dropoff_place_id: hospital.place_id ?? undefined }
      : { pickup: pin, nearest_hospital: true };
    withTimeout(ridesApi.quote(body), 12_000)
      .then((quote) => { if (alive) setState({ key, quote, done: true }); })
      .catch(() => { if (alive) setState({ key, quote: null, done: true }); });
    return () => { alive = false; };
    // key captures pin + hospital
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);

  const current = state.key === key;
  return { quote: current ? state.quote : null, loading: !!pin && enabled && (!current || !state.done) };
}
