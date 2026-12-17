import React, { useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import Feather from '@expo/vector-icons/Feather';
import { router } from 'expo-router';
import { HelixaText } from '../../components/HelixaText';
import { Button } from '../../components/Button';
import { Sheet } from '../../components/maternal/Sheet';
import { formatDate } from '../../components/maternal/DateField';
import { PillButton } from '../../components/pregnancy/parts';
import { Reveal } from '../../components/motion';
import { useTheme } from '../../context/ThemeContext';
import { usePregnancy, useReadiness } from '../../hooks/useMaternal';
import { useSubscription } from '../../hooks/useSubscription';
import { BRAND } from '../../lib/theme';

/** Shown after "I've given birth" is confirmed. Nothing changes on the server until the birth is recorded (Save). */
export default function CongratulationsScreen() {
  const { colors } = useTheme();
  const { data: pregnancy } = usePregnancy();
  const { hasAccess } = useSubscription();
  const { data: readiness } = useReadiness();
  const [wrapped, setWrapped] = useState(false);

  const canWrap = !!pregnancy?.setup_complete && pregnancy.week != null;
  const wrapRows: [keyof typeof Feather.glyphMap, string, string][] = canWrap ? [
    ['calendar', 'Due date', formatDate(pregnancy!.edd)],
    ['clock', 'You reached', `Week ${pregnancy!.week}${pregnancy!.day ? `, day ${pregnancy!.day}` : ''}`],
    ['layers', 'Trimesters', 'All 3 completed'],
    ...(hasAccess && readiness ? [['check-square', 'Birth readiness', readiness.completed ? 'Done ✓' : 'Not finished'] as [keyof typeof Feather.glyphMap, string, string]] : []),
  ] : [];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <Reveal index={0}>
          <View style={styles.photo}>
            <Image source={require('../../assets/images/baby-feet.webp')} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
            <HelixaText style={styles.party}>🎉</HelixaText>
          </View>
        </Reveal>
        <Reveal index={1}>
          <HelixaText weight="bold" style={{ fontSize: 26, color: colors.text, textAlign: 'center', marginTop: 20 }}>Congratulations! 🎉</HelixaText>
          <HelixaText style={{ fontSize: 15, color: colors.textSecondary, textAlign: 'center', marginTop: 8, lineHeight: 22 }}>
            You&apos;ve completed your pregnancy journey and welcomed your baby!
          </HelixaText>
        </Reveal>
        <Reveal index={2}>
          <View style={[styles.card, { backgroundColor: colors.surface }]}>
            <View style={{ flex: 1 }}>
              <HelixaText weight="bold" style={{ fontSize: 15, color: colors.text }}>Pregnancy Journey</HelixaText>
              <HelixaText style={{ fontSize: 13, color: colors.textSecondary, marginTop: 4 }}>All 3 trimesters completed ✓</HelixaText>
            </View>
            <View style={[styles.done, { backgroundColor: colors.successSoft }]}>
              <HelixaText weight="bold" style={{ fontSize: 12, color: BRAND.supportGreen }}>Completed</HelixaText>
            </View>
          </View>
          <View style={[styles.card, { backgroundColor: colors.primarySoft, flexDirection: 'column', alignItems: 'flex-start' }]}>
            <HelixaText weight="bold" style={{ fontSize: 15, color: colors.text }}>What&apos;s Next?</HelixaText>
            <HelixaText style={{ fontSize: 13, color: colors.textSecondary, marginTop: 4, lineHeight: 20 }}>
              Now it&apos;s time to focus on you, your recovery and your newborn with our postpartum care support.
            </HelixaText>
          </View>
        </Reveal>
        <Reveal index={3}>
          <View style={{ gap: 12, marginTop: 24 }}>
            <Button title="Record baby's arrival" onPress={() => router.push('/pregnancy/birth-record')} />
            {canWrap && (
              <PillButton label="View your pregnancy wrapped" onPress={() => setWrapped(true)} bg="transparent" fg={colors.text} border={colors.border} />
            )}
            <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" style={{ alignSelf: 'center', padding: 10 }}>
              <HelixaText weight="bold" style={{ color: colors.danger, textDecorationLine: 'underline', fontSize: 14 }}>I haven&apos;t given birth yet</HelixaText>
            </TouchableOpacity>
          </View>
        </Reveal>
      </ScrollView>

      <Sheet visible={wrapped} onClose={() => setWrapped(false)} title="Your pregnancy wrapped" subtitle="A look back at the journey you tracked with LONI."
        footer={<Button title="Record baby's arrival" onPress={() => { setWrapped(false); router.push('/pregnancy/birth-record'); }} />}>
        {wrapRows.map(([icon, k, v]) => (
          <View key={k} style={[styles.wrapRow, { borderBottomColor: colors.divider }]}>
            <View style={[styles.wrapIcon, { backgroundColor: colors.primarySoft }]}>
              <Feather name={icon} size={16} color={BRAND.pink} />
            </View>
            <HelixaText style={{ flex: 1, fontSize: 14, color: colors.textSecondary }}>{k}</HelixaText>
            <HelixaText weight="bold" style={{ fontSize: 14, color: colors.text }}>{v}</HelixaText>
          </View>
        ))}
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  photo: { height: 220, borderRadius: 24, overflow: 'hidden', alignItems: 'flex-end', justifyContent: 'flex-start', marginTop: 8 },
  party: { fontSize: 40, margin: 12 },
  card: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, padding: 16, marginTop: 16 },
  done: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  wrapRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1 },
  wrapIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
