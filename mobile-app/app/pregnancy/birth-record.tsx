import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import Toast from 'react-native-toast-message';
import { HelixaText } from '../../components/HelixaText';
import { Button } from '../../components/Button';
import { DateField, SelectField, TIME_OPTIONS, fromIso, toIso } from '../../components/maternal/DateField';
import { BackButton, RadioRow, addDays, errorMessage } from '../../components/pregnancy/parts';
import { Reveal } from '../../components/motion';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../hooks/useAuth';
import { useRecordBirth, useUndoBirth } from '../../hooks/useMaternal';
import { localToday, type BirthInput } from '../../api/maternal';
import { BRAND } from '../../lib/theme';

const AGO_OPTIONS = [
  ...Array.from({ length: 23 }, (_, i) => ({ value: i + 1, label: `${i + 1} ${i ? 'hours' : 'hour'} ago` })),
  ...Array.from({ length: 6 }, (_, i) => ({ value: (i + 1) * 24, label: `${i + 1} ${i ? 'days' : 'day'} ago` })),
  ...Array.from({ length: 12 }, (_, i) => ({ value: (i + 1) * 168, label: `${i + 1} ${i ? 'weeks' : 'week'} ago` })),
];

/** The recorded birth time (pregnancyStartDate once postpartum) as her local date and nearest 15-minute slot. */
function recordedBirth(iso?: string | null): { date: string; time: string } | null {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  const mins = Math.min(Math.round((d.getHours() * 60 + d.getMinutes()) / 15) * 15, 23 * 60 + 45);
  return { date: toIso(d), time: `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}` };
}

