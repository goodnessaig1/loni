import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Feather from '@expo/vector-icons/Feather';
import { HelixaText } from '../HelixaText';
import { PressableScale } from '../motion';
import { BRAND } from '../../lib/theme';
import { formatDate } from '../maternal/DateField';

const Chip = ({ icon, children }: { icon?: string; children: React.ReactNode }) => (
  <View style={styles.chip}>
    {icon && <HelixaText style={{ fontSize: 13 }}>{icon}</HelixaText>}
    <HelixaText style={{ color: '#FFF', fontSize: 13 }}>{children}</HelixaText>
  </View>
);

const ViewDetails = ({ label = 'View Details' }: { label?: string }) => (
  <View style={styles.cta}>
    <HelixaText weight="bold" style={{ color: BRAND.pink, fontSize: 14 }}>{label}</HelixaText>
    <Feather name="arrow-right" size={16} color={BRAND.pink} />
  </View>
);

const article = (s: string) => (/^[aeiou]/i.test(s) ? 'an' : 'a');

/** Pregnant, set-up done: "Your baby this week / Week 34 / size / Due date". */
export function PregnantHero({ week, size, edd, onPress }: { week: number; size: string; edd: string | null; onPress: () => void }) {
  return (
    <PressableScale onPress={onPress} style={styles.card} accessibilityRole="button"
      accessibilityLabel={`Week ${week}. Your baby is about the size of ${article(size)} ${size}. View details`}>
      <LinearGradient colors={['#E2479C', BRAND.pink]} style={StyleSheet.absoluteFill} />
      <Image source={require('../../assets/images/baby-feet.webp')} style={styles.art} contentFit="cover" />
      <LinearGradient colors={['rgba(214,45,136,0.95)', 'rgba(214,45,136,0.55)', 'rgba(214,45,136,0)']}
        start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
      <Chip icon="📅">Your baby this week</Chip>
      <HelixaText weight="bold" style={styles.big}>Week {week}</HelixaText>
      <HelixaText style={styles.body}>Your baby is about the size of {article(size)} {size}.</HelixaText>
      {edd && <HelixaText style={[styles.body, { marginTop: 6, opacity: 0.9 }]}>Due date: {formatDate(edd)}</HelixaText>}
      <ViewDetails />
    </PressableScale>
  );
}

/** Pregnant but no due date yet. */
export function SetupHero({ onPress }: { onPress: () => void }) {
  return (
    <PressableScale onPress={onPress} style={styles.card} accessibilityRole="button" accessibilityLabel="Set up my pregnancy">
      <LinearGradient colors={['#E2479C', BRAND.pink]} style={StyleSheet.absoluteFill} />
      <Chip icon="📅">Let&apos;s set up your pregnancy</Chip>
      <HelixaText weight="bold" style={[styles.big, { fontSize: 26 }]}>Start your pregnancy journey</HelixaText>
      <HelixaText style={styles.body}>Share a few pregnancy details so we can personalize your care.</HelixaText>
      <ViewDetails label="Set Up My Pregnancy" />
    </PressableScale>
  );
}

/** Postpartum: "You're in the Postpartum Journey / Day 14 · 2 Weeks". */
export function PostpartumHero({ day, weeks, onPress }: { day: number; weeks: number; onPress: () => void }) {
  return (
    <PressableScale onPress={onPress} style={styles.card} accessibilityRole="button"
      accessibilityLabel={`You're in the postpartum journey. Day ${day}. View details`}>
      <LinearGradient colors={['#E2479C', BRAND.pink]} style={StyleSheet.absoluteFill} />
      <Image source={require('../../assets/images/baby-feet.webp')} style={styles.art} contentFit="cover" />
      <LinearGradient colors={['rgba(214,45,136,0.95)', 'rgba(214,45,136,0.55)', 'rgba(214,45,136,0)']}
        start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
      <Chip>Your baby this week</Chip>
      <HelixaText weight="bold" style={[styles.big, { fontSize: 26 }]}>You&apos;re in the Postpartum Journey</HelixaText>
      <View style={{ marginTop: 12 }}>
        <Chip icon="📅">Day {day} · Postpartum · {weeks} {weeks === 1 ? 'Week' : 'Weeks'}</Chip>
      </View>
      <ViewDetails />
    </PressableScale>
  );
}

/** "Your Recovery Progress  Day 14 of 42" under the postpartum hero. */
export function RecoveryProgress({ day, total, colors }: { day: number; total: number; colors: { text: string; textSecondary: string; surface: string } }) {
  const pct = Math.min(day / total, 1);
  return (
    <View style={{ marginTop: 16 }} accessibilityLabel={`Your recovery progress, day ${day} of ${total}`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
        <HelixaText weight="bold" style={{ color: colors.text, fontSize: 15 }}>Your Recovery Progress</HelixaText>
        <HelixaText style={{ color: colors.textSecondary, fontSize: 14 }}>Day {Math.min(day, total)} of {total}</HelixaText>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surface, overflow: 'hidden' }}>
        <View style={{ width: `${Math.round(pct * 100)}%`, height: '100%', backgroundColor: BRAND.pink, borderRadius: 4 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, padding: 20, minHeight: 230, overflow: 'hidden', justifyContent: 'flex-start' },
  art: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '60%' },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 999,
    paddingHorizontal: 12, paddingVertical: 6, backgroundColor: 'rgba(255,255,255,0.22)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)',
  },
  big: { color: '#FFF', fontSize: 34, marginTop: 16, maxWidth: '75%' },
  body: { color: '#FFF', fontSize: 15, lineHeight: 21, marginTop: 8, maxWidth: '65%' },
  cta: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 18,
    backgroundColor: '#FFF', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10,
  },
});
