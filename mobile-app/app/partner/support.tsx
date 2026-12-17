import React, { useMemo } from 'react';
import { View, StyleSheet, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import Toast from 'react-native-toast-message';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { PressableScale, Reveal } from '../../components/motion';
import { PartnerHeader } from '../../components/partner/PartnerHeader';
import { useTheme } from '../../context/ThemeContext';
import { usePartnerSupportInfo } from '../../hooks/usePartner';
import { SUPPORT_EMAIL } from '../../lib/onboarding';
import { BRAND, type Palette } from '../../lib/theme';

/** Figma partner "Help & Support": "LONI Partner Support", Call Support + Email Us (contacts from GET /account/support). */
export default function PartnerSupportScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { data: info } = usePartnerSupportInfo();
  const email = info?.email || SUPPORT_EMAIL;
  const phone = info?.phone;

  const open = (url: string) =>
    Linking.openURL(url).catch(() => Toast.show({ type: 'error', text1: "Couldn't open that", text2: url.replace(/^(tel|mailto):/, '') }));

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Reveal index={0}>
        <PartnerHeader title="Help & Support" />
      </Reveal>
      <View style={styles.content}>
        <Reveal index={1}>
          <View style={styles.card}>
            <View style={styles.iconCircle}>
              <Feather name="headphones" size={26} color={BRAND.pink} />
            </View>
            <CalText style={styles.title}>LONI Partner Support</CalText>
            <HelixaText style={styles.hours}>{info?.hours || 'We reply as soon as we can'}</HelixaText>

            <View style={styles.buttons}>
              <PressableScale
                style={[styles.button, styles.callButton, !phone && styles.buttonDisabled]}
                disabled={!phone}
                onPress={() => phone && open(`tel:${phone.replace(/[^\d+]/g, '')}`)}
                accessibilityRole="button">
                <Feather name="phone" size={16} color="#000000" />
                <HelixaText weight="bold" style={styles.callText}>Call Support</HelixaText>
              </PressableScale>
              <PressableScale style={[styles.button, styles.emailButton]} onPress={() => open(`mailto:${email}`)} accessibilityRole="button">
                <Feather name="mail" size={16} color="#FFFFFF" />
                <HelixaText weight="bold" style={styles.emailText}>Email Us</HelixaText>
              </PressableScale>
            </View>
          </View>
        </Reveal>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },
    content: { paddingHorizontal: 21, paddingTop: 24 },
    card: { backgroundColor: c.surface, borderRadius: 24, padding: 24, alignItems: 'center' },
    iconCircle: { width: 64, height: 64, borderRadius: 32, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
    title: { fontSize: 20, color: c.text },
    hours: { fontSize: 14, color: c.textSecondary, marginTop: 6, textAlign: 'center' },
    buttons: { flexDirection: 'row', gap: 12, marginTop: 24, alignSelf: 'stretch' },
    button: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 999, paddingVertical: 16 },
    buttonDisabled: { opacity: 0.5 },
    callButton: { backgroundColor: BRAND.amber },
    callText: { color: '#000000', fontSize: 15 },
    emailButton: { backgroundColor: '#000000' },
    emailText: { color: '#FFFFFF', fontSize: 15 },
  });
