import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';
import { ChatMessage, communityChatsApi, CommunityChat } from '../api/communityChats';
import { cachedChat, chatKeys, openChatScreen, refreshChatLists, setActiveChat } from '../lib/communityChatCache';
import { queryClient } from '../lib/queryClient';
import { OutboxMessage, useChatOutbox } from '../store/chatOutbox';

const errorText = (e: any) => e?.response?.data?.message || 'Please try again.';

export function useChatList(q: string, unread: boolean) {
  const query = useInfiniteQuery({
    queryKey: chatKeys.list(q, unread),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => communityChatsApi.list({ cursor: pageParam, q, unread }),
    getNextPageParam: (last) => last.next_cursor,
  });
  useFocusEffect(useCallback(() => { queryClient.invalidateQueries({ queryKey: chatKeys.lists }); }, []));
  // A chat that moved up between two page loads can be in both.
  const chats = useMemo(() => {
    const seen = new Set<number>();
    return (query.data?.pages.flatMap((p) => p.items) ?? []).filter((c) => !seen.has(c.id) && !!seen.add(c.id));
  }, [query.data]);
  return { ...query, chats };
}

/** How many chats have something new, for the "My Chats" button. */
export function useUnreadChats(): number {
  const { data } = useQuery({ queryKey: chatKeys.unread, queryFn: communityChatsApi.unreadCount });
  useFocusEffect(useCallback(() => { queryClient.invalidateQueries({ queryKey: chatKeys.unread }); }, []));
  return data ?? 0;
}

/** Start (or return to) the chat with a member. */
export function useOpenChat() {
  return useMutation({
    mutationFn: (userId: string) => communityChatsApi.open(userId),
    onSuccess: (chat) => {
      queryClient.setQueryData(chatKeys.chat(chat.id), chat);
      openChatScreen(chat.id);
    },
    onError: (e) => Toast.show({ type: 'error', text1: "Couldn't open the chat", text2: errorText(e) }),
  });
}

export function useChat(id: number) {
  return useQuery({
    queryKey: chatKeys.chat(id),
    queryFn: () => communityChatsApi.get(id),
    placeholderData: () => cachedChat(id),
    staleTime: 0, // blocked or not must be right each time the chat is opened
  });
}

/** One bubble: a saved message, or one still in the outbox (`pending`). */
export interface ThreadItem {
  key: string;
  message: Omit<ChatMessage, 'id'> & { id?: number };
  mine: boolean;
  pending?: OutboxMessage;
}

/** The messages of one chat, newest first, with anything still being sent on top. */
export function useThread(id: number, myId: string) {
  const query = useInfiniteQuery({
    queryKey: chatKeys.messages(id),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => communityChatsApi.messages(id, pageParam),
    getNextPageParam: (last) => last.next_cursor,
    staleTime: 0,
  });
  const outbox = useChatOutbox((s) => s.messages);

  const { items, newestIncomingId } = useMemo(() => {
    const seen = new Set<string>();
    const saved = (query.data?.pages.flatMap((p) => p.items) ?? [])
      .map((m): ThreadItem => ({ key: `${m.sender_id}:${m.client_id}`, message: m, mine: m.sender_id === myId }))
      .filter((t) => !seen.has(t.key) && !!seen.add(t.key));
    const waiting = outbox
      .filter((m) => m.conversation_id === id && !seen.has(`${m.sender_id}:${m.client_id}`))
      .map((m): ThreadItem => ({
        key: `${m.sender_id}:${m.client_id}`,
        mine: true,
        pending: m,
        message: { ...m, image_url: m.image?.uri, audio_url: m.voice?.uri, audio_ms: m.voice?.ms },
      }))
      .reverse();
    const incoming = query.data?.pages.flatMap((p) => p.items).find((m) => m.sender_id !== myId);
    return { items: [...waiting, ...saved], newestIncomingId: incoming?.id ?? 0 };
  }, [query.data, outbox, id, myId]);

  return { ...query, items, newestIncomingId };
}

/** While this chat is on screen with the app open: no banners for it, and what arrives counts as read. */
export function useReadWhileOpen(id: number, newestIncomingId: number) {
  const [focused, setFocused] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setForeground(s === 'active'));
    return () => sub.remove();
  }, []);

  const looking = focused && foreground;
  useEffect(() => {
    if (!looking) return;
    setActiveChat(id);
    return () => setActiveChat(null);
  }, [looking, id]);
  useEffect(() => {
    if (!looking || !newestIncomingId) return;
    // Not marked (offline): it stays unread and is tried again the next time she opens the chat.
    communityChatsApi.markRead(id, newestIncomingId).then(refreshChatLists).catch(() => {});
  }, [looking, id, newestIncomingId]);
}

export function useBlockMember(chat: CommunityChat | undefined) {
  return useMutation({
    mutationFn: async (block: boolean) => {
      if (!chat) return;
      await (block ? communityChatsApi.block(chat.other.id) : communityChatsApi.unblock(chat.other.id));
    },
    onSuccess: (_r, block) => {
      if (!chat) return;
      queryClient.invalidateQueries({ queryKey: chatKeys.chat(chat.id) });
      refreshChatLists();
      Toast.show({
        type: 'success',
        text1: block ? `${chat.other.name} is blocked` : `${chat.other.name} is unblocked`,
        text2: block ? "You can't message each other." : 'You can message each other again.',
      });
    },
    onError: (e) => Toast.show({ type: 'error', text1: 'Something went wrong', text2: errorText(e) }),
  });
}
