import React, { createContext, useState, useEffect } from 'react';
import * as SecureStore from 'expo-secure-store';
import { apiClient } from '../api/client';
import { unregisterPush } from '../lib/pushRegistration';
import { queryClient } from '../lib/queryClient';
import { setSessionExpiredHandler } from '../api/client';
import { router } from 'expo-router';
import Toast from 'react-native-toast-message';

/**
 * The API sends snake_case `profile_picture`; screens read `profilePicture`. A nurse who never set a
 * profile picture still uploaded a profile photo with her application: show that one.
 */
function normalizeUser(raw: any): User {
  if (!raw) return raw;
  const picture = raw.profilePicture || raw.profile_picture || raw.nurse_profile?.verification_documents?.photo || undefined;
  return { ...raw, profilePicture: picture };
}

export type User = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  /** Maternal stage. Set for every mother (the LONI app always sends one at sign-up); null for nurse sign-ups. */
  status?: 'pregnant' | 'newMom' | 'ttc' | 'general' | null;
  trimester?: string;
  pregnancyWeek?: string;
  pregnancyStartDate?: string;
  babyAge?: string;
  profilePicture?: string;
  referralCode: string;
  isEmailVerified: boolean;
  isPhoneVerified: boolean;
  user_type?: 'user' | 'nurse' | 'driver' | 'rider' | 'partner' | 'admin';
  account_status?: 'pending' | 'active' | 'suspended';
  nurse_profile?: any;
  /** Nurses only: where the application stands, with the reviewer's reason when she has something to fix. */
  review?: { state: 'pending' | 'changes_requested' | 'approved' | 'rejected' | 'suspended'; reason: string | null };
};

type AuthContextType = {
  user: User | null;
  isLoading: boolean;
  loginUser: (token: string, user?: User | null) => Promise<void>;
  logoutUser: () => Promise<void>;
  /** Reloads the signed-in user; resolves to the fresh user, or null when it could not be loaded. */
  refreshUser: () => Promise<User | null>;
};

export const AuthContext = createContext<AuthContextType>({
  user: null,
  isLoading: true,
  loginUser: async () => {},
  logoutUser: async () => {},
  refreshUser: async () => null,
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadUser = async (timeout?: number): Promise<User | null> => {
    try {
      const token = await SecureStore.getItemAsync('userToken');
      if (token) {
        const res = await apiClient.get('/users/me', timeout ? { timeout } : undefined);
        const fresh = normalizeUser(res.data.data.user);
        setUser(fresh);
        return fresh;
      }
    } catch (e: any) {
      console.log('Failed to load user', e);
      // Only the server rejecting the token ends the session. A timeout, a weak connection or a 5xx
      // must keep it: wiping it here (verification-progress polls this every 15 s) would leave the
      // app looking signed in with no token to send, and the nurse would never see her approval.
      if (e?.response?.status === 401) {
        await SecureStore.deleteItemAsync('userToken');
        setUser(null);
      }
    } finally {
      setIsLoading(false);
    }
    return null;
  };

  useEffect(() => {
    // The server may be waking up on launch, so give this first request longer.
    loadUser(60000);
  }, []);

  const loginUser = async (token: string, userData: User | null = null) => {
    await SecureStore.setItemAsync('userToken', token);
    if (userData) {
      setUser(normalizeUser(userData));
    }
  };

  const logoutUser = async () => {
    // Before the login token goes: a signed-out nurse must not be rung on this phone. Going offline
    // too, or the backend keeps offering mothers' calls to her (one of the few nurses a call rings)
    // while nothing can answer them. Best effort and bounded: signing out must never hang.
    if (user?.user_type === 'nurse') {
      await apiClient.patch('/users/online-status', { is_online: false }, { timeout: 5000 }).catch(() => {});
    }
    try {
      await unregisterPush();
      await SecureStore.deleteItemAsync('userToken');
    } finally {
      queryClient.clear();
      setUser(null);
      // Leave the signed-in screens. Nothing else redirects on sign-out, so signing out from Profile
      // or Settings used to leave the dashboard on screen with no account behind it. Drop the whole
      // signed-in stack too, so Back can't return to it.
      if (router.canDismiss()) router.dismissAll();
      router.replace('/(auth)');
    }
  };

  // Login expired on the server (8 days): sign out once and go back to sign-in with a short note.
  useEffect(() => {
    setSessionExpiredHandler(() => {
      (async () => {
        await unregisterPush({ skipServer: true });
        await SecureStore.deleteItemAsync('userToken');
        queryClient.clear();
        setUser(null);
        Toast.show({ type: 'info', text1: 'Please sign in again', text2: 'Your session has expired.' });
        router.replace('/(auth)/login');
      })().catch(() => {});
    });
    return () => setSessionExpiredHandler(null);
  }, []);

  const refreshUser = () => loadUser();

  return (
    <AuthContext.Provider value={{ user, isLoading, loginUser, logoutUser, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};
