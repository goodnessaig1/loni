import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import Toast from 'react-native-toast-message';
import { openFromPush, PushData } from '../lib/checkinLinks';
import { queryClient } from '../lib/queryClient';
import { registerForPushNotificationsAsync } from '../utils/notifications';
import { registerPushToken } from '../lib/pushRegistration';
import { AuthContext } from './AuthContext';
import { connectCallSocket, disconnectCallSocket } from '../api/socket';
import { applyServerCallEvent } from '../lib/callEvents';
import { applyServerRideEvent } from '../lib/rideEvents';
import { FEATURES } from '../lib/features';
import { applyPartnerEvent, isPartnerEvent } from '../lib/partnerSync';
import {
  applyPartnerSideEvent,
  isPartnerSession,
  isPartnerSideEvent,
  openPartnerPush,
  setPartnerSession,
} from '../lib/partnerEvents';
import { applyChatPush, openChatScreen } from '../lib/communityChatCache';
import { router } from 'expo-router';
import { setupCallKeep } from '../lib/callKeepService';
import { requestMicrophonePermission } from '../lib/permissions';
import { accountRole } from '../lib/postAuthRoute';
import { signUpPrompts } from '../lib/onboarding';

/**
 * Where a tapped push leads, for whoever is signed in. Every type the backend pushes is either routed here or
 * deliberately left on the screen the app opens to (calls ring through CallKeep / the in-app call modals).
 */
function openPushTarget(data: PushData, role: ReturnType<typeof accountRole>) {
  const type: string | undefined = data?.type;
  if (!type || !role || role === 'other') return;
  if (role === 'partner') {
    if (!isPartnerSideEvent(type)) return;
    // She removed this partner: the account is gone, so sign out (same as the live event).
    if (type === 'partner_removed') applyPartnerSideEvent(type, data);
    else openPartnerPush(type);
    return;
  }
  // A mother.
  if (type === 'checkin') {
    openFromPush(data);
    return;
  }
  // A partner joined or left: open her support-partner list.
  if (type.startsWith('partner_')) {
    router.push('/profile/emergency-contacts' as any);
    return;
  }
  if (type === 'community_message' && data?.conversation_id) {
    openChatScreen(data.conversation_id);
    return;
  }
  // Someone commented on her post (same place the Notification Centre row opens).
  if (type.startsWith('community')) router.push('/(tabs)/community' as any);
}

interface NotificationContextType {
  pushToken: string | null;
}

const NotificationContext = createContext<NotificationContextType | null>(null);

