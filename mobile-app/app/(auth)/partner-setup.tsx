import React, { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import { Formik, type FormikHelpers } from 'formik';
import * as Yup from 'yup';
import { Button } from '../../components/Button';
import { HelixaText } from '../../components/HelixaText';
import { FormField } from '../../components/onboarding/FormField';
import { OnboardingLayout } from '../../components/onboarding/OnboardingLayout';
import { useTheme } from '../../context/ThemeContext';
import { partnerApi } from '../../api/partner';
import { MIN_PASSWORD_LENGTH, ONBOARDING_ROUTES } from '../../lib/onboarding';
import { pendingPartnerSetup } from '../../lib/partnerSetup';
import { BRAND, type Palette } from '../../lib/theme';

const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL || 'https://lonimum.com').replace(/\/+$/, '');

const schema = Yup.object({
  name: Yup.string().trim().required('Please enter your name'),
  email: Yup.string().trim().email('Enter a valid email address').required('Enter the email you were invited with'),
  password: Yup.string()
    .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`)
    .required('Create a password'),
  confirm: Yup.string()
    .oneOf([Yup.ref('password')], 'Passwords do not match')
    .required('Re-enter your password'),
});

type Values = Yup.InferType<typeof schema>;

/**
 * Figma partner "FLOW 2 - ACCOUNT CREATION". Opened from the invite email:
 * `loni://partner-setup?email=<invited email>&inviter=<her name>`. The email is the invited one and can't
 * be changed (the backend only sets up the account that was invited). Next: app/(auth)/partner-verify.tsx.
 */
export default function PartnerSetupScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const params = useLocalSearchParams<{ email?: string; inviter?: string }>();
  const invitedEmail = (params.email ?? '').trim().toLowerCase();
  const inviter = (params.inviter ?? '').trim();
  const [agreed, setAgreed] = useState(false);

  const onSubmit = async (values: Values, helpers: FormikHelpers<Values>) => {
    const email = values.email.trim().toLowerCase();
    const name = values.name.trim();
    try {
      await partnerApi.setup({ email, password: values.password, name });
      pendingPartnerSetup.set({ email, password: values.password, name });
      router.push({ pathname: '/(auth)/partner-verify', params: { email } });
    } catch (e: any) {
      // 409: already set up ("Log in, or reset your password") - the server's message says so.
      const status = e?.response?.status;
      helpers.setFieldError(
        'email',
        status === 404
          ? "We couldn't find an invitation for this email. Ask her to invite you again from her LONI app."
          : e?.message || "Couldn't create your account. Please try again."
      );
    } finally {
      helpers.setSubmitting(false);
    }
  };

  return (
    <Formik<Values>
      initialValues={{ name: '', email: invitedEmail, password: '', confirm: '' }}
      validationSchema={schema}
      onSubmit={onSubmit}>
      {({ values, errors, touched, isValid, isSubmitting, submitCount, handleSubmit, handleChange, handleBlur }) => (
        <OnboardingLayout
          title="Create Account"
          subtitle={`Set up your LONI support account to stay connected to ${inviter || 'her'}.`}
          onBack={() => (router.canGoBack() ? router.back() : router.replace(ONBOARDING_ROUTES.welcome))}
          footer={
            <View style={styles.footer}>
              <Button
                title="Continue"
                onPress={() => handleSubmit()}
                disabled={!isValid || !agreed || !values.name || !values.password}
                isLoading={isSubmitting}
              />
              <HelixaText style={styles.muted}>
                Already have an account?{' '}
                <HelixaText
                  style={styles.link}
                  weight="bold"
                  accessibilityRole="link"
                  onPress={() => router.replace(ONBOARDING_ROUTES.login)}>
                  Log in
                </HelixaText>
              </HelixaText>
            </View>
          }>
          <FormField
            label="Full Name"
            placeholder="Your full name"
            value={values.name}
            onChangeText={handleChange('name')}
            onBlur={handleBlur('name')}
            error={touched.name ? errors.name : undefined}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
          />
          <FormField
            label="Email"
            placeholder="you@example.com"
            value={values.email}
            onChangeText={handleChange('email')}
            onBlur={handleBlur('email')}
            error={touched.email || submitCount > 0 ? errors.email : undefined}
            editable={!invitedEmail}
            keyboardType="email-address"
            autoCorrect={false}
            autoCapitalize="none"
            autoComplete="email"
            style={invitedEmail ? styles.disabledInput : undefined}
          />
          {invitedEmail ? (
            <View style={styles.note}>
              <Feather name="check-circle" size={14} color={BRAND.supportGreen} />
              <HelixaText style={styles.noteText}>
                This is the email {inviter || 'she'} invited. It can’t be changed.
              </HelixaText>
            </View>
          ) : null}
          <FormField
            label="Password"
            placeholder={`Min. ${MIN_PASSWORD_LENGTH} characters`}
            value={values.password}
            onChangeText={handleChange('password')}
            onBlur={handleBlur('password')}
            error={touched.password ? errors.password : undefined}
            secureToggle
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <FormField
            label="Confirm Password"
            placeholder="Re-enter password"
            value={values.confirm}
            onChangeText={handleChange('confirm')}
            onBlur={handleBlur('confirm')}
            error={touched.confirm ? errors.confirm : undefined}
            secureToggle
            autoCapitalize="none"
            textContentType="newPassword"
          />

          <Pressable
            style={styles.agreeRow}
            onPress={() => setAgreed((a) => !a)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
            hitSlop={6}>
            <View style={[styles.checkbox, agreed && styles.checkboxOn]}>
              {agreed ? <Feather name="check" size={14} color="#FFFFFF" /> : null}
            </View>
            <HelixaText style={styles.agreeText}>
              I agree to the{' '}
              <HelixaText style={styles.link} onPress={() => Linking.openURL(`${WEB_URL}/terms`)}>
                Terms of Service
              </HelixaText>{' '}
              and{' '}
              <HelixaText style={styles.link} onPress={() => Linking.openURL(`${WEB_URL}/privacy`)}>
                Privacy Policy
              </HelixaText>
            </HelixaText>
          </Pressable>
        </OnboardingLayout>
      )}
    </Formik>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    footer: { gap: 18 },
    muted: { textAlign: 'center', fontSize: 14, color: c.textSecondary },
    link: { color: BRAND.pink },
    disabledInput: { color: c.textSecondary },
    note: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -8, marginBottom: 16 },
    noteText: { flex: 1, fontSize: 13, color: BRAND.supportGreen },
    agreeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
    checkbox: {
      width: 20,
      height: 20,
      borderRadius: 5,
      borderWidth: 1.5,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkboxOn: { backgroundColor: BRAND.pink, borderColor: BRAND.pink },
    agreeText: { flex: 1, fontSize: 14, color: c.textSecondary },
  });
