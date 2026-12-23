import React, { useEffect, useState } from 'react';
import { Alert, Linking, TextInput, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as ImagePicker from 'expo-image-picker';
import Toast from 'react-native-toast-message';
import { HelixaText } from '../../HelixaText';
import { MESSAGE_MAX, VOICE_MAX_MS } from '../../../api/communityChats';
import { useTheme } from '../../../context/ThemeContext';
import { duration } from '../../../lib/chatTime';
import { requestMicrophonePermission } from '../../../lib/permissions';
import { useVoiceRecorder } from '../../../lib/voiceNotes';
import type { OutboxMessage } from '../../../store/chatOutbox';

const PINK = '#C93A86';

type Draft = Pick<OutboxMessage, 'body' | 'image' | 'voice'>;

/** + photo, the message, voice and send. While recording it turns into: discard, timer, send. */
export function ChatComposer({ onSend }: { onSend: (draft: Draft) => void }) {
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const [image, setImage] = useState<OutboxMessage['image']>(null);
  const voice = useVoiceRecorder(VOICE_MAX_MS);

  const canSend = voice.recording || !!text.trim() || !!image;

  const pickImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      const a = result.canceled ? null : result.assets?.[0];
      if (a) setImage({ uri: a.uri, name: a.fileName, type: a.mimeType });
    } catch {
      Toast.show({ type: 'error', text1: 'Error', text2: 'Could not open your photos.' });
    }
  };

  const record = async () => {
    try {
      const status = await requestMicrophonePermission();
      if (status !== 'granted') {
        Alert.alert('Microphone is off', 'Allow LONI to use your microphone to send voice messages.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
        ]);
        return;
      }
      await voice.start();
    } catch {
      Toast.show({ type: 'error', text1: "Couldn't start recording", text2: 'Please try again.' });
    }
  };

  const sendVoice = async () => {
    const note = await voice.finish().catch(() => null);
    if (note) onSend({ body: '', voice: note });
    else Toast.show({ type: 'info', text1: 'That was too short', text2: 'Record for a little longer.' });
  };

  const send = () => {
    if (voice.recording) {
      sendVoice();
      return;
    }
    if (!canSend) return;
    onSend({ body: text.trim(), image });
    setText('');
    setImage(null);
  };

  const full = voice.recording && voice.elapsed >= VOICE_MAX_MS;
  useEffect(() => {
    if (full) sendVoice();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);

  const circle = { width: 46, height: 46, borderRadius: 23, alignItems: 'center' as const, justifyContent: 'center' as const };

  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 10 }}>
      {!!image && (
        <View style={{ alignSelf: 'flex-start', marginBottom: 12, marginLeft: 56 }}>
          <Image source={{ uri: image.uri }} style={{ width: 84, height: 84, borderRadius: 14 }} contentFit="cover" accessibilityLabel="Photo to send" />
          <TouchableOpacity
            onPress={() => setImage(null)}
            hitSlop={10}
            accessibilityLabel="Remove photo"
            style={{ position: 'absolute', top: -8, right: -8, width: 26, height: 26, borderRadius: 13, backgroundColor: '#1B2230', alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="x" size={14} color="#FFF" />
          </TouchableOpacity>
        </View>
      )}

      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
        {voice.recording ? (
          <>
            <TouchableOpacity onPress={voice.cancel} accessibilityRole="button" accessibilityLabel="Discard recording" style={[circle, { borderWidth: 1, borderColor: colors.border }]}>
              <Feather name="trash-2" size={19} color={colors.text} />
            </TouchableOpacity>
            <View
              accessibilityLabel={`Recording, ${duration(voice.elapsed)}`}
              style={{ flex: 1, height: 46, borderRadius: 23, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger }} />
              <HelixaText style={{ fontSize: 16 }}>Recording {duration(voice.elapsed)}</HelixaText>
            </View>
          </>
        ) : (
          <>
            <TouchableOpacity onPress={pickImage} accessibilityRole="button" accessibilityLabel="Add a photo" style={[circle, { borderWidth: 1, borderColor: colors.border }]}>
              <Feather name="plus" size={22} color={colors.text} />
            </TouchableOpacity>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Type a message"
              placeholderTextColor={colors.textMuted}
              multiline
              maxLength={MESSAGE_MAX}
              accessibilityLabel="Type a message"
              style={{
                flex: 1, minHeight: 46, maxHeight: 130, borderRadius: 23, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 18,
                paddingTop: 13, paddingBottom: 11, fontSize: 16, color: colors.text, fontFamily: 'Helixa-Regular', textAlignVertical: 'center',
              }}
            />
            <TouchableOpacity onPress={record} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel="Record a voice message" style={[circle, { backgroundColor: PINK }]}>
              <MaterialCommunityIcons name="microphone" size={23} color="#FFF" />
            </TouchableOpacity>
          </>
        )}
        <TouchableOpacity
          onPress={send}
          disabled={!canSend}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSend }}
          accessibilityLabel="Send"
          style={[circle, { backgroundColor: PINK, opacity: canSend ? 1 : 0.45 }]}>
          <Feather name="send" size={20} color="#FFF" style={{ marginLeft: -2, marginTop: 2 }} />
        </TouchableOpacity>
      </View>
    </View>
  );
}
