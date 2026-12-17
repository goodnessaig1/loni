import React, { useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, router } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Feather from '@expo/vector-icons/Feather';
import { HelixaText } from '../components/HelixaText';
import { ActionModal } from '../components/ActionModal';
import { Sheet } from '../components/maternal/Sheet';
import { DateField, fromIso } from '../components/maternal/DateField';
import { PressableScale, Reveal } from '../components/motion';
import { BackButton, PillButton, PlusTag, addDays, daysBetween, fetalAt, openAiChat } from '../components/pregnancy/parts';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../hooks/useAuth';
import { usePregnancy } from '../hooks/useMaternal';
import { useSubscription } from '../hooks/useSubscription';
import { experienceOf } from '../lib/experience';
import { trimesterOf } from '../lib/pregnancy';
import { BRAND } from '../lib/theme';
import { localToday } from '../api/maternal';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TRIMESTER = { 1: '1st Trimester', 2: '2nd Trimester', 3: '3rd Trimester' } as const;
const MAX_DAYS = 44 * 7; // the server's cap on a pregnancy day count
const pad = (n: number) => String(Math.max(n, 0)).padStart(2, '0');

function dayLabel(iso: string, offset: number) {
  const d = fromIso(iso);
  const name = offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : offset === -1 ? 'Yesterday' : WEEKDAYS[d.getDay()];
  return `${name}, ${pad(d.getDate())} ${MONTHS[d.getMonth()]}`;
}
const lb = (g: number | null) => (g == null ? '—' : `${+(g / 453.592).toFixed(g < 4536 ? 1 : 0)} lb`);
const inches = (cm: number | null) => (cm == null ? '—' : `${+(cm / 2.54).toFixed(1)} in`);

