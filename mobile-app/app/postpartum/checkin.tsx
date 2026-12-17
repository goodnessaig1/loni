import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import Toast from 'react-native-toast-message';
import { HelixaText } from '../../components/HelixaText';
import { Button } from '../../components/Button';
import { KeyboardAvoid } from '../../components/KeyboardAvoid';
import { Reveal } from '../../components/motion';
import { Sheet } from '../../components/maternal/Sheet';
import { CheckChip, NotesField, NurseButton, RadioCard, RestScale, ScreenHeader } from '../../components/postpartum/parts';
import { isSection, nextSection, SECTION_ORDER, SECTIONS, type Question } from '../../components/postpartum/content';
import { usePostpartum, useSaveCheckin } from '../../hooks/useMaternal';
import type { CheckinSection } from '../../api/maternal';
import { useTheme } from '../../context/ThemeContext';
import { BRAND } from '../../lib/theme';

type Answers = Record<string, string | string[] | number | undefined>;

export default function PostpartumCheckinScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ section?: string }>();
  const { data, isLoading } = usePostpartum();
  const save = useSaveCheckin();
  const scrollRef = useRef<ScrollView>(null);

  const [section, setSection] = useState<CheckinSection>(isSection(params.section) ? params.section : 'physical');
  // Answers belong to this period's check-in, so nothing is prefilled; each section starts blank.
  const [answers, setAnswers] = useState<Answers>({});
  const [dangerNext, setDangerNext] = useState<CheckinSection | 'done' | null>(null);

  const spec = SECTIONS[section];
  const stepIndex = SECTION_ORDER.indexOf(section);
  const done = useMemo(() => new Set((data?.sections ?? []).filter((s) => s.done).map((s) => s.key)), [data]);
  const isLast = nextSection(section, new Set([...done, section])) === null;

  const set = (key: string, value: Answers[string]) => setAnswers((a) => ({ ...a, [key]: value }));
  const toggle = (q: Extract<Question, { kind: 'one' | 'many' }>, value: string) => {
    const cur = (answers[q.key] as string[] | undefined) ?? [];
    let next: string[];
    if (cur.includes(value)) next = cur.filter((v) => v !== value);
    else if (q.exclusive && value === q.exclusive) next = [value];
    else next = [...cur.filter((v) => v !== q.exclusive), value];
    set(q.key, next);
  };

  const complete = spec.questions.every((q) => {
    if (!q.required) return true;
    const v = answers[q.key];
    return q.kind === 'scale' ? typeof v === 'number' : typeof v === 'string' ? v.length > 0 : Array.isArray(v) && v.length > 0;
  });

  const goTo = (next: CheckinSection | 'done') => {
    if (next === 'done') {
      router.replace('/postpartum/completed');
      return;
    }
    setSection(next);
    setAnswers({});
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const onContinue = () => {
    const payload: Record<string, unknown> = {};
    for (const q of spec.questions) {
      const v = answers[q.key];
      if (v == null) continue;
      if (typeof v === 'string' && !v.trim()) continue;
      if (Array.isArray(v) && v.length === 0) continue;
      payload[q.key] = typeof v === 'string' ? v.trim() : v;
    }
    save.mutate(
      { section, answers: payload },
      {
        onSuccess: (r) => {
          const doneNow = new Set(r.summary.sections.filter((s) => s.done).map((s) => s.key));
          const next = nextSection(section, doneNow) ?? 'done';
          if (r.level === 'danger') setDangerNext(next);
          else goTo(next);
        },
        onError: (e: any) => Toast.show({ type: 'error', text1: 'Could not save your answers', text2: e?.response?.data?.message || e?.message }),
      },
    );
  };

  const callNurse = () => router.push('/nurse/connecting');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <ScreenHeader title="Postpartum Check-in" />

      {/* Step indicator */}
      <View style={styles.steps} accessibilityLabel={`Step ${stepIndex + 1} of ${SECTION_ORDER.length}`}>
        <View style={{ flexDirection: 'row', gap: 6, flex: 1 }}>
          {SECTION_ORDER.map((s, i) => (
            <View key={s} style={[styles.seg, { backgroundColor: i === stepIndex || done.has(s) ? BRAND.pink : colors.primarySoft, opacity: i === stepIndex || !done.has(s) ? 1 : 0.55 }]} />
          ))}
        </View>
        <HelixaText weight="bold" style={{ fontSize: 13, color: colors.textSecondary, marginLeft: 12 }}>{stepIndex + 1}/{SECTION_ORDER.length}</HelixaText>
      </View>

      <KeyboardAvoid style={{ flex: 1 }}>
        <ScrollView ref={scrollRef} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Reveal index={0} key={`h-${section}`}>
            <HelixaText weight="bold" style={{ fontSize: 24, color: colors.text, marginTop: 12 }}>{spec.heading}</HelixaText>
            {spec.intro && <HelixaText style={{ fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginTop: 6 }}>{spec.intro}</HelixaText>}
          </Reveal>

          {isLoading ? <ActivityIndicator color={BRAND.pink} style={{ marginTop: 40 }} /> : spec.questions.map((q, i) => (
            <Reveal index={i + 1} key={`${section}-${q.key}`}>
              <HelixaText weight="bold" style={{ fontSize: 15, color: colors.text, marginTop: 26, marginBottom: 12 }}>
                {q.title}
              </HelixaText>
              {q.kind === 'one' && q.options.map((o) => (
                <RadioCard key={o.value} option={o} selected={answers[q.key] === o.value} onPress={() => set(q.key, o.value)} />
              ))}
              {q.kind === 'many' && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {q.options.map((o) => (
                    <CheckChip key={o.value} option={o} selected={((answers[q.key] as string[] | undefined) ?? []).includes(o.value)}
                      onPress={() => toggle(q, o.value)} />
                  ))}
                </View>
              )}
              {q.kind === 'scale' && (
                <RestScale value={(answers[q.key] as number | undefined) ?? null} onChange={(n) => set(q.key, n)} low={q.low} high={q.high} />
              )}
              {q.kind === 'text' && (
                <NotesField value={(answers[q.key] as string | undefined) ?? ''} onChange={(s) => set(q.key, s)} placeholder={q.placeholder} />
              )}
              {section === 'wellbeing' && q.key === 'call_nurse' && answers.call_nurse === 'yes' && (
                <NurseButton onPress={callNurse} style={{ marginTop: 4 }} />
              )}
            </Reveal>
          ))}
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: colors.divider, backgroundColor: colors.bg }]}>
          <Button title={isLast ? 'Complete Check-In ✓' : 'Continue'} onPress={onContinue} disabled={!complete} isLoading={save.isPending} />
        </View>
      </KeyboardAvoid>

      <Sheet
        visible={!!dangerNext}
        dismissable={false}
        onClose={() => dangerNext && goTo(dangerNext)}
        title="Please contact a health facility or call a LONI nurse now"
        subtitle="Some of your answers, like heavy bleeding, can need urgent care. If you feel faint, are soaking a pad within an hour, or are very unwell, go to the nearest health facility."
        footer={
          <View style={{ gap: 10 }}>
            <NurseButton onPress={() => { const n = dangerNext; setDangerNext(null); if (n) goTo(n); callNurse(); }} />
            <TouchableOpacity onPress={() => { const n = dangerNext; setDangerNext(null); if (n) goTo(n); }}
              accessibilityRole="button" style={[styles.secondary, { borderColor: colors.border }]}>
              <HelixaText weight="bold" style={{ fontSize: 15, color: colors.text }}>Continue check-in</HelixaText>
            </TouchableOpacity>
          </View>
        }
      >
        <View style={[styles.alertIcon, { backgroundColor: colors.dangerSoft }]}>
          <Feather name="alert-triangle" size={28} color={colors.danger} />
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  steps: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 4 },
  seg: { flex: 1, height: 6, borderRadius: 3 },
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8, borderTopWidth: StyleSheet.hairlineWidth },
  secondary: { borderWidth: 1, borderRadius: 999, paddingVertical: 15, alignItems: 'center' },
  alertIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 4 },
});