export const NotificationProvider = ({ children }: { children: React.ReactNode }) => {
  const [pushToken, setPushToken] = useState<string | null>(null);

  const { user, isLoading, logoutUser } = useContext(AuthContext);
  const userRef = useRef(user);
  const loadingRef = useRef(isLoading);
  loadingRef.current = isLoading;
  // Mothers and support partners use this app; nurse/driver/admin accounts only see "use LONI Care", so
  // they get no push registration, socket or call handling here (their calls ring in the LONI Care app).
  const role = accountRole(user);
  const servedHere = role === 'mother' || role === 'partner';
  // A signed-in support partner gets the partner-side event handling (lib/partnerEvents.ts).
  const isPartner = role === 'partner';
  const logoutRef = useRef(logoutUser);
  logoutRef.current = logoutUser;
  useEffect(() => {
    // Only used when she removed this partner, i.e. the account no longer exists on the server.
    setPartnerSession(isPartner ? () => logoutRef.current({ accountDeleted: true }) : null);
    return () => setPartnerSession(null);
  }, [isPartner]);

  // While a new mother is between creating her account and the permissions step, the OS prompts wait
  // (lib/onboarding.ts signUpPrompts); `promptsReady` flips when that step is done.
  const [promptsReady, setPromptsReady] = useState(() => !signUpPrompts.isDeferred());
  const signedUpThisRun = useRef(false);
  useEffect(() => {
    if (!user) return;
    if (signUpPrompts.isDeferred()) {
      signedUpThisRun.current = true;
      setPromptsReady(false);
      return signUpPrompts.onRelease(() => setPromptsReady(true));
    }
    setPromptsReady(true);
  }, [user]);

  // A tapped notification that arrived before anyone was signed in (cold start): opened once the user loads.
  const pendingOpen = useRef<PushData>(undefined);
  useEffect(() => {
    userRef.current = user;
    if (!pendingOpen.current) return;
    if (user) {
      const data = pendingOpen.current;
      pendingOpen.current = undefined;
      // After the root index has redirected to her home, so this screen opens on top of it.
      const t = setTimeout(() => openPushTarget(data, accountRole(user)), 400);
      return () => clearTimeout(t);
    }
    // Nobody is signed in: the tap can't open anything (and must not fire for whoever signs in later).
    if (!isLoading) pendingOpen.current = undefined;
  }, [user, isLoading]);

  useEffect(() => {
    // Native outgoing-call UI (Issue 5) - see lib/callKeepService.ts.
    setupCallKeep().catch((e) => console.error('[CallKeep] setup failed', e));
  }, []);

  useEffect(() => {
    /**
     * Issue 1/10/11 fix: this previously registered two `expo-notifications`
     * listeners (addNotificationReceivedListener /
     * addNotificationResponseReceivedListener) and NO Firebase `onMessage`
     * listener at all. `expo-notifications` only fires for notifications
     * that went through Expo's own push service / local notification APIs.
     * This backend sends raw FCM data messages via firebase-admin directly
     * (see registerForPushNotificationsAsync, which explicitly requests a
     * native FCM/APNs token via getDevicePushTokenAsync, not an Expo push
     * token) - so those two listeners never fired for incoming_call /
     * call_accepted on this app. That means the Mother app had NO working
     * foreground handler for "call accepted" at all before this fix; it
     * was depending entirely on the notification tray, which most
     * platforms suppress while the app is foregrounded for data-only
     * messages. Replaced with Firebase's own `onMessage`, routed through
     * the shared `applyServerCallEvent` handler (lib/callEvents.ts) so
     * foreground push and the WebSocket apply identical logic.
     */
    const importMessaging = require('@react-native-firebase/messaging').default;
    const messaging = importMessaging();

    // Tapping a notification (app in background, or launching the app from it) opens what it points at.
    const handleOpen = (remoteMessage: any) => {
      const data: PushData = remoteMessage?.data;
      if (!data?.type) return;
      // Cold start: the user is still loading, so wait until she is signed in.
      if (!userRef.current) {
        if (loadingRef.current) pendingOpen.current = data;
        return;
      }
      openPushTarget(data, accountRole(userRef.current));
    };
    const unsubscribeOpened = messaging.onNotificationOpenedApp(handleOpen);
    messaging.getInitialNotification().then(handleOpen).catch(() => {});

    const unsubscribeFirebase = messaging.onMessage(async (remoteMessage: any) => {
      const data = remoteMessage.data;
      // A nurse/driver/admin account signed in here: its calls and alerts belong to the LONI Care app.
      if (accountRole(userRef.current) === 'other') return;
      if (data?.type === 'checkin') {
        // App is open: a quiet in-app banner instead of a system alert. Tap it to open the conversation.
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
        Toast.show({
          type: 'info',
          text1: data.title || remoteMessage.notification?.title || 'Loni',
          text2: data.body || remoteMessage.notification?.body || '',
          visibilityTime: 8000,
          onPress: () => { Toast.hide(); openFromPush(data); },
        });
        return;
      }
      if (data?.type === 'community_message') {
        applyChatPush(data, remoteMessage.notification?.title, remoteMessage.notification?.body);
        return;
      }
      if (typeof data?.type === 'string' && data.type.startsWith('ride_')) {
        if (FEATURES.rides) applyServerRideEvent(data.type, data);
        return;
      }
      if (isPartnerSession() && isPartnerSideEvent(data?.type)) {
        applyPartnerSideEvent(data.type, data);
        return;
      }
      if (isPartnerEvent(data?.type)) {
        applyPartnerEvent(data.type, data, { title: remoteMessage.notification?.title, body: remoteMessage.notification?.body });
        return;
      }
      if (data?.type) {
        const parsed: any = { ...data };
        for (const key of ['caller', 'receiver']) {
          if (typeof parsed[key] === 'string') {
            try { parsed[key] = JSON.parse(parsed[key]); } catch { /* leave as-is */ }
          }
        }
        applyServerCallEvent(data.type, parsed);
      }
    });

    return () => {
      unsubscribeFirebase();
      unsubscribeOpened();
    };
  }, []);

  const pushUserId = servedHere && promptsReady ? user?.id ?? null : null;
  useEffect(() => {
    async function initPush() {
      if (!pushUserId) return;

      const token = await registerForPushNotificationsAsync();
      if (token) {
        setPushToken(token);

        try {
          await registerPushToken(token);
          console.log('[Push] Successfully registered device with backend.');
        } catch (error) {
          console.error('[Push] Failed to register device with backend:', error);
        }
      }
    }

    initPush();

    // Firebase rotates tokens from time to time; without this, pushes stop until the app is reopened.
    if (!pushUserId) return;
    const Notifications = require('expo-notifications');
    const sub = Notifications.addPushTokenListener(({ data }: { data: string }) => {
      if (typeof data !== 'string' || !data) return;
      setPushToken(data);
      registerPushToken(data).catch((e) => console.error('[Push] Re-register after token change failed', e));
    });
    return () => sub.remove();
  }, [pushUserId]);

  const micUserId = role === 'mother' && promptsReady && !signedUpThisRun.current ? user?.id ?? null : null;
  useEffect(() => {
    // Only mothers call nurses, so partners are never asked. A mother who just signed up is not asked here
    // either: one prompt nobody explained, in the middle of onboarding, is worse than asking at her first call.
    // Proactive microphone permission: app/(auth)/permissions.tsx already
    // requests this during signup, but that onboarding screen is only ever
    // shown to brand-new, unauthenticated users - existing accounts that
    // registered before this flow existed (or a token that just never
    // expires) skip it entirely and would otherwise hit the old "prompt
    // appears mid-call" behavior on their next call. requestMicrophonePermission
    // is a safe no-op if already granted/blocked, so calling it here, once
    // per app launch as soon as a user is authenticated, closes that gap
    // without ever showing a duplicate or unwanted dialog.
    if (micUserId) {
      requestMicrophonePermission().catch((e) =>
        console.error('[Permissions] Microphone bootstrap failed', e)
      );
    }
  }, [micUserId]);

  const socketUserId = servedHere ? user?.id ?? null : null;
  useEffect(() => {
    // Issue 1/2/8: open the real-time signaling socket as soon as we have
    // an authenticated user, and tear it down on logout. This is what
    // makes "Accept" -> caller UI update nearly instantaneous instead of
    // depending entirely on push delivery latency.
    if (socketUserId) {
      connectCallSocket();
    } else {
      disconnectCallSocket();
    }
    return () => {
      disconnectCallSocket();
    };
  }, [socketUserId]);

  return (
    <NotificationContext.Provider value={{ pushToken }}>
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
};
