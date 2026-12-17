import React, { useState, useRef } from 'react';
import {
  View,
  Pressable,
  TextInput,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { Button } from '../../components/Button';
import { Reveal } from '../../components/motion';
import { useVerifyEmail, useResendOtp, useAuth } from '../../hooks/useAuth';
import { getPostAuthRoute } from '../../lib/postAuthRoute';
import { useEffect } from 'react';

export default function VerifyScreen() {
  const { email, nextRoute, otpType = 'email_verification' } = useLocalSearchParams<{ email?: string, nextRoute?: string, otpType?: string }>();
  const [code, setCode] = useState(['', '', '', '']);
  const { mutateAsync: verifyEmail, isPending: isVerifying } = useVerifyEmail();
  const { mutateAsync: resendOtp } = useResendOtp();
  const inputs = useRef<Array<TextInput | null>>([]);
  const { user } = useAuth();

  useEffect(() => {
    if (user) {
      router.replace(getPostAuthRoute(user));
    }
  }, [user]);

  const handleCodeChange = (text: string, index: number) => {
    // Only allow numbers
    const digits = text.replace(/[^0-9]/g, '');

    // A pasted or autofilled code (iOS offers the one from Mail) arrives in one box as several digits:
    // spread it across the boxes from here. A single digit just fills this box.
    const spread = digits.length > 1 ? digits.slice(0, 4 - index).split('') : [digits];
    // Functional update: quick typing must not overwrite a digit with a stale copy of the code.
    setCode((prev) => {
      const next = [...prev];
      spread.forEach((d, i) => { next[index + i] = d; });
      return next;
    });

    // Auto-advance past what was filled
    if (digits) {
      const target = Math.min(index + spread.length, 3);
      if (target !== index) inputs.current[target]?.focus();
    }
  };

  const handleKeyPress = (e: any, index: number) => {
    // Handle backspace to go to previous input
    if (e.nativeEvent.key === 'Backspace' && !code[index] && index > 0) {
      inputs.current[index - 1]?.focus();
      setCode((prev) => {
        const next = [...prev];
        next[index - 1] = '';
        return next;
      });
    }
  };

  const isComplete = code.every(digit => digit.length === 1);

  const handleVerify = async () => {
    try {
      if (otpType === 'reset_password') {
        router.push({ pathname: nextRoute || '/', params: { email, otp: code.join('') } } as any);
        return;
      }

      const res = await verifyEmail({
        email,
        otp: code.join(''),
        type: 'email_verification'
      });

      // The backend only signs in when the code really matched. An email that is already verified gets a
      // plain success without a token: send them to sign in with their password.
      if (!res?.data?.token) {
        alert('Your email is already verified. Please sign in.');
        router.replace('/(auth)/login');
        return;
      }

      // Navigation is handled by the useEffect above when user context updates
    } catch (error: any) {
      console.error('Verification failed:', error.response?.data || error.message);
      // error.message carries the server's message, including the 429 "Too many wrong codes" one.
      alert(error?.message || 'Verification failed');
      if (error?.response?.status === 429) setCode(['', '', '', '']);
    }
  };

  const handleResend = async () => {
    try {
      await resendOtp({
        email,
        type: otpType
      });
      alert('OTP Resent successfully!');
    } catch (error: any) {
      console.error('Resend failed:', error.response?.data || error.message);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex1}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Feather name="chevron-left" size={28} color="black" />
          </Pressable>

          <Reveal index={0}>
            <CalText style={styles.heading}>Enter Verification Code</CalText>
            <HelixaText style={styles.subtext}>
              We sent a 4-digit code to {email || 'your email'}
            </HelixaText>
          </Reveal>

          <Reveal index={1}>
            <View style={styles.inputSection}>
              <HelixaText style={styles.inputLabel} weight="bold">Enter Code</HelixaText>

              <View style={styles.codeContainer}>
                {code.map((digit, index) => (
                  <TextInput
                    key={index}
                    ref={(ref) => { inputs.current[index] = ref; }}
                    style={[styles.boxInput, digit ? styles.boxInputFilled : null]}
                    keyboardType="number-pad"
                    // Room for a whole pasted code; handleCodeChange spreads it across the boxes.
                    maxLength={4}
                    // Lets iOS / Android offer the emailed code above the keyboard.
                    textContentType={index === 0 ? 'oneTimeCode' : 'none'}
                    autoComplete={index === 0 ? 'one-time-code' : 'off'}
                    value={digit}
                    onChangeText={(text) => handleCodeChange(text, index)}
                    onKeyPress={(e) => handleKeyPress(e, index)}
                    selectTextOnFocus
                  />
                ))}
              </View>
            </View>
          </Reveal>

          <Reveal index={2}>
            <Pressable onPress={handleResend} style={styles.resendContainer}>
              <HelixaText style={styles.resendText} weight="bold">Resend Code</HelixaText>
            </Pressable>

            <Button
              title="Verify"
              onPress={handleVerify}
              isLoading={isVerifying}
              disabled={!isComplete}
            />
          </Reveal>

        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  flex1: {
    flex: 1,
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
    fontSize: 28,
    lineHeight: 34,
    color: '#000000',
    marginBottom: 8,
  },
  subtext: {
    fontSize: 16,
    color: '#6B7280',
    lineHeight: 24,
    marginBottom: 32,
  },
  inputSection: {
    marginBottom: 24,
  },
  inputLabel: {
    fontSize: 15,
    color: '#000000',
    marginBottom: 16,
  },
  codeContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
  },
  boxInput: {
    width: 65,
    height: 65,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    fontSize: 24,
    textAlign: 'center',
    color: '#000000',
    fontFamily: 'Helvetica Neue',
    backgroundColor: '#F9FAFB',
  },
  boxInputFilled: {
    borderColor: '#D62D88',
    backgroundColor: '#FFFFFF',
  },
  resendContainer: {
    alignItems: 'flex-start',
    marginBottom: 40,
  },
  resendText: {
    color: '#D62D88',
    fontSize: 15,
  },
});
