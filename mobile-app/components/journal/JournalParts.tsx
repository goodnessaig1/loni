import React, { useEffect } from 'react';
import { Platform, TextStyle, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as SecureStore from 'expo-secure-store';
import type { JournalStyle } from '../../api/maternal';
import type { Palette } from '../../lib/theme';
import { BRAND } from '../../lib/theme';
import { useTheme } from '../../context/ThemeContext';

export const TITLE_MAX = 120;
export const BODY_MAX = 20000;

export const DEFAULT_STYLE: JournalStyle = { color: 'default', font: 'Nunito', weight: 'Medium', size: 16, align: 'left' };

// ---- "seen the intro" flag (same storage as the onboarding intro flag) ------------------------------------

const INTRO_KEY = 'journal.introSeen';

export async function hasSeenJournalIntro(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(INTRO_KEY)) === '1';
  } catch {
    return false;
  }
}

export async function markJournalIntroSeen(): Promise<void> {
  try {
    await SecureStore.setItemAsync(INTRO_KEY, '1');
  } catch {
    /* worst case she sees the intro once more */
  }
}

// ---- dates ------------------------------------------------------------------------------------------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const parse = (s?: string | null) => {
  const d = s ? new Date(s) : new Date();
  return Number.isNaN(d.getTime()) ? new Date() : d;
};

/** List rows: "30 jun, 2026". */
export const listDate = (s: string) => {
  const d = parse(s);
  return `${d.getDate()} ${MONTHS[d.getMonth()].toLowerCase()}, ${d.getFullYear()}`;
};

/** Editor: "Tue, 22 Oct 24". */
export const editorDate = (s?: string | null) => {
  const d = parse(s);
  return `${DAYS[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
};

export const isNewEntry = (createdAt: string) => Date.now() - parse(createdAt).getTime() < 24 * 3600_000;

// ---- note style -> text style ------------------------------------------------------------------------------

export const SWATCHES: { key: JournalStyle['color']; hex: string | null; label: string }[] = [
  { key: 'default', hex: null, label: 'Default' },
  { key: 'white', hex: '#FFFFFF', label: 'White' },
  { key: 'blue', hex: '#3B82F6', label: 'Blue' },
  { key: 'teal', hex: '#14B8A6', label: 'Teal' },
  { key: 'yellow', hex: '#FACC15', label: 'Yellow' },
  { key: 'orange', hex: '#F97316', label: 'Orange' },
];

const SERIF = Platform.select({ ios: 'Georgia', default: 'serif' });

/**
 * Nunito is not bundled: the app's own Helixa stands in for it. Only Helixa Light/Regular/Bold are loaded,
 * so the three weights map onto those (custom font files ignore `fontWeight`).
 */
export function noteTextStyle(style: JournalStyle, colors: Palette, isDark: boolean): TextStyle {
  const swatch = SWATCHES.find((s) => s.key === style.color)?.hex ?? null;
  const out: TextStyle = {
    fontSize: style.size,
    lineHeight: Math.round(style.size * 1.5),
    textAlign: style.align,
    color: swatch ?? colors.text,
  };
  // White text on a light page would vanish: keep a soft outline so it stays readable.
  if (style.color === 'white' && !isDark) {
    out.textShadowColor = 'rgba(0,0,0,0.45)';
    out.textShadowRadius = 2;
    out.textShadowOffset = { width: 0, height: 0 };
  }
  if (style.font === 'Nunito') {
    out.fontFamily = style.weight === 'Bold' ? 'Helixa-Bold' : style.weight === 'Medium' ? 'Helixa-Regular' : 'Helixa-Light';
  } else {
    if (style.font === 'Serif') out.fontFamily = SERIF;
    out.fontWeight = style.weight === 'Bold' ? '700' : style.weight === 'Medium' ? '500' : '400';
  }
  return out;
}

// ---- illustrations (icon compositions; no bundled artwork fits) --------------------------------------------

export function JournalIllustration({ size = 220 }: { size?: number }) {
  const { isDark } = useTheme();
  const lilac = isDark ? '#2A2340' : '#EFE9FF';
  const pink = isDark ? '#3A1830' : '#FDEAF4';
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: lilac }} />
      <View style={{ position: 'absolute', width: size * 0.66, height: size * 0.66, borderRadius: size, backgroundColor: pink }} />
      <MaterialCommunityIcons name="book-open-page-variant" size={size * 0.42} color={BRAND.pink} />
      <View style={[bubble(size * 0.2), { top: size * 0.1, right: size * 0.12, backgroundColor: '#FFE8C2' }]}>
        <Feather name="heart" size={size * 0.09} color="#E8890C" />
      </View>
      <View style={[bubble(size * 0.18), { bottom: size * 0.12, left: size * 0.1, backgroundColor: '#D7F5E8' }]}>
        <Feather name="edit-3" size={size * 0.08} color="#0F9F6E" />
      </View>
      <View style={[bubble(size * 0.15), { top: size * 0.2, left: size * 0.08, backgroundColor: '#DCE7FF' }]}>
        <Feather name="star" size={size * 0.07} color={BRAND.nurseBlue} />
      </View>
    </View>
  );
}

const bubble = (s: number) => ({
  position: 'absolute' as const,
  width: s,
  height: s,
  borderRadius: s / 2,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
});

export function BookIllustration({ size = 160 }: { size?: number }) {
  const { isDark } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: isDark ? '#2A2340' : '#EFE9FF', alignItems: 'center', justifyContent: 'center' }}>
      <MaterialCommunityIcons name="notebook-outline" size={size * 0.5} color={isDark ? '#B9A7FF' : '#6D4FD8'} />
    </View>
  );
}

// ---- skeleton row -----------------------------------------------------------------------------------------

export function SkeletonRow() {
  const { colors } = useTheme();
  const o = useSharedValue(0.5);
  useEffect(() => {
    o.value = withRepeat(withTiming(1, { duration: 700 }), -1, true);
  }, [o]);
  const pulse = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.divider },
        pulse,
      ]}
    >
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.placeholder }} />
      <View style={{ flex: 1, gap: 8 }}>
        <View style={{ width: '60%', height: 12, borderRadius: 6, backgroundColor: colors.placeholder }} />
        <View style={{ width: '35%', height: 10, borderRadius: 5, backgroundColor: colors.placeholder }} />
      </View>
      <View style={{ width: 52, height: 26, borderRadius: 13, backgroundColor: colors.placeholder }} />
    </Animated.View>
  );
}
