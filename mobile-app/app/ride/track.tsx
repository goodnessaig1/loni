import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import MapView, { Polyline } from 'react-native-maps';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { HelixaText } from '../../components/HelixaText';
import { BRAND, DriverMarker, HospitalMarker, PickupMarker } from '../../components/ride/RideMapMarkers';
import { useLiveRideMap } from '../../hooks/useLiveRideMap';
import { usePhaseCamera } from '../../hooks/usePhaseCamera';
import { framePoints, phaseNeedsDriver } from '../../lib/rideMapPhase';

/** Driver fixes older than this get an "updated Xs ago" chip: the car isn't moving on screen
 *  because no new position has come in, not because the driver stopped. */
const STALE_FIX_S = 30;
/** Space the floating ride card (RideTrackerHost, mounted at the root) takes over the map. */
const CARD_HEIGHT = 230;

function useSecondsSince(ts: number | null): number | null {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (ts == null) return;
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, [ts]);
  return ts == null ? null : Math.max(0, Math.round((now - ts) / 1000));
}

/**
 * Full-screen live map for her emergency ride. The ride card keeps floating on top (it is mounted at
 * the app root), so this screen only draws the map. The MapView is created once: markers, the route
 * and the driver's glide are its children and update in place.
 */
export default function RideTrackScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapView>(null);
  const [mapReady, setMapReady] = useState(false);
  const m = useLiveRideMap();

  const driverPoint = m.driverFix?.point ?? null;
  const points = framePoints(m.phase, { pickup: m.pickup, hospital: m.hospital, driver: driverPoint });
  const { onUserGesture, recenter } = usePhaseCamera(mapRef, `${m.ride?.id ?? 0}:${m.phase}`, points, {
    padding: { top: CARD_HEIGHT + insets.top + 40, right: 60, bottom: 140 + insets.bottom, left: 60 },
    awaitingPoint: phaseNeedsDriver(m.phase) && !driverPoint,
    ready: mapReady,
  });

  const fixAge = useSecondsSince(m.driverFixAt);
  const showOverview = m.phase === 'searching' || m.phase === 'to_pickup';

  // Nothing to track (ride dismissed or never loaded): this screen has no purpose.
  useEffect(() => {
    if (m.ride) return;
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/');
  }, [m.ride, router]);

  const initialRegion = m.pickup ? { ...m.pickup, latitudeDelta: 0.05, longitudeDelta: 0.05 } : undefined;

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={initialRegion}
        onMapReady={() => setMapReady(true)}
        onPanDrag={onUserGesture}
        onTouchStart={onUserGesture}
        showsUserLocation={false}
        showsCompass={false}
        toolbarEnabled={false}>
        {showOverview && m.overviewRoute.length > 1 && (
          <Polyline coordinates={m.overviewRoute} strokeColor="rgba(214,45,136,0.35)" strokeWidth={4} />
        )}
        {m.activeRoute.length > 1 && (
          <Polyline coordinates={m.activeRoute} strokeColor={BRAND} strokeWidth={5} zIndex={2} />
        )}
        {m.pickup && <PickupMarker coordinate={m.pickup} title="You" />}
        {m.hospital && <HospitalMarker coordinate={m.hospital} name={m.hospitalName} />}
        <DriverMarker fix={m.driverFix} fixKey={m.driverFixKey} />
      </MapView>

      <View style={[styles.bottomBar, { bottom: 24 + insets.bottom }]} pointerEvents="box-none">
        <TouchableOpacity style={styles.roundBtn} onPress={() => router.back()} accessibilityLabel="Close map">
          <Feather name="arrow-left" size={20} color="#111827" />
        </TouchableOpacity>
        {fixAge != null && fixAge > STALE_FIX_S ? (
          <View style={styles.chip}>
            <Feather name="wifi-off" size={13} color="#92400E" />
            <HelixaText style={styles.chipText}>
              Driver location updated {fixAge < 120 ? `${fixAge}s` : `${Math.round(fixAge / 60)} min`} ago
            </HelixaText>
          </View>
        ) : m.phase === 'searching' ? (
          <View style={styles.chip}>
            <HelixaText style={styles.chipText}>Finding a driver near you…</HelixaText>
          </View>
        ) : <View />}
        <TouchableOpacity style={styles.roundBtn} onPress={recenter} accessibilityLabel="Recenter map">
          <Feather name="crosshair" size={20} color="#111827" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#E5E7EB' },
  bottomBar: {
    position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  roundBtn: {
    width: 48, height: 48, borderRadius: 24, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 6, elevation: 4,
  },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FEF3C7', borderRadius: 16,
    paddingHorizontal: 12, paddingVertical: 8, flexShrink: 1, marginHorizontal: 8,
  },
  chipText: { color: '#92400E', fontSize: 12 },
});
