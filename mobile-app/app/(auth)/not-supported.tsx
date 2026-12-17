import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button } from '../../components/Button';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { Reveal } from '../../components/motion';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../hooks/useAuth';
import { BRAND, type Palette } from '../../lib/theme';

/**
 * Shown when a nurse (or legacy driver) account signs in here (lib/postAuthRoute.ts). This app is for
 * mothers and their support partners; nurses use the LONI Care app.
 */
export default function NotSupportedScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { logoutUser } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  const signOut = async () => {
    setSigningOut(true);
    try {
      await logoutUser();
    } finally {
      setSigningOut(false);
      router.replace('/(auth)/welcome');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <Reveal index={0}>
          <View style={styles.badge}>
            <MaterialCommunityIcons name="stethoscope" size={52} color={BRAND.pink} />
          </View>
        </Reveal>

        <Reveal index={1} style={styles.center}>
          <CalText style={styles.heading}>Please use the LONI Care app</CalText>
          <HelixaText style={styles.subtitle}>
            {'This account belongs to the LONI care team, so it can’t be used in this app. Sign in to the LONI Care app instead.'}
          </HelixaText>
        </Reveal>

        <Reveal index={2} style={styles.full}>
          <Button title="Sign Out" onPress={signOut} isLoading={signingOut} />
        </Reveal>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },
    content: { flex: 1, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center' },
    center: { alignItems: 'center' },
    full: { width: '100%' },
    badge: {
      width: 104,
      height: 104,
      borderRadius: 52,
      backgroundColor: c.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 28,
    },
    heading: { fontSize: 24, lineHeight: 30, color: c.text, textAlign: 'center', marginBottom: 12 },
    subtitle: { fontSize: 15, lineHeight: 22, color: c.textSecondary, textAlign: 'center', marginBottom: 32 },
  });
