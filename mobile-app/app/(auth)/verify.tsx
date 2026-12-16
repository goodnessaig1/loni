import React, { useMemo } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Formik } from 'formik';
import Toast from 'react-native-toast-message';
import { Button } from '../../components/Button';
import { HelixaText } from '../../components/HelixaText';
import { FormField } from '../../components/onboarding/FormField';
import { OnboardingLayout } from '../../components/onboarding/OnboardingLayout';
import { useTheme } from '../../context/ThemeContext';
import { useForgotPassword } from '../../hooks/useAuth';
import { SUPPORT_EMAIL } from '../../lib/onboarding';
import { RESET_CODE_LENGTH, resetCodeSchema } from '../../lib/onboardingSchemas';
import { BRAND, type Palette } from '../../lib/theme';

/**
 * Figma "Verify Your Identity": step 2 of 3 of the password reset. The backend has no check-only endpoint for a
 * reset code (POST /auth/reset-password checks it together with the new password), so the code is carried to
 * Create New Password, which sends both and comes back here if the code was wrong.
 */
export default function VerifyIdentityScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { email = '' } = useLocalSearchParams<{ email?: string }>();
  const { mutateAsync: forgotPassword, isPending: resending } = useForgotPassword();

  const resend = async () => {
    try {
      await forgotPassword({ email });
      Toast.show({ type: 'success', text1: 'New code sent', text2: email });
    } catch (e: any) {
      Toast.show({ type: 'error', text1: "Couldn't resend the code", text2: e?.message });
    }
  };

  return (
    <Formik
      initialValues={{ code: '' }}
      validationSchema={resetCodeSchema}
      onSubmit={({ code }) => {
        router.push({ pathname: '/(auth)/create-password', params: { email, otp: code } });
      }}>
      {({ values, errors, touched, isValid, dirty, handleSubmit, setFieldValue, handleBlur }) => (
        <OnboardingLayout
          title="Verify Your Identity"
          subtitle={`Enter the ${RESET_CODE_LENGTH}-digit code sent to your email.`}
          footer={
            <View style={styles.footer}>
              <Button
                title="Continue"
                onPress={() => handleSubmit()}
                disabled={!dirty || !isValid}
              />
              <HelixaText style={styles.help}>
                Having trouble?{' '}
                <HelixaText
                  style={styles.link}
                  weight="bold"
                  accessibilityRole="link"
                  onPress={() =>
                    Linking.openURL(
                      `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Password reset')}`
                    )
                  }>
                  Contact Support
                </HelixaText>
              </HelixaText>
            </View>
          }>
          <FormField
            label="Enter Code"
            placeholder="1234"
            value={values.code}
            onChangeText={(t) =>
              setFieldValue('code', t.replace(/\D/g, '').slice(0, RESET_CODE_LENGTH))
            }
            onBlur={handleBlur('code')}
            error={touched.code ? errors.code : undefined}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={RESET_CODE_LENGTH}
            style={styles.code}
            autoFocus
          />
          <Pressable
            onPress={resend}
            disabled={resending}
            hitSlop={8}
            style={styles.resend}
            accessibilityRole="button">
            <HelixaText style={styles.link} weight="bold">
              Resend Code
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
    link: { color: BRAND.pink, fontSize: 14 },
    footer: { gap: 18 },
    help: { textAlign: 'center', fontSize: 14, color: c.textSecondary },
  });
