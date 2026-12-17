import React from 'react';
import { View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { HelixaText } from '../../components/HelixaText';
import { CareScreen } from '../../components/care/CareParts';
import { NurseCallCard } from '../../components/pregnancy/parts';
import { Reveal, RevealList } from '../../components/motion';
import { useTheme } from '../../context/ThemeContext';
import { BRAND } from '../../lib/theme';

const SIGNS: { icon: keyof typeof Feather.glyphMap; title: string; text: string }[] = [
  { icon: 'activity', title: 'Contractions', text: 'Tight regular pain that comes and goes.' },
  { icon: 'droplet', title: 'Fluid leaking', text: 'A sudden gush or a continuous trickle of fluid.' },
  { icon: 'alert-circle', title: 'Bleeding', text: 'Any vaginal bleeding.' },
  { icon: 'heart', title: 'Reduced baby movement', text: "If your baby's movement is less than usual." },
];

export default function WarningSignsScreen() {
  const { colors, isDark } = useTheme();
  return (
    <CareScreen title="Know your warning signs" subtitle="Signs to watch for and what to do">
      <View style={{ borderRadius: 18, borderWidth: 1, borderColor: colors.divider, backgroundColor: colors.card }}>
        {SIGNS.map((s, i) => (
          <RevealList key={s.title} index={i}>
            <View accessible accessibilityLabel={`${s.title}. ${s.text}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderTopWidth: i ? 1 : 0, borderTopColor: colors.divider }}>
              <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name={s.icon} size={18} color={BRAND.pink} />
              </View>
              <View style={{ flex: 1 }}>
                <HelixaText weight="bold" style={{ fontSize: 15, color: colors.text }}>{s.title}</HelixaText>
                <HelixaText style={{ fontSize: 13, color: colors.textSecondary, marginTop: 3, lineHeight: 18 }}>{s.text}</HelixaText>
              </View>
            </View>
          </RevealList>
        ))}
      </View>

      <Reveal index={4}>
        <View style={{ flexDirection: 'row', gap: 10, borderRadius: 16, padding: 16, marginTop: 16, backgroundColor: isDark ? '#3A2618' : '#FFE9DC' }}>
          <Feather name="info" size={18} color={isDark ? '#FDBA8C' : '#C2410C'} style={{ marginTop: 1 }} />
          <HelixaText style={{ flex: 1, fontSize: 13, lineHeight: 20, color: isDark ? '#FDE7D6' : '#7C2D12' }}>
            If you notice any of these signs, seek care at a health facility or call a LONI nurse. This is not a diagnosis.
          </HelixaText>
        </View>
      </Reveal>

      <Reveal index={5}>
        <View style={{ marginTop: 16 }}>
          <NurseCallCard title="Yes, I'd like a call" subtitle="" withAiChat />
        </View>
      </Reveal>
    </CareScreen>
  );
}
