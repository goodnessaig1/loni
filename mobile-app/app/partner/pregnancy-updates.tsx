import React, { useMemo } from 'react';
import { View, ScrollView, StyleSheet, Image, ActivityIndicator, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { LinearGradient } from 'expo-linear-gradient';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { Reveal, RevealList } from '../../components/motion';
import { PartnerHeader } from '../../components/partner/PartnerHeader';
import { useTheme } from '../../context/ThemeContext';
import { usePartnerUpdates } from '../../hooks/usePartner';
import { BRAND, type Palette } from '../../lib/theme';
import type { PartnerMilestone } from '../../api/partner';

type Styles = ReturnType<typeof makeStyles>;

function Step({ m, last, styles }: { m: PartnerMilestone; last: boolean; styles: Styles }) {
  const done = m.state !== 'upcoming';
  return (
    <View style={styles.step}>
      <View style={styles.rail}>
        <View style={[styles.dot, done ? styles.dotDone : styles.dotTodo, m.state === 'current' && styles.dotCurrent]}>
          {done && <Feather name="check" size={12} color="#FFF" />}
        </View>
        {!last && <View style={[styles.line, done && styles.lineDone]} />}
      </View>
      <View style={[styles.stepBody, !done && styles.stepTodo]}>
        <HelixaText style={styles.week} weight="bold">Week {m.week}{m.state === 'current' ? ' · Now' : ''}</HelixaText>
        <HelixaText style={styles.stepTitle} weight="black">{m.title}</HelixaText>
        {m.state === 'current' && (
          <>
            <HelixaText style={styles.stepText}>{m.body}</HelixaText>
            {m.expect.map((e) => (
              <View key={e} style={styles.expectRow}>
                <View style={styles.bullet} />
                <HelixaText style={styles.stepText}>{e}</HelixaText>
              </View>
            ))}
          </>
        )}
      </View>
    </View>
  );
}

/** Her journey week by week (pregnancy, or recovery after birth): what has happened, now, and what's next. */
export default function PregnancyUpdatesScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { data, isLoading, error, refetch } = usePartnerUpdates();
  const name = data?.inviter_name?.split(' ')[0] ?? 'Her';
  const isRecovery = data?.status === 'newMom';
  const current = data?.milestones.find((m) => m.state === 'current');

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Reveal index={0}>
        <PartnerHeader title={isRecovery ? 'Recovery Updates' : 'Pregnancy Updates'} />
      </Reveal>
      {isLoading ? (
        <ActivityIndicator color={BRAND.pink} style={styles.loading} />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Reveal index={1}>
            <HelixaText style={styles.intro}>Follow {name}’s journey and see what she may be going through each week.</HelixaText>
          </Reveal>

          <Reveal index={2}>
            <View style={styles.hero}>
              <Image source={require('../../assets/images/partner-pregnant.webp')} style={StyleSheet.absoluteFill} resizeMode="cover" />
              <LinearGradient colors={['rgba(0,0,0,0.05)', 'rgba(0,0,0,0.6)']} style={StyleSheet.absoluteFill} />
              <View style={styles.heroPill}>
                <HelixaText style={styles.heroPillText} weight="bold">
                  {data?.week != null ? `Week ${data.week}${data.trimester ? ` · ${data.trimester}` : ''}` : 'Her journey'}
                </HelixaText>
              </View>
              <CalText style={styles.heroTitle}>{current?.title ?? (isRecovery ? 'Her recovery journey' : 'Her pregnancy journey')}</CalText>
            </View>
          </Reveal>

          {!data && error ? (
            <Reveal index={3}>
              <Pressable style={styles.empty} onPress={() => refetch()} accessibilityRole="button">
                <Feather name="wifi-off" size={18} color={colors.textSecondary} />
                <HelixaText style={styles.emptyText}>
                  {(error as any)?.response?.status === 404
                    ? "You're not connected to anyone right now."
                    : "Couldn't load her updates. Tap to try again."}
                </HelixaText>
              </Pressable>
            </Reveal>
          ) : !data?.shared ? (
            <Reveal index={3}>
              <View style={styles.empty}>
                <Feather name="lock" size={18} color={colors.textSecondary} />
                <HelixaText style={styles.emptyText}>{name} isn’t sharing updates with you right now.</HelixaText>
              </View>
            </Reveal>
          ) : !data.milestones.length ? (
            <Reveal index={3}>
              <View style={styles.empty}>
                <HelixaText style={styles.emptyText}>Updates appear here while she is pregnant or recovering after birth.</HelixaText>
              </View>
            </Reveal>
          ) : (
            <View style={styles.steps}>
              {data.milestones.map((m, i) => (
                <RevealList key={m.week} index={i}>
                  <Step m={m} last={i === data.milestones.length - 1} styles={styles} />
                </RevealList>
              ))}
            </View>
          )}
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
    intro: { fontSize: 14, color: c.textSecondary, lineHeight: 20, marginBottom: 16 },
    hero: { height: 170, borderRadius: 20, overflow: 'hidden', justifyContent: 'flex-end', padding: 16, marginBottom: 20 },
    heroPill: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.85)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 8 },
    heroPillText: { fontSize: 12, color: BRAND.pink },
    heroTitle: { fontSize: 20, color: '#FFF' },
    steps: { marginTop: 8 },
    step: { flexDirection: 'row' },
    rail: { width: 28, alignItems: 'center' },
    dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    dotDone: { backgroundColor: '#22C55E' },
    dotTodo: { backgroundColor: c.divider },
    dotCurrent: { backgroundColor: BRAND.pink },
    line: { width: 2, flex: 1, backgroundColor: c.divider, marginVertical: 2 },
    lineDone: { backgroundColor: '#22C55E' },
    stepBody: { flex: 1, paddingLeft: 10, paddingBottom: 22 },
    stepTodo: { opacity: 0.55 },
    week: { fontSize: 12, color: BRAND.pink },
    stepTitle: { fontSize: 15, color: c.text, marginTop: 2 },
    stepText: { fontSize: 13, color: c.textSecondary, lineHeight: 19, marginTop: 6, flex: 1 },
    expectRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
    bullet: { width: 5, height: 5, borderRadius: 3, backgroundColor: BRAND.pink, marginTop: 13 },
    empty: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: c.surface, borderRadius: 14, padding: 16 },
    emptyText: { flex: 1, fontSize: 14, color: c.textSecondary },
  });
