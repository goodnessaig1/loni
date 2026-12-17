import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { HelixaText } from '../../components/HelixaText';
import { PressableScale, Reveal } from '../../components/motion';
import { NurseButton, ScreenHeader } from '../../components/postpartum/parts';
import { flagText, SECTIONS } from '../../components/postpartum/content';
import { usePostpartum } from '../../hooks/useMaternal';
import { useTheme } from '../../context/ThemeContext';
import { BRAND } from '../../lib/theme';

export default function PostpartumCompletedScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { data, isLoading } = usePostpartum();
  // The postpartum screen is under this one (checkin was replaced by it): pop back to it, don't stack a copy.
  const backToPostpartum = () => router.dismissTo('/postpartum');
  const callNurse = () => router.push('/nurse/connecting');

  const level = data?.level ?? 'ok';
  const danger = level === 'danger';
  const flagged = level !== 'ok';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <ScreenHeader onBack={backToPostpartum} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        {/* Clipboard illustration */}
        <Reveal index={0}>
          <View style={[styles.illus, { backgroundColor: colors.primarySoft }]}>
            <View style={styles.illusInner}>
              <MaterialCommunityIcons name="clipboard-check-outline" size={56} color="#FFF" />
            </View>
          </View>
          <HelixaText weight="bold" style={{ fontSize: 24, color: colors.text, textAlign: 'center', marginTop: 20 }}>Check-in Completed!</HelixaText>
          <HelixaText style={{ fontSize: 14, lineHeight: 21, color: colors.textSecondary, textAlign: 'center', marginTop: 8, paddingHorizontal: 8 }}>
            Thank you for sharing how you&apos;re doing. We&apos;ve updated your postpartum care based on your responses.
          </HelixaText>
        </Reveal>

        {isLoading || !data ? <ActivityIndicator color={BRAND.pink} style={{ marginTop: 40 }} /> : (
          <>
            {/* Status card */}
            <Reveal index={1}>
              <View accessibilityRole={flagged ? 'alert' : undefined} style={[styles.card, {
                backgroundColor: danger ? colors.dangerSoft : flagged ? colors.primarySoft : colors.successSoft,
                borderColor: danger ? colors.dangerBorder : 'transparent',
              }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={[styles.statusIcon, { backgroundColor: danger ? colors.danger : flagged ? BRAND.pink : BRAND.supportGreen }]}>
                    <Feather name={danger ? 'alert-triangle' : flagged ? 'heart' : 'smile'} size={20} color="#FFF" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <HelixaText weight="bold" style={{ fontSize: 17, color: danger ? colors.dangerText : colors.text }}>
                      {danger ? 'Please get care now' : flagged ? 'Some answers need a closer look' : "You're Doing Well"}
                    </HelixaText>
                    <HelixaText style={{ fontSize: 13, lineHeight: 19, marginTop: 3, color: danger ? colors.dangerText : colors.textSecondary }}>
                      {danger
                        ? 'Please contact a health facility or call a LONI nurse now.'
                        : flagged
                          ? 'We recommend talking to a LONI nurse about these.'
                          : 'Your recovery looks on track. Keep resting, eating well and asking for help when you need it.'}
                    </HelixaText>
                  </View>
                </View>
                {flagged && data.flags.length > 0 && (
                  <View style={{ marginTop: 12, gap: 6 }}>
                    {data.flags.map((f) => (
                      <View key={f} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                        <View style={[styles.bullet, { backgroundColor: danger ? colors.danger : BRAND.pink }]} />
                        <HelixaText style={{ flex: 1, fontSize: 14, color: danger ? colors.dangerText : colors.text }}>{flagText(f)}</HelixaText>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </Reveal>

            {/* Summary */}
            <Reveal index={2}>
              <HelixaText weight="bold" style={{ fontSize: 16, color: colors.text, marginTop: 28, marginBottom: 12 }}>Your Check-in Summary</HelixaText>
              <View style={{ borderWidth: 1, borderRadius: 16, borderColor: colors.divider, backgroundColor: colors.card }}>
                {data.sections.map((s, i) => (
                  <View key={s.key} style={[styles.row, { borderTopWidth: i === 0 ? 0 : 1, borderTopColor: colors.divider }]}>
                    <View style={{ flex: 1 }}>
                      <HelixaText weight="bold" style={{ fontSize: 15, color: colors.text }}>{SECTIONS[s.key]?.title ?? s.title}</HelixaText>
                      <HelixaText style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>{SECTIONS[s.key]?.subtitle ?? s.subtitle}</HelixaText>
                    </View>
                    <HelixaText weight="bold" style={{ fontSize: 13, color: s.done ? BRAND.pink : colors.textMuted }}>
                      {s.done ? '✓ Checked' : 'Not answered'}
                    </HelixaText>
                  </View>
                ))}
              </View>
            </Reveal>
          </>
        )}

        {/* Next step */}
        <Reveal index={3}>
          <View style={[styles.next, { backgroundColor: colors.surface }]}>
            <HelixaText weight="bold" style={{ fontSize: 16, color: colors.text }}>Next Step for You</HelixaText>
            <HelixaText style={{ fontSize: 13, lineHeight: 19, color: colors.textSecondary, marginTop: 6, marginBottom: 14 }}>
              {flagged
                ? 'A LONI nurse can talk through your answers with you and help you decide what to do next.'
                : 'Have a question about your recovery or your baby? A LONI nurse is here to help.'}
            </HelixaText>
            <NurseButton onPress={callNurse} />
          </View>
        </Reveal>

        <Reveal index={4}>
          <PressableScale onPress={backToPostpartum} accessibilityRole="button" style={[styles.back, { borderColor: colors.border }]}>
            <HelixaText weight="bold" style={{ fontSize: 15, color: colors.text }}>Back To Postpartum</HelixaText>
            <Feather name="arrow-right" size={18} color={colors.text} />
          </PressableScale>
        </Reveal>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  illus: { alignSelf: 'center', width: 132, height: 132, borderRadius: 66, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  illusInner: { width: 92, height: 92, borderRadius: 46, backgroundColor: BRAND.pink, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 18, padding: 16, borderWidth: 1, marginTop: 24 },
  statusIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  bullet: { width: 6, height: 6, borderRadius: 3, marginTop: 7, marginLeft: 17 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  next: { borderRadius: 18, padding: 18, marginTop: 24 },
  back: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderRadius: 999, paddingVertical: 16, marginTop: 16 },
});
