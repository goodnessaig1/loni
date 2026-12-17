import { apiClient } from './client';

export interface EmergencyContact {
  email: string;
  id: number;
  name: string;
  phone: string;
  relationship: string;
  status: 'pending' | 'connected';
  profile_picture: string | null;
  location: boolean;
  updates: boolean;
  emergency: boolean;
  created_at: string;
}

export const emergencyContactsApi = {
  getContacts: async () => {
    const response = await apiClient.get('/users/emergency-contacts');
    return response.data;
  },
  invitePartner: async (data: { email: string; message: string; fullname?: string }) => {
    const response = await apiClient.post('/users/invite-partner', data);
    // "Partner invited successfully", or "Invite sent again" when her invite to this email is still pending.
    return response.data as { success: boolean; message: string };
  },
  addContacts: async (contacts: any[]) => {
    const response = await apiClient.post('/users/emergency-contacts', { contacts });
    return response.data;
  },
  /** Email the invite again to a partner who hasn't accepted yet. */
  resendInvite: async (contactId: number) => {
    const response = await apiClient.post(`/users/emergency-contacts/${contactId}/resend-invite`);
    return response.data as { success: boolean; message: string };
  },
  removeContact: async (contactId: number) => {
    const response = await apiClient.delete(`/users/emergency-contacts/${contactId}`);
    return response.data;
  },
  updateContactPermissions: async (contactId: number, permissions: { location?: boolean; updates?: boolean; emergency?: boolean }) => {
    const response = await apiClient.patch(`/users/emergency-contacts/${contactId}/permissions`, permissions);
    return response.data;
  }
};
