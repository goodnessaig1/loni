import React, { createContext, useContext, useEffect, useState } from 'react';
import notifee, { EventType } from '@notifee/react-native';
import { registerForPushNotificationsAsync } from '../utils/notifications';
import { registerPushToken } from '../lib/pushRegistration';
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import { AuthContext } from './AuthContext';
import { apiClient } from '../api/client';
import { connectCallSocket, disconnectCallSocket } from '../api/socket';
import { applyServerCallEvent, acceptCallDirect, rejectCallDirect } from '../lib/callEvents';
import { useCallStore } from '../store/callStore';
import { setupCallKeep } from '../lib/callKeepService';
import { setupVoipPush } from '../lib/voipPush';
import { requestMicrophonePermission } from '../lib/permissions';
import { weekLabel } from '../lib/pregnancy';
import { handleAccountApproved, handleApplicationChangesRequested, registerAuthRefresh } from '../lib/accountStatus';

interface NotificationContextType {
  pushToken: string | null;
}

const NotificationContext = createContext<NotificationContextType | null>(null);

export const NotificationProvider = ({ children }: { children: React.ReactNode }) => {
  const [pushToken, setPushToken] = useState<string | null>(null);

  const { user, refreshUser } = useContext(AuthContext);

  useEffect(() => {
    // Let module-scope code (the call socket, FCM tap handlers) trigger a
    // user refresh after an account-approval event - `refreshUser` lives on
    // the React context and can't be imported directly there.
    registerAuthRefresh(refreshUser);
    return () => { registerAuthRefresh(null); };
  }, [refreshUser]);

  useEffect(() => {
    // Redundant-safe: index.js already calls both of these at module load
    // (required for a cold-start-via-push scenario), but calling again
    // here is a guarded no-op and ensures they're set up even if this
    // provider somehow mounts before index.js's module-scope code ran in
    // some future refactor.
    setupCallKeep().catch((e) => console.error('[CallKeep] setup failed', e));
    setupVoipPush();
  }, []);

  useEffect(() => {
    /**
     * Issue 1/10/11 fix: this previously registered `expo-notifications`
     * listeners that never fire for this app's raw-FCM-data-message
     * architecture (see mobile-app/context/NotificationContext.tsx for the
     * full explanation) alongside a working Firebase `onMessage` handler -
     * removed the dead ones. Foreground delivery now goes through the
     * shared `applyServerCallEvent` so it's identical to what the
     * WebSocket does.
     */
    const importMessaging = require('@react-native-firebase/messaging').default;
    const unsubscribeFirebase = importMessaging().onMessage(async (remoteMessage: any) => {
      const data = remoteMessage.data;

      // Account approved while the app is foregrounded: refresh the user and
      // jump to the dashboard. (The WebSocket usually beats this; both are
      // de-duped in handleAccountApproved.)
      if (data?.type === 'account_approved') {
        handleAccountApproved();
        return;
      }

      // Staff asked for changes to the application: open the credentials form with their reason
      // (the push body carries it).
      if (data?.type === 'application_changes_requested') {
        handleApplicationChangesRequested(remoteMessage.notification?.body);
        return;
      }

      // Support-partner and ride events belong to the mother app (partners moved there; rides are off).
      if (typeof data?.type === 'string'
          && (data.type.startsWith('ride_') || data.type.startsWith('partner_') || data.type === 'pregnancy_update')) return;

      if (data?.type) {
        const parsed: any = { ...data };
        for (const key of ['caller', 'receiver']) {
          if (typeof parsed[key] === 'string') {
            try { parsed[key] = JSON.parse(parsed[key]); } catch { /* leave as-is */ }
          }
        }
        applyServerCallEvent(data.type, parsed);

        // Foreground heads-up notification
        if (data.type === 'incoming_call') {
          const uiMode = process.env.EXPO_PUBLIC_CALL_UI_MODE || 'NATIVE_DIALER';
          if (uiMode === 'IN_APP_UI' && Platform.OS === 'android') {
            const { AndroidImportance } = require('@notifee/react-native');
            let callerName = data.caller_name || 'Someone';
            let profilePic = undefined;
            let subtitle = '';
            try {
              if (parsed.caller) {
                callerName = parsed.caller.name || callerName;
                profilePic = parsed.caller.profile_picture;
                if (parsed.caller.trimester) {
                   const week = weekLabel(parsed.caller.pregnancy_week);
                   subtitle = `\n${parsed.caller.trimester}${week ? ` • ${week}` : ''}`;
                } else if (parsed.caller.hospital_affiliation) {
                   subtitle = `\n${parsed.caller.hospital_affiliation}`;
                }
              }
            } catch (e) {}

            const channelId = await notifee.createChannel({
              id: 'calls_v7_in_app',
              name: 'Incoming Requests',
              vibration: true,
              importance: AndroidImportance.HIGH,
              sound: 'notification',
            });
            const androidConfig: any = {
              channelId,
              importance: AndroidImportance.HIGH,
              autoCancel: true,
              pressAction: { id: 'default', launchActivity: 'default' },
            };
            if (typeof profilePic === 'string' && profilePic.trim().length > 0) {
              androidConfig.largeIcon = profilePic;
              androidConfig.circularLargeIcon = true;
            }
            await notifee.displayNotification({
              id: `incoming-${data.call_id}`,
              title: 'Mother needs assistance',
              body: `${callerName}${subtitle} is requesting a call. Tap to view.`,
              data: data,
              android: androidConfig,
            });
          }
        } else if (['call_accepted', 'call_rejected', 'call_ended', 'call_timeout', 'call_missed', 'call_failed'].includes(data.type)) {
          if (data.call_id) {
            await notifee.cancelNotification(`incoming-${data.call_id}`).catch(() => {});
          }
        }
      }
    });

    return () => {
      unsubscribeFirebase();
    };
  }, []);

  useEffect(() => {
    /**
     * Issue 4 fix (the critical missing piece): index.js already builds a
     * full-screen, high-priority notifee notification with Accept/Decline
     * actions when a call arrives in the background - but NOTHING was
     * listening for those action presses. Tapping "Accept" or "Decline" on
     * the incoming-call notification did nothing at all.
     *
     * notifee requires action presses to be handled in TWO places:
     *  - onBackgroundEvent (registered at module scope in index.js) for
     *    when the JS engine isn't already running a React tree.
     *  - onForegroundEvent (here) for when the app is already open/in the
     *    foreground and the same notification is still showing/tapped.
     */
    return notifee.onForegroundEvent(async ({ type, detail }) => {
      const callId = detail.notification?.data?.call_id;
      if (!callId) return;
      const id = Number(callId);

      if (type === EventType.ACTION_PRESS && detail.pressAction?.id === 'accept') {
        await notifee.cancelNotification(detail.notification!.id!);
        try {
          await acceptCallDirect(id);
        } catch (e) {
          console.error('[Notifee] Failed to accept call from notification action', e);
        }
      } else if (type === EventType.ACTION_PRESS && detail.pressAction?.id === 'decline') {
        await notifee.cancelNotification(detail.notification!.id!);
        try {
          await rejectCallDirect(id);
        } catch (e) {
          console.error('[Notifee] Failed to decline call from notification action', e);
        }
      } else if (type === EventType.PRESS) {
        // Tapped the notification body itself (not an action button): the
        // data was already used to hydrate the store by the background
        // handler's setIncomingCall equivalent - just make sure the
        // incoming-call UI has what it needs.
        const data = detail.notification?.data as any;
        if (data?.type === 'incoming_call') {
          applyServerCallEvent('incoming_call', {
            call_id: data.call_id,
            room_name: data.room_name,
            caller: data.caller ? JSON.parse(data.caller) : { id: '', name: data.caller_name },
          });
        }
      }
    });
  }, []);

  useEffect(() => {
    // Issue 4: if the app was fully killed and got cold-started by the
    // user tapping the full-screen incoming-call notification, replay that
    // notification's data once the store exists so the incoming-call
    // screen renders instead of the app opening to a blank home screen
    // with a ringing notification the user already dismissed by tapping.
    notifee.getInitialNotification().then((initial) => {
      if (!initial) return;
      const data = initial.notification.data as any;
      if (data?.type === 'incoming_call') {
        require('../lib/callSync').ringIfStillRinging(data);
      }
    });
  }, []);

  useEffect(() => {
    // Account-approval push tapped from the system tray. Firebase (not
    // notifee) owns these notification+data messages: onNotificationOpenedApp
    // fires when the app was backgrounded, getInitialNotification when it was
    // fully killed and the tap cold-started it.
    const importMessaging = require('@react-native-firebase/messaging').default;

    const handleOpen = (remoteMessage: any) => {
      const t = remoteMessage?.data?.type;
      if (t === 'incoming_call') {
        // iOS: the visible incoming-call alert was tapped (no CallKit yet).
        require('../lib/callSync').ringIfStillRinging(remoteMessage.data);
      } else if (t === 'account_approved') {
        handleAccountApproved();
      } else if (t === 'application_changes_requested') {
        handleApplicationChangesRequested(remoteMessage?.notification?.body);
      }
    };

    const unsubscribeOpened = importMessaging().onNotificationOpenedApp(handleOpen);
    importMessaging().getInitialNotification().then((m: any) => m && handleOpen(m));

    return () => unsubscribeOpened();
  }, []);

  // Only nurse accounts are rung or told about approvals here. A mother, support partner or driver
  // who signs in only sees the "not supported" screen: registering this phone's push token (or
  // opening the call socket) for them would move their pushes away from the LONI app on this phone.
  const isNurse = user?.user_type === 'nurse';
  const userKey = isNurse ? user!.id : null;
  // The backend refuses the call socket for a suspended account (close 4401): don't retry it forever.
  const socketKey = isNurse && user!.account_status !== 'suspended' ? user!.id : null;

  useEffect(() => {
    async function initPush() {
      if (!userKey) return;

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
    if (!userKey) return;
    const Notifications = require('expo-notifications');
    const sub = Notifications.addPushTokenListener(({ data }: { data: string }) => {
      if (typeof data !== 'string' || !data) return;
      setPushToken(data);
      registerPushToken(data).catch((e) => console.error('[Push] Re-register after token change failed', e));
    });
    return () => sub.remove();
  }, [userKey]);

  // Only an approved nurse takes calls, so only she is asked for the microphone. An applicant used to get the
  // prompt in the middle of her application form, with no call in sight.
  const micKey = isNurse && user!.account_status === 'active' ? user!.id : null;

  useEffect(() => {
    // Proactive microphone permission, so the prompt never appears mid-call: the nurse is the one who has
    // to *accept* calls immediately. This is the only place the app asks (sign-up goes straight to the
    // application form). requestMicrophonePermission is a safe no-op if already granted/blocked, so
    // calling it once per app launch never shows a duplicate dialog.
    if (micKey) {
      requestMicrophonePermission().catch((e) =>
        console.error('[Permissions] Microphone bootstrap failed', e)
      );
    }
  }, [micKey]);

  useEffect(() => {
    // Issue 1/2/8: open the real-time signaling socket as soon as we have
    // an authenticated (Nurse) user, and tear it down on logout.
    if (socketKey) {
      connectCallSocket();
    } else {
      disconnectCallSocket();
    }
    return () => {
      disconnectCallSocket();
    };
  }, [socketKey]);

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
