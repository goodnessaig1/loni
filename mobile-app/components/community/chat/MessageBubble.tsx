import React, { memo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { HelixaText } from '../../HelixaText';
import { VoiceNote } from './VoiceNote';
import type { ThreadItem } from '../../../hooks/useCommunityChats';
import { useTheme } from '../../../context/ThemeContext';
import { cdnImage } from '../../../lib/cdnImage';
import { clockTime } from '../../../lib/chatTime';

const PINK = '#C93A86';

interface Props {
  item: ThreadItem;
  /** The time is shown once under messages sent together. */
  showTime: boolean;
  onOpenImage: (uri: string) => void;
  onFailedPress: (item: ThreadItem) => void;
  /** Set while she is choosing a message to report. */
  onPick?: (item: ThreadItem) => void;
}

function MessageBubbleBase({ item, showTime, onOpenImage, onFailedPress, onPick }: Props) {
  const { colors, isDark } = useTheme();
  const { message: m, mine, pending } = item;
  const failed = pending?.status === 'failed';
  const ink = mine ? '#FFFFFF' : isDark ? colors.text : '#5F5F5F';

  return (
    <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', alignItems: mine ? 'flex-end' : 'flex-start', maxWidth: '78%', opacity: onPick && mine ? 0.35 : 1, marginBottom: showTime || pending ? 16 : 6 }}>
      <View
        style={{
          borderRadius: 16, overflow: 'hidden', opacity: pending ? 0.6 : 1,
          borderWidth: m.image_url ? 1 : 0, borderColor: colors.border, // a white photo still has an edge
          backgroundColor: m.image_url && !m.body ? colors.surface : mine ? PINK : isDark ? colors.elevated : '#F2F2F2',
        }}>
        {!!m.image_url && (
          <TouchableOpacity activeOpacity={0.9} onPress={() => onOpenImage(m.image_url as string)} accessibilityRole="imagebutton" accessibilityLabel="Photo. Open full screen">
            <Image source={{ uri: cdnImage(m.image_url, 230) }} style={{ width: 230, height: 230 }} contentFit="cover" transition={150} />
          </TouchableOpacity>
        )}
        {!!m.audio_url && (
          <View style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
            <VoiceNote uri={m.audio_url} ms={m.audio_ms ?? 0} color={ink} track={mine ? 'rgba(255,255,255,0.35)' : isDark ? '#464646' : '#D5D5D5'} />
          </View>
        )}
        {!!m.body && (
          <HelixaText selectable style={{ fontSize: 16, lineHeight: 23, color: ink, paddingHorizontal: 18, paddingVertical: 14, maxWidth: m.image_url ? 230 : undefined }}>
            {m.body}
          </HelixaText>
        )}
        {!!onPick && !mine && (
          // Covers the bubble, so a tap picks it instead of opening the photo or playing the voice note.
          <TouchableOpacity
            onPress={() => onPick(item)}
            accessibilityRole="button"
            accessibilityLabel={`Report: ${m.body || (m.audio_url ? 'voice message' : 'photo')}`}
            style={[StyleSheet.absoluteFill, { borderRadius: 16, borderWidth: 2, borderColor: PINK }]}
          />
        )}
      </View>

      {failed ? (
        <TouchableOpacity onPress={() => onFailedPress(item)} hitSlop={10} accessibilityRole="button" style={{ marginTop: 6 }}>
          <HelixaText style={{ fontSize: 13, color: colors.danger }}>Not sent. Tap for options</HelixaText>
        </TouchableOpacity>
      ) : (
        (showTime || pending) && (
          <HelixaText style={{ fontSize: 13, color: colors.textMuted, marginTop: 6 }}>{pending ? 'Sending…' : clockTime(m.created_at)}</HelixaText>
        )
      )}
    </View>
  );
}

export const MessageBubble = memo(MessageBubbleBase);
