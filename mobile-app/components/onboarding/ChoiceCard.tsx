import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { HelixaText } from '../HelixaText';
import { PressableScale } from '../motion';
import { useTheme } from '../../context/ThemeContext';
import { BRAND, type Palette } from '../../lib/theme';

interface Props {
  title: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
  /** Smaller, single-line chip (trimester picker). */
  compact?: boolean;
}

/** One answer of a single-choice question: a card with a radio that turns into a pink check when chosen. */
export function ChoiceCard({ title, subtitle, selected, onPress, compact }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.98}
      style={[styles.card, compact && styles.compact, selected && styles.selected]}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}>
      <View style={styles.row}>
        <HelixaText style={styles.title} numberOfLines={1}>
          {title}
        </HelixaText>
        <View style={[styles.radio, selected && styles.radioOn]}>
          {selected ? <Feather name="check" size={12} color="#FFFFFF" /> : null}
        </View>
      </View>
      {subtitle ? <HelixaText style={styles.subtitle}>{subtitle}</HelixaText> : null}
    </PressableScale>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: {
      flex: 1,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 14,
      backgroundColor: c.card,
      paddingHorizontal: 16,
      paddingVertical: 16,
      gap: 10,
    },
    compact: { paddingVertical: 14, justifyContent: 'center' },
    selected: { borderColor: BRAND.pink },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    title: { fontSize: 16, color: c.text, flexShrink: 1 },
    subtitle: { fontSize: 14, color: c.textSecondary },
    radio: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 1.5,
      borderColor: c.textMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioOn: { backgroundColor: BRAND.pink, borderColor: BRAND.pink },
  });
