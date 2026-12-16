import { apiClient } from './client';

/**
 * Support-partner side of LONI (user_type = 'partner'). A partner is invited by a mother, finishes the
 * account in this app (POST /auth/setup-partner, then /auth/verify-partner-setup with the emailed code)
 * and then sees only what she chose to share.
 *
 * Emergency rides are out of the MVP (lib/features.ts), so the dashboard's `active_alert` and the
 * live-ride parts of the old partner app are not used here.
 */

export interface PartnerDashboardUpdate {
  week: number;
  title: string;
  body: string;
  expect: string[];
}

export interface PartnerDashboard {
  partner: { name: string; profile_picture: string | null };
  inviter: {
    id: string;
    name: string;
    profile_picture: string | null;
    status: 'pregnant' | 'newMom' | 'ttc' | 'general' | null;
    week: number | null;
  };
  sharing: { location: boolean; updates: boolean; emergency: boolean };
  updates: PartnerDashboardUpdate[];
}

export interface PartnerMilestone {
  week: number;
  title: string;
  body: string;
  expect: string[];
  state: 'done' | 'current' | 'upcoming';
}

export interface PartnerUpdates {
  inviter_name: string;
  status: 'pregnant' | 'newMom' | 'ttc' | 'general' | null;
  week: number | null;
  trimester?: string | null;
  /** false when she has turned off sharing updates with this partner */
  shared: boolean;
  milestones: PartnerMilestone[];
}

export interface PartnerConnection {
  inviter_name: string;
  relationship: string;
  status: 'pending' | 'connected';
  connected_at: string | null;
  location: boolean;
  updates: boolean;
  emergency: boolean;
}

/** Server-side notification switches (backend `account` module). Partners use these three. */
export type PartnerPrefs = Partial<Record<'push' | 'email_updates' | 'sms_alerts', boolean>>;

export interface SupportInfo {
  email: string;
  phone: string;
  hours: string;
  subjects: string[];
}

export const partnerApi = {
  getDashboard: async (): Promise<PartnerDashboard> => (await apiClient.get('/users/partner-dashboard')).data.data,
  getUpdates: async (): Promise<PartnerUpdates> => (await apiClient.get('/users/partner-updates')).data.data,
  getConnection: async (): Promise<PartnerConnection> => (await apiClient.get('/users/partner-connection')).data.data,
  /** Stop getting her updates: removes the connection and this partner account. */
  leaveConnection: async () => (await apiClient.delete('/users/partner-connection')).data,

  getSettings: async (): Promise<PartnerPrefs> => (await apiClient.get('/account/settings')).data.data.prefs,
  updateSettings: async (prefs: PartnerPrefs): Promise<PartnerPrefs> =>
    (await apiClient.put('/account/settings', { prefs })).data.data.prefs,
  supportInfo: async (): Promise<SupportInfo> => (await apiClient.get('/account/support')).data.data,

  /**
   * Step 1 of accepting an invitation. Nothing changes on the account yet: the backend stores the details
   * and emails a 4-digit code to the invited address. Calling it again sends a new code (and keeps the
   * details), which is how "Resend Code" works - /auth/resend-otp would drop the pending details.
   */
  setup: async (body: { email: string; password: string; name?: string; phone?: string }) =>
    (await apiClient.post('/auth/setup-partner', body)).data as { success: boolean; message: string },
  /** Step 2: the emailed code. Sets the password, verifies the email and connects her. Returns no token. */
  verifySetup: async (body: { email: string; otp: string }) =>
    (await apiClient.post('/auth/verify-partner-setup', body)).data as { success: boolean; message: string },
};
