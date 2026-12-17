import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import Toast from 'react-native-toast-message';
import { Button } from '../../components/Button';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { Reveal } from '../../components/motion';
import { OnboardingLayout } from '../../components/onboarding/OnboardingLayout';
import { CodeBoxes } from '../../components/partner/CodeBoxes';
import { useTheme } from '../../context/ThemeContext';
import { useLogin } from '../../hooks/useAuth';
import { partnerApi } from '../../api/partner';
import { ONBOARDING_ROUTES, RESEND_COOLDOWN_SECONDS, SUPPORT_EMAIL } from '../../lib/onboarding';
import { pendingPartnerSetup } from '../../lib/partnerSetup';
import { BRAND, type Palette } from '../../lib/theme';

const CODE_LENGTH = 4;

/**
 * Figma partner "Check Your Email" then "Verify Your Identity" (4 separate boxes). The right code sets the
 * password, verifies the email and connects her (POST /auth/verify-partner-setup); the partner is then
 * signed in with what they typed on Create Account and shown "You're connected".
 */
export default function PartnerVerifyScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { email = '' } = useLocalSearchParams<{ email?: string }>();
  const { mutateAsync: login } = useLogin();
  const [phase, setPhase] = useState<'sent' | 'code'>('sent');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const resend = async () => {
    const pending = pendingPartnerSetup.get();
    if (cooldown > 0 || resending) return;
    if (!pending || pending.email !== email) {
      // The app was closed since Create Account: the details to resend are gone, so fill them in again.
      router.back();
      return;
    }
    setResending(true);
    try {
      await partnerApi.setup(pending);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setCode('');
      setError(null);
      Toast.show({ type: 'success', text1: 'New code sent', text2: email });
    } catch (e: any) {
      Toast.show({ type: 'error', text1: "Couldn't resend the code", text2: e?.message });
    } finally {
      setResending(false);
    }
  };

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await partnerApi.verifySetup({ email, otp: code });
    } catch (e: any) {
      if (e?.response?.status === 429) {
        // Too many wrong codes: the server dropped this code, so only a new one works now.
        setCode('');
        setCooldown(0);
        setError(`${e?.message || 'Too many wrong codes.'} Tap "Resend Code" below to get a new one.`);
      } else {
        setError(e?.message || 'That code is not right. Please try again.');
      }
      setSubmitting(false);
      return;
    }
    const pending = pendingPartnerSetup.get();
    pendingPartnerSetup.clear();
    try {
      if (!pending || pending.email !== email) throw new Error('no pending details');
      await login({ email, password: pending.password });
      router.replace('/partner/connected');
    } catch {
      // Verified, but signing in automatically didn't work: the account is ready, so just log in.
      Toast.show({ type: 'success', text1: 'Your account is ready', text2: 'Log in to continue.' });
      router.replace(ONBOARDING_ROUTES.login);
    } finally {
      setSubmitting(false);
    }
  };

  if (phase === 'sent') {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={12} accessibilityLabel="Go back">
          <Feather name="chevron-left" size={28} color={colors.text} />
        </Pressable>
        <View style={styles.sentBody}>
          <Reveal index={0} style={styles.center}>
            <View style={styles.illustration}>
              <Feather name="mail" size={56} color={BRAND.pink} />
            </View>
            <CalText style={styles.sentTitle}>Check Your Email</CalText>
            <HelixaText style={styles.sentText}>
              {`We've sent a verification code to ${email || 'your email'}. Please check your inbox.`}
            </HelixaText>
          </Reveal>
        </View>
        <Reveal index={1} style={styles.sentFooter}>
          <Button title="Enter Code" onPress={() => setPhase('code')} />
        </Reveal>
      </SafeAreaView>
    );
  }

  return (
    <OnboardingLayout
      title="Verify Your Identity"
      subtitle={`Enter the ${CODE_LENGTH}-digit code sent to your email.`}
      onBack={() => setPhase('sent')}
      footer={
        <View style={styles.footer}>
          <Button
            title="Continue"
            onPress={submit}
            disabled={code.length !== CODE_LENGTH}
            isLoading={submitting}
          />
          <HelixaText style={styles.help}>
            Having trouble?{' '}
            <HelixaText
              style={styles.link}
              weight="bold"
              accessibilityRole="link"
              onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {})}>
              Contact Support
            </HelixaText>
          </HelixaText>
        </View>
      }>
      <HelixaText style={styles.label}>Enter Code</HelixaText>
      <CodeBoxes value={code} onChange={(c) => { setCode(c); setError(null); }} length={CODE_LENGTH} error={error ?? undefined} autoFocus />
      <Pressable
        onPress={resend}
        disabled={cooldown > 0 || resending}
        hitSlop={8}
        style={styles.resend}
        accessibilityRole="button"
        accessibilityState={{ disabled: cooldown > 0 || resending }}>
        <HelixaText style={[styles.resendText, cooldown > 0 && styles.resendWaiting]} weight="bold">
          {cooldown > 0 ? `Resend Code in ${cooldown}s` : 'Resend Code'}
        </HelixaText>
      </Pressable>
    </OnboardingLayout>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg, paddingHorizontal: 24 },
    back: { marginTop: 8, width: 40, height: 40, justifyContent: 'center', marginLeft: -8 },
    sentBody: { flex: 1, justifyContent: 'center' },
    center: { alignItems: 'center' },
    illustration: { width: 132, height: 132, borderRadius: 66, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 28 },
    sentTitle: { fontSize: 26, lineHeight: 32, color: c.text, textAlign: 'center', marginBottom: 10 },
    sentText: { fontSize: 15, lineHeight: 22, color: c.textSecondary, textAlign: 'center', paddingHorizontal: 8 },
    sentFooter: { paddingBottom: 24 },
    footer: { gap: 18 },
    label: { fontSize: 15, color: c.text, marginBottom: 10 },
    resend: { alignSelf: 'flex-start', marginTop: 16 },
    resendText: { color: BRAND.pink, fontSize: 14 },
    resendWaiting: { color: c.textMuted },
    help: { textAlign: 'center', fontSize: 14, color: c.textSecondary },
    link: { color: BRAND.pink },
  });
