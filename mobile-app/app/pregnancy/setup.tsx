import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import Feather from '@expo/vector-icons/Feather';
import { router, useLocalSearchParams } from 'expo-router';
import Toast from 'react-native-toast-message';
import { HelixaText } from '../../components/HelixaText';
import { Button } from '../../components/Button';
import { Sheet } from '../../components/maternal/Sheet';
import { DateField, SelectField } from '../../components/maternal/DateField';
import { BackButton, RadioRow, addDays, daysBetween, errorMessage } from '../../components/pregnancy/parts';
import { PressableScale, Reveal } from '../../components/motion';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../hooks/useAuth';
import { useSetupPregnancy } from '../../hooks/useMaternal';
import { localToday, type PregnancySetupInput } from '../../api/maternal';
import { BRAND } from '../../lib/theme';

type SheetKind = 'single' | 'range' | 'none';
type EditParam = 'single' | 'range' | 'lmp' | 'weeks';

const GESTATION_DAYS = 280;
const WEEK_OPTIONS = Array.from({ length: 42 }, (_, i) => ({ value: i + 1, label: `${i + 1} ${i ? 'weeks' : 'week'}` }));

/** Same rules as backend maternal/service.py resolve_edd, so she sees the problem before sending. */
function validate(input: PregnancySetupInput, today: string): string | null {
  let edd: string;
  switch (input.method) {
    case 'single':
      if (!input.edd) return 'Choose your due date';
      edd = input.edd;
      break;
    case 'range':
      if (!input.edd || !input.edd_latest) return 'Choose both the earliest and the latest due date';
      if (input.edd_latest < input.edd) return "The latest due date can't be before the earliest one";
      if (daysBetween(input.edd, input.edd_latest) > 28) return 'A due date range can be at most 4 weeks wide';
      edd = input.edd;
      break;
    case 'weeks':
      if (input.weeks == null || input.weeks < 1 || input.weeks > 42) return 'Choose how many weeks pregnant you are (1-42)';
      edd = addDays(today, GESTATION_DAYS - input.weeks * 7);
      break;
    case 'lmp':
      if (!input.lmp) return 'Choose the first day of your last period';
      if (input.lmp > today) return "The first day of your last period can't be in the future";
      if (daysBetween(input.lmp, today) > 300) return 'That date is more than 42 weeks ago. Please check it';
      edd = addDays(input.lmp, GESTATION_DAYS);
      break;
  }
  if (edd < addDays(today, -14)) return 'That due date has already passed. If your baby has arrived, record the birth instead';
  if (edd > addDays(today, GESTATION_DAYS + 7)) return 'That due date is more than 40 weeks away. Please check it';
  return null;
}

