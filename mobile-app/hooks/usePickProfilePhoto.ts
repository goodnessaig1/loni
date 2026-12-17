import * as ImagePicker from 'expo-image-picker';
import Toast from 'react-native-toast-message';
import { useUploadProfilePicture } from './useAuth';

/** Pick a square photo from the library and upload it as the profile picture. */
export function usePickProfilePhoto() {
  const upload = useUploadProfilePicture();
  const pick = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      const form = new FormData();
      form.append('image', { uri: asset.uri, name: asset.fileName || 'profile.jpg', type: asset.mimeType || 'image/jpeg' } as any);
      upload.mutate(form, {
        onSuccess: () => Toast.show({ type: 'success', text1: 'Photo updated' }),
        onError: () => Toast.show({ type: 'error', text1: 'Could not upload your photo', text2: 'Please try again.' }),
      });
    } catch {
      Toast.show({ type: 'error', text1: 'Could not open your photos' });
    }
  };
  return { pick, isUploading: upload.isPending };
}
