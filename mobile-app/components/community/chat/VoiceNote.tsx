import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Toast from 'react-native-toast-message';
import { HelixaText } from '../../HelixaText';
import { duration } from '../../../lib/chatTime';
import { toggleVoice, useVoicePlayback } from '../../../lib/voiceNotes';

/** Play / pause, a progress line and the time: a voice message inside its bubble. */
export function VoiceNote({ uri, ms, color, track }: { uri: string; ms: number; color: string; track: string }) {
  const { active, playing, position, length } = useVoicePlayback(uri);
  const total = length || ms;
  const play = () =>
    toggleVoice(uri).catch(() => Toast.show({ type: 'error', text1: "Couldn't play this voice message", text2: 'Please try again.' }));

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, width: 190 }}>
      <TouchableOpacity
        onPress={play}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Pause voice message' : `Play voice message, ${duration(ms)}`}>
        <Feather name={playing ? 'pause' : 'play'} size={22} color={color} />
      </TouchableOpacity>
      <View style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: track, overflow: 'hidden' }}>
        <View style={{ height: 4, width: `${total ? Math.min(100, (position / total) * 100) : 0}%`, backgroundColor: color }} />
      </View>
      <HelixaText style={{ fontSize: 13, color }}>{duration(active ? position : ms)}</HelixaText>
    </View>
  );
}
