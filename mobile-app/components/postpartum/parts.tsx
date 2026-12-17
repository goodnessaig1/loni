import React from 'react';
import { Pressable, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import { HelixaText } from '../HelixaText';
import { PressableScale } from '../motion';
import { useTheme } from '../../context/ThemeContext';
import { BRAND } from '../../lib/theme';
import type { Level } from '../../api/maternal';
import type { Option } from './content';

/** Round bordered back button, centred title, optional right-hand actions (pregnancy-status header). */
export function ScreenHeader({ title, right, onBack }: { title?: string; right?: React.ReactNode; onBack?: () => void }) {
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack ?? (() => router.back())} accessibilityRole="button" accessibilityLabel="Go back"
        style={[styles.round, { borderColor: colors.border, backgroundColor: colors.bg }]}>
        <Feather name="arrow-left" size={22} color={colors.text} />
      </Pressable>
      {title ? <HelixaText weight="bold" style={{ fontSize: 18, color: colors.text }}>{title}</HelixaText> : <View />}
      <View style={{ flexDirection: 'row', gap: 8, minWidth: 40, justifyContent: 'flex-end' }}>{right}</View>
    </View>
  );
}

export function HeaderIcon({ icon, label, onPress }: { icon: keyof typeof Feather.glyphMap; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={[styles.round, { borderColor: colors.border, backgroundColor: colors.bg }]}>
      <Feather name={icon} size={18} color={colors.text} />
    </Pressable>
  );
}

