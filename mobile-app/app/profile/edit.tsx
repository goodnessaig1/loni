import React, { useState } from 'react';
import { ActivityIndicator, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import Feather from '@expo/vector-icons/Feather';
import Toast from 'react-native-toast-message';
import { useMutation } from '@tanstack/react-query';
import { SubScreen } from '../../components/profile/SubScreen';
import { FormField } from '../../components/onboarding/FormField';
import { Button } from '../../components/Button';
import { HelixaText } from '../../components/HelixaText';
import { useAuth } from '../../hooks/useAuth';
import { usePickProfilePhoto } from '../../hooks/usePickProfilePhoto';
import { useTheme } from '../../context/ThemeContext';
import { apiClient } from '../../api/client';
import { cdnImage } from '../../lib/cdnImage';
import { BRAND } from '../../lib/theme';

/** Edit Profile: photo and name. Email and phone are verified identities, so they are shown but not edited here. */
export default function EditProfileScreen() {
  const { user, refreshUser } = useAuth();
  const { colors } = useTheme();
  const photo = usePickProfilePhoto();
  const [name, setName] = useState(user?.name ?? '');
  const trimmed = name.trim().replace(/\s+/g, ' ');
  const error = trimmed.length < 2 ? 'Enter your full name' : trimmed.length > 80 ? 'That name is too long' : null;

  const save = useMutation({
    mutationFn: () => apiClient.patch('/users/profile', { name: trimmed }),
    onSuccess: async () => {
      await refreshUser();
      Toast.show({ type: 'success', text1: 'Profile updated' });
    },
    onError: (e: any) => Toast.show({ type: 'error', text1: 'Could not save', text2: e?.response?.data?.message || 'Please try again.' }),
  });

  const Locked = ({ label, value }: { label: string; value?: string }) => (
    <View style={{ marginBottom: 16 }}>
      <HelixaText style={{ fontSize: 14, color: colors.text, marginBottom: 8 }}>{label}</HelixaText>
      <View style={{ flexDirection: 'row', alignItems: 'center', height: 54, borderRadius: 14, paddingHorizontal: 16, backgroundColor: colors.bgSoft, borderWidth: 1, borderColor: colors.border }}>
        <HelixaText style={{ flex: 1, fontSize: 16, color: colors.textSecondary }}>{value || 'Not added'}</HelixaText>
        <Feather name="lock" size={16} color={colors.textMuted} />
      </View>
    </View>
  );

  return (
    <SubScreen title="Edit Profile" footer={
      <Button title="Save Changes" onPress={() => save.mutate()} isLoading={save.isPending}
        disabled={!!error || trimmed === user?.name} />
    }>
      <TouchableOpacity onPress={photo.pick} disabled={photo.isUploading} accessibilityRole="button" accessibilityLabel="Change profile photo"
        style={{ alignSelf: 'center', marginBottom: 28 }}>
        <Image source={user?.profilePicture ? { uri: cdnImage(user.profilePicture, 112) } : require('../../assets/images/default-avatar.webp')}
          style={{ width: 112, height: 112, borderRadius: 56 }} contentFit="cover" />
        <View style={{ position: 'absolute', right: 0, bottom: 0, width: 36, height: 36, borderRadius: 18, backgroundColor: BRAND.pink, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.bg }}>
          {photo.isUploading ? <ActivityIndicator size="small" color="#FFF" /> : <Feather name="camera" size={15} color="#FFF" />}
        </View>
      </TouchableOpacity>
      <FormField label="Full Name" value={name} onChangeText={setName} autoCapitalize="words" textContentType="name"
        maxLength={80} error={name.length > 0 && error ? error : undefined} returnKeyType="done" />
      <Locked label="Email" value={user?.email} />
      <Locked label="Phone Number" value={user?.phone} />
    </SubScreen>
  );
}
