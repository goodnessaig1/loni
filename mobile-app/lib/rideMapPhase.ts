/**
 * What the live-ride map shows in each part of the trip. Pure: the tracker map screen asks this
 * module which phase it is in, which points the camera should frame, and which route leg to draw.
 */
import type { RideStatus } from '../store/rideStore';
import type { RouteLeg } from '../api/rides';
import type { MapPoint } from './geo';

export type MapPhase = 'searching' | 'to_pickup' | 'at_pickup' | 'to_dropoff' | 'finished';

export function mapPhase(status: RideStatus): MapPhase {
  switch (status) {
    case 'SEARCHING': return 'searching';
    case 'DRIVER_ASSIGNED':
    case 'DRIVER_EN_ROUTE': return 'to_pickup';
    case 'DRIVER_ARRIVED': return 'at_pickup';
    case 'IN_PROGRESS': return 'to_dropoff';
    default: return 'finished';
  }
}

/** The leg whose road route is the "next" one in this phase, if any. */
export function activeLeg(phase: MapPhase): RouteLeg | null {
  if (phase === 'to_pickup') return 'pickup';
  if (phase === 'to_dropoff' || phase === 'at_pickup') return 'dropoff';
  return null;
}

/** Points the camera frames once when a phase begins. Missing points (no driver fix yet) are skipped. */
export function framePoints(phase: MapPhase, p: { pickup: MapPoint | null; hospital: MapPoint | null; driver: MapPoint | null }): MapPoint[] {
  const pts: (MapPoint | null)[] =
    phase === 'to_pickup' ? [p.driver, p.pickup]
    : phase === 'at_pickup' ? [p.pickup, p.driver]
    : phase === 'to_dropoff' ? [p.driver ?? p.pickup, p.hospital]
    : phase === 'finished' ? [p.hospital]
    : [p.pickup, p.hospital];
  return pts.filter((x): x is MapPoint => x !== null);
}

/** Does this phase want the driver in frame (so a first fix arriving later is worth one re-frame)? */
export const phaseNeedsDriver = (phase: MapPhase) => phase === 'to_pickup' || phase === 'to_dropoff';
