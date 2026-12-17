import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, RefreshControl, ScrollView, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import Toast from 'react-native-toast-message';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { Button } from '../../components/Button';
import { Sheet } from '../../components/maternal/Sheet';
import { PressableScale, Reveal, RevealList } from '../../components/motion';
import { useTheme } from '../../context/ThemeContext';
import { useAddHospital, useHospitalSearch, useHospitals, useMakePrimaryHospital, useRemoveHospital } from '../../hooks/useMaternal';
import { requestLocationPermission } from '../../lib/permissions';
import { BRAND } from '../../lib/theme';
import type { HospitalResult, SavedHospital } from '../../api/maternal';

type LocState = 'loading' | 'ready' | 'denied' | 'unavailable';

const errMsg = (e: unknown) => (e as Error | null)?.message || 'Something went wrong. Please try again.';
const miles = (m: number | null) => (m == null ? null : `${(m / 1609.344).toFixed(1)} mi`);
const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
const resultKey = (h: HospitalResult) => h.place_id || `${norm(h.name)}|${norm(h.address)}`;

const isSaved = (h: HospitalResult, saved: SavedHospital[]) =>
  saved.some((s) => (h.place_id && s.place_id === h.place_id) || (norm(s.name) === norm(h.name) && norm(s.address) === norm(h.address)));

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function AddHospitalsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  const [loc, setLoc] = useState<LocState>('loading');
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [search, setSearch] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  const typed = useDebounced(search.trim(), 400);
  const q = typed.length >= 3 ? typed : '';
  const tooShort = search.trim().length > 0 && search.trim().length < 3;

  const saved = useHospitals();
  const results = useHospitalSearch(pos, q);
  const add = useAddHospital();
  const makePrimary = useMakePrimaryHospital();
  const remove = useRemoveHospital();

  const locate = useCallback(async () => {
    setLoc('loading');
    try {
      const perm = await requestLocationPermission();
      if (perm !== 'granted') {
        setLoc('denied');
        return;
      }
      const last = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000 }).catch(() => null);
      // A fix can take forever indoors (or never come); give up after 15 s and offer manual entry.
      const p = last ?? (await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('location timeout')), 15_000)),
      ]));
      setPos({ lat: Math.round(p.coords.latitude * 1e4) / 1e4, lng: Math.round(p.coords.longitude * 1e4) / 1e4 });
      setLoc('ready');
    } catch {
      // Location services off, or no fix.
      setLoc('unavailable');
    }
  }, []);

  useEffect(() => {
    locate();
  }, [locate]);

  const savedList = saved.data?.hospitals ?? [];
  const found = results.data?.hospitals ?? [];

  const onAdd = (h: HospitalResult) => {
    const key = resultKey(h);
    setPendingKey(key);
    add.mutate(
      { name: h.name, address: h.address, place_id: h.place_id, lat: h.lat, lng: h.lng },
      {
        onSuccess: () => Toast.show({ type: 'success', text1: 'Hospital added', text2: h.name }),
        onError: (e) => Toast.show({ type: 'error', text1: 'Could not add hospital', text2: errMsg(e) }),
        onSettled: () => setPendingKey(null),
      },
    );
  };

  const onMakePrimary = (h: SavedHospital) =>
    makePrimary.mutate(h.id, {
      onSuccess: () => Toast.show({ type: 'success', text1: `${h.name} is now your primary hospital` }),
      onError: (e) => Toast.show({ type: 'error', text1: 'Could not update', text2: errMsg(e) }),
    });

  const onRemove = (h: SavedHospital) =>
    Alert.alert('Remove hospital?', `${h.name} will be removed from your hospitals.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          remove.mutate(h.id, {
            onError: (e) => Toast.show({ type: 'error', text1: 'Could not remove hospital', text2: errMsg(e) }),
          }),
      },
    ]);

  const onContinue = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  const refresh = () => {
    saved.refetch();
    if (pos) results.refetch();
    else locate();
  };

  // ---- results section -----------------------------------------------------------------------------------

  const renderResults = () => {
    if (loc === 'loading') return <ActivityIndicator color={BRAND.pink} style={{ marginVertical: 40 }} />;
    if (loc === 'denied' || loc === 'unavailable')
      return (
        <EmptyState
          icon="map-pin"
          title={loc === 'denied' ? 'Location is turned off for LONI' : "We couldn't find your location"}
          text={
            loc === 'denied'
              ? 'Allow location access to see hospitals near you, or add your hospital manually.'
              : 'Check that location services are on, then try again, or add your hospital manually.'
          }
        >
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
            <SmallButton
              label={loc === 'denied' ? 'Open Settings' : 'Try again'}
              onPress={loc === 'denied' ? () => Linking.openSettings().catch(() => {}) : locate}
              primary
            />
            <SmallButton label="Add Manually" onPress={() => setManualOpen(true)} />
          </View>
        </EmptyState>
      );
    if (tooShort)
      return <HelixaText style={{ color: colors.textMuted, fontSize: 13, marginVertical: 20 }}>Type at least 3 characters to search.</HelixaText>;
    if (results.isLoading) return <ActivityIndicator color={BRAND.pink} style={{ marginVertical: 40 }} />;
    if (results.isError)
      return (
        <EmptyState icon="cloud-off" title="Couldn't load hospitals" text={errMsg(results.error)}>
          <View style={{ marginTop: 16 }}>
            <SmallButton label="Try again" onPress={() => results.refetch()} primary />
          </View>
        </EmptyState>
      );
    if (found.length === 0)
      return (
        <EmptyState
          icon="search"
          title={q ? `No hospitals found for "${q}"` : 'No hospitals found nearby'}
          text="You can still add your hospital manually with its name and address."
        >
          <View style={{ marginTop: 16 }}>
            <SmallButton label="Add Manually" onPress={() => setManualOpen(true)} />
          </View>
        </EmptyState>
      );
    return (
      <View style={{ gap: 10 }}>
        {found.map((h, i) => {
          const key = resultKey(h);
          const added = isSaved(h, savedList);
          const pending = pendingKey === key;
          const meta = [h.address, miles(h.distance_meters)].filter(Boolean).join(' · ');
          return (
            <RevealList key={key} index={Math.min(i, 8)}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.divider, backgroundColor: colors.card }}>
                <HospitalIcon />
                <View style={{ flex: 1 }}>
                  <HelixaText weight="bold" numberOfLines={2} style={{ fontSize: 15 }}>{h.name}</HelixaText>
                  {meta ? <HelixaText numberOfLines={2} style={{ fontSize: 13, color: colors.textSecondary, marginTop: 3 }}>{meta}</HelixaText> : null}
                </View>
                <TouchableOpacity
                  onPress={() => onAdd(h)}
                  disabled={added || pending || add.isPending}
                  accessibilityRole="button"
                  accessibilityLabel={added ? `${h.name} added` : `Add ${h.name}`}
                  accessibilityState={{ disabled: added, busy: pending }}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: added ? BRAND.supportGreen : 'transparent',
                    borderWidth: added ? 0 : 1.5,
                    borderColor: added ? 'transparent' : BRAND.pink,
                  }}
                >
                  {pending ? (
                    <ActivityIndicator size="small" color={BRAND.pink} />
                  ) : (
                    <Feather name={added ? 'check' : 'plus'} size={18} color={added ? '#FFFFFF' : BRAND.pink} />
                  )}
                </TouchableOpacity>
              </View>
            </RevealList>
          );
        })}
      </View>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <Reveal index={0}>
        <View style={{ paddingHorizontal: 20, paddingTop: 10 }}>
          <TouchableOpacity
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}
          >
            <Feather name="arrow-left" size={24} color={colors.text} />
          </TouchableOpacity>
        </View>
      </Reveal>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={saved.isRefetching || results.isRefetching} onRefresh={refresh} tintColor={BRAND.pink} colors={[BRAND.pink]} />}
      >
        <Reveal index={1}>
          <CalText style={{ fontSize: 28 }}>Add your hospitals</CalText>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              height: 50,
              marginTop: 18,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.bgSoft,
              paddingHorizontal: 14,
            }}
          >
            <Feather name="search" size={18} color={colors.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search by name or address"
              placeholderTextColor={colors.textMuted}
              returnKeyType="search"
              autoCorrect={false}
              maxLength={120}
              editable={loc === 'ready'}
              accessibilityLabel="Search hospitals by name or address"
              style={{ flex: 1, fontFamily: 'Helixa-Regular', fontSize: 15, color: colors.text }}
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch('')} hitSlop={10} accessibilityLabel="Clear search">
                <Feather name="x-circle" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>
        </Reveal>

        {savedList.length > 0 && (
          <Reveal index={2}>
            <HelixaText weight="bold" style={{ fontSize: 16, marginTop: 26, marginBottom: 12 }}>Your hospitals</HelixaText>
            <View style={{ borderRadius: 16, borderWidth: 1, borderColor: colors.divider, backgroundColor: colors.card, paddingHorizontal: 14 }}>
              {savedList.map((h, i) => (
                <View
                  key={h.id}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: colors.divider }}
                >
                  <HospitalIcon />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <HelixaText weight="bold" numberOfLines={1} style={{ fontSize: 15, flexShrink: 1 }}>{h.name}</HelixaText>
                      {h.is_primary && (
                        <View style={{ backgroundColor: colors.primarySoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
                          <HelixaText weight="bold" style={{ fontSize: 11, color: BRAND.pink }}>Primary</HelixaText>
                        </View>
                      )}
                    </View>
                    {h.address ? <HelixaText numberOfLines={2} style={{ fontSize: 13, color: colors.textSecondary, marginTop: 3 }}>{h.address}</HelixaText> : null}
                    {!h.is_primary && (
                      <TouchableOpacity
                        onPress={() => onMakePrimary(h)}
                        disabled={makePrimary.isPending}
                        accessibilityRole="button"
                        accessibilityLabel={`Make ${h.name} your primary hospital`}
                        style={{ alignSelf: 'flex-start', marginTop: 8 }}
                        hitSlop={8}
                      >
                        <HelixaText weight="bold" style={{ fontSize: 13, color: BRAND.pink }}>Make primary</HelixaText>
                      </TouchableOpacity>
                    )}
                  </View>
                  <TouchableOpacity
                    onPress={() => onRemove(h)}
                    disabled={remove.isPending}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${h.name}`}
                    hitSlop={8}
                    style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Feather name="trash-2" size={17} color={colors.danger} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </Reveal>
        )}

        <Reveal index={3}>
          <HelixaText weight="bold" style={{ fontSize: 16, marginTop: 26, marginBottom: 12 }}>
            {q ? 'Search results' : 'Hospitals near you'}
          </HelixaText>
          {renderResults()}
        </Reveal>
      </ScrollView>

      <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 16), gap: 12, borderTopWidth: 1, borderTopColor: colors.divider, backgroundColor: colors.bg }}>
        <PressableScale
          onPress={() => setManualOpen(true)}
          accessibilityRole="button"
          style={{ borderRadius: 999, paddingVertical: 18, alignItems: 'center', backgroundColor: isDark ? colors.elevated : '#F3F4F6' }}
        >
          <HelixaText weight="bold" style={{ fontSize: 16, color: isDark ? '#D1D5DB' : '#4B5563' }}>Add Manually</HelixaText>
        </PressableScale>
        <Button title="Continue" onPress={onContinue} />
      </View>

      <AddManuallySheet visible={manualOpen} onClose={() => setManualOpen(false)} />
    </SafeAreaView>
  );
}

