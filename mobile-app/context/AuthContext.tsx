import React, { createContext, useState, useEffect, useRef } from 'react';
import { resetRideMemory, useRideStore } from '../store/rideStore';
import * as SecureStore from 'expo-secure-store';
import { apiClient, isSuspendedError, setAccountSuspendedHandler, setSessionExpiredHandler } from '../api/client';
import { useChatOutbox } from '../store/chatOutbox';
import { queryClient } from '../lib/queryClient';
import { unregisterPush } from '../lib/pushRegistration';
import { router } from 'expo-router';
import Toast from 'react-native-toast-message';

/** '0' when the user signed in with "Remember me" unticked (login screen). */
const REMEMBER_KEY = 'session.remember';

/** The next account on this phone must not inherit this one's ride tracker. */
function forgetRides() {
  useRideStore.getState().clear('IDLE');
  resetRideMemory();
}

/** Suspended mother / partner (403 from the server): stays up longer than the usual toast. */
function showSuspendedToast() {
  Toast.show({
    type: 'error',
    text1: 'Account suspended',
    text2: 'Your account has been suspended. Contact support.',
    visibilityTime: 8000,
  });
}

export type User = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  /** pregnant, a new mom, trying to conceive, or just here for her general health. */
  status: 'pregnant' | 'newMom' | 'ttc' | 'general';
  trimester?: string;
  pregnancyWeek?: string;
  pregnancyStartDate?: string;
  babyAge?: string;
  /** Due date LONI counts from (ISO date), set by the pregnancy set-up. */
  edd?: string | null;
  edd_latest?: string | null;
  edd_method?: 'single' | 'range' | 'weeks' | 'lmp' | null;
  /** When "I've given birth" was recorded; the undo window runs from here. */
  birth_recorded_at?: string | null;
  /** Pregnant and LONI knows when the baby is due. False shows the "Set up your pregnancy" card. */
  pregnancy_setup_complete?: boolean;
  user_type?: 'user' | 'partner' | 'nurse' | 'driver' | 'rider' | 'admin';
  profilePicture?: string;
  referralCode: string;
  isEmailVerified: boolean;
  isPhoneVerified: boolean;
};

type AuthContextType = {
  user: User | null;
  isLoading: boolean;
  /**
   * `remember: false` ("Remember me" unticked) keeps the session only until the app is next started.
   * Without `user` (POST /auth/login returns only a token) the profile is fetched; if that fails the token is
   * dropped again and the error is thrown, so a sign-in never leaves the app "signed in" with no user.
   */
  loginUser: (token: string, user?: User | null, options?: { remember?: boolean }) => Promise<User>;
  /** `accountDeleted`: the server already removed this account (a partner who left or was removed), so don't call it. */
  logoutUser: (options?: { accountDeleted?: boolean }) => Promise<void>;
  refreshUser: () => Promise<void>;
  /** Replace the cached user with a fresh copy a mutation already returned (no extra round trip). */
  updateUser: (user: User) => void;
};

