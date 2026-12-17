import React, { forwardRef, useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, TextInputProps, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { HelixaText } from '../HelixaText';
import { useTheme } from '../../context/ThemeContext';
import { BRAND, type Palette } from '../../lib/theme';

interface Props extends TextInputProps {
  label?: string;
  /** Shown under the field, and outlines it in red. */
  error?: string | false;
  /** Adds the eye button that shows or hides the text. */
  secureToggle?: boolean;
  /** "muted" labels (e.g. "Which trimester are you in?") are grey, as in the design. */
  labelTone?: 'default' | 'muted';
  /** Inputs inside a grey card are white instead of grey. */
  variant?: 'filled' | 'onSurface';
}

export const FormField = forwardRef<TextInput, Props>(function FormField(
  {
    label,
    error,
    secureToggle,
    labelTone = 'default',
    variant = 'filled',
    style,
    onFocus,
    onBlur,
    ...input
  },
  ref
) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [hidden, setHidden] = useState(true);
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.wrap}>
      {label ? (
        <HelixaText style={[styles.label, labelTone === 'muted' && styles.labelMuted]}>
          {label}
        </HelixaText>
      ) : null}
      <View
        style={[
          styles.field,
          variant === 'onSurface' && styles.fieldOnSurface,
          focused && styles.fieldFocused,
          !!error && styles.fieldError,
        ]}>
        <TextInput
          {...input}
          ref={ref}
          style={[styles.input, style]}
          placeholderTextColor={colors.textMuted}
          secureTextEntry={secureToggle ? hidden : input.secureTextEntry}
          accessibilityLabel={input.accessibilityLabel ?? label}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
        />
        {secureToggle ? (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            hitSlop={10}
            style={styles.eye}
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}>
            <Feather name={hidden ? 'eye' : 'eye-off'} size={20} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <HelixaText style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </HelixaText>
      ) : null}
    </View>
  );
});

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    wrap: { gap: 10 },
    label: { fontSize: 16, color: c.text },
    labelMuted: { color: c.textSecondary, fontSize: 15 },
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 54,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.bgSoft,
      paddingHorizontal: 16,
    },
    fieldOnSurface: { backgroundColor: c.card },
    fieldFocused: { borderColor: BRAND.pink },
    fieldError: { borderColor: c.danger },
    input: {
      flex: 1,
      fontFamily: 'Helixa-Regular',
      fontSize: 16,
      color: c.text,
      paddingVertical: 14,
    },
    eye: { paddingLeft: 12 },
    error: { color: c.danger, fontSize: 13, marginTop: -4 },
  });