export default function YourBabyScreen() {
  const { colors, isDark } = useTheme();
  const { user } = useAuth();
  const experience = experienceOf(user);
  const isMother = experience === 'pregnant' || experience === 'pregnant-setup';
  const { data, isLoading, isError, refetch, isRefetching } = usePregnancy(isMother);
  const { hasAccess } = useSubscription();
  const today = useMemo(() => localToday(), []);
  const [offset, setOffset] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmBirth, setConfirmBirth] = useState(false);

  if (experience === 'postpartum') return <Redirect href="/postpartum" />;
  if (!isMother) return <Redirect href="/(tabs)" />;

  const base = data && data.week != null ? data.week * 7 + (data.day ?? 0) : null;
  // Viewing another day: shift the server's "today" locally, never outside the pregnancy.
  const minOffset = base != null ? -base : 0;
  const maxOffset = base != null ? Math.max(MAX_DAYS, base) - base : 0;
  const total = base != null ? base + offset : 0;
  const week = Math.floor(total / 7);
  const viewDate = addDays(today, offset);
  const fetal = offset === 0 && data?.fetal ? data.fetal : fetalAt(week);
  const remaining = Math.max(40 - week, 0);
  const pct = Math.min(total / 280, 1);
  const step = (n: number) => setOffset((o) => Math.min(Math.max(o + n, minOffset), maxOffset));

  const editMethod = data?.method === 'range' ? 'range' : data?.method === 'lmp' ? 'lmp' : data?.method === 'weeks' ? 'weeks' : 'single';
  const gated = (path: '/pregnancy/readiness' | '/pregnancy/warning-signs') => router.push(hasAccess ? path : '/subscribe');

  const iconBtn = (icon: keyof typeof Feather.glyphMap, label: string, onPress: () => void) => (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={[styles.iconBtn, { borderColor: colors.border, backgroundColor: colors.bg }]}>
      <Feather name={icon} size={18} color={colors.text} />
    </TouchableOpacity>
  );

  const header = (
    <View style={styles.header}>
      <BackButton />
      <HelixaText weight="bold" style={{ fontSize: 18, color: colors.text }}>Your Baby</HelixaText>
      <View style={{ flexDirection: 'row', gap: 8, minWidth: 44, justifyContent: 'flex-end' }}>
        {data?.setup_complete && (
          <>
            {iconBtn('edit-2', 'Edit due date', () => router.push({ pathname: '/pregnancy/setup', params: { edit: editMethod } }))}
            {iconBtn('calendar', 'Preview another day', () => setPickerOpen(true))}
          </>
        )}
      </View>
    </View>
  );

  if (isLoading || (isError && !data)) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        {header}
        {isLoading ? <ActivityIndicator color={BRAND.pink} style={{ marginTop: 80 }} /> : (
          <TouchableOpacity onPress={() => refetch()} style={{ paddingVertical: 80 }} accessibilityRole="button">
            <HelixaText style={{ textAlign: 'center', color: colors.textSecondary }}>Something went wrong. Tap to retry.</HelixaText>
          </TouchableOpacity>
        )}
      </SafeAreaView>
    );
  }

  if (!data?.setup_complete || base == null) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        {header}
        <Reveal index={1} style={{ padding: 20 }}>
          <View style={[styles.setupCard, { backgroundColor: colors.primarySoft }]}>
            <HelixaText style={{ fontSize: 13, color: BRAND.pink }}>📅 Let&apos;s set up your pregnancy</HelixaText>
            <HelixaText weight="bold" style={{ fontSize: 20, color: colors.text, marginTop: 10 }}>Start your pregnancy journey</HelixaText>
            <HelixaText style={{ fontSize: 14, color: colors.textSecondary, marginTop: 6, lineHeight: 20 }}>
              Share a few pregnancy details so we can personalize your care.
            </HelixaText>
            <View style={{ marginTop: 18 }}>
              <PillButton label="Set Up My Pregnancy →" onPress={() => router.push('/pregnancy/setup')} bg={BRAND.pink} fg="#FFFFFF" />
            </View>
          </View>
        </Reveal>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      {header}
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={BRAND.pink} />}>
        <Reveal index={0}>
          <View style={styles.dayRow}>
            <TouchableOpacity onPress={() => step(-1)} disabled={offset <= minOffset} accessibilityLabel="Previous day" hitSlop={10}
              style={[styles.arrow, { backgroundColor: colors.surface, opacity: offset <= minOffset ? 0.4 : 1 }]}>
              <Feather name="chevron-left" size={20} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setOffset(0)} disabled={offset === 0} accessibilityLabel={offset ? 'Back to today' : undefined}
              style={{ alignItems: 'center' }}>
              <HelixaText weight="bold" style={{ fontSize: 18, color: colors.text }}>{dayLabel(viewDate, offset)}</HelixaText>
              <HelixaText style={{ fontSize: 13, color: colors.textSecondary, marginTop: 2 }}>{TRIMESTER[trimesterOf(Math.max(week, 1))]}</HelixaText>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => step(1)} disabled={offset >= maxOffset} accessibilityLabel="Next day" hitSlop={10}
              style={[styles.arrow, { backgroundColor: colors.surface, opacity: offset >= maxOffset ? 0.4 : 1 }]}>
              <Feather name="chevron-right" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>
        </Reveal>

        <Reveal index={1}>
          <View style={styles.hero}>
            <LinearGradient colors={isDark ? ['#2B1424', '#15171B'] : ['#FDE1EE', '#FFF6FA']} style={[StyleSheet.absoluteFill, { borderRadius: 140 }]} />
            <Image source={require('../assets/images/pregnancy-support.webp')} style={{ width: 200, height: 230 }} contentFit="contain" accessible={false} />
            <View style={[styles.bubble, { left: 0, top: 30, backgroundColor: isDark ? '#3A2A10' : '#FFF4D6' }]}>
              <HelixaText weight="bold" style={{ fontSize: 18, color: isDark ? '#FFFFFF' : '#1B1B1F' }}>{pad(week)}</HelixaText>
              <HelixaText style={{ fontSize: 11, color: isDark ? '#E5E7EB' : '#4B4B52' }}>Completed Week</HelixaText>
            </View>
            <View style={[styles.bubble, { right: 0, bottom: 30, backgroundColor: isDark ? '#14233A' : '#E3EEFF' }]}>
              <HelixaText weight="bold" style={{ fontSize: 18, color: isDark ? '#FFFFFF' : '#1B1B1F' }}>{pad(remaining)}</HelixaText>
              <HelixaText style={{ fontSize: 11, color: isDark ? '#E5E7EB' : '#4B4B52' }}>Remaining Week</HelixaText>
            </View>
          </View>
        </Reveal>

        <Reveal index={2}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
            <HelixaText weight="bold" style={{ fontSize: 14, color: colors.text }}>Your Pregnancy Progress</HelixaText>
            <HelixaText style={{ fontSize: 14, color: colors.textSecondary }}>Week {week} of 40</HelixaText>
          </View>
          <View style={[styles.track, { backgroundColor: colors.primarySoft }]}
            accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}>
            <View style={{ width: `${pct * 100}%`, height: '100%', borderRadius: 6, backgroundColor: BRAND.pink }} />
          </View>

          <View style={[styles.stats, { backgroundColor: colors.surface }]}>
            {[
              ['FETAL AGE', `${week} ${week === 1 ? 'Week' : 'Weeks'}`],
              ['WEIGHT', lb(fetal.weight_g)],
              ['LENGTH', inches(fetal.length_cm)],
            ].map(([k, v], i) => (
              <View key={k} style={[styles.stat, i > 0 && { borderLeftWidth: 1, borderLeftColor: colors.divider }]}>
                <HelixaText style={{ fontSize: 11, color: colors.textSecondary, letterSpacing: 0.5 }}>{k}</HelixaText>
                <HelixaText weight="bold" style={{ fontSize: 16, color: colors.text, marginTop: 4 }}>{v}</HelixaText>
              </View>
            ))}
          </View>
        </Reveal>

        <Reveal index={3}>
          <HelixaText weight="bold" style={{ fontSize: 16, color: colors.text, marginTop: 24, marginBottom: 12 }}>Quick Actions</HelixaText>
          {([
            ['/pregnancy/readiness', 'check-square', 'Readiness checklist', "Get ready for your baby's arrival"],
            ['/pregnancy/warning-signs', 'alert-triangle', 'Know your warning signs', 'Signs to watch for and what to do'],
          ] as const).map(([path, icon, title, sub]) => (
            <PressableScale key={path} onPress={() => gated(path)} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}. LONI PLUS`}
              style={[styles.action, { backgroundColor: colors.card, borderColor: colors.divider }]}>
              <View style={[styles.actionIcon, { backgroundColor: colors.primarySoft }]}>
                <Feather name={icon} size={18} color={BRAND.pink} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <HelixaText weight="bold" style={{ fontSize: 14, color: colors.text }}>{title}</HelixaText>
                  <PlusTag />
                </View>
                <HelixaText style={{ fontSize: 12, color: colors.textSecondary, marginTop: 3 }}>{sub}</HelixaText>
              </View>
              <Feather name="chevron-right" size={20} color={colors.textSecondary} />
            </PressableScale>
          ))}
        </Reveal>

        <Reveal index={4}>
          <View style={[styles.chatCard, { backgroundColor: isDark ? colors.elevated : '#000000' }]}>
            <HelixaText weight="bold" style={{ fontSize: 17, color: '#FFFFFF', lineHeight: 24 }}>
              Any other thing you&apos;ll like to share with LONI?
            </HelixaText>
            <TouchableOpacity onPress={openAiChat} accessibilityRole="button" accessibilityLabel="Start a conversation with LONI"
              style={styles.chatBtn}>
              <HelixaText weight="bold" style={{ fontSize: 14, color: '#000000' }}>✦ Start a conversation</HelixaText>
            </TouchableOpacity>
          </View>

          <View style={{ gap: 12, marginTop: 24 }}>
            <PillButton label="😊 I've given birth" onPress={() => setConfirmBirth(true)} bg={BRAND.supportGreen} fg="#FFFFFF"
              accessibilityLabel="I've given birth" />
            <PillButton label="Something else has happened" onPress={() => router.push('/pregnancy/something-happened')}
              bg="transparent" fg={colors.text} border={colors.border} />
          </View>
        </Reveal>
      </ScrollView>

      <Sheet visible={pickerOpen} onClose={() => setPickerOpen(false)} title="Preview another day"
        subtitle="See where you and your baby are on any day of your pregnancy.">
        <DateField label="Day" value={viewDate} min={addDays(today, minOffset)} max={addDays(today, maxOffset)}
          onChange={(iso) => { setOffset(daysBetween(today, iso)); setPickerOpen(false); }} />
        {offset !== 0 && (
          <TouchableOpacity onPress={() => { setOffset(0); setPickerOpen(false); }} style={{ alignSelf: 'center', padding: 8, marginBottom: 8 }}>
            <HelixaText weight="bold" style={{ color: BRAND.pink }}>Back to today</HelixaText>
          </TouchableOpacity>
        )}
      </Sheet>

      <ActionModal
        visible={confirmBirth}
        onClose={() => setConfirmBirth(false)}
        title="I've given birth"
        description="This switches your app to postpartum. Are you sure you want to continue?"
        icon={<Image source={require('../assets/images/baby-feet.webp')} style={{ width: 120, height: 80, borderRadius: 16 }} contentFit="cover" />}
        primaryButtonText="Confirm"
        onPrimaryPress={() => { setConfirmBirth(false); router.push('/pregnancy/congratulations'); }}
        secondaryButtonText="Cancel"
        onSecondaryPress={() => setConfirmBirth(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  setupCard: { borderRadius: 24, padding: 20 },
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  arrow: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  hero: { height: 280, alignItems: 'center', justifyContent: 'center', marginVertical: 16 },
  bubble: { position: 'absolute', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, alignItems: 'center',
    shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  track: { height: 12, borderRadius: 6, marginTop: 10, overflow: 'hidden' },
  stats: { flexDirection: 'row', borderRadius: 18, paddingVertical: 16, marginTop: 18 },
  stat: { flex: 1, alignItems: 'center' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, borderWidth: 1, padding: 14, marginBottom: 10 },
  actionIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  chatCard: { borderRadius: 22, padding: 20, marginTop: 14 },
  chatBtn: { alignSelf: 'flex-start', backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 18, height: 42, justifyContent: 'center', marginTop: 16 },
});
