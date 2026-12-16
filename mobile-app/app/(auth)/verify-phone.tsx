import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Formik, type FormikHelpers } from 'formik';
import Toast from 'react-native-toast-message';
import { Button } from '../../components/Button';
import { HelixaText } from '../../components/HelixaText';
import { FormField } from '../../components/onboarding/FormField';
import { OnboardingLayout } from '../../components/onboarding/OnboardingLayout';
import { useTheme } from '../../context/ThemeContext';
import { useAddPhone, useAuth, useVerifyPhone } from '../../hooks/useAuth';
import {
  formatPhone,
  ONBOARDING_ROUTES,
  PHONE_CODE_LENGTH,
  RESEND_COOLDOWN_SECONDS,
  toE164,
} from '../../lib/onboarding';
import { phoneCodeSchema } from '../../lib/onboardingSchemas';
import { BRAND, type Palette } from '../../lib/theme';

interface Values {
  code: string;
}

/**
 * Figma "Enter Verification Code" (Entry & Onboarding, SCREEN 5). The design says the code went to the phone;
 * until the backend has an SMS provider it is emailed, and the copy says so rather than send people to look
 * for a text that never comes.
 */
export default function VerifyPhoneScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { phone = '' } = useLocalSearchParams<{ phone?: string }>();
  const { user } = useAuth();
  const { mutateAsync: verifyPhone } = useVerifyPhone();
  const { mutateAsync: addPhone, isPending: resending } = useAddPhone();
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const resend = async () => {
    if (cooldown > 0 || resending || !phone) return;
    try {
      await addPhone(toE164(phone));
      setCooldown(RESEND_COOLDOWN_SECONDS);
      Toast.show({ type: 'success', text1: 'New code sent' });
    } catch (e: any) {
      Toast.show({ type: 'error', text1: "Couldn't resend the code", text2: e?.message });
    }
  };

  const onSubmit = async ({ code }: Values, helpers: FormikHelpers<Values>) => {
    try {
      await verifyPhone(code);
      router.replace(ONBOARDING_ROUTES.permissions);
    } catch (e: any) {
      if (e?.response?.status === 429) {
        // Too many wrong codes: the server dropped this code, so only a new one works now.
        setCooldown(0);
        helpers.setFieldError('code', `${e?.message || 'Too many wrong codes.'} Tap "Resend Code" to get a new one.`);
      } else {
        helpers.setFieldError('code', e?.message || 'That code is not right. Please try again.');
      }
    } finally {
      helpers.setSubmitting(false);
    }
  };

  const sentTo = user?.email ? `your email (${user.email})` : 'your email';

  return (
    <Formik<Values>
      initialValues={{ code: '' }}
      validationSchema={phoneCodeSchema}
      onSubmit={onSubmit}>
      {({
        values,
        errors,
        touched,
        isValid,
        dirty,
        isSubmitting,
        handleSubmit,
        setFieldValue,
        handleBlur,
      }) => (
        <OnboardingLayout
          title="Enter Verification Code"
          subtitle={`We sent a ${PHONE_CODE_LENGTH}-digit code to ${sentTo} to confirm ${formatPhone(phone)}`}
          footer={
            <Button
              title="Verify"
              onPress={() => handleSubmit()}
              disabled={!dirty || !isValid}
              isLoading={isSubmitting}
            />
          }>
          <FormField
            label="Enter Code"
            placeholder={'0'.repeat(PHONE_CODE_LENGTH)}
            value={values.code}
            onChangeText={(t) =>
              setFieldValue('code', t.replace(/\D/g, '').slice(0, PHONE_CODE_LENGTH))
            }
            onBlur={handleBlur('code')}
            error={touched.code ? errors.code : undefined}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={PHONE_CODE_LENGTH}
            style={styles.code}
            autoFocus
          />
          <Pressable
            onPress={resend}
            disabled={cooldown > 0 || resending}
            hitSlop={8}
            style={styles.resend}
            accessibilityRole="button"
            accessibilityState={{ disabled: cooldown > 0 || resending }}>
            <HelixaText
              style={[styles.resendText, cooldown > 0 && styles.resendWaiting]}
              weight="bold">
              {cooldown > 0 ? `Resend Code in ${cooldown}s` : 'Resend Code'}
            </HelixaText>
          </Pressable>
        </OnboardingLayout>
      )}
    </Formik>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    code: { textAlign: 'center', fontSize: 18, letterSpacing: 6 },
    resend: { alignSelf: 'flex-start', marginTop: -8 },
    resendText: { color: BRAND.pink, fontSize: 14 },
    resendWaiting: { color: c.textMuted },
  });
