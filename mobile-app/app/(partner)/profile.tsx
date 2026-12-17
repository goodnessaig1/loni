import React, { useMemo, useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet, Alert } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import * as ImagePicker from 'expo-image-picker';
import Toast from 'react-native-toast-message';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { Avatar } from '../../components/Avatar';
import { PressableScale, Reveal } from '../../components/motion';
import { useTheme } from '../../context/ThemeContext';
import { useAuth, useUploadProfilePicture } from '../../hooks/useAuth';
import { usePartnerConnection } from '../../hooks/usePartner';
import { partnerApi } from '../../api/partner';
import { relativeTime } from '../../lib/relativeTime';
import { BRAND, type Palette } from '../../lib/theme';

const GREEN = BRAND.supportGreen;
const RED = '#FA3532';

type Styles = ReturnType<typeof makeStyles>;

function ShareRow({ title, description, shared, styles }: { title: string; description: string; shared: boolean; styles: Styles }) {
  return (
    <View style={styles.shareRow}>
      <View style={styles.shareRowText}>
        <View style={styles.shareRowTitleLine}>
          <HelixaText style={styles.shareRowTitle} weight="bold">{title}</HelixaText>
          <View style={styles.herChoiceBadge}>
            <Feather name="lock" size={11} color="#6B6B6B" />
            <HelixaText style={styles.herChoiceText} weight="bold">Her choice</HelixaText>
          </View>
        </View>
        <HelixaText style={styles.shareRowDescription}>{description}</HelixaText>
      </View>
      <View style={[styles.statusBadge, shared ? styles.statusBadgeOn : styles.statusBadgeOff]}>
        {shared && <Feather name="check" size={13} color={GREEN} />}
        <HelixaText style={[styles.statusBadgeText, shared ? styles.statusBadgeTextOn : styles.statusBadgeTextOff]} weight="black">
          {shared ? 'ON' : 'OFF'}
        </HelixaText>
      </View>
    </View>
  );
}

