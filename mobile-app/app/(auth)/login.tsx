import React, { useState, useMemo } from 'react';
import { View, Pressable, TextInput, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { Formik } from 'formik';
import * as Yup from 'yup';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { Button } from '../../components/Button';
import { KeyboardScrollView } from '../../components/KeyboardAvoid';
import { useLogin } from '../../hooks/useAuth';
import { getPostAuthRoute } from '../../lib/postAuthRoute';
import { useTheme } from '../../context/ThemeContext';
import type { Palette } from '../../lib/theme';
import { Reveal } from '../../components/motion';

const LoginSchema = Yup.object().shape({
  email: Yup.string().email('Invalid email').required('Email is required'),
  password: Yup.string()
    .min(8, 'Password must be at least 8 characters')
    .required('Password is required'),
});

export default function LoginScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const { mutateAsync: loginUser } = useLogin();

  const handleLogin = async (values: any, { setSubmitting, setFieldError }: any) => {
    try {
      const me = await loginUser({
        email: values.email.trim().toLowerCase(),
        password: values.password,
        remember,
      });
      // Straight to this account's home: mothers to the tabs, support partners to theirs, nurse/driver/admin
      // accounts to "use LONI Care" (lib/postAuthRoute.ts). Not router.replace('/'): inside this (auth) stack
      // '/' is (auth)/index - the splash - which then showed the welcome screen as if signed out.
      router.replace(getPostAuthRoute(me));
    } catch (error: any) {
      console.error('Login failed:', error.response?.data || error.message);
      setFieldError('email', error.message || 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardScrollView contentContainerStyle={styles.scrollContent}>
        <Reveal index={0}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Feather name="chevron-left" size={28} color={colors.text} />
          </Pressable>

          <CalText style={styles.heading}>Log In</CalText>
          <HelixaText style={styles.subtext}>
            Welcome back. Log in to continue your journey.
          </HelixaText>
        </Reveal>

        <Formik
          initialValues={{ email: '', password: '' }}
          validationSchema={LoginSchema}
          onSubmit={handleLogin}>
          {({ handleChange, handleBlur, handleSubmit, values, errors, touched, isSubmitting }) => (
            <>
              <Reveal index={1}>
                <View style={styles.inputGroup}>
                  <HelixaText style={styles.inputLabel} weight="bold">
                    Email
                  </HelixaText>
                  <TextInput
                    style={[styles.input, touched.email && errors.email ? styles.inputError : null]}
                    placeholder="Sarahchen@example.com"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="email-address"
                    autoCorrect={false}
                    autoCapitalize="none"
                    value={values.email}
                    onChangeText={handleChange('email')}
                    onBlur={handleBlur('email')}
                  />
                  {touched.email && errors.email && (
                    <HelixaText style={styles.errorText}>{errors.email}</HelixaText>
                  )}
                </View>

                <View style={styles.inputGroup}>
                  <HelixaText style={styles.inputLabel} weight="bold">
                    Password
                  </HelixaText>
                  <View
                    style={[
                      styles.passwordInputContainer,
                      touched.password && errors.password ? styles.inputError : null,
                    ]}>
                    <TextInput
                      style={styles.passwordInput}
                      placeholder="Min. 8 characters"
                      placeholderTextColor={colors.textMuted}
                      secureTextEntry={!showPassword}
                      value={values.password}
                      onChangeText={handleChange('password')}
                      onBlur={handleBlur('password')}
                    />
                    <Pressable
                      onPress={() => setShowPassword(!showPassword)}
                      style={styles.eyeIcon}>
                      <Feather
                        name={showPassword ? 'eye' : 'eye-off'}
                        size={20}
                        color={colors.textSecondary}
                      />
                    </Pressable>
                  </View>
                  {touched.password && errors.password && (
                    <HelixaText style={styles.errorText}>{errors.password}</HelixaText>
                  )}
                </View>

                <View style={styles.optionsRow}>
                  <Pressable
                    onPress={() => setRemember((r) => !r)}
                    style={styles.rememberRow}
                    hitSlop={8}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: remember }}
                    accessibilityLabel="Remember me">
                    <View style={[styles.checkbox, remember && styles.checkboxOn]}>
                      {remember ? <Feather name="check" size={12} color="#FFFFFF" /> : null}
                    </View>
                    <HelixaText style={styles.rememberText}>Remember me</HelixaText>
                  </Pressable>
                  <Pressable onPress={() => router.push('/(auth)/reset-password')} hitSlop={8}>
                    <HelixaText style={styles.forgotPasswordText} weight="bold">
                      Forgot password?
                    </HelixaText>
                  </Pressable>
                </View>
              </Reveal>

              <Reveal index={2}>
                <Button
                  title="Continue"
                  onPress={handleSubmit as any}
                  isLoading={isSubmitting}
                  style={styles.continueButtonSpacing}
                />
              </Reveal>
            </>
          )}
        </Formik>

        <Reveal index={3}>
          <View style={styles.signUpContainer}>
            <HelixaText style={styles.signUpText}>
              Don&apos;t have an account?{' '}
              <HelixaText
                style={styles.signUpTextBold}
                weight="bold"
                onPress={() => router.push('/(auth)/setup-profile')}>
                Sign Up
              </HelixaText>
            </HelixaText>
          </View>
        </Reveal>
      </KeyboardScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.bg,
    },
    scrollContent: {
      paddingHorizontal: 24,
      paddingTop: 16,
      paddingBottom: 40,
    },
    backButton: {
      width: 40,
      height: 40,
      justifyContent: 'center',
      marginBottom: 24,
    },
    heading: {
      fontSize: 24,
      lineHeight: 34,
      color: c.text,
      marginBottom: 6,
    },
    subtext: {
      fontSize: 15,
      color: c.textSecondary,
      lineHeight: 22,
      marginBottom: 36,
    },
    inputGroup: {
      marginBottom: 20,
    },
    inputLabel: {
      fontSize: 14,
      color: c.text,
      marginBottom: 8,
    },
    input: {
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 15,
      color: c.text,
      fontFamily: 'Helvetica Neue',
      backgroundColor: c.bgSoft,
    },
    passwordInputContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      backgroundColor: c.bgSoft,
    },
    passwordInput: {
      flex: 1,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 15,
      color: c.text,
      fontFamily: 'Helvetica Neue',
    },
    eyeIcon: {
      padding: 14,
    },
    optionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 32,
    },
    rememberRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    checkbox: {
      width: 18,
      height: 18,
      borderRadius: 4,
      borderWidth: 1.5,
      borderColor: c.textMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkboxOn: { backgroundColor: '#D62D88', borderColor: '#D62D88' },
    rememberText: { fontSize: 14, color: c.textSecondary },
    forgotPasswordText: {
      color: '#D62D88',
      fontSize: 14,
    },
    continueButtonSpacing: {
      marginBottom: 24,
    },
    inputError: {
      borderColor: '#EF4444',
    },
    errorText: {
      color: '#EF4444',
      fontSize: 12,
      marginTop: 4,
    },
    signUpContainer: {
      alignItems: 'center',
    },
    signUpText: {
      fontSize: 14,
      color: c.textSecondary,
    },
    signUpTextBold: {
      fontSize: 14,
      color: '#D62D88',
    },
  });
