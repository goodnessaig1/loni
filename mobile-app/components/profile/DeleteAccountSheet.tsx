import React, { useState } from 'react';
import { TextInput, TouchableOpacity, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { router } from 'expo-router';
import Toast from 'react-native-toast-message';
import { HelixaText } from '../HelixaText';
import { Button } from '../Button';
import { Sheet } from '../maternal/Sheet';
import { useTheme } from '../../context/ThemeContext';
import { useAuth, useDeleteAccount } from '../../hooks/useAuth';

interface DeleteAccountSheetProps {
  visible: boolean;
  onClose: () => void;
}

const REMOVED = [
  'Your journal, check-ins and what Loni remembers',
  'Your community posts and comments',
  'Your subscription or free trial',
  'Your support partners and their LONI accounts',
];

/** Password-confirmed, permanent account deletion (Privacy & Permissions → Delete Account). */
export function DeleteAccountSheet({ visible, onClose }: DeleteAccountSheetProps) {
  const { colors } = useTheme();
  const { logoutUser } = useAuth();
  const remove = useDeleteAccount();
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Stays true after success too, so the button can't fire again while signing out.
  const [busy, setBusy] = useState(false);

  const close = () => {
    if (busy) return;
    setPassword('');
    setShow(false);
    setError(null);
    onClose();
  };

  const submit = async () => {
    if (busy || !password) return;
    setBusy(true);
    setError(null);
    try {
      await remove.mutateAsync(password);
    } catch (e: any) {
      setBusy(false);
      setError(e?.message || 'Could not delete your account. Please try again.');
      return;
    }
    // The account no longer exists on the server: sign out locally without calling it again.
    await logoutUser({ accountDeleted: true }).catch(() => {});
    Toast.show({ type: 'success', text1: 'Account deleted', text2: 'Your LONI account and data have been removed.' });
    router.replace('/(auth)/welcome');
  };

  return (
    <Sheet
      visible={visible}
      onClose={close}
      dismissable={!busy}
      title="Delete your account?"
      subtitle="This is permanent and can't be undone. Everything below is removed straight away."
      footer={
        <View style={{ gap: 12 }}>
          <Button title="Delete my account" onPress={submit} isLoading={busy} disabled={!password}
            style={!password || busy ? undefined : { backgroundColor: colors.danger }} accessibilityLabel="Delete my account permanently" />
          <TouchableOpacity onPress={close} disabled={busy} accessibilityRole="button" style={{ alignSelf: 'center', padding: 8 }}>
            <HelixaText weight="bold" style={{ fontSize: 15, color: colors.text }}>Keep my account</HelixaText>
          </TouchableOpacity>
        </View>
      }
    >
      <View style={{ borderRadius: 16, padding: 16, backgroundColor: colors.dangerSoft, gap: 10, marginBottom: 20 }}>
        {REMOVED.map((line) => (
          <View key={line} style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <Feather name="x-circle" size={16} color={colors.dangerText} style={{ marginTop: 2, marginRight: 10 }} />
            <HelixaText style={{ flex: 1, fontSize: 14, lineHeight: 20, color: colors.dangerText }}>{line}</HelixaText>
          </View>
        ))}
      </View>

      <HelixaText weight="bold" style={{ fontSize: 14, color: colors.text, marginBottom: 8 }}>Enter your password to confirm</HelixaText>
      <View style={{ justifyContent: 'center' }}>
        <TextInput
          value={password}
          onChangeText={(v) => { setPassword(v); setError(null); }}
          secureTextEntry={!show}
          editable={!busy}
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          placeholder="Password"
          placeholderTextColor={colors.textMuted}
          returnKeyType="done"
          onSubmitEditing={submit}
          style={{
            borderWidth: 1, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 16, paddingRight: 48, fontSize: 15,
            backgroundColor: colors.bgSoft, color: colors.text, borderColor: error ? colors.danger : colors.border,
          }}
        />
        <TouchableOpacity onPress={() => setShow((s) => !s)} hitSlop={10} accessibilityLabel={show ? 'Hide password' : 'Show password'}
          style={{ position: 'absolute', right: 16 }}>
          <Feather name={show ? 'eye' : 'eye-off'} size={20} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
      {error && <HelixaText style={{ fontSize: 13, color: colors.danger, marginTop: 8, marginLeft: 4 }}>{error}</HelixaText>}
    </Sheet>
  );
}
