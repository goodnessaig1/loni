import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import Feather from '@expo/vector-icons/Feather';
import { HelixaText } from '../../components/HelixaText';
import { Reveal } from '../../components/motion';
import { CheckinRow, HeaderIcon, LevelBanner, ScreenHeader } from '../../components/postpartum/parts';
import { DayPicker } from '../../components/postpartum/DayPicker';
import { SECTIONS, STAGE_LABEL, stageOf } from '../../components/postpartum/content';
import { fromIso, toIso } from '../../components/maternal/DateField';
import { usePostpartum } from '../../hooks/useMaternal';
import { useAuth } from '../../hooks/useAuth';
import { localToday } from '../../api/maternal';
import { useTheme } from '../../context/ThemeContext';
import { BRAND, type Palette } from '../../lib/theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const RECOVERY_WEEKS = 6;

const addDays = (iso: string, n: number) => {
  const d = fromIso(iso);
  return toIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};
const daysBetween = (a: string, b: string) => Math.round((fromIso(b).getTime() - fromIso(a).getTime()) / 86_400_000);
const dayMonth = (iso: string) => {
  const d = fromIso(iso);
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]}`;
};
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const inHowLong = (days: number) =>
  days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : days < 7 ? `In ${days} days` : `In ${plural(Math.round(days / 7), 'week')}`;

export default function PostpartumStatusScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { data, isLoading, isError, error, refetch, isRefetching } = usePostpartum();
  const today = localToday();
  const [viewDate, setViewDate] = useState(today);
  const [picking, setPicking] = useState(false);

  // Only a mother with a recorded birth has a postpartum timeline.
  const notNewMom = (error as any)?.response?.status === 409;
  useEffect(() => {
    if (!notNewMom) return;
    router.replace(user?.status === 'pregnant' ? '/pregnancy-status' : '/');
  }, [notNewMom, router, user?.status]);

  if (isLoading || notNewMom) {
    return (
      <SafeAreaView style={styles.container}>
        <ScreenHeader title="Postpartum" />
        <ActivityIndicator color={BRAND.pink} style={{ marginTop: 80 }} />
      </SafeAreaView>
    );
  }
  if (isError || !data) {
    return (
      <SafeAreaView style={styles.container}>
        <ScreenHeader title="Postpartum" />
        <TouchableOpacity onPress={() => refetch()} style={{ paddingVertical: 80 }} accessibilityRole="button">
          <HelixaText style={{ textAlign: 'center', color: colors.textSecondary }}>Something went wrong. Tap to retry.</HelixaText>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  // The previewed day: everything on the timeline follows it; the check-in list is always today's.
  const offset = daysBetween(today, viewDate);
  const day = Math.max(data.day + offset, 0);
  const weeks = Math.floor(day / 7);
  const isToday = offset === 0;
  const d = fromIso(viewDate);
  const dateLabel = `${isToday ? 'Today' : WEEKDAYS[d.getDay()]}, ${dayMonth(viewDate)}`;
  const recoveryDone = day > data.recovery_total;
  const pct = Math.min(Math.round((day / data.recovery_total) * 100), 100);
  const completedWeeks = Math.min(weeks, RECOVERY_WEEKS);
  const nextIn = data.next_checkin_date ? daysBetween(today, data.next_checkin_date) : null;
  const minDate = data.birth_date.slice(0, 10);
  const go = (n: number) => setViewDate((v) => (daysBetween(minDate, addDays(v, n)) < 0 ? v : addDays(v, n)));
  const onCall = () => router.push('/nurse/connecting');

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Reveal index={0}>
        <ScreenHeader
          title="Postpartum"
          right={<>
            <HeaderIcon icon="edit-2" label="Edit birth details" onPress={() => router.push('/pregnancy/birth-record?edit=1')} />
            <HeaderIcon icon="calendar" label="Pick a day to preview" onPress={() => setPicking(true)} />
          </>}
        />
      </Reveal>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={BRAND.pink} />}>
        {data.level !== 'ok' && (
          <Reveal index={1}><LevelBanner level={data.level} onCall={onCall} /></Reveal>
        )}

        {/* Day switcher */}
        <Reveal index={1}>
          <View style={styles.dayRow}>
            <TouchableOpacity onPress={() => go(-1)} disabled={day === 0} hitSlop={10} accessibilityLabel="Previous day"
              style={[styles.arrow, { borderColor: colors.border, opacity: day === 0 ? 0.35 : 1 }]}>
              <Feather name="chevron-left" size={20} color={colors.text} />
            </TouchableOpacity>
            <View style={{ alignItems: 'center' }}>
              <HelixaText weight="bold" style={{ fontSize: 22, color: colors.text }}>Day {day} Postpartum</HelixaText>
              <HelixaText style={{ fontSize: 14, color: colors.textSecondary, marginTop: 4 }}>{dateLabel}</HelixaText>
            </View>
            <TouchableOpacity onPress={() => go(1)} hitSlop={10} accessibilityLabel="Next day" style={[styles.arrow, { borderColor: colors.border }]}>
              <Feather name="chevron-right" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>
          {!isToday && (
            <TouchableOpacity onPress={() => setViewDate(today)} style={{ alignSelf: 'center', marginTop: 6, padding: 4 }} accessibilityRole="button">
              <HelixaText weight="bold" style={{ color: BRAND.pink, fontSize: 13 }}>Back to today</HelixaText>
            </TouchableOpacity>
          )}
        </Reveal>

        {/* Next check-in */}
        {data.next_checkin_week != null && data.next_checkin_date && nextIn != null && (
          <Reveal index={2}>
            <View style={[styles.nextCard, { backgroundColor: colors.primarySoft }]}>
              <View style={{ flex: 1 }}>
                <HelixaText style={{ fontSize: 13, color: colors.textSecondary }}>Your Next Check-in</HelixaText>
                <HelixaText weight="bold" style={{ fontSize: 18, color: colors.text, marginTop: 4 }}>Week {data.next_checkin_week} Check-in</HelixaText>
                <HelixaText style={{ fontSize: 13, color: colors.textSecondary, marginTop: 6 }}>
                  📅 {inHowLong(nextIn)} · {dayMonth(data.next_checkin_date)}
                </HelixaText>
              </View>
              <View style={styles.nextIcon}><Feather name="clipboard" size={22} color="#FFF" /></View>
            </View>
          </Reveal>
        )}

        {/* Baby image with week bubbles */}
        <Reveal index={3}>
          <View style={styles.hero}>
            <Image source={require('../../assets/images/baby-feet.webp')} style={StyleSheet.absoluteFill} contentFit="cover"
              accessibilityLabel="Baby's feet under a blanket" />
            <View style={[styles.bubble, { left: 14, top: 14, backgroundColor: isDark ? 'rgba(21,23,27,0.9)' : 'rgba(255,255,255,0.92)' }]}>
              <HelixaText weight="bold" style={{ fontSize: 18, color: BRAND.pink }}>{completedWeeks}</HelixaText>
              <HelixaText style={{ fontSize: 11, color: colors.textSecondary }}>Completed Week{completedWeeks === 1 ? '' : 's'}</HelixaText>
            </View>
            <View style={[styles.bubble, { right: 14, bottom: 14, backgroundColor: isDark ? 'rgba(21,23,27,0.9)' : 'rgba(255,255,255,0.92)' }]}>
              <HelixaText weight="bold" style={{ fontSize: 18, color: BRAND.pink }}>{RECOVERY_WEEKS - completedWeeks}</HelixaText>
              <HelixaText style={{ fontSize: 11, color: colors.textSecondary }}>Remaining Week{RECOVERY_WEEKS - completedWeeks === 1 ? '' : 's'}</HelixaText>
            </View>
          </View>
        </Reveal>

        {/* Stats */}
        <Reveal index={4}>
          <View style={[styles.stats, { borderColor: colors.border, backgroundColor: colors.card }]}>
            <View style={styles.stat}>
              <HelixaText style={styles.statLabel}>TIME SINCE DELIVERY</HelixaText>
              <HelixaText weight="bold" style={styles.statValue}>{weeks >= 1 ? plural(weeks, 'Week') : plural(day, 'Day')}</HelixaText>
            </View>
            <View style={{ width: 1, backgroundColor: colors.divider }} />
            <View style={styles.stat}>
              <HelixaText style={styles.statLabel}>RECOVERY STAGE</HelixaText>
              <HelixaText weight="bold" style={styles.statValue}>{STAGE_LABEL[isToday ? data.recovery_stage : stageOf(weeks)]}</HelixaText>
            </View>
          </View>
        </Reveal>

        {/* Recovery progress */}
        <Reveal index={5}>
          <View style={{ marginTop: 24 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <HelixaText weight="bold" style={{ fontSize: 16, color: colors.text }}>Your Recovery Progress</HelixaText>
              <HelixaText style={{ fontSize: 13, color: colors.textSecondary }}>
                {recoveryDone ? 'Recovery period complete' : `Day ${day} of ${data.recovery_total}`}
              </HelixaText>
            </View>
            <View style={[styles.track, { backgroundColor: colors.primarySoft }]}
              accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }}>
              <View style={[styles.fill, { width: `${pct}%` }]} />
            </View>
          </View>
        </Reveal>

        {/* Today's check-in */}
        <Reveal index={6}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 28, marginBottom: 12 }}>
            <HelixaText weight="bold" style={{ fontSize: 16, color: colors.text }}>Today&apos;s Postpartum Check-in</HelixaText>
            <HelixaText style={{ fontSize: 13, color: colors.textSecondary }}>{data.completed}/{data.total}</HelixaText>
          </View>
          <View style={[styles.list, { borderColor: colors.divider, backgroundColor: colors.card }]}>
            {data.sections.map((s, i) => (
              <CheckinRow key={s.key} first={i === 0} title={SECTIONS[s.key]?.title ?? s.title} subtitle={SECTIONS[s.key]?.subtitle ?? s.subtitle}
                done={s.done} onPress={() => router.push(`/postpartum/checkin?section=${s.key}`)} />
            ))}
          </View>
        </Reveal>
      </ScrollView>

      <DayPicker visible={picking} value={viewDate} min={minDate} onClose={() => setPicking(false)}
        onPick={(iso) => { setViewDate(iso); setPicking(false); }} />
    </SafeAreaView>
  );
}

const makeStyles = (c: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: c.bg },
  scroll: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 48 },
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  nextCard: { flexDirection: 'row', alignItems: 'center', borderRadius: 20, padding: 18, marginTop: 20 },
  nextIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: BRAND.pink, alignItems: 'center', justifyContent: 'center' },
  hero: { height: 200, borderRadius: 24, overflow: 'hidden', marginTop: 20, backgroundColor: c.placeholder },
  bubble: { position: 'absolute', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center' },
  stats: { flexDirection: 'row', borderWidth: 1, borderRadius: 18, marginTop: 16, paddingVertical: 14 },
  stat: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  statLabel: { fontSize: 11, letterSpacing: 0.6, color: c.textSecondary },
  statValue: { fontSize: 16, color: c.text, marginTop: 6, textAlign: 'center' },
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 5, backgroundColor: BRAND.pink },
  list: { borderWidth: 1, borderRadius: 16 },
});
