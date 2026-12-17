import React, { useMemo } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { PressableScale, Reveal } from '../../components/motion';
import { useTheme } from '../../context/ThemeContext';
import { ONBOARDING_ROUTES } from '../../lib/onboarding';
import { BRAND, type Palette } from '../../lib/theme';

/**
 * Figma "SCREEN 1 - Welcome": start sign-up, log in, or "Partner Login" (support partners log in here too;
 * a new partner accepts the invitation from the link in the invite email: app/(auth)/partner-setup.tsx).
 */
export default function WelcomeScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <Reveal index={0} style={styles.header}>
        <Image
          source={require('../../assets/splash-logo.webp')}
          style={styles.logo}
          contentFit="contain"
          accessibilityLabel="LONI"
        />
        <Pressable
          onPress={() => router.push(ONBOARDING_ROUTES.login)}
          hitSlop={8}
          accessibilityRole="link"
          accessibilityLabel="Already have an account? Log in">
          <HelixaText style={styles.loginText}>
            Already have an account? <HelixaText style={styles.loginLink}>Log in</HelixaText>
          </HelixaText>
        </Pressable>
      </Reveal>

      <Reveal index={1}>
        <PressableScale
          onPress={() => router.push(ONBOARDING_ROUTES.profile)}
          style={styles.startButton}
          accessibilityRole="button"
          accessibilityLabel="This is prepared for you. Create your account">
          <HelixaText style={styles.startText}>{'This Is\nPrepared\nFor You'}</HelixaText>
          <Feather name="arrow-right" size={26} color="#FFFFFF" />
        </PressableScale>
      </Reveal>

      <Reveal index={2} style={styles.headlineRow}>
        <HelixaText style={styles.tagline}>
          We’re here for you through pregnancy, recovery, and every urgent moment.
        </HelixaText>
        <CalText style={styles.headline} accessibilityRole="header">
          {'You’re\nNot Alone.'}
        </CalText>
      </Reveal>

      <Reveal index={3} style={styles.imageWrap}>
        <Image
          source={require('../../assets/images/onboarding-lady.webp')}
          style={styles.image}
          contentFit="cover"
          contentPosition="left"
          transition={150}
        />
      </Reveal>

      <Reveal index={4} style={styles.footer}>
        <PressableScale
          onPress={() => router.push(ONBOARDING_ROUTES.login)}
          style={styles.invited}
          accessibilityRole="button"
          accessibilityLabel="Partner Login. For support partners invited by a mother">
          <HelixaText style={styles.invitedText}>Partner Login</HelixaText>
          <Feather name="arrow-right" size={22} color={BRAND.pink} />
        </PressableScale>
      </Reveal>
    </SafeAreaView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg, paddingHorizontal: 24 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 12,
    },
    logo: { width: 80, height: 60 },
    loginText: { fontSize: 15, color: c.textSecondary },
    loginLink: { color: BRAND.pink },
    startButton: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 24,
      backgroundColor: BRAND.pink,
      borderRadius: 999,
      paddingLeft: 48,
      paddingRight: 40,
      paddingVertical: 16,
      marginTop: 32,
    },
    startText: { color: '#FFFFFF', fontSize: 15, lineHeight: 19 },
    headlineRow: { marginTop: 24 },
    tagline: {
      alignSelf: 'flex-end',
      textAlign: 'right',
      maxWidth: 200,
      fontSize: 14,
      lineHeight: 22,
      color: c.textSecondary,
    },
    headline: {
      fontSize: 46,
      lineHeight: 52,
      color: BRAND.pink,
      marginTop: -16,
      letterSpacing: -1,
    },
    imageWrap: { flex: 1, marginTop: 24 },
    image: { flex: 1, borderRadius: 20, backgroundColor: c.placeholder },
    footer: { alignItems: 'flex-end', paddingVertical: 16 },
    invited: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
      backgroundColor: c.primarySoft,
      borderRadius: 999,
      paddingHorizontal: 36,
      paddingVertical: 16,
    },
    invitedText: { color: BRAND.pink, fontSize: 16 },
  });
