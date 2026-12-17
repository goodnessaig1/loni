import React, { useState } from 'react';
import Toast from 'react-native-toast-message';
import { useRouter } from 'expo-router';
import { SubScreen } from '../../components/profile/SubScreen';
import { FormField } from '../../components/onboarding/FormField';
import { Button } from '../../components/Button';
import { useChangePassword } from '../../hooks/useAuth';

export default function ChangePasswordScreen() {
  const router = useRouter();
  const change = useChangePassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [touched, setTouched] = useState(false);

  const errors = {
    current: !current ? 'Enter your current password' : null,
    next: next.length < 8 ? 'Use at least 8 characters' : next === current ? 'Choose a password you have not used here' : null,
    confirm: confirm !== next ? 'Passwords do not match' : null,
  };
  const valid = !errors.current && !errors.next && !errors.confirm;

  const submit = () => {
    setTouched(true);
    if (!valid) return;
    change.mutate({ old_password: current, new_password: next }, {
      onSuccess: () => {
        Toast.show({ type: 'success', text1: 'Password changed' });
        router.back();
      },
      onError: (e: any) => Toast.show({ type: 'error', text1: 'Could not change password', text2: e?.response?.data?.message || 'Please try again.' }),
    });
  };

  return (
    <SubScreen title="Change Password" subtitle="Use a password you don't use anywhere else."
      footer={<Button title="Update Password" onPress={submit} isLoading={change.isPending} />}>
      <FormField label="Current Password" value={current} onChangeText={setCurrent} secureTextEntry secureToggle
        textContentType="password" autoComplete="current-password" error={touched && errors.current ? errors.current : undefined} />
      <FormField label="New Password" value={next} onChangeText={setNext} secureTextEntry secureToggle
        textContentType="newPassword" autoComplete="new-password" error={(touched || next.length > 0) && errors.next ? errors.next : undefined} />
      <FormField label="Confirm New Password" value={confirm} onChangeText={setConfirm} secureTextEntry secureToggle
        textContentType="newPassword" error={(touched || confirm.length > 0) && errors.confirm ? errors.confirm : undefined} />
    </SubScreen>
  );
}
