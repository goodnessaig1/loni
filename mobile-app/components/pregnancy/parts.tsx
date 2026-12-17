import React from 'react';
import { Linking, Platform, TouchableOpacity, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { router } from 'expo-router';
import { HelixaText } from '../HelixaText';
import { PressableScale } from '../motion';
import { useTheme } from '../../context/ThemeContext';
import { BRAND } from '../../lib/theme';
import { fromIso, toIso } from '../maternal/DateField';
import type { SavedHospital } from '../../api/maternal';

/** Shared bits for the pregnant mother's journey screens (app/pregnancy/*, app/pregnancy-status.tsx). */

export const errorMessage = (e: unknown, fallback = 'Something went wrong. Please try again.') =>
  (e as { message?: string } | null)?.message || fallback;

export const addDays = (iso: string, n: number) => {
  const d = fromIso(iso);
  return toIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};
/** Whole calendar days from a to b (b - a). */
export const daysBetween = (a: string, b: string) => {
  const x = fromIso(a);
  const y = fromIso(b);
  return Math.round((Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()) - Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())) / 86_400_000);
};

/** Chevron back button, as on the care screens. */
export function BackButton({ onPress = () => router.back(), color }: { onPress?: () => void; color?: string }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityLabel="Go back"
      style={{ width: 44, height: 44, justifyContent: 'center' }}>
      <Feather name="chevron-left" size={28} color={color ?? colors.text} />
    </TouchableOpacity>
  );
}

export function RadioRow({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected }} activeOpacity={0.7}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: selected ? BRAND.pink : colors.textMuted,
        alignItems: 'center', justifyContent: 'center' }}>
        {selected && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: BRAND.pink }} />}
      </View>
      <HelixaText style={{ flex: 1, fontSize: 15, color: colors.text }}>{label}</HelixaText>
    </TouchableOpacity>
  );
}

/** Two-option answer pill (Later / Already done, Yes / Still thinking). */
export function ChoicePill({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected }} activeOpacity={0.8}
      style={{ flex: 1, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
        borderColor: selected ? BRAND.pink : colors.border, backgroundColor: selected ? colors.primarySoft : colors.bgSoft }}>
      <HelixaText weight={selected ? 'bold' : 'regular'} style={{ fontSize: 14, color: selected ? BRAND.pink : colors.text }}>{label}</HelixaText>
    </TouchableOpacity>
  );
}

export function PlusTag() {
  return (
    <View style={{ backgroundColor: BRAND.amber, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
      <HelixaText weight="bold" style={{ fontSize: 10, color: '#1B1B1F' }}>LONI PLUS</HelixaText>
    </View>
  );
}

/** Full-width pill button with explicit colours (the green / black / outline buttons in the frames). */
export function PillButton({ label, onPress, bg, fg, border, disabled, loading, accessibilityLabel }: {
  label: string; onPress: () => void; bg: string; fg: string; border?: string; disabled?: boolean; loading?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <PressableScale onPress={onPress} disabled={disabled || loading} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      style={{ height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: bg,
        borderWidth: border ? 1 : 0, borderColor: border, opacity: disabled ? 0.5 : 1 }}>
      <HelixaText weight="bold" style={{ fontSize: 15, color: fg }}>{loading ? 'Please wait…' : label}</HelixaText>
    </PressableScale>
  );
}

export const callNurse = () => router.push('/nurse/connecting');
export const openAiChat = () => router.push('/chat/conversation');

/** "Would you like to call a LONI nurse?" card (sensitive response / warning signs). */
export function NurseCallCard({ title = 'Would you like to call a LONI nurse?', subtitle = 'Initiate a call with a nurse', withAiChat }: {
  title?: string; subtitle?: string; withAiChat?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ borderRadius: 20, padding: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.divider }}>
      <HelixaText weight="bold" style={{ fontSize: 16, color: colors.text }}>{title}</HelixaText>
      {!!subtitle && <HelixaText style={{ fontSize: 13, color: colors.textSecondary, marginTop: 4 }}>{subtitle}</HelixaText>}
      <View style={{ marginTop: 16, gap: 10 }}>
        <PillButton label="📞 Talk to a Nurse" onPress={callNurse} bg={BRAND.nurseBlue} fg="#FFFFFF" accessibilityLabel="Talk to a Nurse" />
        {withAiChat && <PillButton label="✦ AI Chat Bot" onPress={openAiChat} bg={colors.blush} fg={BRAND.pink} accessibilityLabel="Open the AI chat" />}
      </View>
    </View>
  );
}

export const primaryHospital = (list?: SavedHospital[]) => list?.find((h) => h.is_primary) ?? list?.[0] ?? null;

export function openDirections(h: SavedHospital) {
  const coords = h.lat != null && h.lng != null ? `${h.lat},${h.lng}` : null;
  const dest = coords ?? encodeURIComponent([h.name, h.address].filter(Boolean).join(', '));
  const url = Platform.OS === 'ios'
    ? `http://maps.apple.com/?daddr=${dest}`
    : `https://www.google.com/maps/dir/?api=1&destination=${dest}${h.place_id ? `&destination_place_id=${h.place_id}` : ''}`;
  Linking.openURL(url).catch(() => {});
}

/** Her primary hospital with a Directions button (danger response). */
export function HospitalCard({ hospital }: { hospital: SavedHospital }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, padding: 14, backgroundColor: colors.card,
      borderWidth: 1, borderColor: colors.divider }}>
      <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Feather name="plus-square" size={20} color={BRAND.pink} />
      </View>
      <View style={{ flex: 1 }}>
        <HelixaText weight="bold" style={{ fontSize: 14, color: colors.text }} numberOfLines={1}>{hospital.name}</HelixaText>
        {!!hospital.address && <HelixaText style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }} numberOfLines={2}>{hospital.address}</HelixaText>}
      </View>
      <TouchableOpacity onPress={() => openDirections(hospital)} accessibilityRole="button" accessibilityLabel={`Directions to ${hospital.name}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 36, borderRadius: 18, backgroundColor: BRAND.pink }}>
        <Feather name="navigation" size={14} color="#FFFFFF" />
        <HelixaText weight="bold" style={{ fontSize: 12, color: '#FFFFFF' }}>Directions</HelixaText>
      </TouchableOpacity>
    </View>
  );
}

/** Approximate fetal medians by week (mirror of backend content.FETAL), for previewing other days locally. */
const FETAL: Record<number, [number, number]> = {
  8: [1.6, 1], 9: [2.3, 2], 10: [3.1, 4], 11: [4.1, 7], 12: [5.4, 14], 13: [7.4, 23], 14: [8.7, 43], 15: [10.1, 70],
  16: [11.6, 100], 17: [13.0, 140], 18: [14.2, 190], 19: [15.3, 240], 20: [25.6, 300], 21: [26.7, 360], 22: [27.8, 430],
  23: [28.9, 501], 24: [30.0, 600], 25: [34.6, 660], 26: [35.6, 760], 27: [36.6, 875], 28: [37.6, 1005], 29: [38.6, 1153],
  30: [39.9, 1319], 31: [41.1, 1502], 32: [42.4, 1702], 33: [43.7, 1918], 34: [45.0, 2146], 35: [46.2, 2383],
  36: [47.4, 2622], 37: [48.6, 2859], 38: [49.8, 3083], 39: [50.7, 3288], 40: [51.2, 3462],
};
export const fetalAt = (week: number): { length_cm: number | null; weight_g: number | null } => {
  if (week < 8) return { length_cm: null, weight_g: null };
  const [length_cm, weight_g] = FETAL[Math.min(week, 40)];
  return { length_cm, weight_g };
};
