import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { Avatar } from '../../components/Avatar';
import { KeyboardAvoid } from '../../components/KeyboardAvoid';
import { PostCard } from '../../components/community/PostCard';
import { ShareModal } from '../../components/community/ShareModal';
import type { CommunityPost } from '../../api/community';
import { useAuth } from '../../hooks/useAuth';
import { useKeyboardReveal } from '../../hooks/useKeyboardReveal';
import { useTheme } from '../../context/ThemeContext';
import {
  useCommunityFeed,
  useCommunityLive,
  useDeletePost,
  useViewTracker,
} from '../../hooks/useCommunity';
import { useDebounced } from '../../hooks/useDebounced';
import { useUnreadChats } from '../../hooks/useCommunityChats';
import { PressableScale, Reveal, RevealList } from '../../components/motion';
import { ChatBubbleIcon } from '../../components/community/CommunityIcons';

const PINK = '#C93A86';

export default function CommunityScreen() {
  const { colors, isDark } = useTheme();
  const { user } = useAuth();
  const router = useRouter();
  const unreadChats = useUnreadChats();

  const [searchText, setSearchText] = useState('');
  const search = useDebounced(searchText.trim(), 350);
  const [shareOpen, setShareOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const feed = useCommunityFeed(search);
  useCommunityLive();
  const del = useDeletePost();
  const viewability = useViewTracker();
  const listRef = useRef<FlatList<CommunityPost>>(null);
  // A post's comment box sits deep in the list; bring it above the keyboard when it is focused.
  const reveal = useKeyboardReveal((offset) => listRef.current?.scrollToOffset({ offset, animated: true }));

  const posts = useMemo(() => feed.data?.pages.flatMap((p) => p.items) ?? [], [feed.data]);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await feed.refetch();
    setRefreshing(false);
  }, [feed]);

  const renderItem = useCallback(
    ({ item, index }: { item: CommunityPost; index: number }) => (
      <RevealList index={index}>
        <PostCard post={item} onDelete={(p) => del.mutate(p.id)} />
      </RevealList>
    ),
    [del]
  );

  const header = (
    <View>
      <Reveal index={0}>
      <PressableScale
        onPress={() => router.push('/community-chats' as any)}
        accessibilityRole="button"
        accessibilityLabel={unreadChats > 0 ? `My Chats, ${unreadChats} unread` : 'My Chats'}
        style={{
          alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, marginTop: 10,
          paddingHorizontal: 18, borderRadius: 23, backgroundColor: isDark ? colors.elevated : '#000',
        }}>
        <ChatBubbleIcon />
        <HelixaText weight="bold" style={{ fontSize: 16, color: '#FFF' }}>My Chats</HelixaText>
        {unreadChats > 0 && (
          <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center' }}>
            <HelixaText weight="bold" style={{ fontSize: 12, color: '#FFF' }}>{unreadChats > 99 ? '99+' : unreadChats}</HelixaText>
          </View>
        )}
      </PressableScale>
      <CalText style={{ fontSize: 30, color: PINK, marginTop: 6 }}>Community</CalText>
      <HelixaText style={{ fontSize: 17, lineHeight: 26, color: colors.textSecondary, marginTop: 10 }}>
        A warm space to share, ask, and encourage one another.
      </HelixaText>
      </Reveal>

      <Reveal index={1}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          height: 54,
          marginTop: 24,
          paddingHorizontal: 16,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bgSoft,
        }}>
        <Feather name="search" size={20} color={colors.textSecondary} />
        <TextInput
          value={searchText}
          onChangeText={setSearchText}
          placeholder="Search"
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel="Search the community"
          style={{
            flex: 1,
            fontSize: 16,
            color: colors.text,
            fontFamily: 'Helixa-Regular',
            paddingVertical: 0,
          }}
        />
        {searchText.length > 0 && (
          <TouchableOpacity
            onPress={() => setSearchText('')}
            hitSlop={10}
            accessibilityLabel="Clear search">
            <Feather name="x-circle" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>
      </Reveal>

      <Reveal index={2}>
      <PressableScale
        activeOpacity={0.85}
        onPress={() => setShareOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Share something with the community"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          marginTop: 20,
          marginBottom: 34,
          padding: 14,
          borderRadius: 20,
          backgroundColor: colors.surface,
        }}>
        <Avatar
          uri={user?.profilePicture}
          name={user?.name}
          style={{ width: 50, height: 50, borderRadius: 25 }}
        />
        <View
          style={{
            flex: 1,
            height: 50,
            borderRadius: 12,
            backgroundColor: colors.card,
            borderWidth: 1,
            borderColor: colors.border,
            justifyContent: 'center',
            paddingHorizontal: 16,
          }}>
          <HelixaText style={{ fontSize: 16, color: colors.textMuted }}>
            What&apos;s on your mind?
          </HelixaText>
        </View>
      </PressableScale>
      </Reveal>
    </View>
  );

  const empty = feed.isLoading ? (
    <View style={{ paddingVertical: 50, alignItems: 'center' }}>
      <ActivityIndicator color={PINK} />
    </View>
  ) : feed.isError ? (
    <View style={{ paddingVertical: 40, alignItems: 'center' }}>
      <HelixaText style={{ color: colors.textSecondary, textAlign: 'center' }}>
        We couldn&apos;t load the community right now.
      </HelixaText>
      <TouchableOpacity onPress={() => feed.refetch()} style={{ marginTop: 14 }}>
        <HelixaText weight="bold" style={{ color: PINK }}>
          Try again
        </HelixaText>
      </TouchableOpacity>
    </View>
  ) : (
    <View style={{ paddingVertical: 40, alignItems: 'center', paddingHorizontal: 20 }}>
      <Feather name={search ? 'search' : 'message-circle'} size={36} color={colors.textMuted} />
      <HelixaText weight="bold" style={{ fontSize: 17, color: colors.text, marginTop: 14 }}>
        {search ? 'No posts found' : 'Nothing shared yet'}
      </HelixaText>
      <HelixaText style={{ fontSize: 14, color: colors.textSecondary, marginTop: 6, textAlign: 'center' }}>
        {search
          ? `Nothing matches "${search}".`
          : 'Be the first to share something with other mums.'}
      </HelixaText>
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <KeyboardAvoid style={{ flex: 1 }}>
        <FlatList
          ref={listRef}
          data={posts}
          keyExtractor={(p) => String(p.id)}
          renderItem={renderItem}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          ListFooterComponent={
            feed.isFetchingNextPage ? (
              <ActivityIndicator color={PINK} style={{ marginVertical: 16 }} />
            ) : null
          }
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 150 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onScroll={reveal.onScroll}
          scrollEventThrottle={16}
          onEndReached={() => feed.hasNextPage && !feed.isFetchingNextPage && feed.fetchNextPage()}
          onEndReachedThreshold={0.6}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={PINK}
              colors={[PINK]}
            />
          }
          viewabilityConfigCallbackPairs={viewability}
          // A new post arriving live at the top must not shove what you're reading down the screen.
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          initialNumToRender={6}
          windowSize={9}
          removeClippedSubviews
        />
      </KeyboardAvoid>

      <ShareModal visible={shareOpen} onClose={() => setShareOpen(false)} />
    </SafeAreaView>
  );
}