function HospitalIcon() {
  const { colors } = useTheme();
  return (
    <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
      <MaterialCommunityIcons name="hospital-building" size={22} color={BRAND.pink} />
    </View>
  );
}

function EmptyState({ icon, title, text, children }: { icon: React.ComponentProps<typeof Feather>['name']; title: string; text: string; children?: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 28, paddingHorizontal: 12, borderRadius: 16, backgroundColor: colors.surface }}>
      <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Feather name={icon} size={22} color={BRAND.pink} />
      </View>
      <HelixaText weight="bold" style={{ fontSize: 15, marginTop: 14, textAlign: 'center' }}>{title}</HelixaText>
      <HelixaText style={{ fontSize: 13, lineHeight: 19, color: colors.textSecondary, marginTop: 6, textAlign: 'center' }}>{text}</HelixaText>
      {children}
    </View>
  );
}

function SmallButton({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      style={{ paddingHorizontal: 18, height: 40, borderRadius: 999, justifyContent: 'center', backgroundColor: primary ? BRAND.pink : colors.elevated, borderWidth: primary ? 0 : 1, borderColor: colors.border }}
    >
      <HelixaText weight="bold" style={{ fontSize: 14, color: primary ? '#FFFFFF' : colors.text }}>{label}</HelixaText>
    </TouchableOpacity>
  );
}

