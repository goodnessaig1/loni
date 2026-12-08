import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type MapView from 'react-native-maps';
import type { EdgePadding } from 'react-native-maps';
import type { MapPoint } from '../lib/geo';

const SINGLE_POINT_DELTA = 0.012; // ~1.3 km across: street level around one point

function fit(map: MapView, points: MapPoint[], padding: EdgePadding, animated: boolean) {
  if (points.length === 1) {
    map.animateToRegion({ ...points[0], latitudeDelta: SINGLE_POINT_DELTA, longitudeDelta: SINGLE_POINT_DELTA }, animated ? 600 : 0);
  } else if (points.length > 1) {
    map.fitToCoordinates(points, { edgePadding: padding, animated });
  }
}

/**
 * Frames the camera ONCE per `phaseKey`, and otherwise leaves it alone: live updates never move the
 * map under her finger. If the framing was done before an `awaited` point existed (the driver's first
 * fix), it is redone once when that point shows up, unless she has touched the map since.
 *
 * Returns `onUserGesture` (wire to the MapView's touch/pan) and `recenter` (for a button).
 */
export function usePhaseCamera(
  mapRef: RefObject<MapView | null>,
  phaseKey: string,
  points: MapPoint[],
  opts: { padding: EdgePadding; awaitingPoint: boolean; ready: boolean },
) {
  const framedFor = useRef<string | null>(null);
  const framedWithoutAwaited = useRef(false);
  const touched = useRef(false);
  const latest = useRef({ points, padding: opts.padding });
  latest.current = { points, padding: opts.padding };
  const count = points.length;

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !opts.ready || count === 0) return;
    if (framedFor.current !== phaseKey) {
      framedFor.current = phaseKey;
      touched.current = false;
      framedWithoutAwaited.current = opts.awaitingPoint;
      fit(map, latest.current.points, latest.current.padding, true);
    } else if (framedWithoutAwaited.current && !opts.awaitingPoint) {
      framedWithoutAwaited.current = false;
      if (!touched.current) fit(map, latest.current.points, latest.current.padding, true);
    }
  }, [mapRef, phaseKey, count, opts.awaitingPoint, opts.ready]);

  const onUserGesture = useCallback(() => { touched.current = true; }, []);
  const recenter = useCallback(() => {
    touched.current = false;
    if (mapRef.current) fit(mapRef.current, latest.current.points, latest.current.padding, true);
  }, [mapRef]);

  return { onUserGesture, recenter };
}
