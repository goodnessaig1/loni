import React, { useMemo, useState } from 'react';
import { View, Pressable, ScrollView, StyleSheet, Alert } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import Constants from 'expo-constants';
import Toast from 'react-native-toast-message';
import { HelixaText } from '../../components/HelixaText';
import { CustomSwitch } from '../../components/CustomSwitch';
import { PressableScale, Reveal } from '../../components/motion';
import { PartnerHeader } from '../../components/partner/PartnerHeader';
import { ChangePasswordModal } from '../../components/profile/ChangePasswordModal';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../hooks/useAuth';
import { usePartnerSettings, useUpdatePartnerSetting } from '../../hooks/usePartner';
import type { PartnerPrefs } from '../../api/partner';
import { BRAND, type Palette } from '../../lib/theme';

type Key = keyof PartnerPrefs;

/** Figma partner "Settings". Every switch is a server pref (backend `account` module). SMS has no provider yet. */
const ROWS: { key: Key; title: string; subtitle: string; disabled?: boolean }[] = [
  { key: 'push', title: 'Push notifications', subtitle: 'Her updates and changes to what she shares' },
  { key: 'email_updates', title: 'Email updates', subtitle: 'Account emails and summaries' },
  { key: 'sms_alerts', title: 'SMS alerts', subtitle: 'Coming soon', disabled: true },
];

type Styles = ReturnType<typeof makeStyles>;

function Toggle({ title, subtitle, value, disabled, onChange, styles }: {
  title: string; subtitle: string; value: boolean; disabled?: boolean; onChange: (v: boolean) => void; styles: Styles;
}) {
  return (
    <View style={[styles.card, disabled && styles.cardDisabled]}>
      <View style={styles.cardText}>
        <HelixaText style={styles.cardTitle} weight="bold">{title}</HelixaText>
        <HelixaText style={styles.cardSubtitle}>{subtitle}</HelixaText>
      </View>
      <CustomSwitch value={value} onValueChange={onChange} disabled={disabled} />
    </View>
  );
}

function Link({ title, onPress, styles, color }: { title: string; onPress: () => void; styles: Styles; color: string }) {
  return (
    <Pressable style={styles.linkCard} onPress={onPress} accessibilityRole="button">
      <HelixaText style={styles.cardTitle} weight="bold">{title}</HelixaText>
      <Feather name="chevron-right" size={20} color={color} />
    </Pressable>
  );
}

export default function PartnerSettingsScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { logoutUser } = useAuth();
  const { data: prefs } = usePartnerSettings();
  const update = useUpdatePartnerSetting();
  const [changingPassword, setChangingPassword] = useState(false);

  const set = (key: Key, value: boolean) =>
    update.mutate({ [key]: value }, {
      onError: () => Toast.show({ type: 'error', text1: 'Could not save that setting', text2: 'Check your connection and try again.' }),
    });

  const signOut = () =>
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          await logoutUser();
          router.replace('/(auth)/welcome');
        },
      },
    ]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Reveal index={0}>
        <PartnerHeader title="Settings" />
      </Reveal>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Reveal index={1}>
          <HelixaText style={styles.sectionLabel} weight="bold">Notifications</HelixaText>
          <View style={styles.group}>
            {ROWS.map((r) => (
              <Toggle key={r.key} title={r.title} subtitle={r.subtitle} disabled={r.disabled || !prefs}
                value={!!prefs?.[r.key]} onChange={(v) => set(r.key, v)} styles={styles} />
            ))}
          </View>
        </Reveal>

        <Reveal index={2}>
          <HelixaText style={styles.sectionLabel} weight="bold">Account</HelixaText>
          <View style={styles.group}>
            <Link title="Change password" onPress={() => setChangingPassword(true)} styles={styles} color={colors.textSecondary} />
            <Link title="Help & Support" onPress={() => router.push('/partner/support')} styles={styles} color={colors.textSecondary} />
          </View>
        </Reveal>

        <Reveal index={3}>
          <HelixaText style={styles.sectionLabel} weight="bold">About</HelixaText>
          <View style={styles.group}>
            <View style={styles.linkCard}>
              <HelixaText style={styles.cardTitle} weight="bold">App version</HelixaText>
              <HelixaText style={styles.versionText}>V{Constants.expoConfig?.version ?? '1'}</HelixaText>
            </View>
          </View>
        </Reveal>

        <Reveal index={4}>
          <PressableScale style={styles.signOut} onPress={signOut} accessibilityRole="button">
            <Feather name="log-out" size={16} color={BRAND.pink} />
            <HelixaText weight="bold" style={styles.signOutText}>Sign Out</HelixaText>
          </PressableScale>
        </Reveal>
      </ScrollView>

      <ChangePasswordModal visible={changingPassword} onClose={() => setChangingPassword(false)} />
    </SafeAreaView>
  );
}

const makeStyles = (c: Palette) => {
  const shadow = { shadowColor: '#101828', shadowOpacity: 0.05, shadowOffset: { width: 0, height: 1 }, shadowRadius: 2, elevation: 1 };
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },
    scroll: { paddingHorizontal: 21, paddingTop: 16, paddingBottom: 60 },
    sectionLabel: { fontSize: 16, color: c.text, marginBottom: 12 },
    group: { gap: 12, marginBottom: 20 },
    card: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 24,
      backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 11,
      paddingHorizontal: 18, paddingVertical: 14, ...shadow,
    },
    cardDisabled: { opacity: 0.5 },
    cardText: { flex: 1, gap: 6 },
    cardTitle: { fontSize: 15, color: c.text },
    cardSubtitle: { fontSize: 13, color: c.textSecondary },
    linkCard: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 11,
      paddingHorizontal: 18, paddingVertical: 20, ...shadow,
    },
    versionText: { fontSize: 14, color: c.textSecondary },
    signOut: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
      backgroundColor: c.blush, borderRadius: 28, paddingVertical: 16, marginTop: 12,
    },
    signOutText: { fontSize: 15, color: BRAND.pink },
  });
};
