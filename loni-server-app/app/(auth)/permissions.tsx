import React, { useEffect, useState } from 'react';
import {
  Linking,
  View,
  Pressable,
  StyleSheet,
  ScrollView,
  Platform
} from 'react-native';
import { router } from 'expo-router';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import {
  PermissionStatus,
  getNotificationPermissionStatus,
  requestNotificationPermission,
  getMicrophonePermissionStatus,
  requestMicrophonePermission,
  openAppSettings,
} from '../../lib/permissions';

/**
 * Production permission requirement: request microphone access here, during
 * onboarding, instead of waiting for the user's first call. This screen
 * previously "granted" all three of its cards (Location, Notifications,
 * Emergency Contacts) by just flipping local React state - none of them
 * called a real permission API, and Microphone wasn't even listed. The
 * actual mic prompt only ever fired later, inside components/CallModals.tsx,
 * gated on a call already being in progress - which is exactly the
 * "permission dialog interrupts my first call" problem this screen now
 * exists to prevent. Notifications and Microphone are now real, requested in
 * that order (matching the product's expected onboarding sequence), via the
 * centralized lib/permissions.ts. Location and Emergency Contacts are
 * unrelated to voice calling and are left as they were.
 */
export default function PermissionsScreen() {
  // Real OS permission (this used to be a button that only changed its own label, so the first
  // location prompt appeared in the middle of an emergency request).
  const [locationStatus, setLocationStatus] = useState<'undetermined' | 'granted' | 'denied' | 'blocked'>('undetermined');
  const locationGranted = locationStatus === 'granted';
  const [notificationStatus, setNotificationStatus] = useState<PermissionStatus>('undetermined');
  const [micStatus, setMicStatus] = useState<PermissionStatus>('undetermined');
  const [contactsGranted, setContactsGranted] = useState(false);

  useEffect(() => {
    // If the user backgrounded the app to grant permission from a previous
    // "blocked" state, or is revisiting this screen, reflect the real
    // current status instead of always starting from "not granted".
    getNotificationPermissionStatus().then(setNotificationStatus);
    getMicrophonePermissionStatus().then(setMicStatus);
    Location.getForegroundPermissionsAsync()
      .then((p) => { if (p.status === 'granted') setLocationStatus('granted'); })
      .catch(() => {});
  }, []);

  async function handleGrantLocation() {
    if (locationStatus === 'blocked') {
      Linking.openSettings().catch(() => {});
      return;
    }
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      setLocationStatus(p.status === 'granted' ? 'granted' : p.canAskAgain ? 'denied' : 'blocked');
    } catch {
      setLocationStatus('denied');
    }
  }

  const canContinue = locationStatus !== 'undetermined' && notificationStatus === 'granted' && micStatus === 'granted';

  async function handleGrantNotifications() {
    if (notificationStatus === 'blocked') {
      openAppSettings();
      return;
    }
    const result = await requestNotificationPermission();
    setNotificationStatus(result);
  }

  async function handleGrantMicrophone() {
    if (micStatus === 'blocked') {
      openAppSettings();
      return;
    }
    const result = await requestMicrophonePermission();
    setMicStatus(result);
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Feather name="chevron-left" size={28} color="black" />
        </Pressable>

        <View style={styles.header}>
          <View style={styles.iconCircle}>
            <Feather name="check-circle" size={32} color="#10B981" />
          </View>
          <CalText style={styles.heading}>Enable permissions</CalText>
          <HelixaText style={styles.subtext}>
            These permissions help us provide the best care and support
          </HelixaText>
        </View>

        <View style={styles.cardsContainer}>
          {/* Notifications */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.cardIcon}>
                <Feather name="bell" size={20} color="#4B5563" />
              </View>
              <View style={styles.cardTextContent}>
                <View style={styles.cardTitleRow}>
                  <HelixaText style={styles.cardTitle} weight="bold">Notifications</HelixaText>
                  <View style={styles.requiredBadge}>
                    <HelixaText style={styles.requiredText}>Required</HelixaText>
                  </View>
                </View>
                <HelixaText style={styles.cardDescription}>
                  Stay informed about rides, calls, and important updates.
                </HelixaText>
              </View>
            </View>

            <Pressable
              style={[styles.grantButton, notificationStatus === 'granted' && styles.grantedButton]}
              onPress={handleGrantNotifications}
            >
              {notificationStatus === 'granted' ? (
                <View style={{flexDirection: 'row', alignItems: 'center', gap: 4}}>
                  <HelixaText style={styles.grantedText}>Permission Granted.</HelixaText>
                  <Feather name="check" size={16} color="#D62D88" />
                </View>
              ) : notificationStatus === 'blocked' ? (
                <HelixaText style={styles.grantText}>Open Settings</HelixaText>
              ) : (
                <HelixaText style={styles.grantText}>Grant Permission</HelixaText>
              )}
            </Pressable>
          </View>

          {/* Microphone */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.cardIcon}>
                <Feather name="mic" size={20} color="#4B5563" />
              </View>
              <View style={styles.cardTextContent}>
                <View style={styles.cardTitleRow}>
                  <HelixaText style={styles.cardTitle} weight="bold">Microphone</HelixaText>
                  <View style={styles.requiredBadge}>
                    <HelixaText style={styles.requiredText}>Required</HelixaText>
                  </View>
                </View>
                <HelixaText style={styles.cardDescription}>
                  Needed so a voice call can start the moment you tap Call - no waiting on a prompt.
                </HelixaText>
              </View>
            </View>

            <Pressable
              style={[styles.grantButton, micStatus === 'granted' && styles.grantedButton]}
              onPress={handleGrantMicrophone}
            >
              {micStatus === 'granted' ? (
                <View style={{flexDirection: 'row', alignItems: 'center', gap: 4}}>
                  <HelixaText style={styles.grantedText}>Permission Granted.</HelixaText>
                  <Feather name="check" size={16} color="#D62D88" />
                </View>
              ) : micStatus === 'blocked' ? (
                <HelixaText style={styles.grantText}>Open Settings</HelixaText>
              ) : (
                <HelixaText style={styles.grantText}>Grant Permission</HelixaText>
              )}
            </Pressable>
          </View>

          {/* Location Access */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.cardIcon}>
                <Feather name="map-pin" size={20} color="#4B5563" />
              </View>
              <View style={styles.cardTextContent}>
                <View style={styles.cardTitleRow}>
                  <HelixaText style={styles.cardTitle} weight="bold">Location Access</HelixaText>
                  <View style={styles.requiredBadge}>
                    <HelixaText style={styles.requiredText}>Required</HelixaText>
                  </View>
                </View>
                <HelixaText style={styles.cardDescription}>
                  Required for emergency ride dispatch and tracking.
                </HelixaText>
              </View>
            </View>

            <Pressable
              style={[styles.grantButton, locationGranted && styles.grantedButton]}
              onPress={handleGrantLocation}
            >
              {locationGranted ? (
                <View style={{flexDirection: 'row', alignItems: 'center', gap: 4}}>
                  <HelixaText style={styles.grantedText}>Permission Granted.</HelixaText>
                  <Feather name="check" size={16} color="#D62D88" />
                </View>
              ) : (
                <HelixaText style={styles.grantText}>
                  {locationStatus === 'blocked' ? 'Open Settings' : locationStatus === 'denied' ? 'Try Again' : 'Grant Permission'}
                </HelixaText>
              )}
            </Pressable>
          </View>

          {/* Emergency Contacts */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.cardIcon}>
                <Feather name="users" size={20} color="#4B5563" />
              </View>
              <View style={styles.cardTextContent}>
                <View style={styles.cardTitleRow}>
                  <HelixaText style={styles.cardTitle} weight="bold">Emergency Contacts</HelixaText>
                </View>
                <HelixaText style={styles.cardDescription}>
                  Quick access to notify loved ones during emergencies.
                </HelixaText>
              </View>
            </View>

            <Pressable
              style={[styles.grantButton, contactsGranted && styles.grantedButton]}
              onPress={() => setContactsGranted(true)}
            >
              {contactsGranted ? (
                <View style={{flexDirection: 'row', alignItems: 'center', gap: 4}}>
                  <HelixaText style={styles.grantedText}>Permission Granted.</HelixaText>
                  <Feather name="check" size={16} color="#D62D88" />
                </View>
              ) : (
                <HelixaText style={styles.grantText}>Grant Permission</HelixaText>
              )}
            </Pressable>
          </View>
        </View>

        <Pressable
          style={[styles.continueButton, canContinue ? styles.continueButtonActive : styles.continueButtonDisabled]}
          disabled={!canContinue}
          onPress={() => router.push('/(auth)/emergency-contacts')}
        >
          <HelixaText style={styles.continueButtonText} weight="bold">Continue</HelixaText>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 40,
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    marginBottom: 16,
  },
  header: {
    alignItems: 'center',
    marginBottom: 32,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#ECFDF5', // Light green
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  heading: {
    fontSize: 26,
    lineHeight: 32,
    color: '#000000',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtext: {
    fontSize: 15,
    color: '#6B7280',
    textAlign: 'center',
    paddingHorizontal: 20,
    lineHeight: 22,
  },
  cardsContainer: {
    gap: 16,
    marginBottom: 40,
  },
  card: {
    borderWidth: 1,
    borderColor: '#E9EAEB',
    borderRadius: 16,
    padding: 16,
    backgroundColor: '#FFFFFF',
  },
  cardHeader: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FAFAFA',
    borderWidth: 1,
    borderColor: '#E5E5E5',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  cardTextContent: {
    flex: 1,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
    gap: 8,
  },
  cardTitle: {
    fontSize: 15,
    color: '#111827',
  },
  requiredBadge: {
    backgroundColor: '#FDF2F8', // Light pink
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  requiredText: {
    fontSize: 11,
    color: '#D62D88',
  },
  cardDescription: {
    fontSize: 13,
    color: '#6B7280',
    lineHeight: 18,
  },
  grantButton: {
    alignSelf: 'flex-end',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E9EAEB',
    backgroundColor: '#FFFFFF',
  },
  grantedButton: {
    borderColor: '#FDF2F8',
    backgroundColor: '#FFFFFF',
  },
  grantText: {
    fontSize: 14,
    color: '#111827',
  },
  grantedText: {
    fontSize: 14,
    color: '#D62D88',
  },
  continueButton: {
    borderRadius: 9999,
    paddingVertical: 18,
    alignItems: 'center',
  },
  continueButtonActive: {
    backgroundColor: '#D62D88',
  },
  continueButtonDisabled: {
    backgroundColor: '#F9C2D9',
  },
  continueButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
  },
});
