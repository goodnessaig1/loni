import { create } from 'zustand';
import { communityApi } from '../api/community';
import { ChatMessage, communityChatsApi } from '../api/communityChats';
import { chatKeys, insertMessage, refreshChatLists } from '../lib/communityChatCache';
import { queryClient } from '../lib/queryClient';

/**
 * Messages on their way to the server. Kept apart from the query cache so a refetch can't drop them, and
 * outside the screen so leaving the chat doesn't stop a send. A failed one stays, to retry or remove.
 */
export interface OutboxMessage {
  client_id: string;
  conversation_id: number;
  sender_id: string;
  body: string;
  image?: { uri: string; name?: string | null; type?: string | null } | null;
  voice?: { uri: string; ms: number } | null;
  /** Filled once uploaded, so a retry doesn't upload again. */
  image_url?: string | null;
  audio_url?: string | null;
  audio_ms?: number | null;
  created_at: string;
  status: 'sending' | 'failed';
  error?: string;
}

interface Outbox {
  messages: OutboxMessage[];
  send: (draft: Pick<OutboxMessage, 'conversation_id' | 'sender_id' | 'body' | 'image' | 'voice'>) => void;
  retry: (clientId: string) => void;
  remove: (clientId: string) => void;
  /** Signing out: nothing of this account may be sent or shown afterwards. */
  clear: () => void;
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

// One at a time per chat, so messages arrive in the order they were written.
const queues = new Map<number, Promise<void>>();

export const useChatOutbox = create<Outbox>((set, get) => {
  const patch = (clientId: string, change: Partial<OutboxMessage>) =>
    set((s) => ({ messages: s.messages.map((m) => (m.client_id === clientId ? { ...m, ...change } : m)) }));
  const current = (clientId: string) => get().messages.find((m) => m.client_id === clientId);

  const deliver = async (clientId: string) => {
    const start = current(clientId);
    if (!start) return;
    const chatId = start.conversation_id;
    try {
      if (start.image && !start.image_url) patch(clientId, { image_url: await communityApi.uploadImage(start.image) });
      if (start.voice && !start.audio_url) {
        const up = await communityChatsApi.uploadVoice(start.voice.uri);
        patch(clientId, { audio_url: up.url, audio_ms: up.duration_ms || start.voice.ms });
      }
      const m = current(clientId);
      if (!m) return; // signed out meanwhile
      const saved: ChatMessage = await communityChatsApi.send(chatId, {
        client_id: m.client_id, body: m.body, image_url: m.image_url, audio_url: m.audio_url, audio_ms: m.audio_ms,
      });
      if (!current(clientId)) return;
      insertMessage(saved);
      get().remove(clientId);
      refreshChatLists();
    } catch (e: any) {
      patch(clientId, { status: 'failed', error: e?.response?.data?.message });
      // Blocked or no longer available: let the screen swap the composer for the reason.
      if (e?.response?.status === 403) queryClient.invalidateQueries({ queryKey: chatKeys.chat(chatId) });
    }
  };

  const enqueue = (chatId: number, clientId: string) => {
    queues.set(chatId, (queues.get(chatId) ?? Promise.resolve()).then(() => deliver(clientId)));
  };

  return {
    messages: [],
    send: (draft) => {
      const client_id = newId();
      set((s) => ({ messages: [...s.messages, { ...draft, client_id, created_at: new Date().toISOString(), status: 'sending' }] }));
      enqueue(draft.conversation_id, client_id);
    },
    retry: (clientId) => {
      const m = current(clientId);
      if (m?.status !== 'failed') return;
      patch(clientId, { status: 'sending', error: undefined });
      enqueue(m.conversation_id, clientId);
    },
    remove: (clientId) => set((s) => ({ messages: s.messages.filter((m) => m.client_id !== clientId) })),
    clear: () => {
      queues.clear();
      set({ messages: [] });
    },
  };
});
