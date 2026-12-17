import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { Button } from '../../components/Button';
import { Reveal } from '../../components/motion';
import { useAuth } from '../../hooks/useAuth';

const BRAND = '#D62D88';

/**
 * Shown when an account that isn't a nurse (a mother, a support partner, or a
 * legacy driver account) signs in here. This app is for LONI nurses only;
 * mothers and their support partners use the LONI app.
 */
export default function NotSupportedScreen() {
  const { logoutUser } = useAuth();
  // `reason=suspended`: a nurse account whose application was rejected or that was suspended.
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const suspended = reason === 'suspended';
  const [signingOut, setSigningOut] = useState(false);

  const signOut = async () => {
    setSigningOut(true);
    try {
      await logoutUser(); // also takes the app back to the welcome screen
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <Reveal index={0}>
          <View style={styles.badge}>
            <MaterialCommunityIcons name="account-heart-outline" size={56} color={BRAND} />
          </View>
        </Reveal>

        <Reveal index={1} style={{ alignItems: 'center' }}>
          <CalText style={styles.heading}>{suspended ? "Your account isn't active" : 'This app is for LONI nurses'}</CalText>
          <HelixaText style={styles.subtitle}>
            {suspended
              ? "Your nurse account isn't active right now, so you can't take calls. Check your email for details, or contact LONI support."
              : "Your account isn't a nurse account, so it can't be used here. If you're a mother or a support partner, please use the LONI app instead."}
          </HelixaText>
        </Reveal>

        <Reveal index={2} style={{ width: '100%' }}>
          {suspended && (
            <Button title="Contact Support" onPress={() => router.push('/support')} style={[styles.button, { marginBottom: 12 }]} />
          )}
          <Button title="Sign Out" onPress={signOut} isLoading={signingOut} style={styles.button} />
        </Reveal>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { flex: 1, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center' },
  badge: {
    width: 104, height: 104, borderRadius: 52, backgroundColor: '#FDF2F8',
    alignItems: 'center', justifyContent: 'center', marginBottom: 28,
  },
  heading: { fontSize: 24, lineHeight: 30, color: '#000', textAlign: 'center', marginBottom: 12 },
  subtitle: { fontSize: 15, lineHeight: 22, color: '#6B7280', textAlign: 'center', marginBottom: 32 },
  button: { width: '100%' },
});
