import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, TouchableOpacity, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { HelixaText } from '../HelixaText';
import { formatDate, fromIso, toIso } from '../maternal/DateField';
import { useTheme } from '../../context/ThemeContext';
import { BRAND } from '../../lib/theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** A month calendar in a centred card: pick a day to preview on the postpartum timeline. */
export function DayPicker({ visible, value, min, onClose, onPick }: {
  visible: boolean; value: string; min?: string; onClose: () => void; onPick: (iso: string) => void;
}) {
  const { colors } = useTheme();
  const [cursor, setCursor] = useState(() => ({ y: fromIso(value).getFullYear(), m: fromIso(value).getMonth() }));
  useEffect(() => {
    if (visible) setCursor({ y: fromIso(value).getFullYear(), m: fromIso(value).getMonth() });
  }, [visible, value]);
  const cells = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1).getDay();
    const days = new Date(cursor.y, cursor.m + 1, 0).getDate();
    return [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)] as (number | null)[];
  }, [cursor]);
  const step = (n: number) => setCursor((c) => {
    const d = new Date(c.y, c.m + n, 1);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const today = toIso(new Date());

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.center} pointerEvents="box-none">
        <View style={[styles.card, { backgroundColor: colors.bg }]}>
          <HelixaText weight="bold" style={{ fontSize: 16, color: colors.text, marginBottom: 12 }}>Preview a day</HelixaText>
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
              const iso = toIso(new Date(cursor.y, cursor.m, day));
              const selected = iso === value;
              const disabled = !!min && iso < min;
              return (
                <TouchableOpacity key={iso} style={styles.cell} disabled={disabled} onPress={() => onPick(iso)}
                  accessibilityLabel={formatDate(iso)} accessibilityState={{ selected, disabled }}>
                  <View style={[styles.day, selected && { backgroundColor: BRAND.pink }, !selected && iso === today && { borderWidth: 1, borderColor: BRAND.pink }]}>
                    <HelixaText style={{ fontSize: 14, color: selected ? '#FFF' : colors.text, opacity: disabled ? 0.35 : 1 }}>{day}</HelixaText>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
          <TouchableOpacity onPress={() => onPick(today)} style={{ alignSelf: 'center', marginTop: 8, padding: 8 }} accessibilityRole="button">
            <HelixaText weight="bold" style={{ color: BRAND.pink, fontSize: 14 }}>Back to today</HelixaText>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', padding: 24 },
  card: { borderRadius: 24, padding: 20 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  day: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
