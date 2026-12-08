/**
 * Small, dependency-free geometry for the ride maps. Pure functions only (no React, no I/O), so the
 * map screens stay thin and this can be reasoned about on its own.
 *
 * Two coordinate shapes meet here: the API's `{ lat, lng }` and react-native-maps' `{ latitude,
 * longitude }`. Convert at the edge with `toMap` / `fromMap`.
 */
import type { LatLng } from '../store/rideStore';

export interface MapPoint {
  latitude: number;
  longitude: number;
}

const R = 6371000; // mean Earth radius, metres
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export const toMap = (p: LatLng): MapPoint => ({ latitude: p.lat, longitude: p.lng });
export const fromMap = (p: MapPoint): LatLng => ({ lat: p.latitude, lng: p.longitude });

export function isValidPoint(p: { lat?: number | null; lng?: number | null } | null | undefined): p is LatLng {
  return !!p && typeof p.lat === 'number' && typeof p.lng === 'number'
    && Number.isFinite(p.lat) && Number.isFinite(p.lng)
    && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180
    && !(p.lat === 0 && p.lng === 0);
}

export function distanceMeters(a: MapPoint, b: MapPoint): number {
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial compass bearing a→b, degrees clockwise from north in [0, 360). */
export function bearingDeg(a: MapPoint, b: MapPoint): number {
  const φ1 = rad(a.latitude);
  const φ2 = rad(b.latitude);
  const Δλ = rad(b.longitude - a.longitude);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

export const normalizeDeg = (d: number) => ((d % 360) + 360) % 360;

/** Interpolate between two headings the short way round (350° → 10° passes through 0°, not 180°). */
export function lerpAngle(from: number, to: number, t: number): number {
  const delta = ((normalizeDeg(to) - normalizeDeg(from) + 540) % 360) - 180;
  return normalizeDeg(from + delta * t);
}

/** Linear interpolation of two points. Fine at city scale (segments of tens to hundreds of metres). */
export function lerpPoint(a: MapPoint, b: MapPoint, t: number): MapPoint {
  return { latitude: a.latitude + (b.latitude - a.latitude) * t, longitude: a.longitude + (b.longitude - a.longitude) * t };
}

/** Decode a Google encoded polyline (precision 5). Returns [] for empty or malformed input. */
export function decodePolyline(encoded?: string | null): MapPoint[] {
  if (!encoded) return [];
  const out: MapPoint[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const len = encoded.length;
  const next = (): number | null => {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      if (index >= len) return null;
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && shift < 35);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < len) {
    const dLat = next();
    const dLng = next();
    if (dLat === null || dLng === null) break;
    lat += dLat;
    lng += dLng;
    out.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return out;
}

/** True when the line ends within `toleranceM` of `target` (which leg a route belongs to). */
export function routeEndsNear(points: MapPoint[], target: MapPoint, toleranceM = 400): boolean {
  if (points.length < 2) return false;
  return distanceMeters(points[points.length - 1], target) <= toleranceM;
}

export function formatDistance(m?: number | null): string {
  if (m == null || !Number.isFinite(m)) return '—';
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

/** A short human label from an expo-location reverse-geocode result. */
export function formatAddress(a: {
  name?: string | null; street?: string | null; streetNumber?: string | null;
  district?: string | null; subregion?: string | null; city?: string | null;
} | null | undefined): string {
  if (!a) return '';
  const street = a.street ? [a.streetNumber, a.street].filter(Boolean).join(' ') : '';
  // Android often puts the street number alone in `name`; prefer the street then.
  const first = a.name && !/^\d+[a-z]?$/i.test(a.name) ? a.name : street || a.name || '';
  const parts = [first, a.district || a.subregion, a.city].filter((x): x is string => !!x);
  return parts.filter((p, i) => parts.indexOf(p) === i).join(', ');
}

/** "6.52440, 3.37920": shown when no address is known for a point. */
export const coordLabel = (p: LatLng) => `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;