/** Figma partner "Profile": your account, the connection with her, and what she shares (read-only). */
export default function PartnerProfile() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { user, refreshUser, logoutUser } = useAuth();
  const { data: connection } = usePartnerConnection();
  const uploadMutation = useUploadProfilePicture();
  const [leaving, setLeaving] = useState(false);

  const inviterName = connection?.inviter_name ?? 'her';
  const connected = connection?.status === 'connected';

  const confirmLeave = () =>
    Alert.alert('Leave her support circle?', `You will no longer receive ${connection?.inviter_name ?? 'her'}'s updates.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: async () => {
          setLeaving(true);
          try {
            await partnerApi.leaveConnection();
            Toast.show({ type: 'success', text1: 'Done', text2: 'You will no longer receive her updates.' });
            // The server deleted this partner account: sign out without calling it again (that would 401).
            await logoutUser({ accountDeleted: true });
            router.replace('/(auth)/welcome');
          } catch (e: any) {
            setLeaving(false);
            Toast.show({ type: 'error', text1: 'Could not remove the connection', text2: e?.message });
          }
        },
      },
    ]);

  const handlePickImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];
      const formData = new FormData() as any;
      formData.append('image', { uri: asset.uri, name: asset.fileName || 'profile.jpg', type: asset.mimeType || 'image/jpeg' });

      uploadMutation.mutate(formData, {
        onSuccess: () => {
          Toast.show({ type: 'success', text1: 'Profile picture updated' });
          refreshUser();
        },
        onError: () => Toast.show({ type: 'error', text1: 'Error', text2: 'Failed to upload profile picture.' }),
      });
    } catch {
      Toast.show({ type: 'error', text1: 'Error', text2: 'Could not open your photo library.' });
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Reveal index={0}>
          <CalText style={styles.heading}>Your account</CalText>
        </Reveal>

        <Reveal index={1}>
          <View style={styles.avatarWrap}>
            <Avatar uri={user?.profilePicture || null} name={user?.name || 'You'} style={styles.avatar} />
            <Pressable style={styles.cameraButton} onPress={handlePickImage} accessibilityRole="button" accessibilityLabel="Change profile photo">
              <Feather name="camera" size={14} color="#FFFFFF" />
            </Pressable>
          </View>
        </Reveal>

        <Reveal index={2}>
          <View style={styles.nameRow}>
            <HelixaText weight="black" style={styles.name}>{user?.name || 'Partner'}</HelixaText>
            <Pressable style={styles.supportButton} onPress={() => router.push('/partner/support' as any)} accessibilityRole="button">
              <Feather name="headphones" size={16} color="#FFFFFF" />
              <HelixaText style={styles.supportText} weight="black">Support</HelixaText>
            </Pressable>
          </View>
        </Reveal>

        <Reveal index={3}>
          <View style={styles.section}>
            <HelixaText style={styles.sectionLabel} weight="bold">Partner account</HelixaText>
            <View style={styles.infoRow}>
              <HelixaText style={styles.infoLabel}>Email</HelixaText>
              <HelixaText weight="black" style={styles.infoValue} numberOfLines={1}>{user?.email || '-'}</HelixaText>
            </View>
            <View style={styles.infoRow}>
              <HelixaText style={styles.infoLabel}>Role</HelixaText>
              <View style={styles.roleBadge}>
                <HelixaText style={styles.roleBadgeText} weight="black">PARTNER</HelixaText>
              </View>
            </View>
            <View style={styles.infoRow}>
              <HelixaText style={styles.infoLabel}>Email verified</HelixaText>
              {/* Only a verified email can finish the partner set-up, so a signed-in partner is verified. */}
              <View style={[styles.statusBadge, styles.statusBadgeOn]}>
                <Feather name="check" size={13} color={GREEN} />
                <HelixaText style={[styles.statusBadgeText, styles.statusBadgeTextOn]} weight="black">Verified</HelixaText>
              </View>
            </View>
          </View>
        </Reveal>

        {connection && (
          <Reveal index={4}>
            <View style={styles.section}>
              <HelixaText style={styles.sectionLabel} weight="bold">Connection with {inviterName}</HelixaText>
              <View style={styles.infoRow}>
                <HelixaText style={styles.infoLabel}>Status</HelixaText>
                <View style={[styles.statusBadge, connected ? styles.statusBadgeOn : styles.statusBadgeOff]}>
                  <Feather name="shield" size={13} color={connected ? GREEN : '#6B6B6B'} />
                  <HelixaText style={[styles.statusBadgeText, connected ? styles.statusBadgeTextOn : styles.statusBadgeTextOff]} weight="black">
                    {connected ? 'Connected' : 'Pending'}
                  </HelixaText>
                </View>
              </View>
              {!!connection.connected_at && (
                <View style={styles.infoRow}>
                  <HelixaText style={styles.infoLabel}>Connected since</HelixaText>
                  <HelixaText weight="black" style={styles.infoValue}>{relativeTime(connection.connected_at)}</HelixaText>
                </View>
              )}

              <View style={styles.divider} />

              <HelixaText style={styles.shareHeading} weight="bold">What she shares with you</HelixaText>
              <View style={styles.shareRows}>
                <ShareRow title="Location" description="See her shared location when available." shared={connection.location} styles={styles} />
                <ShareRow title="Updates" description="Receive the pregnancy updates she's chosen to share." shared={connection.updates} styles={styles} />
              </View>
            </View>
          </Reveal>
        )}

        <Reveal index={5}>
          <View style={styles.divider} />
          <Pressable style={styles.settingsRow} onPress={() => router.push('/partner/settings' as any)} accessibilityRole="button">
            <View style={styles.settingsRowLeft}>
              <Feather name="settings" size={20} color={colors.text} />
              <HelixaText style={styles.settingsRowText} weight="bold">Settings</HelixaText>
            </View>
            <Feather name="chevron-right" size={20} color={colors.text} />
          </Pressable>

          <View style={styles.warningBox}>
            <Feather name="alert-circle" size={13} color={RED} style={styles.warningIcon} />
            <View style={styles.warningTextBlock}>
              <HelixaText style={styles.warningTitle} weight="black">These settings are hers</HelixaText>
              <HelixaText style={styles.warningBody}>
                Sharing permissions are managed only in {inviterName}’s app. You can’t turn them on or off here.
              </HelixaText>
            </View>
          </View>

          {connection && (
            <PressableScale style={styles.leaveCard} onPress={confirmLeave} disabled={leaving} accessibilityRole="button">
              <Feather name="bell-off" size={18} color={RED} />
              <View style={styles.flex}>
                <HelixaText weight="black" style={styles.leaveTitle}>{leaving ? 'Removing…' : 'Leave her support circle'}</HelixaText>
                <HelixaText style={styles.warningBody}>
                  You’ll stop receiving {inviterName}’s updates, and this partner account will be closed. She can invite you again.
                </HelixaText>
              </View>
            </PressableScale>
          )}
        </Reveal>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },
    flex: { flex: 1 },
    scroll: { paddingHorizontal: 21, paddingTop: 8, paddingBottom: 140 },
    heading: { fontSize: 20, color: c.text, textAlign: 'center', marginBottom: 32 },
    avatarWrap: { alignSelf: 'center', marginBottom: 24 },
    avatar: { width: 138, height: 138, borderRadius: 69 },
    cameraButton: {
      position: 'absolute', bottom: 2, right: 2, width: 30, height: 30, borderRadius: 15,
      backgroundColor: BRAND.pink, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: c.bg,
    },
    nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 36 },
    name: { fontSize: 20, color: c.text, flexShrink: 1 },
    supportButton: {
      flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: '#000000',
      borderRadius: 83, paddingHorizontal: 23, paddingVertical: 12,
    },
    supportText: { fontSize: 13, color: '#FFFFFF' },
    section: { marginBottom: 20 },
    sectionLabel: { fontSize: 16, color: c.text, marginBottom: 24 },
    infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 18 },
    infoLabel: { fontSize: 14, color: c.text },
    infoValue: { fontSize: 15, color: c.text, flexShrink: 1 },
    roleBadge: { backgroundColor: 'rgba(250,53,50,0.09)', borderRadius: 62, paddingHorizontal: 18, paddingVertical: 7 },
    roleBadgeText: { fontSize: 13, color: RED },
    statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 62, paddingHorizontal: 15, paddingVertical: 7 },
    statusBadgeOn: { backgroundColor: 'rgba(21,179,0,0.09)' },
    statusBadgeOff: { backgroundColor: 'rgba(107,107,107,0.09)' },
    statusBadgeText: { fontSize: 13 },
    statusBadgeTextOn: { color: GREEN },
    statusBadgeTextOff: { color: '#6B6B6B' },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: c.divider, marginVertical: 18 },
    shareHeading: { fontSize: 14, color: c.text, marginBottom: 18 },
    shareRows: { gap: 24 },
    shareRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 },
    shareRowText: { flex: 1, gap: 12 },
    shareRowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    shareRowTitle: { fontSize: 14, color: c.text },
    herChoiceBadge: {
      flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(107,107,107,0.09)',
      borderRadius: 62, paddingHorizontal: 8, paddingVertical: 7,
    },
    herChoiceText: { fontSize: 12, color: '#6B6B6B' },
    shareRowDescription: { fontSize: 14, color: c.text, lineHeight: 20 },
    settingsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 9, marginBottom: 18 },
    settingsRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    settingsRowText: { fontSize: 15, color: c.text },
    warningBox: { flexDirection: 'row', gap: 7, backgroundColor: c.roseSoft, borderRadius: 18, paddingHorizontal: 19, paddingVertical: 18 },
    warningIcon: { marginTop: 4 },
    warningTextBlock: { flex: 1, gap: 3 },
    warningTitle: { fontSize: 14, color: RED },
    warningBody: { fontSize: 14, color: RED, lineHeight: 20 },
    leaveCard: {
      flexDirection: 'row', gap: 12, alignItems: 'flex-start', marginTop: 18,
      backgroundColor: 'rgba(250,53,50,0.06)', borderRadius: 14, padding: 16,
    },
    leaveTitle: { fontSize: 14, color: RED, marginBottom: 4 },
  });
