import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { HelixaText } from '../HelixaText';
import { useTheme } from '../../context/ThemeContext';
import { BRAND } from '../../lib/theme';

/**
 * Pure-JS date and time fields (no native picker module, so no rebuild). Values are ISO calendar dates
 * ("2026-10-30") and "HH:MM" 24h times, which is what the API takes.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export const toIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fromIso = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
/** "30 Oct 2026", the format every LONI frame uses. */
export const formatDate = (s?: string | null) => {
  if (!s) return '';
  const d = fromIso(s.slice(0, 10));
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
export const formatTime = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

function FieldShell({ label, value, placeholder, icon, onPress, error }: {
  label: string; value: string; placeholder: string; icon: keyof typeof Feather.glyphMap; onPress: () => void; error?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ marginBottom: 16 }}>
      <HelixaText style={{ fontSize: 14, color: colors.text, marginBottom: 8 }}>{label}</HelixaText>
      <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${value || placeholder}`}
        style={[styles.field, { borderColor: error ? colors.danger : colors.border, backgroundColor: colors.bgSoft }]}>
        <HelixaText style={{ flex: 1, fontSize: 16, color: value ? colors.text : colors.textMuted }}>{value || placeholder}</HelixaText>
        <Feather name={icon} size={18} color={colors.textSecondary} />
      </TouchableOpacity>
      {!!error && <HelixaText style={{ color: colors.danger, fontSize: 12, marginTop: 6 }}>{error}</HelixaText>}
    </View>
  );
}

interface DateFieldProps {
  label: string;
  value: string | null;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  error?: string;
}

export function DateField({ label, value, onChange, min, max, placeholder = 'Select a date', error }: DateFieldProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <FieldShell label={label} value={formatDate(value)} placeholder={placeholder} icon="calendar" onPress={() => setOpen(true)} error={error} />
      <CalendarModal visible={open} value={value} min={min} max={max} title={label}
        onClose={() => setOpen(false)} onPick={(iso) => { onChange(iso); setOpen(false); }} />
    </>
  );
}

function CalendarModal({ visible, value, min, max, title, onClose, onPick }: {
  visible: boolean; value: string | null; min?: string; max?: string; title: string; onClose: () => void; onPick: (iso: string) => void;
}) {
  const { colors } = useTheme();
  const startOf = () => {
    const d = value ? fromIso(value) : min && fromIso(min) > new Date() ? fromIso(min) : max && fromIso(max) < new Date() ? fromIso(max) : new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  };
  const [cursor, setCursor] = useState(startOf);
  // Open on the month that matters now (the value, or the first allowed month), not the one from first render:
  // "Latest due date" only allows days after the earliest one, which can be months ahead.
  useEffect(() => {
    if (visible) setCursor(startOf());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  const cells = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1).getDay();
    const days = new Date(cursor.y, cursor.m + 1, 0).getDate();
    return [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  }, [cursor]);
  const step = (n: number) => setCursor((c) => {
    const d = new Date(c.y, c.m + n, 1);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const isoOf = (day: number) => toIso(new Date(cursor.y, cursor.m, day));
  const outOfRange = (iso: string) => (!!min && iso < min) || (!!max && iso > max);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} onPress={onClose} />
      <View style={styles.center} pointerEvents="box-none">
        <View style={[styles.card, { backgroundColor: colors.bg }]}>
          <HelixaText weight="bold" style={{ fontSize: 16, color: colors.text, marginBottom: 12 }}>{title}</HelixaText>
          <View style={styles.monthRow}>
            <TouchableOpacity onPress={() => step(-1)} hitSlop={10} accessibilityLabel="Previous month">
              <Feather name="chevron-left" size={22} color={colors.text} />
            </TouchableOpacity>
            <HelixaText weight="bold" style={{ fontSize: 16, color: colors.text }}>{MONTHS[cursor.m]} {cursor.y}</HelixaText>
            <TouchableOpacity onPress={() => step(1)} hitSlop={10} accessibilityLabel="Next month">
              <Feather name="chevron-right" size={22} color={colors.text} />
            </TouchableOpacity>
          </View>
          <View style={styles.grid}>
            {WEEKDAYS.map((d, i) => (
              <View key={`h${i}`} style={styles.cell}><HelixaText style={{ color: colors.textMuted, fontSize: 12 }}>{d}</HelixaText></View>
            ))}
            {cells.map((day, i) => {
              if (day == null) return <View key={`e${i}`} style={styles.cell} />;
              const iso = isoOf(day);
              const selected = iso === value;
              const disabled = outOfRange(iso);
              return (
                <TouchableOpacity key={iso} style={styles.cell} disabled={disabled} onPress={() => onPick(iso)}
                  accessibilityLabel={formatDate(iso)} accessibilityState={{ selected, disabled }}>
                  <View style={[styles.day, selected && { backgroundColor: BRAND.pink }]}>
                    <HelixaText style={{ fontSize: 14, color: selected ? '#FFF' : disabled ? colors.textMuted : colors.text, opacity: disabled ? 0.4 : 1 }}>
                      {day}
                    </HelixaText>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** A dropdown-style field over a fixed list (weeks pregnant, "6 hours ago", time of day). */
export function SelectField<T extends string | number>({ label, value, options, onChange, placeholder = 'Select', icon = 'chevron-down' }: {
  label: string; value: T | null; options: { value: T; label: string }[]; onChange: (v: T) => void; placeholder?: string;
  icon?: keyof typeof Feather.glyphMap;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <>
      <FieldShell label={label} value={current?.label ?? ''} placeholder={placeholder} icon={icon} onPress={() => setOpen(true)} />
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} onPress={() => setOpen(false)} />
        <View style={styles.center} pointerEvents="box-none">
          <View style={[styles.card, { backgroundColor: colors.bg, maxHeight: '70%' }]}>
            <HelixaText weight="bold" style={{ fontSize: 16, color: colors.text, marginBottom: 8 }}>{label}</HelixaText>
            <ScrollView>
              {options.map((o) => {
                const selected = o.value === value;
                return (
                  <TouchableOpacity key={String(o.value)} onPress={() => { onChange(o.value); setOpen(false); }}
                    style={[styles.option, selected && { backgroundColor: colors.primarySoft }]} accessibilityState={{ selected }}>
                    <HelixaText style={{ fontSize: 15, color: colors.text }}>{o.label}</HelixaText>
                    {selected && <Feather name="check" size={18} color={BRAND.pink} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

/** Every 15 minutes of the day, labelled "2:30 PM". */
export const TIME_OPTIONS = Array.from({ length: 96 }, (_, i) => {
  const v = `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`;
  return { value: v, label: formatTime(v) };
});

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, paddingHorizontal: 16, height: 54 },
  center: { flex: 1, justifyContent: 'center', padding: 24 },
  card: { borderRadius: 24, padding: 20 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  day: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 12, borderRadius: 12 },
});
