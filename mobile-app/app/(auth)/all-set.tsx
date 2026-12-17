import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { PressableScale, Reveal, RevealList } from '../../components/motion';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../hooks/useAuth';
import { useBlockBack } from '../../hooks/useBlockBack';
import {
  FREE_PLAN_BENEFITS,
  ONBOARDING_ROUTES,
  type FreePlanBenefitKey,
} from '../../lib/onboarding';
import { BRAND, type Palette } from '../../lib/theme';

/** Accent per benefit: soft tile + icon colour (fixed brand accents, the same in light and dark). */
const BENEFIT_ICON: Record<FreePlanBenefitKey, { icon: React.ReactNode; tint: string }> = {
  nurse: {
    icon: <Feather name="phone" size={18} color="#3FA66B" />,
    tint: 'rgba(63,166,107,0.12)',
  },
  journal: {
    icon: <Feather name="book-open" size={18} color="#E0457B" />,
    tint: 'rgba(224,69,123,0.12)',
  },
  recovery: {
    icon: <Feather name="clipboard" size={18} color="#8B6CD9" />,
    tint: 'rgba(139,108,217,0.14)',
  },
};

const LONI_PLUS_GREEN = '#3FA66B';

/**
 * Figma "You’re all set!" (Entry & Onboarding, SCREEN 6): end of onboarding. A pregnant mother goes on to
 * "Pregnancy Set-up" (exact week and due date) with home underneath, so Back from there lands on home.
 */
export default function AllSetScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  useBlockBack();
  const { user } = useAuth();
  const pregnant = user?.status === 'pregnant';
  const cta = pregnant ? 'Pregnancy Set-up' : 'Take me home';

  const next = () => {
    router.replace(ONBOARDING_ROUTES.home);
    if (pregnant) router.push(ONBOARDING_ROUTES.pregnancySetup);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Reveal index={0} style={styles.hero}>
          <MaterialCommunityIcons name="check-decagram" size={64} color={BRAND.pink} />
          <CalText style={styles.title} accessibilityRole="header">
            You’re all set!
          </CalText>
          <HelixaText style={styles.subtitle}>
            You now have free access to LONI’s maternal support services
          </HelixaText>
        </Reveal>

        <View style={styles.panel}>
          {FREE_PLAN_BENEFITS.map((b, i) => (
            <RevealList key={b.key} index={i + 1}>
              <View
                style={styles.benefit}
                accessible
                accessibilityLabel={`${b.title}. ${b.detail}`}>
                <View style={[styles.iconTile, { backgroundColor: BENEFIT_ICON[b.key].tint }]}>
                  {BENEFIT_ICON[b.key].icon}
                </View>
                <View style={styles.benefitText}>
                  <HelixaText style={styles.benefitTitle}>{b.title}</HelixaText>
                  <HelixaText style={styles.benefitDetail}>{b.detail}</HelixaText>
                </View>
              </View>
            </RevealList>
          ))}
        </View>
      </View>

      <Reveal index={5} style={styles.bottom}>
        <PressableScale
          onPress={next}
          style={styles.cta}
          accessibilityRole="button"
          accessibilityLabel={cta}>
          <HelixaText style={styles.ctaText} weight="bold">
            {cta}
          </HelixaText>
          <Feather name="arrow-right" size={18} color="#FFFFFF" />
        </PressableScale>
        <HelixaText style={styles.upgrade}>
          You can upgrade to{' '}
          <HelixaText
            style={styles.upgradeLink}
            onPress={() => router.push('/subscribe')}
            accessibilityRole="link">
            LoniPlus
          </HelixaText>{' '}
          anytime for unlimited access
        </HelixaText>
      </Reveal>
    </SafeAreaView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg, paddingHorizontal: 24 },
    top: { flex: 1, justifyContent: 'center' },
    hero: { alignItems: 'center', gap: 12, marginBottom: 28 },
    title: { fontSize: 26, color: c.text, marginTop: 8 },
    subtitle: {
      fontSize: 15,
      lineHeight: 21,
      color: c.textSecondary,
      textAlign: 'center',
      maxWidth: 300,
    },
    panel: {
      backgroundColor: c.bgSoft,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 16,
      padding: 10,
      gap: 10,
    },
    benefit: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 16,
    },
    iconTile: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    benefitText: { flex: 1, gap: 4 },
    benefitTitle: { fontSize: 16, color: c.text },
    benefitDetail: { fontSize: 14, color: c.textSecondary },
    bottom: { paddingBottom: 12, gap: 20 },
    cta: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: BRAND.pink,
      borderRadius: 999,
      paddingVertical: 18,
    },
    ctaText: { color: '#FFFFFF', fontSize: 17 },
    upgrade: {
      fontSize: 14,
      lineHeight: 20,
      color: c.textSecondary,
      textAlign: 'center',
      paddingHorizontal: 24,
    },
    upgradeLink: { color: LONI_PLUS_GREEN, textDecorationLine: 'underline' },
  });
