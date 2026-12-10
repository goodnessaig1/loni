import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ridesApi } from '../api/rides';
import { useRideStore, type Ride, type DriverLocation } from '../store/rideStore';
import { decodePolyline, isValidPoint, routeEndsNear, toMap, type MapPoint } from '../lib/geo';
import { parseTs, type DriverFix } from '../lib/driverMotion';
import { activeLeg, mapPhase, type MapPhase } from '../lib/rideMapPhase';

export interface LiveRideMap {
  ride: Ride | null;
  phase: MapPhase;
  pickup: MapPoint | null;
  hospital: MapPoint | null;
  hospitalName: string;
  /** latest driver fix (null before the first one, while searching, or once the ride is over) */
  driverFix: DriverFix | null;
  /** changes exactly when a new fix arrives */
  driverFixKey: string | null;
  /** server time of the latest fix, for "updated Xs ago" */
  driverFixAt: number | null;
  /** road route of the leg being driven now ([] when unknown) */
  activeRoute: MapPoint[];
  /** pickup → hospital route from when she requested ([] when unknown) */
  overviewRoute: MapPoint[];
}

const DRIVER_PHASES: MapPhase[] = ['to_pickup', 'at_pickup', 'to_dropoff'];

function fixFrom(loc: DriverLocation | null, ride: Ride | null): { fix: DriverFix; key: string } | null {
  if (loc && isValidPoint(loc)) {
    return {
      fix: { point: toMap(loc), heading: loc.heading ?? null, ts: parseTs(loc.ts) },
      key: `${loc.ts ?? ''}|${loc.lat}|${loc.lng}`,
    };
  }
  // No live stream yet (socket still connecting, or only the 5 s poll is getting through): the
  // driver's last stored position from the ride itself is still a real fix.
  const d = ride?.driver;
  const p = { lat: d?.current_lat ?? null, lng: d?.current_lng ?? null };
  if (d && isValidPoint(p)) {
    return { fix: { point: toMap(p), heading: d.heading ?? null, ts: null }, key: `ride|${p.lat}|${p.lng}` };
  }
  return null;
}

/** Everything the live-ride map draws, derived from the ride store (plus one route fetch per leg). */
export function useLiveRideMap(): LiveRideMap {
  const ride = useRideStore((s) => s.ride);
  const driverLocation = useRideStore((s) => s.driverLocation);
  const phase = mapPhase(ride?.status ?? 'IDLE');

  // Stable objects (keyed by value) so markers and camera effects don't churn on every poll.
  const pickupKey = ride && isValidPoint(ride.pickup) ? `${ride.pickup.lat},${ride.pickup.lng}` : '';
  const hospitalKey = ride && isValidPoint(ride.dropoff) ? `${ride.dropoff.lat},${ride.dropoff.lng}` : '';
  const pickup = useMemo(() => (pickupKey && ride ? toMap(ride.pickup) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pickupKey]);
  const hospital = useMemo(() => (hospitalKey && ride ? toMap(ride.dropoff) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hospitalKey]);

  const driver = DRIVER_PHASES.includes(phase) ? fixFrom(driverLocation, ride) : null;

  const overviewRoute = useMemo(() => decodePolyline(ride?.route_polyline), [ride?.route_polyline]);

  // The accept / start events carry the next leg's route. Use it only if it really ends where this
  // phase is heading (a missed "started" event would otherwise leave the pickup leg on screen).
  const leg = activeLeg(phase);
  const target = leg === 'pickup' ? pickup : leg === 'dropoff' ? hospital : null;
  const pushedRoute = useMemo(() => {
    const pts = decodePolyline(ride?.next_route?.polyline);
    return target && routeEndsNear(pts, target) ? pts : [];
  }, [ride?.next_route?.polyline, target]);

  const needFetch = !!ride && !!leg && phase !== 'at_pickup' && pushedRoute.length === 0;
  const fetched = useQuery({
    queryKey: ['ride-route', ride?.id, phase],
    queryFn: async () => decodePolyline((await ridesApi.route(ride!.id, leg!))?.polyline),
    enabled: needFetch,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: 2,
  });

  let activeRoute: MapPoint[] = pushedRoute.length ? pushedRoute : fetched.data ?? [];
  // Waiting at her door, or no road route for the hospital leg: the original pickup → hospital route.
  if (!activeRoute.length && (phase === 'at_pickup' || phase === 'to_dropoff')) activeRoute = overviewRoute;

  return {
    ride,
    phase,
    pickup,
    hospital,
    hospitalName: ride?.dropoff_name || ride?.dropoff_address || 'Hospital',
    driverFix: driver?.fix ?? null,
    driverFixKey: driver?.key ?? null,
    driverFixAt: driver?.fix.ts ?? null,
    activeRoute,
    overviewRoute,
  };
}
