import React, { useMemo } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { Reveal, RevealList, PressableScale } from '../../components/motion';
import { useTheme } from '../../context/ThemeContext';
import { usePartnerConnection } from '../../hooks/usePartner';
import { BRAND, type Palette } from '../../lib/theme';

const SHARE_ITEMS = [
  { key: 'location' as const, icon: 'map-pin' as const, title: 'Location Access', description: 'See her shared location when available.' },
  { key: 'updates' as const, icon: 'refresh-cw' as const, title: 'Updates', description: "Receive the pregnancy updates she's chosen to share." },
];

/** Figma partner "SCREEN 4 - Permissions" (read-only): what she has chosen to share. "Okay" opens the partner home. */
export default function WhatsSharedScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { data: connection } = usePartnerConnection();

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Reveal index={0}>
          <HelixaText style={styles.eyebrow} weight="bold">She chooses what you can see</HelixaText>
          <CalText style={styles.heading}>Here’s what she’s chosen to share</CalText>
          <HelixaText style={styles.subtext}>These permissions help us provide the best care and support</HelixaText>
        </Reveal>

        <View style={styles.cardsContainer}>
          {SHARE_ITEMS.map((item, i) => {
            const shared = connection ? connection[item.key] : true;
            return (
              <RevealList key={item.key} index={i}>
                <View style={styles.cardWrapper}>
                  <View style={styles.card}>
                    <View style={styles.cardIcon}>
                      <Feather name={item.icon} size={18} color={colors.textSecondary} />
                    </View>
                    <View style={styles.cardTextContent}>
                      <View style={styles.cardTitleRow}>
                        <HelixaText style={styles.cardTitle} weight="bold">{item.title}</HelixaText>
                        <View style={[styles.badge, !shared && styles.badgeMuted]}>
                          <HelixaText style={[styles.badgeText, !shared && styles.badgeTextMuted]} weight="bold">
                            {shared ? 'Shared' : 'Not shared'}
                          </HelixaText>
                        </View>
                      </View>
                      <HelixaText style={styles.cardDescription}>{item.description}</HelixaText>
                    </View>
                  </View>
                </View>
              </RevealList>
            );
          })}
        </View>

        <Reveal index={2}>
          <HelixaText style={styles.footnote}>You can view this information, but you can’t change what’s shared.</HelixaText>
          <PressableScale style={styles.okayButton} onPress={() => router.replace('/(partner)')} accessibilityRole="button">
            <HelixaText style={styles.okayButtonText} weight="bold">Okay</HelixaText>
          </PressableScale>
        </Reveal>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },
    scrollContent: { paddingHorizontal: 24, paddingTop: 56, paddingBottom: 40 },
    eyebrow: { fontSize: 14, color: BRAND.pink, marginBottom: 12 },
    heading: { fontSize: 24, lineHeight: 31, color: c.text, marginBottom: 10 },
    subtext: { fontSize: 16, color: c.textSecondary, lineHeight: 22, marginBottom: 32 },
    cardsContainer: { gap: 11, marginBottom: 24 },
    cardWrapper: { backgroundColor: c.bgSoft, borderWidth: 1, borderColor: c.border, borderRadius: 11, padding: 11 },
    card: { flexDirection: 'row', gap: 16, borderWidth: 1, borderColor: c.border, borderRadius: 12, backgroundColor: c.card, padding: 16 },
    cardIcon: { width: 39, height: 39, borderRadius: 20, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' },
    cardTextContent: { flex: 1 },
    cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 7 },
    cardTitle: { fontSize: 15, color: c.text },
    badge: { backgroundColor: c.successSoft, paddingHorizontal: 15, paddingVertical: 3, borderRadius: 36 },
    badgeMuted: { backgroundColor: c.surface },
    badgeText: { fontSize: 13, color: BRAND.supportGreen },
    badgeTextMuted: { color: c.textSecondary },
    cardDescription: { fontSize: 14, color: c.textSecondary, lineHeight: 20 },
    footnote: { fontSize: 14, color: c.textSecondary, textAlign: 'center', lineHeight: 20, marginBottom: 32 },
    okayButton: { backgroundColor: BRAND.pink, borderRadius: 9999, paddingVertical: 18, alignItems: 'center' },
    okayButtonText: { color: '#FFFFFF', fontSize: 16 },
  });
