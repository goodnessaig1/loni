import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, Linking, TextInput, Keyboard } from 'react-native';
import MapView, { Polyline, type MapPressEvent } from 'react-native-maps';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import * as Location from 'expo-location';
import { HelixaText } from '../../components/HelixaText';
import { Image } from 'expo-image';
import { CalText } from 'components/CalText';
import { ridesApi, type Hospital } from '../../api/rides';
import { useRideStore, type LatLng } from '../../store/rideStore';
import { BRAND, HospitalMarker, PickupMarker } from '../../components/ride/RideMapMarkers';
import { usePhaseCamera } from '../../hooks/usePhaseCamera';
import { hospitalKey, useHospitalChoice, usePinAddress, usePlaceSearch, useRideQuote, type Place } from '../../hooks/useRidePickup';
import { coordLabel, decodePolyline, distanceMeters, formatDistance, fromMap, toMap, type MapPoint } from '../../lib/geo';
import { useTheme } from '../../context/ThemeContext';
import type { Palette } from '../../lib/theme';
import { PressableScale, Reveal } from '../../components/motion';

const km = formatDistance;
function mins(s?: number | null) {
  if (s == null) return '—';
  return `${Math.max(1, Math.round(s / 60))} min`;
}
function naira(n?: number | null) {
  return n == null ? '—' : `₦${Math.round(n).toLocaleString()}`;
}

type LocState =
  | { kind: 'locating' }
  | { kind: 'ready'; lat: number; lng: number; accuracy: number | null }
  | { kind: 'denied'; canAskAgain: boolean }
  | { kind: 'services_off' }
  | { kind: 'unavailable' };

// A last-known fix older or coarser than this is not trusted as her pickup point.
const LAST_KNOWN_MAX_AGE_MS = 60_000;
const LAST_KNOWN_MAX_ACCURACY_M = 200;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)),
  ]);
}

/** One key per request attempt on this screen: a retry after a timeout returns the same ride. */
function newIdempotencyKey(): string {
  const rnd = () => Math.random().toString(36).slice(2, 10);
  return `ride-${Date.now().toString(36)}-${rnd()}${rnd()}`;
}

async function readLocation(): Promise<LocState> {
  try {
    if (!(await Location.hasServicesEnabledAsync())) return { kind: 'services_off' };
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') return { kind: 'denied', canAskAgain: perm.canAskAgain };
    // A fresh fix first; a recent, accurate last-known one only if GPS is slow.
    try {
      const cur = await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), 10_000);
      return { kind: 'ready', lat: cur.coords.latitude, lng: cur.coords.longitude, accuracy: cur.coords.accuracy ?? null };
    } catch {
      const last = await Location.getLastKnownPositionAsync({
        maxAge: LAST_KNOWN_MAX_AGE_MS, requiredAccuracy: LAST_KNOWN_MAX_ACCURACY_M,
      }).catch(() => null);
      if (last) return { kind: 'ready', lat: last.coords.latitude, lng: last.coords.longitude, accuracy: last.coords.accuracy ?? null };
      return { kind: 'unavailable' };
    }
  } catch {
    return { kind: 'unavailable' };
  }
}

/** Pin further than this from her GPS fix: say so, so a mis-drag isn't sent unnoticed. */
const PIN_FAR_FROM_FIX_M = 300;
/** The pickup can't be moved further than this from her GPS fix (a mis-tap on a map that hasn't
 *  finished loading lands anywhere in the world). Search results beyond it are not offered. */
const PIN_MAX_FROM_FIX_M = 30_000;
const MAP_HEIGHT = 300;

