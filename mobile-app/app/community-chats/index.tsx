import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import { Avatar } from '../../components/Avatar';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import type { CommunityChat } from '../../api/communityChats';
import { useTheme } from '../../context/ThemeContext';
import { useChatList } from '../../hooks/useCommunityChats';
import { useDebounced } from '../../hooks/useDebounced';
import { listTime } from '../../lib/chatTime';
import { openChatScreen, previewOf } from '../../lib/communityChatCache';

const PINK = '#C93A86';

function ChatRow({ chat }: { chat: CommunityChat }) {
  const { colors } = useTheme();
  const last = chat.last_message;
  const unread = chat.unread_count > 0;
  const preview = last ? `${last.sender_id === chat.other.id ? '' : 'You: '}${previewOf(last)}` : '';
  return (
    <TouchableOpacity
      onPress={() => openChatScreen(chat.id)}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`${chat.other.name}. ${preview}${unread ? `. ${chat.unread_count} unread` : ''}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 }}>
      <Avatar uri={chat.other.profile_picture} name={chat.other.name} style={{ width: 50, height: 50, borderRadius: 25 }} />
      <View style={{ flex: 1, gap: 5 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <HelixaText weight="bold" numberOfLines={1} style={{ flex: 1, fontSize: 16 }}>{chat.other.name}</HelixaText>
          {!!last && <HelixaText style={{ fontSize: 14, color: unread ? PINK : colors.textSecondary }}>{listTime(last.created_at)}</HelixaText>}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <HelixaText weight={unread ? 'bold' : 'regular'} numberOfLines={1} style={{ flex: 1, fontSize: 16, color: unread ? colors.text : colors.textSecondary }}>
            {preview}
          </HelixaText>
          {unread && (
            <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center' }}>
              <HelixaText weight="bold" style={{ fontSize: 12, color: '#FFF' }}>{chat.unread_count > 99 ? '99+' : chat.unread_count}</HelixaText>
            </View>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
}

const renderRow = ({ item }: { item: CommunityChat }) => <ChatRow chat={item} />;

export default function CommunityChatsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const [text, setText] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const search = useDebounced(text.trim(), 350);
  const list = useChatList(search, unreadOnly);
  const { refetch } = list;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  }, [refetch]);

  const pill = (label: string, value: boolean) => {
    const on = unreadOnly === value;
    return (
      <TouchableOpacity
        onPress={() => setUnreadOnly(value)}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        hitSlop={6}
        style={{ height: 36, paddingHorizontal: 18, borderRadius: 18, justifyContent: 'center', backgroundColor: on ? PINK : colors.surface }}>
        <HelixaText style={{ fontSize: 14, color: on ? '#FFF' : colors.textSecondary }}>{label}</HelixaText>
      </TouchableOpacity>
    );
  };

  const [title, hint] = search
    ? ['No chats found', `Nothing matches "${search}".`]
    : unreadOnly
      ? ["You're all caught up", 'No unread messages.']
      : ['No chats yet', "To start one, tap ••• on someone's post in the community and choose Message."];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View style={{ paddingHorizontal: 20 }}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 40, height: 44, marginLeft: -8, justifyContent: 'center' }}>
          <Feather name="chevron-left" size={28} color={colors.text} />
        </TouchableOpacity>
        <CalText style={{ fontSize: 24, marginTop: 6 }}>LONI Community</CalText>
        <HelixaText style={{ fontSize: 16, lineHeight: 23, color: colors.textSecondary, marginTop: 6 }}>
          Your one-on-one conversations with others in the community.
        </HelixaText>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, height: 50, marginTop: 18, paddingHorizontal: 22, borderRadius: 25, backgroundColor: colors.surface }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Search Chats..."
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            autoCorrect={false}
            maxLength={100}
            accessibilityLabel="Search chats"
            style={{ flex: 1, fontSize: 16, color: colors.text, fontFamily: 'Helixa-Regular', paddingVertical: 0 }}
          />
          {text ? (
            <TouchableOpacity onPress={() => setText('')} hitSlop={12} accessibilityLabel="Clear search">
              <Feather name="x-circle" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          ) : (
            <Feather name="search" size={20} color={colors.textSecondary} />
          )}
        </View>

        <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 12, marginTop: 20, marginBottom: 8 }}>
          {pill('All', false)}
          {pill('Unread', true)}
        </View>
      </View>

      <FlatList
        data={list.chats}
        keyExtractor={(c) => String(c.id)}
        renderItem={renderRow}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && list.fetchNextPage()}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={PINK} colors={[PINK]} />}
        ListFooterComponent={list.isFetchingNextPage ? <ActivityIndicator color={PINK} style={{ marginVertical: 16 }} /> : null}
        ListEmptyComponent={
          list.isLoading ? (
            <ActivityIndicator color={PINK} style={{ marginTop: 50 }} />
          ) : list.isError ? (
            <View style={{ alignItems: 'center', marginTop: 50 }}>
              <HelixaText style={{ color: colors.textSecondary }}>We couldn&apos;t load your chats.</HelixaText>
              <TouchableOpacity onPress={() => refetch()} style={{ marginTop: 14 }}>
                <HelixaText weight="bold" style={{ color: PINK }}>Try again</HelixaText>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{ alignItems: 'center', marginTop: 50, paddingHorizontal: 20 }}>
              <Feather name={search ? 'search' : 'message-circle'} size={36} color={colors.textMuted} />
              <HelixaText weight="bold" style={{ fontSize: 17, marginTop: 14 }}>{title}</HelixaText>
              <HelixaText style={{ fontSize: 15, lineHeight: 22, color: colors.textSecondary, marginTop: 6, textAlign: 'center' }}>{hint}</HelixaText>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}
