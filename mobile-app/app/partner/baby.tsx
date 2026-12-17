import React, { useMemo } from 'react';
import { View, ScrollView, StyleSheet, Image, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { Reveal } from '../../components/motion';
import { PartnerHeader } from '../../components/partner/PartnerHeader';
import { useTheme } from '../../context/ThemeContext';
import { usePartnerDashboard } from '../../hooks/usePartner';
import { babySize, trimesterOf } from '../../lib/pregnancy';
import { fetalAt } from '../../components/pregnancy/parts';
import { BRAND, type Palette } from '../../lib/theme';

const FULL_TERM_WEEKS = 40;
const TRIMESTER_LABEL = { 1: '1st Trimester', 2: '2nd Trimester', 3: '3rd Trimester' } as const;
/** Same units as her own "Your Baby" screen (app/pregnancy-status.tsx). */
const lb = (g: number | null) => (g == null ? '—' : `${+(g / 453.592).toFixed(g < 4536 ? 1 : 0)} lb`);
const inches = (cm: number | null) => (cm == null ? '—' : `${+(cm / 2.54).toFixed(1)} in`);

/**
 * Figma partner "Pregnancy Status" ("The Baby"): her week, weeks done / to go, progress and the baby's size.
 * Read-only: the partner sees the week she shares (GET /users/partner-dashboard), nothing she can edit.
 */
export default function PartnerBabyScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { data, isLoading, error } = usePartnerDashboard();
  // Her week is part of the updates she chooses to share.
  const week = data?.inviter.status === 'pregnant' && data.sharing.updates ? data.inviter.week : null;
  const name = data?.inviter.name?.split(' ')[0] ?? 'Her';
  const today = new Date().toLocaleDateString(undefined, { day: '2-digit', month: 'short' });

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Reveal index={0}>
        <PartnerHeader title="The Baby" />
      </Reveal>
      {isLoading ? (
        <ActivityIndicator color={BRAND.pink} style={styles.loading} />
      ) : week == null ? (
        <View style={styles.empty}>
          <Feather name="lock" size={18} color={colors.textSecondary} />
          <HelixaText style={styles.emptyText}>
            {!data && error
              ? (error as any)?.response?.status === 404
                ? "You're not connected to anyone right now."
                : "Couldn't load her pregnancy. Check your connection and try again."
              : data && !data.sharing.updates
                ? `${name} isn't sharing pregnancy updates with you right now.`
                : 'This shows while she is pregnant and has set up her pregnancy in LONI.'}
          </HelixaText>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {(() => {
            const w = Math.min(Math.max(week, 0), FULL_TERM_WEEKS);
            const remaining = FULL_TERM_WEEKS - w;
            const pct = Math.round((w / FULL_TERM_WEEKS) * 100);
            // Typical length and weight for the week (the same table her own screen uses before the server's).
            const fetal = fetalAt(w);
            return (
              <>
                <Reveal index={1} style={styles.center}>
                  <CalText style={styles.date}>Today, {today}</CalText>
                  <HelixaText style={styles.trimester}>{TRIMESTER_LABEL[trimesterOf(Math.max(w, 1))]}</HelixaText>
                </Reveal>

                <Reveal index={2}>
                  <View style={styles.hero}>
                    <Image source={require('../../assets/images/partner-fetus.webp')} style={styles.fetus} resizeMode="contain" />
                    <View style={[styles.sticky, styles.stickyLeft]}>
                      <CalText style={styles.stickyNumber}>{String(w).padStart(2, '0')}</CalText>
                      <HelixaText style={styles.stickyLabel} weight="bold">Completed Week</HelixaText>
                    </View>
                    <View style={[styles.sticky, styles.stickyRight]}>
                      <CalText style={styles.stickyNumber}>{String(remaining).padStart(2, '0')}</CalText>
                      <HelixaText style={styles.stickyLabel} weight="bold">Remaining Week</HelixaText>
                    </View>
                  </View>
                </Reveal>

                <Reveal index={3}>
                  <View style={styles.progressHeader}>
                    <HelixaText style={styles.progressTitle} weight="bold">Her Pregnancy Progress</HelixaText>
                    <HelixaText style={styles.progressValue}>Week {w} of {FULL_TERM_WEEKS}</HelixaText>
                  </View>
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${pct}%` }]} />
                  </View>
                </Reveal>

                <Reveal index={4}>
                  <View style={styles.stats}>
                    <View style={styles.stat}>
                      <HelixaText style={styles.statLabel} weight="bold">FETAL AGE</HelixaText>
                      <CalText style={styles.statValue}>{w} Weeks</CalText>
                    </View>
                    <View style={styles.statDivider} />
                    <View style={styles.stat}>
                      <HelixaText style={styles.statLabel} weight="bold">SIZE OF</HelixaText>
                      <CalText style={styles.statValue} numberOfLines={2}>{babySize(w).replace(/^an? /, '')}</CalText>
                    </View>
                    <View style={styles.statDivider} />
                    <View style={styles.stat}>
                      <HelixaText style={styles.statLabel} weight="bold">PROGRESS</HelixaText>
                      <CalText style={styles.statValue}>{pct}%</CalText>
                    </View>
                  </View>
                  {fetal.weight_g != null && (
                    <View style={[styles.stats, styles.statsSecond]}>
                      <View style={styles.stat}>
                        <HelixaText style={styles.statLabel} weight="bold">WEIGHT</HelixaText>
                        <CalText style={styles.statValue}>{lb(fetal.weight_g)}</CalText>
                      </View>
                      <View style={styles.statDivider} />
                      <View style={styles.stat}>
                        <HelixaText style={styles.statLabel} weight="bold">LENGTH</HelixaText>
                        <CalText style={styles.statValue}>{inches(fetal.length_cm)}</CalText>
                      </View>
                    </View>
                  )}
                  <HelixaText style={styles.footnote}>Typical for week {w}; every baby grows at their own pace.</HelixaText>
                </Reveal>
              </>
            );
          })()}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },
    loading: { marginTop: 40 },
    scroll: { paddingHorizontal: 21, paddingBottom: 60 },
    center: { alignItems: 'center', marginTop: 8 },
    date: { fontSize: 22, color: c.text },
    trimester: { fontSize: 14, color: c.textSecondary, marginTop: 4 },
    hero: { height: 300, alignItems: 'center', justifyContent: 'center', marginVertical: 16 },
    fetus: { width: 240, height: 240 },
    sticky: {
      position: 'absolute', width: 104, paddingVertical: 12, paddingHorizontal: 10, borderRadius: 12,
      shadowColor: c.shadow, shadowOpacity: 0.12, shadowOffset: { width: 0, height: 4 }, shadowRadius: 8, elevation: 4,
    },
    stickyLeft: { left: 0, top: 24, backgroundColor: '#FDE791', transform: [{ rotate: '-6deg' }] },
    stickyRight: { right: 0, bottom: 24, backgroundColor: '#FBD9F1', transform: [{ rotate: '5deg' }] },
    stickyNumber: { fontSize: 28, color: '#000000' },
    stickyLabel: { fontSize: 12, color: '#000000', marginTop: 2 },
    progressHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
    progressTitle: { fontSize: 15, color: c.text },
    progressValue: { fontSize: 14, color: c.textSecondary },
    track: { height: 12, borderRadius: 6, backgroundColor: c.surface, overflow: 'hidden', marginBottom: 24 },
    fill: { height: 12, borderRadius: 6, backgroundColor: BRAND.pink },
    stats: { flexDirection: 'row', backgroundColor: c.surface, borderRadius: 18, paddingVertical: 18, paddingHorizontal: 8 },
    statsSecond: { marginTop: 10 },
    footnote: { fontSize: 12, color: c.textSecondary, textAlign: 'center', marginTop: 12 },
    stat: { flex: 1, alignItems: 'center', gap: 6, paddingHorizontal: 4 },
    statDivider: { width: StyleSheet.hairlineWidth, backgroundColor: c.border },
    statLabel: { fontSize: 11, color: c.textSecondary, letterSpacing: 0.5 },
    statValue: { fontSize: 16, color: c.text, textAlign: 'center' },
    empty: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: c.surface, borderRadius: 14, padding: 16, marginHorizontal: 21, marginTop: 16 },
    emptyText: { flex: 1, fontSize: 14, color: c.textSecondary },
  });
