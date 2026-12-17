import React from 'react';
import { View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { ActionModal } from '../ActionModal';
import { BRAND } from '../../lib/theme';

interface AddHospitalsPromptProps {
  visible: boolean;
  onClose: () => void;
}

/** Modal 1484:12164: asks her to save the hospitals LONI should use in an emergency. */
export function AddHospitalsPrompt({ visible, onClose }: AddHospitalsPromptProps) {
  const router = useRouter();
  return (
    <ActionModal
      visible={visible}
      onClose={onClose}
      title="Add your hospitals"
      description="We'll use your primary hospital during an emergency."
      icon={
        <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name="hospital-building" size={44} color={BRAND.pink} />
        </View>
      }
      primaryButtonText="Add Now"
      onPrimaryPress={() => {
        onClose();
        router.push('/hospitals');
      }}
      secondaryButtonText="Cancel"
      onSecondaryPress={onClose}
    />
  );
}

export default AddHospitalsPrompt;
