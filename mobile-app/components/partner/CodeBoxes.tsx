import React, { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { HelixaText } from '../HelixaText';
import { useTheme } from '../../context/ThemeContext';
import { BRAND, type Palette } from '../../lib/theme';

interface Props {
  value: string;
  onChange: (code: string) => void;
  length?: number;
  error?: string | false;
  autoFocus?: boolean;
}

/**
 * Figma "Verify Your Identity": the code as separate boxes. One hidden TextInput holds the digits, so
 * paste and iOS/Android one-time-code autofill work; the boxes only draw it.
 */
export function CodeBoxes({ value, onChange, length = 4, error, autoFocus }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const input = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, length - 1);

  return (
    <View>
      <Pressable
        style={styles.row}
        onPress={() => input.current?.focus()}
        accessibilityRole="button"
        accessibilityLabel={`Enter the ${length}-digit code`}>
        {Array.from({ length }, (_, i) => (
          <View
            key={i}
            style={[
              styles.box,
              focused && i === active && styles.boxActive,
              !!error && styles.boxError,
            ]}>
            <HelixaText style={styles.digit} weight="bold">
              {value[i] ?? ''}
            </HelixaText>
          </View>
        ))}
      </Pressable>
      <TextInput
        ref={input}
        value={value}
        onChangeText={(t) => onChange(t.replace(/\D/g, '').slice(0, length))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={length}
        autoFocus={autoFocus}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={styles.hidden}
        caretHidden
      />
      {error ? <HelixaText style={styles.error}>{error}</HelixaText> : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: { flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
    box: {
      flex: 1,
      height: 64,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.bgSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    boxActive: { borderColor: BRAND.pink },
    boxError: { borderColor: c.danger },
    digit: { fontSize: 24, color: c.text },
    hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
    error: { color: c.danger, fontSize: 13, marginTop: 8 },
  });
