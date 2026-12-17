import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { CalText } from '../CalText';
import { HelixaText } from '../HelixaText';
import { KeyboardScrollView } from '../KeyboardAvoid';
import { Reveal } from '../motion';
import { useTheme } from '../../context/ThemeContext';
import type { Palette } from '../../lib/theme';

interface Props {
  title: string;
  subtitle?: string;
  /** Defaults to going back; pass `null` to hide the back button (e.g. after the account exists). */
  onBack?: (() => void) | null;
  children: React.ReactNode;
  /** Actions under the form (primary button, "Skip for now"). They scroll with the content, as in the design. */
  footer?: React.ReactNode;
}

/** Shared frame of the form steps (profile, emergency contacts): back chevron, title, subtitle, form, actions. */
export function OnboardingLayout({ title, subtitle, onBack, children, footer }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const handleBack = onBack === undefined ? () => router.back() : onBack;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <KeyboardScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <Reveal index={0}>
          {handleBack ? (
            <Pressable
              onPress={handleBack}
              style={styles.back}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Go back">
              <Feather name="chevron-left" size={28} color={colors.text} />
            </Pressable>
          ) : (
            <View style={styles.backSpacer} />
          )}
          <CalText style={styles.title} accessibilityRole="header">
            {title}
          </CalText>
          {subtitle ? <HelixaText style={styles.subtitle}>{subtitle}</HelixaText> : null}
        </Reveal>

        <Reveal index={1} style={styles.body}>
          {children}
        </Reveal>

        {footer ? (
          <Reveal index={2} style={styles.footer}>
            {footer}
          </Reveal>
        ) : null}
      </KeyboardScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },
    content: { flexGrow: 1, paddingHorizontal: 24, paddingBottom: 32 },
    back: {
      marginTop: 8,
      marginBottom: 28,
      width: 40,
      height: 40,
      justifyContent: 'center',
      marginLeft: -8,
    },
    backSpacer: { height: 48 },
    title: { fontSize: 26, lineHeight: 32, color: c.text },
    subtitle: { fontSize: 15, lineHeight: 21, color: c.textSecondary, marginTop: 8, maxWidth: 320 },
    body: { marginTop: 32, gap: 20 },
    footer: { marginTop: 36, gap: 16 },
  });
