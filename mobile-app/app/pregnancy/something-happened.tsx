import React, { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { HelixaText } from '../../components/HelixaText';
import { Button } from '../../components/Button';
import { KeyboardAvoid } from '../../components/KeyboardAvoid';
import { BackButton, HospitalCard, NurseCallCard, PillButton, callNurse, primaryHospital } from '../../components/pregnancy/parts';
import { Reveal } from '../../components/motion';
import { useTheme } from '../../context/ThemeContext';
import { useHospitals, useReportConcern } from '../../hooks/useMaternal';
import { BRAND } from '../../lib/theme';

const MIN = 3;
const MAX = 2000;

type Outcome = 'support' | 'danger' | 'failed';

export default function SomethingHappenedScreen() {
  const { colors } = useTheme();
  const report = useReportConcern();
  const { data: hospitals } = useHospitals();
  const hospital = primaryHospital(hospitals?.hospitals);
  const [text, setText] = useState('');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [failReason, setFailReason] = useState<string | null>(null);

  const valid = text.trim().length >= MIN;
  const submit = () =>
    report.mutate(text.trim(), {
      onSuccess: (r) => setOutcome(r.level === 'danger' ? 'danger' : 'support'),
      // Never leave her with a bare error: if we couldn't triage it, show the safe guidance.
      onError: (e) => { setFailReason((e as Error)?.message ?? null); setOutcome('failed'); },
    });

  const dangerBlock = (failed: boolean) => (
    <>
      <View style={{ borderRadius: 20, padding: 18, backgroundColor: colors.dangerSoft, borderWidth: 1, borderColor: colors.dangerBorder }}>
        <HelixaText style={{ fontSize: 28 }}>⚠</HelixaText>
        <HelixaText weight="bold" style={{ fontSize: 18, color: colors.dangerText, marginTop: 6 }}>
          {failed ? 'If this could be a danger sign, go to a health facility now.' : 'Please go to a health facility now.'}
        </HelixaText>
        <HelixaText style={{ fontSize: 14, color: colors.text, marginTop: 8, lineHeight: 21 }}>
          {failed
            ? 'Heavy bleeding, severe pain, no baby movement, fluid leaking, fits or trouble breathing, or thoughts of harming yourself need care straight away.'
            : 'The information you shared may be a danger sign (such as heavy bleeding, severe pain, no baby movement or a self-harm concern).'}
        </HelixaText>
        <View style={{ marginTop: 16 }}>
          <PillButton label="📞 Call a LONI nurse" onPress={callNurse} bg={colors.danger} fg="#FFFFFF" accessibilityLabel="Call a LONI nurse" />
        </View>
      </View>
      {hospital && (
        <View style={{ marginTop: 16 }}>
          <HelixaText weight="bold" style={{ fontSize: 14, color: colors.text, marginBottom: 10 }}>Your hospital</HelixaText>
          <HospitalCard hospital={hospital} />
        </View>
      )}
    </>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <KeyboardAvoid style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
          <View style={{ marginTop: 8 }}><BackButton /></View>
          <Reveal index={0}>
            <HelixaText weight="bold" style={{ fontSize: 24, color: colors.text, marginTop: 4 }}>Something else has happened</HelixaText>
            <HelixaText style={{ fontSize: 14, color: colors.textSecondary, marginTop: 6, lineHeight: 20 }}>
              You can tell us in your own words what happened. This is private and for your care only.
            </HelixaText>
          </Reveal>

          {outcome === null ? (
            <Reveal index={1}>
              <TextInput value={text} onChangeText={setText} multiline maxLength={MAX} textAlignVertical="top"
                placeholder="Tell us what happened…" placeholderTextColor={colors.textMuted} accessibilityLabel="What happened"
                style={{ minHeight: 180, marginTop: 20, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bgSoft,
                  padding: 16, fontSize: 15, lineHeight: 22, color: colors.text, fontFamily: 'Helixa-Regular' }} />
              <HelixaText style={{ fontSize: 12, color: colors.textMuted, textAlign: 'right', marginTop: 6 }}>{text.length}/{MAX}</HelixaText>
              <View style={{ marginTop: 16 }}>
                <Button title="Submit" onPress={submit} disabled={!valid} isLoading={report.isPending} />
              </View>
            </Reveal>
          ) : (
            <Reveal index={1} style={{ marginTop: 20 }}>
              {outcome === 'support' ? (
                <>
                  <View style={{ flexDirection: 'row', gap: 10, borderRadius: 18, padding: 16, backgroundColor: colors.primarySoft }}>
                    <Feather name="heart" size={18} color={BRAND.pink} style={{ marginTop: 2 }} />
                    <HelixaText style={{ flex: 1, fontSize: 14, lineHeight: 21, color: colors.text }}>
                      Thank you for sharing this with us. We understand this may be a difficult time. You&apos;re not alone; we&apos;re here to
                      support you, and whenever you&apos;re ready, you can speak with one of our nurses.
                    </HelixaText>
                  </View>
                  <View style={{ marginTop: 16 }}><NurseCallCard /></View>
                </>
              ) : (
                <>
                  {outcome === 'failed' && (
                    <HelixaText style={{ fontSize: 13, color: colors.textSecondary, marginBottom: 12, lineHeight: 19 }}>
                      We couldn&apos;t send this to LONI just now{failReason ? ` (${failReason})` : ''}. Your words are still here, so you can try again.
                    </HelixaText>
                  )}
                  {dangerBlock(outcome === 'failed')}
                  {outcome === 'failed' && (
                    <View style={{ marginTop: 16 }}>
                      <PillButton label="Try again" onPress={() => setOutcome(null)} bg="transparent" fg={colors.text} border={colors.border} />
                    </View>
                  )}
                </>
              )}
            </Reveal>
          )}
        </ScrollView>
      </KeyboardAvoid>
    </SafeAreaView>
  );
}
