import { apiClient } from './client';
import type { CommunityAuthor, Page } from './community';

export const MESSAGE_MAX = 2000;
export const VOICE_MAX_MS = 5 * 60 * 1000;

export interface ChatMessage {
  id: number;
  conversation_id: number;
  sender_id: string;
  /** Made on the sending phone: matches the server's copy to the bubble already on screen. */
  client_id: string;
  body: string;
  image_url?: string | null;
  audio_url?: string | null;
  audio_ms?: number | null;
  created_at: string;
}

export interface CommunityChat {
  id: number;
  other: CommunityAuthor;
  /** "Mother • Postpartum (3 weeks)" */
  other_label: string;
  blocked_by_me: boolean;
  can_message: boolean;
  unread_count: number;
  last_message?: ChatMessage | null;
}

export interface OutgoingMessage {
  client_id: string;
  body: string;
  image_url?: string | null;
  audio_url?: string | null;
  audio_ms?: number | null;
}

const unwrap = <T>(res: { data: { data: T } }): T => res.data.data;

export const communityChatsApi = {
  list: async (p: { cursor?: string | null; q?: string; unread?: boolean }): Promise<Page<CommunityChat>> =>
    unwrap(await apiClient.get('/community/chats', {
      params: { cursor: p.cursor || undefined, q: p.q || undefined, unread: p.unread || undefined },
    })),

  unreadCount: async (): Promise<number> =>
    unwrap<{ count: number }>(await apiClient.get('/community/chats/unread-count')).count,

  /** The chat with this member, created on the server if there isn't one yet. */
  open: async (userId: string): Promise<CommunityChat> =>
    unwrap(await apiClient.post('/community/chats', { user_id: userId })),

  get: async (id: number): Promise<CommunityChat> => unwrap(await apiClient.get(`/community/chats/${id}`)),

  messages: async (id: number, cursor?: string | null): Promise<Page<ChatMessage>> =>
    unwrap(await apiClient.get(`/community/chats/${id}/messages`, { params: { cursor: cursor || undefined } })),

  send: async (id: number, message: OutgoingMessage): Promise<ChatMessage> =>
    unwrap(await apiClient.post(`/community/chats/${id}/messages`, message)),

  markRead: async (id: number, messageId: number): Promise<void> => {
    await apiClient.post(`/community/chats/${id}/read`, { message_id: messageId });
  },

  uploadVoice: async (uri: string): Promise<{ url: string; duration_ms: number }> => {
    const form = new FormData() as any;
    form.append('audio', { uri, name: 'voice.m4a', type: 'audio/m4a' });
    return unwrap(await apiClient.post('/community/chats/audio', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60_000,
    }));
  },

  block: async (userId: string): Promise<void> => {
    await apiClient.put(`/community/blocks/${userId}`);
  },
  unblock: async (userId: string): Promise<void> => {
    await apiClient.delete(`/community/blocks/${userId}`);
  },
};
