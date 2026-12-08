import { useEffect, useRef, useState } from 'react';
import { planSegment, sampleSegment, type DriverFix, type Pose, type Segment } from '../lib/driverMotion';

/**
 * Animated driver pose for the map marker. Every new `fix` starts a glide from wherever the marker is
 * drawn now; between fixes the marker rests on the last one (nothing is extrapolated). Re-renders only
 * the component that calls it, once per animation frame while gliding, so mount it in the marker
 * component and not in the screen that owns the MapView.
 *
 * `fixKey` must change exactly when a new fix arrives (e.g. its ts or lat/lng), so a re-render with
 * the same fix doesn't restart the glide.
 */
export function useSmoothDriverPose(fix: DriverFix | null, fixKey: string | null): Pose | null {
  const [pose, setPose] = useState<Pose | null>(null);
  const drawn = useRef<Pose | null>(null);
  const lastFix = useRef<DriverFix | null>(null);
  const seg = useRef<Segment | null>(null);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    if (!fix) {
      // Driver gone (re-matching, finished): drop the marker rather than leave a ghost.
      if (frame.current != null) cancelAnimationFrame(frame.current);
      frame.current = null;
      drawn.current = null;
      lastFix.current = null;
      seg.current = null;
      setPose(null);
      return;
    }
    seg.current = planSegment(drawn.current, lastFix.current, fix, Date.now());
    lastFix.current = fix;

    const tick = () => {
      const s = seg.current;
      if (!s) return;
      const { pose: p, done } = sampleSegment(s, Date.now());
      drawn.current = p;
      setPose(p);
      frame.current = done ? null : requestAnimationFrame(tick);
    };
    if (frame.current != null) cancelAnimationFrame(frame.current);
    tick();
    // fixKey identifies the fix; `fix` itself is a fresh object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixKey]);

  useEffect(() => () => { if (frame.current != null) cancelAnimationFrame(frame.current); }, []);

  return pose;
}
