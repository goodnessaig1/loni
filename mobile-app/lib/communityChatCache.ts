/**
 * Community chat state outside React: the query cache keys, and what live events (WebSocket) and foreground
 * pushes do to them. Everything lives under ['community-chats'].
 */
import type { InfiniteData } from '@tanstack/react-query';
import { router } from 'expo-router';
import Toast from 'react-native-toast-message';
import type { Page } from '../api/community';
import type { ChatMessage, CommunityChat } from '../api/communityChats';
import { queryClient } from './queryClient';

export const chatKeys = {
  all: ['community-chats'] as const,
  lists: ['community-chats', 'list'] as const,
  list: (q: string, unread: boolean) => ['community-chats', 'list', q, unread] as const,
  unread: ['community-chats', 'unread'] as const,
  chat: (id: number) => ['community-chats', 'chat', id] as const,
  messages: (id: number) => ['community-chats', 'messages', id] as const,
};

type MessageData = InfiniteData<Page<ChatMessage>>;
type ListData = InfiniteData<Page<CommunityChat>>;

export const openChatScreen = (id: number | string) =>
  router.push({ pathname: '/community-chats/[id]', params: { id: String(id) } } as any);

/** The chat on screen right now: its messages don't also pop up as banners. */
let activeChat: number | null = null;
export const setActiveChat = (id: number | null) => { activeChat = id; };

/** What a message says in one line (chat list, banners). */
export const previewOf = (m: Pick<ChatMessage, 'body' | 'audio_url'>) =>
  m.body || (m.audio_url ? 'Voice message' : 'Photo');

/** Add a message to its open thread, newest first. Already there (response and live event both arrive): no-op. */
export function insertMessage(message: ChatMessage) {
  queryClient.setQueryData<MessageData>(chatKeys.messages(message.conversation_id), (old) => {
    if (!old?.pages.length || old.pages.some((p) => p.items.some((m) => m.id === message.id))) return old;
    const [first, ...rest] = old.pages;
    const items = [...first.items, message].sort((a, b) => b.id - a.id); // two sends can land out of order
    return { ...old, pages: [{ ...first, items }, ...rest] };
  });
}

/** The lists and the unread count changed: refetch the ones on screen, the rest when they are next shown. */
export function refreshChatLists() {
  queryClient.invalidateQueries({ queryKey: chatKeys.lists });
  queryClient.invalidateQueries({ queryKey: chatKeys.unread });
}

/** After being offline or in the background: anything could have been missed. */
export const resyncChats = () => queryClient.invalidateQueries({ queryKey: chatKeys.all });

/** What the list already knows about a chat, so its header shows at once. */
export function cachedChat(id: number): CommunityChat | undefined {
  for (const [, data] of queryClient.getQueriesData<ListData>({ queryKey: chatKeys.lists })) {
    for (const page of data?.pages ?? []) {
      const found = page.items.find((c) => c.id === id);
      if (found) return found;
    }
  }
  return undefined;
}

// The socket and the push both announce a message: one banner.
const announced = new Set<number>();

function announce(chatId: number, messageId: number, name: string, text: string) {
  if (activeChat === chatId || announced.has(messageId)) return;
  announced.add(messageId);
  if (announced.size > 200) announced.delete(announced.values().next().value as number);
  Toast.show({
    type: 'info',
    text1: name,
    text2: text,
    visibilityTime: 5000,
    topOffset: 64, // below the Dynamic Island
    onPress: () => { Toast.hide(); openChatScreen(chatId); },
  });
}

export function applyChatEvent(type: string, data: any) {
  if (type === 'community_message') {
    const { sender_name, incoming, ...message } = data as ChatMessage & { sender_name: string; incoming: boolean };
    insertMessage(message);
    refreshChatLists();
    // Her first message also reveals her stage under her name.
    if (incoming) queryClient.invalidateQueries({ queryKey: chatKeys.chat(message.conversation_id) });
    if (incoming) announce(message.conversation_id, message.id, sender_name, previewOf(message));
  } else if (type === 'community_chat_read') {
    refreshChatLists(); // read on her other phone
  }
}

/** A push while the app is open. Usually the socket was first; if it was down, this fetches the message. */
export function applyChatPush(data: Record<string, string | undefined>, title?: string, body?: string) {
  const chatId = Number(data.conversation_id);
  const messageId = Number(data.message_id);
  if (!chatId || !messageId) return;
  const thread = queryClient.getQueryData<MessageData>(chatKeys.messages(chatId));
  if (!thread?.pages.some((p) => p.items.some((m) => m.id === messageId))) {
    queryClient.invalidateQueries({ queryKey: chatKeys.messages(chatId) });
    refreshChatLists();
  }
  announce(chatId, messageId, title || 'New message', body || '');
}
