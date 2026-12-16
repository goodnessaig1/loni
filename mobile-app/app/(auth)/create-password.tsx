import React, { useMemo, useRef } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Formik, type FormikHelpers } from 'formik';
import Toast from 'react-native-toast-message';
import { Button } from '../../components/Button';
import { HelixaText } from '../../components/HelixaText';
import { FormField } from '../../components/onboarding/FormField';
import { OnboardingLayout } from '../../components/onboarding/OnboardingLayout';
import { useTheme } from '../../context/ThemeContext';
import { useResetPassword } from '../../hooks/useAuth';
import { MIN_PASSWORD_LENGTH, ONBOARDING_ROUTES } from '../../lib/onboarding';
import { newPasswordSchema } from '../../lib/onboardingSchemas';
import { BRAND, type Palette } from '../../lib/theme';

interface Values {
  password: string;
  confirmPassword: string;
}

/** Figma "Create New Password": step 3 of 3. Sends the code from Verify Your Identity with the new password. */
export default function CreatePasswordScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { email = '', otp = '' } = useLocalSearchParams<{ email?: string; otp?: string }>();
  const { mutateAsync: resetPassword } = useResetPassword();
  const confirmRef = useRef<TextInput>(null);

  const onSubmit = async (values: Values, helpers: FormikHelpers<Values>) => {
    try {
      await resetPassword({ email, otp, newPassword: values.password });
      Toast.show({
        type: 'success',
        text1: 'Password updated',
        text2: 'Log in with your new password.',
      });
      router.dismissAll();
      router.replace(ONBOARDING_ROUTES.login);
    } catch (e: any) {
      const message: string = e?.message || 'Something went wrong. Please try again.';
      if (e?.response?.status === 429) {
        // Too many wrong codes: that code is gone. Back to Verify Your Identity, which has "Resend Code".
        Toast.show({ type: 'error', text1: 'Too many wrong codes', text2: `${message} Tap "Resend Code" for a new one.`, visibilityTime: 6000 });
        router.back();
      } else if (/otp|code/i.test(message)) {
        // The code is checked here, not on the previous screen: send them back to fix it.
        Toast.show({
          type: 'error',
          text1: 'That code is wrong or expired',
          text2: 'Check it or ask for a new one.',
        });
        router.back();
      } else {
        Toast.show({ type: 'error', text1: "Couldn't update your password", text2: message });
      }
    } finally {
      helpers.setSubmitting(false);
    }
  };

  return (
    <Formik<Values>
      initialValues={{ password: '', confirmPassword: '' }}
      validationSchema={newPasswordSchema}
      onSubmit={onSubmit}>
      {({
        values,
        errors,
        touched,
        isValid,
        dirty,
        isSubmitting,
        handleChange,
        handleBlur,
        handleSubmit,
      }) => (
        <OnboardingLayout
          title="Create New Password"
          footer={
            <>
              <Button
                title="Continue"
                onPress={() => handleSubmit()}
                disabled={!dirty || !isValid}
                isLoading={isSubmitting}
              />
              <HelixaText style={styles.signUp}>
                Don&apos;t have an account?{' '}
                <HelixaText
                  style={styles.link}
                  weight="bold"
                  accessibilityRole="link"
                  onPress={() => router.replace(ONBOARDING_ROUTES.profile)}>
                  Sign Up
                </HelixaText>
              </HelixaText>
            </>
          }>
          <FormField
            label="Password"
            placeholder={`Min. ${MIN_PASSWORD_LENGTH} characters`}
            value={values.password}
            onChangeText={handleChange('password')}
            onBlur={handleBlur('password')}
            error={touched.password ? errors.password : undefined}
            secureToggle
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
            onSubmitEditing={() => confirmRef.current?.focus()}
          />
          <FormField
            ref={confirmRef}
            label="Confirm Password"
            placeholder="Re-enter password"
            value={values.confirmPassword}
            onChangeText={handleChange('confirmPassword')}
            onBlur={handleBlur('confirmPassword')}
            error={touched.confirmPassword ? errors.confirmPassword : undefined}
            secureToggle
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="newPassword"
            returnKeyType="done"
            onSubmitEditing={() => handleSubmit()}
          />
        </OnboardingLayout>
      )}
    </Formik>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    signUp: { textAlign: 'center', fontSize: 14, color: c.textSecondary, marginTop: 18 },
    link: { color: BRAND.pink, fontSize: 14 },
  });
