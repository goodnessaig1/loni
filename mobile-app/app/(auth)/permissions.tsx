import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { Button } from '../../components/Button';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { PressableScale, Reveal } from '../../components/motion';
import { useTheme } from '../../context/ThemeContext';
import { useBlockBack } from '../../hooks/useBlockBack';
import { ONBOARDING_ROUTES, signUpPrompts } from '../../lib/onboarding';
import {
  getContactsPermissionStatus,
  getLocationPermissionStatus,
  getNotificationPermissionStatus,
  openAppSettings,
  requestContactsPermission,
  requestLocationPermission,
  requestNotificationPermission,
  type PermissionStatus,
} from '../../lib/permissions';
import { BRAND, type Palette } from '../../lib/theme';

type Key = 'location' | 'notifications' | 'contacts';

const PERMISSIONS: {
  key: Key;
  title: string;
  body: string;
  icon: React.ComponentProps<typeof Feather>['name'];
  required: boolean;
  get: () => Promise<PermissionStatus>;
  request: () => Promise<PermissionStatus>;
}[] = [
  {
    key: 'location',
    title: 'Location Access',
    body: 'We use your location only during emergencies, to dispatch the closest driver to you, fast.',
    icon: 'map-pin',
    required: true,
    get: getLocationPermissionStatus,
    request: requestLocationPermission,
  },
  {
    key: 'notifications',
    title: 'Notifications',
    body: 'Stay informed about rides, calls, and important updates.',
    icon: 'bell',
    required: true,
    get: getNotificationPermissionStatus,
    request: requestNotificationPermission,
  },
  {
    key: 'contacts',
    title: 'Emergency Contacts',
    body: 'Quick access to notify loved ones during emergencies.',
    icon: 'users',
    required: false,
    get: getContactsPermissionStatus,
    request: requestContactsPermission,
  },
];

/**
 * Figma "Enable permissions" (Entry & Onboarding, SCREEN 4). Continue unlocks once every "Required" permission
 * has been answered: the OS lets people say no, and an app that refuses to go on until they say yes breaks the
 * App Store and Play rules. A refusal turns the button into "Open Settings" so it can still be fixed here.
 */
export default function PermissionsScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  useBlockBack();
  const [status, setStatus] = useState<Partial<Record<Key, PermissionStatus>>>({});
  const [busy, setBusy] = useState<Key | null>(null);

  const refresh = useCallback(async () => {
    const entries = await Promise.all(
      PERMISSIONS.map(async (p) => [p.key, await p.get().catch(() => 'undetermined')] as const)
    );
    setStatus(Object.fromEntries(entries));
  }, []);

  useEffect(() => {
    refresh();
    // Coming back from Settings: show what was changed there.
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  const grant = async (key: Key) => {
    const p = PERMISSIONS.find((x) => x.key === key)!;
    if (status[key] === 'blocked') return openAppSettings();
    setBusy(key);
    try {
      const result = await p.request();
      setStatus((s) => ({ ...s, [key]: result }));
    } finally {
      setBusy(null);
    }
  };

  const answered = (s?: PermissionStatus) => !!s && s !== 'undetermined';
  const canContinue = PERMISSIONS.every((p) => !p.required || answered(status[p.key]));

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Reveal index={0} style={styles.hero}>
          <View style={styles.heroIcon}>
            <Feather name="check-circle" size={26} color="#3FA66B" />
          </View>
          <CalText style={styles.title} accessibilityRole="header">
            Enable permissions
          </CalText>
          <HelixaText style={styles.subtitle}>
            These permissions help us provide the best care and support
          </HelixaText>
        </Reveal>

        <View style={styles.list}>
          {PERMISSIONS.map((p, i) => {
            const s = status[p.key];
            const granted = s === 'granted';
            return (
              <Reveal key={p.key} index={i + 1} style={styles.group}>
                <View style={styles.card}>
                  <View style={styles.cardIcon}>
                    <Feather name={p.icon} size={18} color={colors.textSecondary} />
                  </View>
                  <View style={styles.cardText}>
                    <View style={styles.titleRow}>
                      <HelixaText style={styles.cardTitle} weight="bold">
                        {p.title}
                      </HelixaText>
                      {p.required ? (
                        <View style={styles.badge}>
                          <HelixaText style={styles.badgeText}>Required</HelixaText>
                        </View>
                      ) : null}
                    </View>
                    <HelixaText style={styles.cardBody}>{p.body}</HelixaText>
                  </View>
                </View>
                <PressableScale
                  onPress={() => grant(p.key)}
                  disabled={granted || busy !== null}
                  style={styles.grant}
                  accessibilityRole="button"
                  accessibilityLabel={granted ? `${p.title} granted` : `Grant ${p.title}`}
                  accessibilityState={{ disabled: granted, busy: busy === p.key }}>
                  {granted ? (
                    <>
                      <HelixaText style={styles.grantedText} weight="bold">
                        Permission Granted
                      </HelixaText>
                      <Feather name="check" size={16} color={BRAND.pink} />
                    </>
                  ) : (
                    <HelixaText style={styles.grantText} weight="bold">
                      {s === 'blocked' ? 'Open Settings' : 'Grant Permission'}
                    </HelixaText>
                  )}
                </PressableScale>
              </Reveal>
            );
          })}
        </View>

        <Reveal index={4} style={styles.footer}>
          <Button
            title="Continue"
            onPress={() => {
              // Her answers are in: the app may now register for pushes (context/NotificationContext.tsx).
              signUpPrompts.release();
              router.replace(ONBOARDING_ROUTES.emergencyContacts);
            }}
            disabled={!canContinue}
          />
        </Reveal>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },
    content: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 40, paddingBottom: 32 },
    hero: { alignItems: 'center', gap: 10 },
    heroIcon: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: 'rgba(63,166,107,0.14)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 6,
    },
    title: { fontSize: 24, color: c.text, textAlign: 'center' },
    subtitle: {
      fontSize: 15,
      lineHeight: 21,
      color: c.textSecondary,
      textAlign: 'center',
      maxWidth: 300,
    },
    list: { marginTop: 32, gap: 14 },
    group: {
      backgroundColor: c.bgSoft,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 16,
      padding: 10,
      gap: 10,
    },
    card: {
      flexDirection: 'row',
      gap: 12,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      padding: 14,
    },
    cardIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: c.bgSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardText: { flex: 1, gap: 6 },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    cardTitle: { fontSize: 15, color: c.text },
    badge: {
      backgroundColor: c.primarySoft,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 3,
    },
    badgeText: { fontSize: 12, color: BRAND.pink },
    cardBody: { fontSize: 13, lineHeight: 19, color: c.textSecondary },
    grant: {
      alignSelf: 'flex-end',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 999,
      paddingHorizontal: 16,
      paddingVertical: 9,
    },
    grantText: { fontSize: 13, color: c.text },
    grantedText: { fontSize: 13, color: BRAND.pink },
    footer: { marginTop: 32 },
  });