export default function BirthRecordScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  // From the postpartum screen's edit icon: correct the birth time, then go straight back (no welcome / undo).
  const editing = useLocalSearchParams<{ edit?: string }>().edit === '1' && user?.status === 'newMom';
  const initial = useMemo(() => (editing ? recordedBirth(user?.pregnancyStartDate) : null), [editing, user?.pregnancyStartDate]);
  const today = useMemo(() => localToday(), []);
  const record = useRecordBirth();
  const undo = useUndoBirth();
  const [mode, setMode] = useState<'exact' | 'ago'>('exact');
  const [date, setDate] = useState<string | null>(initial?.date ?? today);
  const [time, setTime] = useState<string | null>(initial?.time ?? null);
  const [hoursAgo, setHoursAgo] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const ready = mode === 'exact' ? !!date && !!time : hoursAgo != null;

  const save = () => {
    setError(null);
    let input: BirthInput;
    if (mode === 'exact') {
      if (!date || !time) { setError('Choose the date and time of birth'); return; }
      const d = fromIso(date);
      const [hh, mm] = time.split(':').map(Number);
      // Her phone's local time, sent as UTC.
      const born = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm);
      if (born.getTime() > Date.now() + 5 * 60_000) { setError("The birth time can't be in the future"); return; }
      // The UTC offset at the birth moment (not today's), so a DST change since then keeps the right birthday.
      input = { born_at: born.toISOString(), utc_offset_minutes: -born.getTimezoneOffset() };
    } else {
      if (hoursAgo == null) { setError('Choose how long ago your baby arrived'); return; }
      input = { hours_ago: hoursAgo, utc_offset_minutes: -new Date(Date.now() - hoursAgo * 3_600_000).getTimezoneOffset() };
    }
    record.mutate(input, {
      onSuccess: () => {
        if (!editing) { setSaved(true); return; }
        Toast.show({ type: 'success', text1: 'Birth details updated' });
        router.back();
      },
      onError: (e) => setError(errorMessage(e, "Could not record your baby's arrival. Please try again.")),
    });
  };

  const undoBirth = () =>
    undo.mutate(undefined, {
      onSuccess: () => {
        Toast.show({ type: 'success', text1: 'Birth record undone', text2: "You're back on your pregnancy journey." });
        // Back to the pregnancy screen she came from instead of stacking a second copy on top of it.
        router.dismissTo('/pregnancy-status');
      },
      onError: (e) => Toast.show({ type: 'error', text1: 'Could not undo', text2: errorMessage(e) }),
    });

  // The pregnancy screens behind this one no longer apply: start the postpartum screen from home.
  const beginPostpartum = () => {
    if (router.canDismiss()) router.dismissAll();
    router.push('/postpartum');
  };

  if (saved) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, padding: 20, justifyContent: 'center' }} edges={['top', 'bottom']}>
        <Reveal index={0} style={{ alignItems: 'center' }}>
          <Image source={require('../../assets/images/baby-feet.webp')} style={{ width: 220, height: 122, borderRadius: 20 }} contentFit="cover" accessible={false} />
          <HelixaText weight="bold" style={{ fontSize: 24, color: colors.text, textAlign: 'center', marginTop: 24 }}>Welcome, little one 💜</HelixaText>
          <HelixaText style={{ fontSize: 15, color: colors.textSecondary, textAlign: 'center', marginTop: 8, lineHeight: 22 }}>
            Your baby&apos;s arrival is recorded. LONI now supports your recovery and your newborn.
          </HelixaText>
        </Reveal>
        <Reveal index={1} style={{ marginTop: 32, gap: 12 }}>
          <Button title="Begin Your Postpartum Journey →" onPress={beginPostpartum} disabled={undo.isPending} />
          <TouchableOpacity onPress={undoBirth} disabled={undo.isPending} accessibilityRole="button" style={{ alignSelf: 'center', padding: 10 }}>
            <HelixaText style={{ color: colors.textSecondary, fontSize: 14 }}>
              Recorded by mistake? <HelixaText weight="bold" style={{ color: colors.danger, textDecorationLine: 'underline' }}>{undo.isPending ? 'Undoing…' : 'Undo'}</HelixaText>
            </HelixaText>
          </TouchableOpacity>
        </Reveal>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ marginTop: 8 }}><BackButton /></View>
        <Reveal index={0}>
          <HelixaText weight="bold" style={{ fontSize: 24, color: colors.text, marginTop: 4 }}>{editing ? 'Edit birth details' : <>Record your baby&apos;s arrival</>}</HelixaText>
          <HelixaText style={{ fontSize: 14, color: colors.textSecondary, marginTop: 6, lineHeight: 20 }}>
            Tell us when your baby arrived. We only need the actual date and time.
          </HelixaText>
        </Reveal>
        <Reveal index={1} style={{ marginTop: 16 }}>
          <View style={[styles.box, { borderColor: mode === 'exact' ? BRAND.pink : colors.border }]}>
            <RadioRow label="Enter date and time of birth" selected={mode === 'exact'} onPress={() => { setMode('exact'); setError(null); }} />
            {mode === 'exact' && (
              <View style={{ marginTop: 8 }}>
                <DateField label="Date of birth" value={date} onChange={(v) => { setDate(v); setError(null); }} min={addDays(today, -84)} max={today} />
                <SelectField label="Time of birth" value={time} options={TIME_OPTIONS} onChange={(v) => { setTime(v); setError(null); }}
                  placeholder="Select a time" />
              </View>
            )}
          </View>
          <View style={[styles.box, { borderColor: mode === 'ago' ? BRAND.pink : colors.border }]}>
            <RadioRow label="It happened some time ago" selected={mode === 'ago'} onPress={() => { setMode('ago'); setError(null); }} />
            {mode === 'ago' && (
              <View style={{ marginTop: 8 }}>
                <SelectField label="How long ago?" value={hoursAgo} options={AGO_OPTIONS} onChange={(v) => { setHoursAgo(v); setError(null); }} />
              </View>
            )}
          </View>
        </Reveal>
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingBottom: 12 }}>
        {!!error && <HelixaText style={{ color: colors.danger, fontSize: 13, textAlign: 'center', marginBottom: 12 }}>{error}</HelixaText>}
        <Button title="Save" onPress={save} disabled={!ready} isLoading={record.isPending} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 6, marginBottom: 12 },
});