// ---- "Add manually" modal (1484:12185) ----------------------------------------------------------------------

function AddManuallySheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const add = useAddHospital();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');

  useEffect(() => {
    if (visible) {
      setName('');
      setAddress('');
    }
  }, [visible]);

  const valid = name.trim().length >= 2;

  const submit = () => {
    if (!valid || add.isPending) return;
    add.mutate(
      { name: name.trim(), address: address.trim() || null },
      {
        onSuccess: () => {
          Toast.show({ type: 'success', text1: 'Hospital added', text2: name.trim() });
          onClose();
        },
        onError: (e) => Toast.show({ type: 'error', text1: 'Could not add hospital', text2: errMsg(e) }),
      },
    );
  };

  const input = {
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgSoft,
    paddingHorizontal: 16,
    fontFamily: 'Helixa-Regular',
    fontSize: 15,
    color: colors.text,
  } as const;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Add manually"
      dismissable={!add.isPending}
      footer={<Button title="Add Hospital" onPress={submit} disabled={!valid} isLoading={add.isPending} />}
    >
      <HelixaText style={{ fontSize: 14, marginBottom: 8 }}>Hospital name</HelixaText>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="e.g. St. Luke's Maternity Center"
        placeholderTextColor={colors.textMuted}
        maxLength={200}
        returnKeyType="next"
        accessibilityLabel="Hospital name"
        style={input}
      />
      <HelixaText style={{ fontSize: 14, marginTop: 16, marginBottom: 8 }}>Address</HelixaText>
      <TextInput
        value={address}
        onChangeText={setAddress}
        placeholder="Street, city"
        placeholderTextColor={colors.textMuted}
        maxLength={300}
        returnKeyType="done"
        onSubmitEditing={submit}
        accessibilityLabel="Address"
        style={input}
      />
    </Sheet>
  );
}
