/**
 * Smooth, honest driver-marker motion.
 *
 * Each GPS fix from the driver becomes one animation segment from where the marker is DRAWN right
 * now (possibly mid-way through the previous segment) to the new fix. The segment lasts about as long
 * as the gap between fixes, so the car glides continuously at roughly its real speed. When a segment
 * finishes the marker stops: there is no extrapolation, so with no new fix nothing moves.
 *
 * Pure functions; `hooks/useSmoothDriverPose.ts` drives them with requestAnimationFrame.
 */
import { bearingDeg, distanceMeters, lerpAngle, lerpPoint, normalizeDeg, type MapPoint } from './geo';

export interface DriverFix {
  point: MapPoint;
  /** compass heading from the device, when it reported one */
  heading: number | null;
  /** server timestamp (ms) of the fix, when known */
  ts: number | null;
}

export interface Pose {
  point: MapPoint;
  heading: number;
}

export interface Segment {
  from: Pose;
  to: Pose;
  startMs: number;
  durationMs: number;
}

/** A gap larger than this is a real jump (first fix, re-match, GPS recovered): place, don't glide. */
export const SNAP_DISTANCE_M = 1500;
/** Below this the car hasn't really moved: keep the old heading rather than spin on GPS noise. */
const HEADING_MIN_MOVE_M = 4;
const MIN_DURATION_MS = 400;
const MAX_DURATION_MS = 5000;
const DEFAULT_DURATION_MS = 1200;

/** How long to spend moving to `next`, from the time between this fix and the previous one. */
export function segmentDuration(prev: DriverFix | null, next: DriverFix): number {
  if (prev?.ts != null && next.ts != null) {
    const gap = next.ts - prev.ts;
    if (Number.isFinite(gap) && gap > 0) return Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, gap));
  }
  return DEFAULT_DURATION_MS;
}

/** Heading to finish the segment on: the device's own heading when it sent one, else the direction
 *  of travel, else unchanged. */
export function targetHeading(from: Pose | null, next: DriverFix): number {
  if (next.heading != null && Number.isFinite(next.heading)) return normalizeDeg(next.heading);
  if (from && distanceMeters(from.point, next.point) >= HEADING_MIN_MOVE_M) return bearingDeg(from.point, next.point);
  return from?.heading ?? 0;
}

/**
 * Plan the move to a new fix. `current` is the pose drawn this frame (null before the first fix).
 * Returns a zero-length segment (an immediate placement) for the first fix and for big jumps.
 */
export function planSegment(current: Pose | null, prevFix: DriverFix | null, next: DriverFix, nowMs: number): Segment {
  const heading = targetHeading(current, next);
  const to: Pose = { point: next.point, heading };
  if (!current || distanceMeters(current.point, next.point) > SNAP_DISTANCE_M) {
    return { from: to, to, startMs: nowMs, durationMs: 0 };
  }
  return { from: current, to, startMs: nowMs, durationMs: segmentDuration(prevFix, next) };
}

/** Pose at `nowMs`. Clamped to the segment's end: past it, the marker rests on the last fix. */
export function sampleSegment(seg: Segment, nowMs: number): { pose: Pose; done: boolean } {
  if (seg.durationMs <= 0) return { pose: seg.to, done: true };
  const t = Math.min(1, Math.max(0, (nowMs - seg.startMs) / seg.durationMs));
  // Heading turns faster than the position moves, so the car points where it's going early on.
  const ht = Math.min(1, t * 2.5);
  return {
    pose: { point: lerpPoint(seg.from.point, seg.to.point, t), heading: lerpAngle(seg.from.heading, seg.to.heading, ht) },
    done: t >= 1,
  };
}

export function parseTs(ts?: string | null): number | null {
  if (!ts) return null;
  const n = Date.parse(ts);
  return Number.isFinite(n) ? n : null;
}
