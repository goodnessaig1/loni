import React, { useMemo, useState } from 'react';
import { ScrollView, View, StyleSheet, Dimensions, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import Toast from 'react-native-toast-message';
import { useAuth, useUploadProfilePicture } from '../../hooks/useAuth';
import { ProfileHeader } from '../../components/profile/ProfileHeader';
import { SupportPartnersCard } from '../../components/profile/SupportPartnersCard';
import { ProfileSection } from '../../components/profile/ProfileSection';
import { ProfileMenuItem } from '../../components/profile/ProfileMenuItem';
import { experienceOf } from '../../lib/experience';

import { InvitePartnerModal } from '../../components/profile/InvitePartnerModal';
import { useSubscription } from '../../hooks/useSubscription';
import { useRouter } from 'expo-router';
import { HelixaText } from '../../components/HelixaText';
import { useTheme } from '../../context/ThemeContext';
import type { Palette } from '../../lib/theme';
import { Reveal } from '../../components/motion';

const { width } = Dimensions.get('window');

/** Public website (privacy policy, terms). */
const WEB_URL = 'https://lonimum.com';

export default function ProfileScreen() {
  const { user, logoutUser } = useAuth();
  const experience = experienceOf(user);
  const { colors, isDark, preference } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const themeLabel = preference === 'system' ? 'System' : preference === 'dark' ? 'Dark' : 'Light';
  const uploadMutation = useUploadProfilePicture();
  const router = useRouter();
  const [isModalVisible, setIsModalVisible] = useState(false);
  const { subscription, hasAccess } = useSubscription();


  const firstName = user?.name ? user.name.split(' ')[0] : 'User';
  let statusText = '';
  if (user?.status === 'pregnant') {
    statusText = user.trimester ? user.trimester : 'Pregnant';
  } else if (user?.status === 'newMom') {
    // The server sends babyAge as a bare week count ("3"); 0 means the first week.
    const weeks = parseInt(String(user.babyAge ?? ''), 10);
    statusText = Number.isNaN(weeks) ? 'New Mom' : weeks < 1 ? 'Baby is under a week old' : `Baby is ${weeks} ${weeks === 1 ? 'week' : 'weeks'} old`;
  }

  const handleLogout = async () => {
    await logoutUser();
    router.replace('/(auth)/login');
  };

  const handlePickImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];

        const formData = new FormData() as any;
        formData.append('image', {
          uri: asset.uri,
          name: asset.fileName || 'profile.jpg',
          type: asset.mimeType || 'image/jpeg'
        });

        uploadMutation.mutate(formData, {
          onSuccess: () => {
            Toast.show({
              type: 'success',
              text1: 'Success',
              text2: 'Profile picture updated successfully!',
            });
          },
          onError: () => {
            Toast.show({
              type: 'error',
              text1: 'Error',
              text2: 'Failed to upload profile picture.',
            });
          }
        });
      }
    } catch (error) {
      console.log('Error picking image:', error);
      Toast.show({
        type: 'error',
        text1: 'Error',
        text2: 'Failed to open image picker.',
      });
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.bgContainer}>
        <Image
          source={isDark ? require('../../assets/images/profile-bg-dark.svg') : require('../../assets/images/profile-bg.svg')}
          style={styles.bgImage}
          contentFit="cover"
        />
      </View>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

        <Reveal index={0}>
        <ProfileHeader
          firstName={firstName}
          trimester={statusText}
          profilePicture={user?.profilePicture}
          onPressAvatar={handlePickImage}
          isUploading={uploadMutation.isPending}
        />
        </Reveal>

        <View className='flex flex-col'>
          <Reveal index={1}>
          <SupportPartnersCard onPress={() => setIsModalVisible(true)} />
          </Reveal>

          <Reveal index={2}>
          <ProfileSection>
            <ProfileMenuItem icon="user" title="Edit Profile" onPress={() => router.push('/profile/edit')} />
            {experience === 'pregnant' && <ProfileMenuItem icon="heart" title="Pregnancy Status" onPress={() => router.push('/pregnancy-status')} />}
            {experience === 'postpartum' && <ProfileMenuItem icon="heart" title="Postpartum Status" onPress={() => router.push('/postpartum')} />}
            {/* Set-up pending, or a "Just a girl" who has become pregnant: the set-up switches her to the pregnancy journey. */}
            {(experience === 'pregnant-setup' || experience === 'girl') && (
              <ProfileMenuItem icon="heart" title={experience === 'girl' ? "I'm Pregnant" : 'Set Up My Pregnancy'} onPress={() => router.push('/pregnancy/setup')} />
            )}
            {experience !== 'girl' && <ProfileMenuItem icon="map-pin" title="My Hospitals" onPress={() => router.push('/hospitals')} />}
            <ProfileMenuItem icon="book-open" title="My Journal" onPress={() => router.push('/journal')} />
            <ProfileMenuItem icon="users" title="Emergency Contacts" onPress={() => router.push('/profile/emergency-contacts')} isLast />
          </ProfileSection>
          </Reveal>

          <Reveal index={3}>
          <ProfileSection>
            <ProfileMenuItem icon="moon" title={`${themeLabel} Theme`} onPress={() => router.push('/profile/theme')} />
            <ProfileMenuItem icon="bell" title="Notification Settings" onPress={() => router.push('/notification-settings')} />
            <ProfileMenuItem icon="star" title="My Subscription" onPress={() => router.push(hasAccess || subscription?.state === 'cancelled' ? '/profile/subscription' : '/subscribe')} isLast />
          </ProfileSection>
          </Reveal>

          <Reveal index={4}>
          <ProfileSection>
            <ProfileMenuItem icon="lock" title="Change Password" onPress={() => router.push('/profile/change-password')} />
            <ProfileMenuItem icon="shield" title="Privacy & Permissions" onPress={() => router.push('/profile/privacy-permissions')} />
            <ProfileMenuItem icon="file-text" title="Privacy Policy" onPress={() => Linking.openURL(`${WEB_URL}/privacy`)} />
            <ProfileMenuItem icon="file" title="Terms of Service" onPress={() => Linking.openURL(`${WEB_URL}/terms`)} isLast />
          </ProfileSection>
          </Reveal>

          <Reveal index={5}>
          <ProfileSection backgroundColor={colors.dangerSoft}>
            <ProfileMenuItem icon="log-out" title="Sign Out" color={colors.danger} onPress={handleLogout} isLast />
          </ProfileSection>
          </Reveal>
        </View>

      </ScrollView>

      <InvitePartnerModal visible={isModalVisible} onClose={() => setIsModalVisible(false)} />
      
    </SafeAreaView>
  );
}

const makeStyles = (c: Palette) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.bg,
  },
  bgContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    zIndex: 0,
  },
  bgImage: {
    width: '100%',
    height: '100%',
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 10,
    paddingBottom: 120, // space for tab bar
    zIndex: 1,
  },
});