/** Pink ✓ when done, otherwise a chevron. */
export function CheckinRow({ title, subtitle, done, onPress, first }: {
  title: string; subtitle: string; done: boolean; onPress: () => void; first?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}. ${done ? 'Done' : 'Not done yet'}`}
      style={[styles.row, { borderTopWidth: first ? 0 : 1, borderTopColor: colors.divider }]}>
      <View style={{ flex: 1 }}>
        <HelixaText weight="bold" style={{ fontSize: 15, color: colors.text }}>{title}</HelixaText>
        <HelixaText style={{ fontSize: 13, color: colors.textSecondary, marginTop: 3 }}>{subtitle}</HelixaText>
      </View>
      {done ? (
        <View style={styles.doneDot}><Feather name="check" size={14} color="#FFF" /></View>
      ) : (
        <Feather name="chevron-right" size={20} color={colors.textMuted} />
      )}
    </TouchableOpacity>
  );
}

/** Single-choice answer card. */
export function RadioCard({ option, selected, onPress }: { option: Option; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <PressableScale onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={option.label}
      style={[styles.radio, { borderColor: selected ? BRAND.pink : colors.border, backgroundColor: selected ? colors.primarySoft : colors.card }]}>
      <HelixaText style={{ flex: 1, fontSize: 15, color: colors.text }}>{option.label}</HelixaText>
      <View style={[styles.radioOuter, { borderColor: selected ? BRAND.pink : colors.textMuted }]}>
        {selected && <View style={styles.radioInner} />}
      </View>
    </PressableScale>
  );
}

/** Multi-choice chip with a checkbox. */
export function CheckChip({ option, selected, onPress }: { option: Option; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <PressableScale onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} accessibilityLabel={option.label}
      style={[styles.chip, { borderColor: selected ? BRAND.pink : colors.border, backgroundColor: selected ? colors.primarySoft : colors.card }]}>
      <View style={[styles.box, { borderColor: selected ? BRAND.pink : colors.textMuted, backgroundColor: selected ? BRAND.pink : 'transparent' }]}>
        {selected && <Feather name="check" size={12} color="#FFF" />}
      </View>
      <HelixaText style={{ fontSize: 14, color: colors.text, flexShrink: 1 }}>{option.label}</HelixaText>
    </PressableScale>
  );
}

/** 1-5 rest scale with end labels. */
export function RestScale({ value, onChange, low, high }: { value: number | null; onChange: (n: number) => void; low: string; high: string }) {
  const { colors } = useTheme();
  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {[1, 2, 3, 4, 5].map((n) => {
          const selected = value === n;
          return (
            <PressableScale key={n} onPress={() => onChange(n)} accessibilityRole="radio" accessibilityState={{ selected }}
              accessibilityLabel={`${n} of 5${n === 1 ? `, ${low}` : n === 5 ? `, ${high}` : ''}`}
              style={[styles.scale, { borderColor: selected ? BRAND.pink : colors.border, backgroundColor: selected ? BRAND.pink : colors.card }]}>
              <HelixaText weight="bold" style={{ fontSize: 16, color: selected ? '#FFF' : colors.text }}>{n}</HelixaText>
            </PressableScale>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
        <HelixaText style={{ fontSize: 12, color: colors.textSecondary }}>{low}</HelixaText>
        <HelixaText style={{ fontSize: 12, color: colors.textSecondary }}>{high}</HelixaText>
      </View>
    </View>
  );
}

export const NOTES_MAX = 1000;
export function NotesField({ value, onChange, placeholder }: { value: string; onChange: (s: string) => void; placeholder: string }) {
  const { colors } = useTheme();
  return (
    <View>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.textMuted}
        multiline maxLength={NOTES_MAX} textAlignVertical="top"
        style={[styles.notes, { borderColor: colors.border, backgroundColor: colors.bgSoft, color: colors.text }]} />
      <HelixaText style={{ fontSize: 11, color: colors.textMuted, alignSelf: 'flex-end', marginTop: 4 }}>{value.length}/{NOTES_MAX}</HelixaText>
    </View>
  );
}

/** Pink pill "📞 Talk To A Nurse". */
export function NurseButton({ onPress, style }: { onPress: () => void; style?: object }) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel="Talk to a nurse" style={[styles.nurseBtn, style]}>
      <Feather name="phone" size={16} color="#FFF" />
      <HelixaText weight="bold" style={{ color: '#FFF', fontSize: 15 }}>Talk To A Nurse</HelixaText>
    </PressableScale>
  );
}

/** Safety banner for a flagged check-in. danger = act now; attention = a nurse is recommended. */
export function LevelBanner({ level, onCall }: { level: Level; onCall: () => void }) {
  const { colors } = useTheme();
  if (level === 'ok') return null;
  const danger = level === 'danger';
  return (
    <View accessibilityRole="alert" style={[styles.banner, {
      backgroundColor: danger ? colors.dangerSoft : colors.primarySoft,
      borderColor: danger ? colors.dangerBorder : 'transparent',
    }]}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <Feather name={danger ? 'alert-triangle' : 'heart'} size={20} color={danger ? colors.danger : BRAND.pink} style={{ marginTop: 1 }} />
        <View style={{ flex: 1 }}>
          <HelixaText weight="bold" style={{ fontSize: 15, color: danger ? colors.dangerText : colors.text }}>
            {danger ? 'Some of your answers may need attention now' : 'We recommend talking to a nurse'}
          </HelixaText>
          <HelixaText style={{ fontSize: 13, lineHeight: 19, marginTop: 4, color: danger ? colors.dangerText : colors.textSecondary }}>
            {danger
              ? 'Please contact a health facility or call a LONI nurse now.'
              : 'Some of your answers suggest a quick chat with a LONI nurse could help.'}
          </HelixaText>
        </View>
      </View>
      <TouchableOpacity onPress={onCall} accessibilityRole="button" accessibilityLabel="Call a nurse"
        style={[styles.bannerBtn, { backgroundColor: danger ? colors.danger : BRAND.pink }]}>
        <Feather name="phone" size={14} color="#FFF" />
        <HelixaText weight="bold" style={{ color: '#FFF', fontSize: 14 }}>Call a nurse</HelixaText>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 12 },
  round: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  doneDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: BRAND.pink, alignItems: 'center', justifyContent: 'center' },
  radio: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 15, marginBottom: 10 },
  radioOuter: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: BRAND.pink },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, maxWidth: '100%' },
  box: { width: 18, height: 18, borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  scale: { flex: 1, height: 48, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  notes: { minHeight: 110, borderWidth: 1, borderRadius: 14, padding: 14, fontSize: 15, fontFamily: 'Helixa-Regular' },
  nurseBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: BRAND.pink, borderRadius: 999, paddingVertical: 15 },
  banner: { borderRadius: 18, padding: 16, borderWidth: 1, marginBottom: 20 },
  bannerBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10, marginTop: 12, marginLeft: 30 },
});