export default function PregnancySetupScreen() {
  const { colors, isDark } = useTheme();
  const { user } = useAuth();
  const { edit } = useLocalSearchParams<{ edit?: EditParam }>();
  const setup = useSetupPregnancy();
  const today = useMemo(() => localToday(), []);

  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [edd, setEdd] = useState<string | null>(null);
  const [earliest, setEarliest] = useState<string | null>(null);
  const [latest, setLatest] = useState<string | null>(null);
  const [noDateMode, setNoDateMode] = useState<'weeks' | 'lmp'>('weeks');
  const [weeks, setWeeks] = useState<number | null>(null);
  const [lmp, setLmp] = useState<string | null>(null);

  // Opened from the edit icon on "Your Baby": go straight into the matching sheet, prefilled.
  useEffect(() => {
    if (!edit) return;
    const current = user?.edd ?? null;
    if (edit === 'range') {
      setEarliest(current);
      setLatest(user?.edd_latest ?? current);
      setSheet('range');
    } else if (edit === 'lmp' || edit === 'weeks') {
      setNoDateMode(edit);
      if (current) {
        setLmp(addDays(current, -GESTATION_DAYS));
        const w = Math.round((GESTATION_DAYS - daysBetween(today, current)) / 7);
        if (w >= 1 && w <= 42) setWeeks(w);
      }
      setSheet('none');
    } else {
      setEdd(current);
      setSheet('single');
    }
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const open = (k: SheetKind) => { setError(null); setSheet(k); };
  const close = () => {
    if (setup.isPending) return;
    setSheet(null);
    setError(null);
    if (edit) router.back();
  };

  const submit = (input: PregnancySetupInput) => {
    const problem = validate(input, today);
    if (problem) { setError(problem); return; }
    setError(null);
    setup.mutate(input, {
      onSuccess: () => {
        setSheet(null);
        Toast.show({ type: 'success', text1: edit ? 'Due date updated' : 'Your pregnancy is set up' });
        // Opened from "Your Baby" (edit, or the set-up card there): return to it rather than stacking a second copy.
        router.dismissTo('/pregnancy-status');
      },
      onError: (e) => setError(errorMessage(e, 'Could not save your due date. Please try again.')),
    });
  };

  const footer = (onPress: () => void) => (
    <View>
      {!!error && <HelixaText style={{ color: colors.danger, fontSize: 13, marginBottom: 12, textAlign: 'center' }}>{error}</HelixaText>}
      <Button title="Continue" onPress={onPress} isLoading={setup.isPending} />
    </View>
  );

  const ROWS: { kind: SheetKind; label: string; icon: keyof typeof Feather.glyphMap }[] = [
    { kind: 'single', label: 'Yes, a single date', icon: 'calendar' },
    { kind: 'range', label: 'Yes, a date range', icon: 'columns' },
    { kind: 'none', label: "No, or I'm not sure", icon: 'help-circle' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <LinearGradient colors={isDark ? ['#3A1A2E', colors.bg] : ['#FDE1EE', '#FFF4F8']} style={StyleSheet.absoluteFill} />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={{ paddingHorizontal: 20, paddingTop: 8 }}>
          <BackButton />
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Image source={require('../../assets/images/pregnancy-support.webp')} style={{ width: '80%', height: '90%' }} contentFit="contain"
            accessibilityIgnoresInvertColors accessible={false} />
        </View>
      </SafeAreaView>

      <Reveal index={0}>
        <SafeAreaView edges={['bottom']} style={[styles.card, { backgroundColor: colors.bg }]}>
          <HelixaText weight="bold" style={{ fontSize: 22, color: colors.text }}>Set up your pregnancy</HelixaText>
          <HelixaText style={{ fontSize: 15, color: colors.textSecondary, marginTop: 6, marginBottom: 18 }}>Did your doctor give you a due date?</HelixaText>
          {ROWS.map((r) => (
            <PressableScale key={r.kind} onPress={() => open(r.kind)} accessibilityRole="button" accessibilityLabel={r.label}
              style={[styles.row, { backgroundColor: colors.surface }]}>
              <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
                <Feather name={r.icon} size={18} color={BRAND.pink} />
              </View>
              <HelixaText style={{ flex: 1, fontSize: 15, color: colors.text }}>{r.label}</HelixaText>
              <Feather name="chevron-right" size={20} color={colors.textSecondary} />
            </PressableScale>
          ))}
        </SafeAreaView>
      </Reveal>

      <Sheet visible={sheet === 'single'} onClose={close} dismissable={!setup.isPending}
        title="Enter your due date" subtitle="A single due date is week 40. LONI will work back to show your weeks and days."
        footer={footer(() => submit({ method: 'single', edd: edd ?? undefined }))}>
        <DateField label="Due date" value={edd} onChange={(v) => { setEdd(v); setError(null); }}
          min={addDays(today, -14)} max={addDays(today, GESTATION_DAYS + 7)} />
      </Sheet>

      <Sheet visible={sheet === 'range'} onClose={close} dismissable={!setup.isPending}
        title={edit === 'range' ? 'Edit your due date range' : 'Enter your due date range'}
        subtitle={edit === 'range'
          ? 'LONI counts from the earliest date so reminders and warnings come early.'
          : 'LONI counts from the earliest date so reminders and warnings come early. A nurse may narrow the range later'}
        footer={footer(() => submit({ method: 'range', edd: earliest ?? undefined, edd_latest: latest ?? undefined }))}>
        <DateField label="Earliest due date" value={earliest}
          onChange={(v) => { setEarliest(v); setError(null); if (latest && (latest < v || daysBetween(v, latest) > 28)) setLatest(null); }}
          min={addDays(today, -14)} max={addDays(today, GESTATION_DAYS + 7)} />
        <DateField label="Latest due date" value={latest} onChange={(v) => { setLatest(v); setError(null); }}
          min={earliest ?? addDays(today, -14)} max={earliest ? addDays(earliest, 28) : addDays(today, GESTATION_DAYS + 35)}
          placeholder={earliest ? 'Select a date' : 'Choose the earliest date first'} />
      </Sheet>

      <Sheet visible={sheet === 'none'} onClose={close} dismissable={!setup.isPending}
        title="No due date yet?" subtitle="We can still track your pregnancy."
        footer={footer(() => submit(noDateMode === 'weeks'
          ? { method: 'weeks', weeks: weeks ?? undefined }
          : { method: 'lmp', lmp: lmp ?? undefined }))}>
        <View>
          <RadioRow label="Enter how many weeks pregnant I am" selected={noDateMode === 'weeks'} onPress={() => { setNoDateMode('weeks'); setError(null); }} />
          {noDateMode === 'weeks' && (
            <SelectField label="Weeks pregnant" value={weeks} options={WEEK_OPTIONS} onChange={(v) => { setWeeks(v); setError(null); }}
              placeholder="Select weeks" />
          )}
          <RadioRow label="Use the first day of my last period" selected={noDateMode === 'lmp'} onPress={() => { setNoDateMode('lmp'); setError(null); }} />
          {noDateMode === 'lmp' && (
            <DateField label="First day of last period" value={lmp} onChange={(v) => { setLmp(v); setError(null); }}
              min={addDays(today, -300)} max={today} />
          )}
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 24, paddingBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, padding: 14, marginBottom: 10 },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