export default function EmergencyRideRequestScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const setRide = useRideStore((s) => s.setRide);

  const [notifyContacts, setNotifyContacts] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loc, setLoc] = useState<LocState>({ kind: 'locating' });
  const [attempt, setAttempt] = useState(0);
  /** The pickup she is requesting for. Starts on her GPS fix and only ever moves by her hand
   *  (drag, tap, search) — never to a guess. */
  const [pin, setPin] = useState<LatLng | null>(null);
  const [query, setQuery] = useState('');
  const [showAllHospitals, setShowAllHospitals] = useState(false);
  const inFlight = useRef(false);
  const idemKey = useRef(newIdempotencyKey());
  const mapRef = useRef<MapView>(null);
  const scrollRef = useRef<ScrollView>(null);
  const [mapReady, setMapReady] = useState(false);

  const fix = loc.kind === 'ready' ? { lat: loc.lat, lng: loc.lng } : null;
  const loading = loc.kind === 'locating';

  useEffect(() => {
    let alive = true;
    setLoc({ kind: 'locating' });
    setPin(null);
    setMapReady(false);
    (async () => {
      const next = await readLocation();
      if (!alive) return;
      setLoc(next);
      // The request button is usable from here on; address, hospitals and fare fill in as they arrive.
      if (next.kind === 'ready') setPin({ lat: next.lat, lng: next.lng });
    })();
    return () => { alive = false; };
  }, [attempt]);

  // The map appears above the list once there is a fix; start the list at its top again.
  const hasPin = !!pin;
  useEffect(() => { if (hasPin) scrollRef.current?.scrollTo({ y: 0, animated: false }); }, [hasPin]);

  const pinAddr = usePinAddress(pin);
  const search = usePlaceSearch(query, pin);
  const hosp = useHospitalChoice(pin);
  const { quote, loading: quoting } = useRideQuote(pin, hosp.selected, !hosp.loading);

  const pinPoint = useMemo(() => (pin ? toMap(pin) : null), [pin]);
  const hospitalPoint = useMemo(() => (hosp.selected ? toMap(hosp.selected.location) : quote ? toMap(quote.dropoff) : null),
    [hosp.selected, quote]);
  const route = useMemo(() => decodePolyline(quote?.route.polyline), [quote?.route.polyline]);
  const pinFromFix = pin && fix ? distanceMeters(toMap(pin), toMap(fix)) : 0;

  // Frame pickup + hospital (and the road between them) once per hospital. Moving the pin keeps the
  // camera where she left it.
  const framePts = useMemo<MapPoint[]>(() => (route.length > 1 ? route : [pinPoint, hospitalPoint].filter((p): p is MapPoint => !!p)),
    [route, pinPoint, hospitalPoint]);
  const { onUserGesture } = usePhaseCamera(mapRef, hospitalKey(hosp.selected) || 'nearest', framePts, {
    padding: { top: 60, right: 50, bottom: 40, left: 50 },
    awaitingPoint: route.length < 2,
    ready: mapReady && !!pin,
  });

  const fixKey = fix ? `${fix.lat},${fix.lng}` : '';
  const [pinRefused, setPinRefused] = useState(false);
  /** Bumped when a move is refused: remounts the marker so a dragged-away marker returns to the pin. */
  const [markerRev, setMarkerRev] = useState(0);
  const movePin = useCallback((p: MapPoint, animate: boolean) => {
    if (!fix || distanceMeters(p, toMap(fix)) > PIN_MAX_FROM_FIX_M) {
      setPinRefused(true);
      setMarkerRev((n) => n + 1);
      return;
    }
    setPinRefused(false);
    setPin(fromMap(p));
    if (animate) mapRef.current?.animateCamera({ center: p, zoom: 16 }, { duration: 500 });
    // fixKey captures the fix
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixKey]);
  const nearbyResults = useMemo(() => (fix
    ? search.results.filter((r) => distanceMeters(toMap(r.location), toMap(fix)) <= PIN_MAX_FROM_FIX_M)
    : []),
    // fixKey captures the fix
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [search.results, fixKey]);

  const onMapPress = (e: MapPressEvent) => {
    if (!mapReady || e.nativeEvent.action === 'marker-press') return;
    onUserGesture();
    movePin(e.nativeEvent.coordinate, false);
  };

  const pickPlace = (p: Place) => {
    const label = [p.name, p.address].filter(Boolean).join(', ');
    if (label) pinAddr.remember(p.location, label);
    setQuery('');
    Keyboard.dismiss();
    onUserGesture();
    movePin(toMap(p.location), true);
  };

  const backToMyLocation = () => {
    if (!fix) return;
    onUserGesture();
    movePin(toMap(fix), true);
  };

  // The request may have reached the server even though this phone never heard back (timeout,
  // dropped connection, or "already have an active ride"): pick that ride up instead of failing.
  const recoverActiveRide = async (): Promise<boolean> => {
    try {
      const active = await ridesApi.active();
      if (active && ['SEARCHING', 'DRIVER_ASSIGNED', 'DRIVER_EN_ROUTE', 'DRIVER_ARRIVED', 'IN_PROGRESS'].includes(active.status)) {
        setRide(active);
        router.replace('/ride/track');
        return true;
      }
    } catch { /* fall through to the error */ }
    return false;
  };

  const handleConfirm = async () => {
    if (!pin || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    // Destination: her chosen (or the nearest) hospital; with no hospital list, the quote's hospital
    // for this same pin; otherwise the server picks the nearest.
    const dest: Hospital | null = hosp.selected
      ?? (quote ? { name: quote.dropoff_name || 'Hospital', place_id: quote.dropoff_place_id, location: quote.dropoff } : null);
    try {
      const ride = await ridesApi.request({
        pickup: pin,
        // Only an address that belongs to this exact point; the server resolves it otherwise.
        pickup_address: pinAddr.address ?? undefined,
        nearest_hospital: !dest,
        dropoff: dest?.location,
        dropoff_name: dest?.name || undefined,
        dropoff_place_id: dest?.place_id || undefined,
        notify_contacts: notifyContacts,
      }, idemKey.current);
      setRide(ride);
      router.replace('/ride/track');
    } catch (e) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      if ((status === 409 || status === undefined) && (await recoverActiveRide())) return;
      const msg = e instanceof Error && e.message ? e.message : 'Could not request a ride. Please try again.';
      setError(msg);
      setSubmitting(false);
      inFlight.current = false;
    }
  };

  const pickupText = pinAddr.address ?? (pinAddr.resolving ? 'Finding the address…' : pin ? `Pinned location (${coordLabel(pin)})` : '');
  const dest = hosp.selected?.name || quote?.dropoff_name || quote?.dropoff_address || 'Nearest hospital';
  const distText = quote
    ? `${km(quote.route.distance_meters)} • ${mins(quote.route.duration_seconds)}${quote.route.is_estimate ? ' (estimate)' : ''}`
    : quoting ? 'Working out the route…' : 'Route unavailable right now';
  const visibleHospitals = showAllHospitals ? hosp.hospitals : hosp.hospitals.slice(0, 3);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {pinPoint && fix && (
        <View style={styles.mapWrap}>
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            initialRegion={{ latitude: fix.lat, longitude: fix.lng, latitudeDelta: 0.012, longitudeDelta: 0.012 }}
            onMapReady={() => setMapReady(true)}
            onPress={onMapPress}
            onPanDrag={onUserGesture}
            showsUserLocation
            showsMyLocationButton={false}
            toolbarEnabled={false}>
            {route.length > 1 && <Polyline coordinates={route} strokeColor={BRAND} strokeWidth={5} />}
            {hospitalPoint && <HospitalMarker coordinate={hospitalPoint} name={dest} />}
            <PickupMarker key={`pickup-${markerRev}`} coordinate={pinPoint} draggable onDragEnd={(p) => { onUserGesture(); movePin(p, false); }} />
          </MapView>
          <View style={styles.mapHint} pointerEvents="none">
            <HelixaText style={styles.mapHintText}>Hold and drag the pin, or tap the map, to set your pickup</HelixaText>
          </View>
          <TouchableOpacity style={styles.mapBtn} onPress={backToMyLocation} accessibilityLabel="Use my current location">
            <Feather name="crosshair" size={20} color="#111827" />
          </TouchableOpacity>
          <TouchableOpacity style={[styles.mapBtn, styles.mapBack]} onPress={() => router.back()} accessibilityLabel="Back">
            <Feather name="arrow-left" size={20} color="#111827" />
          </TouchableOpacity>
        </View>
      )}

      <ScrollView ref={scrollRef} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {!pinPoint && (
          <Reveal index={0}>
            <View style={styles.iconContainer}>
              <Image source={require('../../assets/images/ride1.svg')} style={{ width: 111, height: 78.95 }} contentFit="fill" />
            </View>
          </Reveal>
        )}

        <Reveal index={1}>
          <CalText style={[styles.title, !!pinPoint && styles.titleCompact]}>Request Emergency Ride</CalText>
          {!pinPoint && (
            <HelixaText style={styles.subtitle}>
              We&apos;ll immediately dispatch a trained driver to take you to the nearest hospital
            </HelixaText>
          )}
        </Reveal>

        <Reveal index={2}>
        <View style={[styles.warningBanner, !!pinPoint && styles.warningCompact]}>
          <Feather name="alert-circle" size={20} color="#DC2626" style={styles.warningIcon} />
          <View style={styles.warningTextContainer}>
            <HelixaText weight="bold" style={styles.warningTitle}>This is for emergencies only</HelixaText>
            {!pinPoint && (
              <HelixaText style={styles.warningDesc}>
                If you&apos;re experiencing severe pain, heavy bleeding, or other urgent symptoms
              </HelixaText>
            )}
          </View>
        </View>
        </Reveal>

        {loading ? (
          <Reveal index={3}>
          <View style={styles.loadingBox}>
            <ActivityIndicator color="#D62D88" />
            <HelixaText style={styles.loadingText}>Finding your location…</HelixaText>
          </View>
          </Reveal>
        ) : !pin ? (
          // No trustworthy location: never send a guessed pickup - a driver would go to the wrong place.
          <Reveal index={3}>
          <View style={[styles.cardContainer, styles.locBlock]}>
            <Feather name="map-pin" size={20} color="#DC2626" />
            <HelixaText weight="bold" style={styles.locationValue}>
              {loc.kind === 'services_off' ? 'Location is turned off'
                : loc.kind === 'denied' ? 'LONI needs your location'
                : 'We couldn’t find your location'}
            </HelixaText>
            <HelixaText style={styles.locationSub}>
              {loc.kind === 'services_off' ? 'Turn on Location so the driver can find you, then try again.'
                : loc.kind === 'denied' ? 'Allow location access so the driver comes to the right place.'
                : 'Move near a window or outside for a moment, then try again.'}
            </HelixaText>
            <View style={styles.locActions}>
              <TouchableOpacity style={styles.locBtn} onPress={() => setAttempt((n) => n + 1)}>
                <HelixaText weight="bold" style={styles.locBtnText}>Try again</HelixaText>
              </TouchableOpacity>
              {(loc.kind === 'services_off' || (loc.kind === 'denied' && !loc.canAskAgain)) && (
                <TouchableOpacity style={styles.locBtn} onPress={() => { Linking.openSettings().catch(() => {}); }}>
                  <HelixaText weight="bold" style={styles.locBtnText}>Open Settings</HelixaText>
                </TouchableOpacity>
              )}
            </View>
          </View>
          </Reveal>
        ) : (
          <>
            <View style={styles.searchBox}>
              <Feather name="search" size={16} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                value={query}
                onChangeText={setQuery}
                placeholder="Search for a pickup place"
                placeholderTextColor={colors.textMuted}
                returnKeyType="search"
                autoCorrect={false}
              />
              {search.loading ? <ActivityIndicator size="small" color="#D62D88" />
                : !!query && (
                  <TouchableOpacity onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
                    <Feather name="x" size={16} color={colors.textMuted} />
                  </TouchableOpacity>
                )}
            </View>
            {query.trim().length >= 3 && !search.loading && (
              <View style={styles.results}>
                {nearbyResults.length === 0 ? (
                  <HelixaText style={styles.resultEmpty}>No places found. Try a street or landmark.</HelixaText>
                ) : nearbyResults.map((p, i) => (
                  <TouchableOpacity key={`${p.place_id ?? p.name}-${i}`} style={styles.resultRow} onPress={() => pickPlace(p)}>
                    <Feather name="map-pin" size={14} color={colors.textSecondary} />
                    <View style={{ flex: 1 }}>
                      <HelixaText weight="bold" style={styles.resultName} numberOfLines={1}>{p.name}</HelixaText>
                      {!!p.address && <HelixaText style={styles.resultAddr} numberOfLines={1}>{p.address}</HelixaText>}
                    </View>
                    <HelixaText style={styles.resultAddr}>{km(p.distance_meters)}</HelixaText>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <View style={styles.cardContainer}>
              <View style={styles.locationCard}>
                <View style={styles.locationIconWrapper}>
                  <Feather name="map-pin" size={16} color={colors.textSecondary} />
                </View>
                <View style={styles.locationInfo}>
                  <HelixaText style={styles.locationLabel}>Pickup Location</HelixaText>
                  <HelixaText weight="bold" style={styles.locationValue}>{pickupText}</HelixaText>
                  <HelixaText style={[styles.locationSub, (pinRefused || pinFromFix > PIN_FAR_FROM_FIX_M) && styles.farText]}>
                    {pinRefused
                      ? 'That spot is too far from you. The pickup stayed where it was.'
                      : pinFromFix > PIN_FAR_FROM_FIX_M
                      ? `${km(pinFromFix)} from where you are now. The driver will come to the pin.`
                      : loc.kind === 'ready' && loc.accuracy != null && loc.accuracy > 100
                        ? `Using your location (accurate to about ${Math.round(loc.accuracy)} m)`
                        : pinFromFix > 5 ? 'Pin moved near you' : 'Using your live location'}
                  </HelixaText>
                </View>
              </View>
            </View>

            <View style={styles.cardContainer}>
              <View style={styles.locationCard}>
                <View style={styles.locationIconWrapper}>
                  <Feather name="navigation" size={16} color={colors.textSecondary} />
                </View>
                <View style={styles.locationInfo}>
                  <HelixaText style={styles.locationLabel}>{hosp.isDefault ? 'Nearest hospital' : 'Hospital'}</HelixaText>
                  <HelixaText weight="bold" style={styles.locationValue}>{dest}</HelixaText>
                  <HelixaText style={styles.locationSub}>{distText}</HelixaText>
                </View>
              </View>
              {hosp.loading && !hosp.hospitals.length ? (
                <View style={styles.hospLoading}><ActivityIndicator size="small" color="#D62D88" /></View>
              ) : hosp.hospitals.length > 1 && (
                <View style={styles.hospList}>
                  <HelixaText style={styles.locationLabel}>Choose a different hospital</HelixaText>
                  {visibleHospitals.map((h) => {
                    const on = hospitalKey(h) === hospitalKey(hosp.selected);
                    return (
                      <TouchableOpacity key={hospitalKey(h)} style={styles.hospRow} onPress={() => hosp.pick(h)}
                        accessibilityRole="radio" accessibilityState={{ selected: on }}>
                        <View style={[styles.radio, on && styles.radioOn]}>{on && <View style={styles.radioDot} />}</View>
                        <View style={{ flex: 1 }}>
                          <HelixaText weight={on ? 'bold' : undefined} style={styles.hospName} numberOfLines={1}>{h.name}</HelixaText>
                          {!!h.address && <HelixaText style={styles.resultAddr} numberOfLines={1}>{h.address}</HelixaText>}
                        </View>
                        <HelixaText style={styles.resultAddr}>{km(h.distance_meters)}</HelixaText>
                      </TouchableOpacity>
                    );
                  })}
                  {hosp.hospitals.length > 3 && (
                    <TouchableOpacity onPress={() => setShowAllHospitals((v) => !v)} hitSlop={6}>
                      <HelixaText weight="bold" style={styles.moreText}>{showAllHospitals ? 'Show fewer' : `Show ${hosp.hospitals.length - 3} more`}</HelixaText>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>

            <View style={styles.fareRow}>
              <HelixaText style={styles.fareLabel}>Estimated fare</HelixaText>
              <HelixaText weight="bold" style={styles.fareValue}>{naira(quote?.fare_estimate)}</HelixaText>
            </View>
          </>
        )}

        <Reveal index={6}>
        <TouchableOpacity style={styles.checkboxContainer} onPress={() => setNotifyContacts(!notifyContacts)} activeOpacity={0.7}>
          <View style={[styles.checkbox, notifyContacts && styles.checkboxChecked]}>
            {notifyContacts && <Feather name="check" size={14} color="#FFF" />}
          </View>
          <View style={styles.checkboxTextContainer}>
            <HelixaText weight="bold" style={styles.checkboxTitle}>Notify emergency contacts</HelixaText>
            <HelixaText style={styles.checkboxDesc}>
              We&apos;ll alert your partner and emergency contacts with your location
            </HelixaText>
          </View>
        </TouchableOpacity>
        </Reveal>

        {!!error && <HelixaText style={styles.error}>{error}</HelixaText>}
      </ScrollView>

      <Reveal index={7}>
      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.confirmBtn, (loading || submitting || !pin) && { opacity: 0.6 }]}
          onPress={handleConfirm}
          disabled={loading || submitting || !pin}>
          {submitting
            ? <ActivityIndicator color="#FFF" />
            : <HelixaText style={styles.confirmBtnText}>Confirm Emergency Request</HelixaText>}
        </TouchableOpacity>

        <PressableScale style={styles.cancelBtn} onPress={() => router.back()}>
          <HelixaText style={styles.cancelBtnText}>Cancel</HelixaText>
        </PressableScale>

        <View style={styles.footerDisclaimer}>
          <HelixaText style={styles.disclaimerText}>Life-threatening emergency?</HelixaText>
          <TouchableOpacity onPress={() => { Linking.openURL('tel:112').catch(() => {}); }} accessibilityRole="button">
            <HelixaText style={styles.disclaimerTextBold}>Call 112 immediately</HelixaText>
          </TouchableOpacity>
        </View>
      </View>
      </Reveal>
    </SafeAreaView>
  );
}

const makeStyles = (c: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: c.bg },
  mapWrap: { height: MAP_HEIGHT, backgroundColor: c.surface },
  mapHint: {
    position: 'absolute', top: 12, left: 64, right: 64, alignItems: 'center',
  },
  mapHintText: {
    backgroundColor: 'rgba(17,24,39,0.8)', color: '#FFFFFF', fontSize: 12, paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: 12, overflow: 'hidden', textAlign: 'center',
  },
  mapBtn: {
    position: 'absolute', right: 12, bottom: 12, width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 6, elevation: 4,
  },
  mapBack: { right: undefined, left: 12, bottom: undefined, top: 12 },
  titleCompact: { fontSize: 22, marginBottom: 12 },
  warningCompact: { padding: 12, marginBottom: 16 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.surface, borderRadius: 14,
    paddingHorizontal: 14, height: 48, marginBottom: 12,
  },
  searchInput: { flex: 1, color: c.text, fontSize: 15, paddingVertical: 0 },
  results: {
    backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 14, marginBottom: 12, overflow: 'hidden',
  },
  resultRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.divider,
  },
  resultName: { color: c.text, fontSize: 14 },
  resultAddr: { color: c.textSecondary, fontSize: 12 },
  resultEmpty: { color: c.textSecondary, fontSize: 13, padding: 14 },
  farText: { color: c.dangerText },
  hospLoading: { paddingTop: 12, alignItems: 'flex-start' },
  hospList: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.divider, gap: 4 },
  hospRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  hospName: { color: c.text, fontSize: 14 },
  radio: {
    width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: c.border, alignItems: 'center', justifyContent: 'center',
  },
  radioOn: { borderColor: '#D62D88' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#D62D88' },
  moreText: { color: '#D62D88', fontSize: 13, paddingTop: 6 },
  scrollContent: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 40 },
  iconContainer: { marginBottom: 24, alignItems: 'flex-start' },
  title: { fontSize: 28, color: c.text, marginBottom: 12 },
  subtitle: { fontSize: 16, color: c.textSecondary, lineHeight: 24, marginBottom: 24 },
  warningBanner: {
    flexDirection: 'row', backgroundColor: c.dangerSoft, padding: 16, borderRadius: 12,
    borderWidth: 1, borderColor: c.dangerBorder, marginBottom: 24,
  },
  warningIcon: { marginRight: 12, marginTop: 2 },
  warningTextContainer: { flex: 1 },
  warningTitle: { color: c.dangerText, fontSize: 16, marginBottom: 4 },
  warningDesc: { color: c.dangerText, fontSize: 14, lineHeight: 20, opacity: 0.9 },
  loadingBox: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 24 },
  loadingText: { color: c.textSecondary, fontSize: 14 },
  cardContainer: {
    backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 16,
    padding: 16, marginBottom: 16,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 8, elevation: 2,
  },
  locationCard: { flexDirection: 'row', alignItems: 'flex-start' },
  locationIconWrapper: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: c.surface,
    justifyContent: 'center', alignItems: 'center', marginRight: 12, marginTop: 2,
  },
  locationInfo: { flex: 1 },
  locationLabel: { fontSize: 14, color: c.textMuted, marginBottom: 4 },
  locationValue: { fontSize: 16, color: c.text, marginBottom: 4 },
  locationSub: { fontSize: 14, color: c.textSecondary },
  fareRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 14, paddingHorizontal: 4, marginBottom: 8,
  },
  fareLabel: { fontSize: 15, color: c.textSecondary },
  fareValue: { fontSize: 20, color: '#D62D88' },
  checkboxContainer: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 8, marginBottom: 24 },
  checkbox: {
    width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: c.border,
    justifyContent: 'center', alignItems: 'center', marginRight: 12, marginTop: 2,
  },
  checkboxChecked: { backgroundColor: '#EF4444', borderColor: '#EF4444' },
  checkboxTextContainer: { flex: 1 },
  checkboxTitle: { fontSize: 16, color: c.dangerText, marginBottom: 4 },
  checkboxDesc: { fontSize: 14, color: c.dangerText, lineHeight: 20, opacity: 0.8 },
  error: { color: '#DC2626', fontSize: 14, marginTop: 4 },
  locBlock: { gap: 8 },
  locActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  locBtn: { backgroundColor: c.blush, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20 },
  locBtnText: { color: '#D62D88', fontSize: 14 },
  footer: {
    paddingHorizontal: 24, paddingBottom: 32, paddingTop: 16,
    backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.divider,
  },
  confirmBtn: {
    backgroundColor: '#D62D88', width: '100%', height: 56, borderRadius: 28,
    justifyContent: 'center', alignItems: 'center', marginBottom: 16,
  },
  confirmBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: 'bold' },
  cancelBtn: {
    backgroundColor: c.blush, width: '100%', height: 56, borderRadius: 28,
    justifyContent: 'center', alignItems: 'center', marginBottom: 24,
  },
  cancelBtnText: { color: '#D62D88', fontSize: 16, fontWeight: 'bold' },
  footerDisclaimer: { alignItems: 'center' },
  disclaimerText: { color: '#EF4444', fontSize: 14 },
  disclaimerTextBold: { color: '#EF4444', fontSize: 14, fontWeight: 'bold' },
});
