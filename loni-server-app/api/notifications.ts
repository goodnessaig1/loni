import { apiClient } from './client';

export type NotificationType = string;

export interface AppNotification {
  id: number;
  type: NotificationType;
  title: string;
  body: string;
  data: Record<string, any> | null;
  read: boolean;
  created_at: string;
}

export interface NotificationsResponse {
  unread_count: number;
  notifications: AppNotification[];
}

export const notificationsApi = {
  list: async (): Promise<NotificationsResponse> => {
    const response = await apiClient.get('/users/notifications');
    return response.data.data;
  },
  markAllRead: async (): Promise<void> => {
    await apiClient.post('/users/notifications/mark-read');
  },
};
