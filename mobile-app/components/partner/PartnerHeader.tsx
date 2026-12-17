import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import { CalText } from '../CalText';
import { useTheme } from '../../context/ThemeContext';

/** Back chevron + centred title, as on the partner sub-screens (Notification centre, Settings, Support). */
export function PartnerHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.header}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(partner)' as any))}
        style={styles.side}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Go back">
        <Feather name="chevron-left" size={28} color={colors.text} />
      </Pressable>
      <CalText style={[styles.title, { color: colors.text }]} accessibilityRole="header" numberOfLines={1}>
        {title}
      </CalText>
      <View style={styles.side}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 21, paddingTop: 12, paddingBottom: 8 },
  side: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 20, flex: 1, textAlign: 'center' },
});
