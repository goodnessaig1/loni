import React, { memo, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Marker, type MarkerDragStartEndEvent } from 'react-native-maps';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useSmoothDriverPose } from '../../hooks/useSmoothDriverPose';
import type { DriverFix, Pose } from '../../lib/driverMotion';
import type { MapPoint } from '../../lib/geo';

export const BRAND = '#D62D88';
const HOSPITAL = '#DC2626';

/**
 * A custom marker view is rasterised by the map SDK. Keep re-rasterising for a moment so the icon font
 * is drawn, then stop (tracking on every render costs a lot of frames, especially while the driver
 * marker glides).
 */
function useSettledTracking(ms = 800): boolean {
  const [tracking, setTracking] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setTracking(false), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return tracking;
}

export const PickupMarker = memo(function PickupMarker({ coordinate, draggable, onDragEnd, title = 'Pickup' }: {
  coordinate: MapPoint;
  draggable?: boolean;
  onDragEnd?: (p: MapPoint) => void;
  title?: string;
}) {
  const tracking = useSettledTracking();
  return (
    <Marker
      identifier="pickup"
      coordinate={coordinate}
      title={title}
      draggable={draggable}
      onDragEnd={(e: MarkerDragStartEndEvent) => onDragEnd?.(e.nativeEvent.coordinate)}
      anchor={{ x: 0.5, y: 1 }}
      tracksViewChanges={tracking}>
      <View style={styles.pinWrap} collapsable={false}>
        <MaterialCommunityIcons name="map-marker" size={44} color={BRAND} />
        <View style={styles.pinDot} />
      </View>
    </Marker>
  );
});

export const HospitalMarker = memo(function HospitalMarker({ coordinate, name }: { coordinate: MapPoint; name: string }) {
  const tracking = useSettledTracking();
  return (
    <Marker identifier="hospital" coordinate={coordinate} title={name} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={tracking}>
      <View style={styles.hospital} collapsable={false}>
        <MaterialCommunityIcons name="hospital-box" size={20} color="#FFFFFF" />
      </View>
    </Marker>
  );
});

/**
 * The driver's car. Owns its own animation state so each animation frame re-renders this marker
 * only, never the MapView or the rest of the screen.
 */
export const DriverMarker = memo(function DriverMarker({ fix, fixKey }: { fix: DriverFix | null; fixKey: string | null }) {
  const pose = useSmoothDriverPose(fix, fixKey);
  return pose ? <CarMarker pose={pose} /> : null;
});

/** Mounted only once there is a pose, so the first rasterisation happens with the car on screen. */
function CarMarker({ pose }: { pose: Pose }) {
  const tracking = useSettledTracking();
  return (
    <Marker
      identifier="driver"
      coordinate={pose.point}
      rotation={pose.heading}
      flat
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={tracking}
      zIndex={10}>
      <View style={styles.car} collapsable={false}>
        <MaterialCommunityIcons name="navigation" size={20} color="#FFFFFF" />
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  pinWrap: { alignItems: 'center', width: 44, height: 48 },
  pinDot: { position: 'absolute', top: 12, width: 12, height: 12, borderRadius: 6, backgroundColor: '#FFFFFF' },
  hospital: {
    width: 32, height: 32, borderRadius: 8, backgroundColor: HOSPITAL, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#FFFFFF',
  },
  car: {
    width: 34, height: 34, borderRadius: 17, backgroundColor: '#111827', alignItems: 'center', justifyContent: 'center',
    borderWidth: 3, borderColor: BRAND,
  },
});
