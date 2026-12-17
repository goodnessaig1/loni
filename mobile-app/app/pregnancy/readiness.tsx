import React, { useEffect, useState } from 'react';
import { ScrollView, TextInput, TouchableOpacity, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { router } from 'expo-router';
import Toast from 'react-native-toast-message';
import { HelixaText } from '../../components/HelixaText';
import { Button } from '../../components/Button';
import { CareScreen } from '../../components/care/CareParts';
import { ChoicePill, errorMessage } from '../../components/pregnancy/parts';
import { Reveal } from '../../components/motion';
import { useTheme } from '../../context/ThemeContext';
import { useHospitals, useReadiness, useSaveReadiness } from '../../hooks/useMaternal';
import { BRAND } from '../../lib/theme';
import type { Readiness } from '../../api/maternal';

type Answers = Readiness['answers'];

export default function BirthReadinessScreen() {
  const { colors } = useTheme();
  const { data, isLoading, isError, refetch } = useReadiness();
  const { data: hospitals } = useHospitals();
  const save = useSaveReadiness();
  const [answers, setAnswers] = useState<Answers>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (data && !loaded) {
      setAnswers(data.answers ?? {});
      setLoaded(true);
    }
  }, [data, loaded]);

  const set = (patch: Answers) => setAnswers((a) => ({ ...a, ...patch }));
  const place = answers.delivery_place ?? '';
  const complete = !!answers.antenatal_visit && !!place.trim() && !!answers.transport_plan;

  const markDone = () =>
    save.mutate({ ...answers, delivery_place: place.trim(), done: true }, {
      onSuccess: () => {
        Toast.show({ type: 'success', text1: 'Birth readiness done', text2: "You're one step closer to meeting your baby." });
        router.back();
      },
      onError: (e) => Toast.show({ type: 'error', text1: 'Could not save', text2: errorMessage(e) }),
    });

  const question = (text: string) => (
    <HelixaText weight="bold" style={{ fontSize: 15, color: colors.text, marginBottom: 12 }}>{text}</HelixaText>
  );
  const box = { borderRadius: 18, padding: 16, marginBottom: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.divider } as const;

  return (
    <CareScreen title="Birth readiness" subtitle="Week 32 - 35 question . Preparation for birth." isLoading={isLoading} isError={isError} onRetry={refetch}>
      <Reveal index={0}>
        <View style={box}>
          {question('Have you gone for your antenatal visit?')}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <ChoicePill label="Later" selected={answers.antenatal_visit === 'later'} onPress={() => set({ antenatal_visit: 'later' })} />
            <ChoicePill label="Already done" selected={answers.antenatal_visit === 'done'} onPress={() => set({ antenatal_visit: 'done' })} />
          </View>
        </View>
      </Reveal>

      <Reveal index={1}>
        <View style={box}>
          {question('Where do you plan to deliver?')}
          <TextInput value={place} onChangeText={(t) => set({ delivery_place: t })} placeholder="Hospital, clinic or birth centre"
            placeholderTextColor={colors.textMuted} maxLength={200} accessibilityLabel="Where do you plan to deliver?"
            style={{ height: 52, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bgSoft,
              paddingHorizontal: 16, fontSize: 15, color: colors.text, fontFamily: 'Helixa-Regular' }} />
          {!!hospitals?.hospitals.length && (
            <>
              <HelixaText style={{ fontSize: 12, color: colors.textSecondary, marginTop: 12, marginBottom: 8 }}>From your saved hospitals</HelixaText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {hospitals.hospitals.map((h) => {
                  const selected = place.trim() === h.name;
                  return (
                    <TouchableOpacity key={h.id} onPress={() => set({ delivery_place: h.name })} accessibilityRole="button"
                      accessibilityState={{ selected }}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: 18,
                        backgroundColor: selected ? BRAND.pink : colors.surface }}>
                      <Feather name={h.is_primary ? 'star' : 'plus-square'} size={13} color={selected ? '#FFFFFF' : BRAND.pink} />
                      <HelixaText style={{ fontSize: 13, color: selected ? '#FFFFFF' : colors.text }} numberOfLines={1}>{h.name}</HelixaText>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          )}
        </View>
      </Reveal>

      <Reveal index={2}>
        <View style={box}>
          {question("Do you know how you'll get to your facility?")}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <ChoicePill label="Yes" selected={answers.transport_plan === 'yes'} onPress={() => set({ transport_plan: 'yes' })} />
            <ChoicePill label="Still thinking" selected={answers.transport_plan === 'thinking'} onPress={() => set({ transport_plan: 'thinking' })} />
          </View>
          {answers.transport_plan === 'thinking' && (
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14, padding: 12, borderRadius: 14, backgroundColor: colors.primarySoft }}>
              <Feather name="info" size={16} color={BRAND.pink} style={{ marginTop: 2 }} />
              <HelixaText style={{ flex: 1, fontSize: 13, lineHeight: 19, color: colors.text }}>
                Labour can start at any hour. Save a driver&apos;s or taxi number now, ask your support partner to be on call, and keep
                some money aside for the trip so getting there is one less thing to think about.
              </HelixaText>
            </View>
          )}
        </View>
      </Reveal>

      <Reveal index={3}>
        <View style={{ marginTop: 8 }}>
          <Button title="Mark as done" onPress={markDone} disabled={!complete} isLoading={save.isPending} />
        </View>
      </Reveal>
    </CareScreen>
  );
}