export const AuthContext = createContext<AuthContextType>({
  user: null,
  isLoading: true,
  loginUser: async () => { throw new Error('AuthProvider missing'); },
  logoutUser: async () => {},
  refreshUser: async () => {},
  updateUser: () => {},
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const userRef = useRef(user);
  userRef.current = user;
  // While signing out, a request that fails with 401 (the account is already gone, or the token was just
  // deleted) must not also trigger the "session expired" sign-out and its competing navigation.
  const signingOut = useRef(false);

  /** Forget this session on the phone only: the server already refuses it (expired or suspended). */
  const clearLocalSession = async () => {
    await unregisterPush({ skipServer: true });
    await SecureStore.deleteItemAsync('userToken');
    await SecureStore.deleteItemAsync(REMEMBER_KEY);
    queryClient.clear();
    forgetRides();
    useChatOutbox.getState().clear();
    setUser(null);
  };

  /** `launch`: the first load of this app start - the only time a "don't remember me" session ends. */
  const loadUser = async (opts: { timeout?: number; launch?: boolean } = {}) => {
    const { timeout, launch = false } = opts;
    try {
      const token = await SecureStore.getItemAsync('userToken');
      if (launch && token && (await SecureStore.getItemAsync(REMEMBER_KEY)) === '0') {
        // Signed in without "Remember me": this is a new launch, so that session is over.
        await unregisterPush().catch(() => {});
        await SecureStore.deleteItemAsync('userToken');
        await SecureStore.deleteItemAsync(REMEMBER_KEY);
        return;
      }
      if (token) {
        const res = await apiClient.get('/users/me', timeout ? { timeout } : undefined);
        setUser(res.data.data.user);
      }
    } catch (e: any) {
      console.log('Failed to load user', e);
      // Only the server rejecting the token ends the session. A timeout, a weak connection or a 5xx
      // must keep it: wiping it here would leave the app looking signed in with no token to send.
      if (e?.response?.status === 401) {
        await SecureStore.deleteItemAsync('userToken');
        setUser(null);
      }
      // Suspended while signed out of the app (launch): the interceptor's handler only acts on a loaded
      // session, so end it here. Once signed in, that handler does it (and navigates).
      if (isSuspendedError(e) && !userRef.current) {
        await clearLocalSession();
        showSuspendedToast();
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    // The server may be waking up on launch, so give this first request longer.
    loadUser({ timeout: 60000, launch: true });
  }, []);

  const loginUser = async (token: string, userData?: User | null, options?: { remember?: boolean }) => {
    let me = userData ?? null;
    if (!me) {
      // The token is not stored yet, so send it on this one request.
      const res = await apiClient.get('/users/me', { headers: { Authorization: `Bearer ${token}` } });
      me = res.data?.data?.user ?? null;
      if (!me) throw new Error('We could not load your account. Please try again.');
    }
    // A different account than the one whose data is cached (no sign-out in between, e.g. a partner
    // accepting an invite on a phone where someone else was signed in).
    if (userRef.current && userRef.current.id !== me.id) {
      queryClient.clear();
      forgetRides();
      useChatOutbox.getState().clear();
    }
    await SecureStore.setItemAsync('userToken', token);
    await SecureStore.setItemAsync(REMEMBER_KEY, options?.remember === false ? '0' : '1');
    setUser(me);
    return me;
  };

  const logoutUser = async (options?: { accountDeleted?: boolean }) => {
    signingOut.current = true;
    try {
      // Before the login token goes: this phone must stop getting this account's pushes. A deleted account
      // has no devices left on the server (and the call would only fail with 401).
      await unregisterPush({ skipServer: !!options?.accountDeleted });
      await SecureStore.deleteItemAsync('userToken');
      await SecureStore.deleteItemAsync(REMEMBER_KEY);
      // Cached subscription / care / community data belongs to the account that just left.
      queryClient.clear();
      forgetRides();
      useChatOutbox.getState().clear();
      setUser(null);
    } finally {
      // Requests already in flight for the old account may still come back with 401 for a moment.
      setTimeout(() => { signingOut.current = false; }, 3000);
    }
  };

  // Login expired on the server (8 days): sign out once and go back to sign-in with a short note.
  useEffect(() => {
    setSessionExpiredHandler(() => {
      // Already signed out (nothing to expire), or signing out right now (that sign-out decides where to go).
      if (!userRef.current || signingOut.current) return;
      (async () => {
        await clearLocalSession();
        Toast.show({
          type: 'info',
          text1: 'Please sign in again',
          text2: 'Your session has expired.',
        });
        router.replace('/(auth)/login');
      })().catch(() => {});
    });
    // An admin suspended this mother / partner: every call now answers 403. Same local sign-out, with the reason.
    setAccountSuspendedHandler(() => {
      if (!userRef.current || signingOut.current) return;
      (async () => {
        await clearLocalSession();
        showSuspendedToast();
        router.replace('/(auth)/login');
      })().catch(() => {});
    });
    return () => {
      setSessionExpiredHandler(null);
      setAccountSuspendedHandler(null);
    };
  }, []);

  const refreshUser = async () => {
    await loadUser();
  };

  return (
    <AuthContext.Provider
      value={{ user, isLoading, loginUser, logoutUser, refreshUser, updateUser: setUser }}>
      {children}
    </AuthContext.Provider>
  );
};
