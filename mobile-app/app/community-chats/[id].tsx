import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import { Avatar } from '../../components/Avatar';
import { HelixaText } from '../../components/HelixaText';
import { KeyboardAvoid } from '../../components/KeyboardAvoid';
import { ReportModal } from '../../components/community/ReportModal';
import { ChatComposer } from '../../components/community/chat/ChatComposer';
import { MessageBubble } from '../../components/community/chat/MessageBubble';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../hooks/useAuth';
import { ThreadItem, useBlockMember, useChat, useReadWhileOpen, useThread } from '../../hooks/useCommunityChats';
import { clockTime, dayLabel, sameDay } from '../../lib/chatTime';
import { cdnImage } from '../../lib/cdnImage';
import { stopVoice } from '../../lib/voiceNotes';
import { useChatOutbox } from '../../store/chatOutbox';

const PINK = '#C93A86';

export default function CommunityChatScreen() {
  const chatId = Number(useLocalSearchParams<{ id: string }>().id);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user } = useAuth();
  const chatQuery = useChat(chatId);
  const chat = chatQuery.data;
  const thread = useThread(chatId, user?.id ?? '');
  const { items } = thread;
  useReadWhileOpen(chatId, thread.newestIncomingId);
  const blockMember = useBlockMember(chat);
  const send = useChatOutbox((s) => s.send);
  const [menuOpen, setMenuOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [reporting, setReporting] = useState<number | null>(null); // message id
  const [photo, setPhoto] = useState<string | null>(null);

  useEffect(() => () => { stopVoice(); }, []);

  const name = chat?.other.name ?? '';

  const toggleBlock = () => {
    setMenuOpen(false);
    if (!chat) return;
    if (chat.blocked_by_me) {
      blockMember.mutate(false);
      return;
    }
    Alert.alert(`Block ${name}?`, `You won't be able to message each other. ${name} won't be told.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: () => blockMember.mutate(true) },
    ]);
  };

  const startPicking = () => {
    setMenuOpen(false);
    stopVoice();
    setPicking(true);
  };

  const onPick = useCallback((item: ThreadItem) => {
    setPicking(false);
    setReporting(item.message.id ?? null);
  }, []);

  const onReported = () => {
    // After the report card has closed: iOS drops an alert shown while a modal is closing.
    if (!chat?.blocked_by_me) setTimeout(toggleBlock, 600);
  };

  const onFailedPress = useCallback((item: ThreadItem) => {
    const { retry, remove } = useChatOutbox.getState();
    Alert.alert("This message wasn't sent", item.pending?.error, [
      { text: 'Try again', onPress: () => retry(item.message.client_id) },
      { text: 'Delete', style: 'destructive', onPress: () => remove(item.message.client_id) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }, []);

  // The list is inverted: index 0 is the newest message, at the bottom.
  const renderItem = useCallback(({ item, index }: { item: ThreadItem; index: number }) => {
    const older = items[index + 1];
    const newer = items[index - 1];
    const at = item.message.created_at;
    const newDay = !older || !sameDay(older.message.created_at, at);
    const showTime = !newer || newer.mine !== item.mine || clockTime(newer.message.created_at) !== clockTime(at);
    return (
      <View>
        {newDay && (
          <View style={{ alignSelf: 'center', backgroundColor: colors.surface, borderRadius: 16, paddingHorizontal: 18, paddingVertical: 7, marginTop: 8, marginBottom: 20 }}>
            <HelixaText style={{ fontSize: 14, color: colors.textSecondary }}>{dayLabel(at)}</HelixaText>
          </View>
        )}
        <MessageBubble item={item} showTime={showTime} onOpenImage={setPhoto} onFailedPress={onFailedPress} onPick={picking ? onPick : undefined} />
      </View>
    );
  }, [items, colors, onFailedPress, picking, onPick]);

  const gone = (chatQuery.error as any)?.response?.status === 404;
  const failed = !items.length && (thread.isError || (chatQuery.isError && !chat));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingVertical: 10 }}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/community-chats' as any))}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={{ marginLeft: -8 }}>
          <Feather name="chevron-left" size={28} color={colors.text} />
        </TouchableOpacity>
        {!!chat && (
          <>
            <Avatar uri={chat.other.profile_picture} name={name} style={{ width: 46, height: 46, borderRadius: 23 }} />
            <View style={{ flex: 1, gap: 3 }}>
              <HelixaText weight="bold" numberOfLines={1} style={{ fontSize: 17 }}>{name}</HelixaText>
              <HelixaText numberOfLines={1} style={{ fontSize: 14, color: colors.textSecondary }}>{chat.other_label}</HelixaText>
            </View>
            <TouchableOpacity onPress={() => setMenuOpen(true)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Chat options">
              <Feather name="more-vertical" size={24} color={colors.text} />
            </TouchableOpacity>
          </>
        )}
      </View>

      <KeyboardAvoid style={{ flex: 1 }}>
        {failed ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <HelixaText style={{ color: colors.textSecondary, textAlign: 'center' }}>
              {gone ? 'This chat is no longer available.' : "We couldn't load this chat."}
            </HelixaText>
            {!gone && (
              <TouchableOpacity onPress={() => { thread.refetch(); chatQuery.refetch(); }} style={{ marginTop: 14 }}>
                <HelixaText weight="bold" style={{ color: PINK }}>Try again</HelixaText>
              </TouchableOpacity>
            )}
          </View>
        ) : thread.isLoading ? (
          <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator color={PINK} /></View>
        ) : !items.length ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 }}>
            <Feather name="message-circle" size={36} color={colors.textMuted} />
            <HelixaText style={{ fontSize: 16, lineHeight: 24, color: colors.textSecondary, textAlign: 'center', marginTop: 14 }}>
              Say hello{name ? ` to ${name}` : ''}. Only the two of you can see this chat.
            </HelixaText>
          </View>
        ) : (
          <FlatList
            data={items}
            inverted
            keyExtractor={(i) => i.key}
            renderItem={renderItem}
            contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 10 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onEndReached={() => thread.hasNextPage && !thread.isFetchingNextPage && thread.fetchNextPage()}
            onEndReachedThreshold={0.5}
            // Reading older messages: a new one must not push them off the screen.
            maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 80 }}
            ListFooterComponent={thread.isFetchingNextPage ? <ActivityIndicator color={PINK} style={{ marginVertical: 16 }} /> : null}
          />
        )}

        {picking ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 20, borderTopWidth: 1, borderTopColor: colors.divider }}>
            <HelixaText style={{ flex: 1, fontSize: 16, color: colors.text }}>Tap the message you want to report</HelixaText>
            <TouchableOpacity onPress={() => setPicking(false)} hitSlop={12} accessibilityRole="button">
              <HelixaText weight="bold" style={{ fontSize: 16, color: PINK }}>Cancel</HelixaText>
            </TouchableOpacity>
          </View>
        ) : !!chat && !gone && (chat.can_message ? (
          <ChatComposer onSend={(draft) => user && send({ ...draft, conversation_id: chatId, sender_id: user.id })} />
        ) : (
          <View style={{ alignItems: 'center', gap: 8, padding: 20, borderTopWidth: 1, borderTopColor: colors.divider }}>
            <HelixaText style={{ color: colors.textSecondary, textAlign: 'center' }}>
              {chat.blocked_by_me ? `You blocked ${name}.` : "You can't send messages in this chat."}
            </HelixaText>
            {chat.blocked_by_me && (
              <TouchableOpacity onPress={toggleBlock} disabled={blockMember.isPending} hitSlop={10} accessibilityRole="button">
                <HelixaText weight="bold" style={{ color: PINK }}>Unblock</HelixaText>
              </TouchableOpacity>
            )}
          </View>
        ))}
      </KeyboardAvoid>

      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)} statusBarTranslucent>
        <View style={{ flex: 1 }}>
          {/* A sibling, not a wrapper: screen readers would treat the menu inside it as one button. */}
          <Pressable onPress={() => setMenuOpen(false)} accessibilityLabel="Close menu" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.1)' }]} />
          <View
            style={{
              position: 'absolute', top: insets.top + 62, right: 20, borderRadius: 14, backgroundColor: colors.card,
              borderWidth: 1, borderColor: colors.divider, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8,
            }}>
            {thread.newestIncomingId ? (
              <TouchableOpacity onPress={startPicking} accessibilityRole="button" style={{ paddingHorizontal: 22, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.divider }}>
                <HelixaText style={{ fontSize: 16, color: colors.text }}>Report a Message</HelixaText>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={toggleBlock} accessibilityRole="button" style={{ paddingHorizontal: 22, paddingVertical: 16 }}>
              <HelixaText style={{ fontSize: 16, color: chat?.blocked_by_me ? colors.text : colors.danger }}>
                {chat?.blocked_by_me ? 'Unblock User' : 'Block User'}
              </HelixaText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {reporting !== null && (
        <ReportModal
          visible
          what="message"
          path={`/community/chats/${chatId}/messages/${reporting}/report`}
          authorName={name}
          onClose={() => setReporting(null)}
          onSent={onReported}
        />
      )}

      <Modal visible={!!photo} transparent animationType="fade" onRequestClose={() => setPhoto(null)} statusBarTranslucent>
        <Pressable onPress={() => setPhoto(null)} accessibilityLabel="Close photo" style={{ flex: 1, backgroundColor: '#000' }}>
          <Image source={{ uri: cdnImage(photo, 430) }} style={{ flex: 1 }} contentFit="contain" />
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
