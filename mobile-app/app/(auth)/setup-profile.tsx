import React, { useRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Formik, FormikHelpers } from 'formik';
import Toast from 'react-native-toast-message';
import { Button } from '../../components/Button';
import { ChoiceCard } from '../../components/onboarding/ChoiceCard';
import { FormField } from '../../components/onboarding/FormField';
import { OnboardingLayout } from '../../components/onboarding/OnboardingLayout';
import { HelixaText } from '../../components/HelixaText';
import { useTheme } from '../../context/ThemeContext';
import { useSignUp } from '../../hooks/useAuth';
import {
  EMPTY_PROFILE,
  MIN_PASSWORD_LENGTH,
  ONBOARDING_ROUTES,
  STATUS_OPTIONS,
  TRIMESTER_OPTIONS,
  signUpPrompts,
  toRegisterPayload,
  type ProfileValues,
} from '../../lib/onboarding';
import { profileSchema } from '../../lib/onboardingSchemas';

/**
 * Figma "Let's set up your profile". Creates the account (and signs in) on Continue, then asks for the phone.
 * Email is not in the design; it is the sign-in identifier, so it is asked here (agreed with product).
 */
export default function ProfileScreen() {
  const { colors } = useTheme();
  const { mutateAsync: signUp } = useSignUp();
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);

  const onSubmit = async (values: ProfileValues, helpers: FormikHelpers<ProfileValues>) => {
    // The OS prompts wait for the permissions step, which explains them (lib/onboarding.ts signUpPrompts).
    signUpPrompts.defer();
    try {
      await signUp(toRegisterPayload(values));
      router.replace(ONBOARDING_ROUTES.phone);
    } catch (e: any) {
      signUpPrompts.release();
      const message: string = e?.message || 'Something went wrong. Please try again.';
      if (/email/i.test(message)) {
        helpers.setFieldError('email', message);
      } else {
        Toast.show({ type: 'error', text1: "Couldn't create your account", text2: message });
      }
    } finally {
      helpers.setSubmitting(false);
    }
  };

  return (
    <Formik
      initialValues={EMPTY_PROFILE}
      validationSchema={profileSchema}
      onSubmit={onSubmit}
      validateOnMount={false}>
      {({
        values,
        errors,
        touched,
        submitCount,
        isValid,
        dirty,
        isSubmitting,
        handleChange,
        handleBlur,
        handleSubmit,
        setFieldValue,
      }) => {
        const show = (field: keyof ProfileValues) =>
          (touched[field] || submitCount > 0) && errors[field];
        const canContinue = dirty && isValid && !!values.status;

        return (
          <OnboardingLayout
            title="Let's set up your profile"
            subtitle="This helps us provide the right support for your journey."
            footer={
              <Button
                title="Continue"
                onPress={() => handleSubmit()}
                disabled={!canContinue}
                isLoading={isSubmitting}
                accessibilityLabel="Continue"
              />
            }>
            <FormField
              label="Your name"
              placeholder="Enter your name"
              value={values.name}
              onChangeText={handleChange('name')}
              onBlur={handleBlur('name')}
              error={show('name')}
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
              returnKeyType="next"
              onSubmitEditing={() => emailRef.current?.focus()}
            />

            <FormField
              ref={emailRef}
              label="Email"
              placeholder="you@example.com"
              value={values.email}
              onChangeText={handleChange('email')}
              onBlur={handleBlur('email')}
              error={show('email')}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="done"
            />

            <View
              style={styles.group}
              accessibilityRole="radiogroup"
              accessibilityLabel="I am currently">
              <HelixaText style={[styles.groupLabel, { color: colors.text }]}>
                I am currently
              </HelixaText>
              {/* Two per row, as in the design ("Just a girl" sits under "Pregnant"). */}
              {pairs(STATUS_OPTIONS).map((pair) => (
                <View key={pair[0].value} style={styles.row}>
                  {pair.map((o) => (
                    <ChoiceCard
                      key={o.value}
                      title={o.title}
                      subtitle={o.subtitle}
                      selected={values.status === o.value}
                      onPress={() => setFieldValue('status', o.value)}
                    />
                  ))}
                  {pair.length === 1 ? <View style={styles.spacer} /> : null}
                </View>
              ))}
              {show('status') ? (
                <HelixaText style={[styles.error, { color: colors.danger }]}>
                  {errors.status}
                </HelixaText>
              ) : null}
            </View>

            {values.status === 'pregnant' ? (
              <View
                style={styles.group}
                accessibilityRole="radiogroup"
                accessibilityLabel="Which trimester are you in?">
                <HelixaText
                  style={[styles.groupLabel, styles.muted, { color: colors.textSecondary }]}>
                  Which trimester are you in?
                </HelixaText>
                <View style={styles.row}>
                  {TRIMESTER_OPTIONS.map((t) => (
                    <ChoiceCard
                      key={t.value}
                      compact
                      title={t.label}
                      selected={values.trimester === t.value}
                      onPress={() => setFieldValue('trimester', t.value)}
                    />
                  ))}
                </View>
                {show('trimester') ? (
                  <HelixaText style={[styles.error, { color: colors.danger }]}>
                    {errors.trimester}
                  </HelixaText>
                ) : null}
              </View>
            ) : null}

            {values.status === 'newMom' ? (
              <FormField
                label="How old is your baby? (in weeks)"
                labelTone="muted"
                placeholder="e.g., 2 weeks, 3 weeks"
                value={values.babyAgeWeeks}
                onChangeText={(t) => setFieldValue('babyAgeWeeks', t.replace(/[^0-9]/g, ''))}
                onBlur={handleBlur('babyAgeWeeks')}
                error={show('babyAgeWeeks')}
                keyboardType="number-pad"
                maxLength={2}
              />
            ) : null}

            <FormField
              ref={passwordRef}
              label="Password"
              placeholder={`Min. ${MIN_PASSWORD_LENGTH} characters`}
              value={values.password}
              onChangeText={handleChange('password')}
              onBlur={handleBlur('password')}
              error={show('password')}
              secureToggle
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
              onSubmitEditing={() => canContinue && handleSubmit()}
            />
          </OnboardingLayout>
        );
      }}
    </Formik>
  );
}

const styles = StyleSheet.create({
  group: { gap: 12 },
  groupLabel: { fontSize: 16 },
  muted: { fontSize: 15 },
  row: { flexDirection: 'row', gap: 12 },
  spacer: { flex: 1 },
  error: { fontSize: 13 },
});

function pairs<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += 2) out.push(items.slice(i, i + 2));
  return out;
}
