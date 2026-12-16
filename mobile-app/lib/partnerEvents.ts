/**
 * The SUPPORT PARTNER's side of partner sync (lib/partnerSync.ts is the mother's side). The backend tells a
 * partner `partner_sharing_changed`, `partner_stage_changed`, `partner_removed` and `pregnancy_update`
 * over the WebSocket and as pushes; this refreshes the partner screens (or signs out when she removed them).
 *
 * api/socket.ts and context/NotificationContext.tsx only send events here while a partner is signed in
 * (`isPartnerSession()`); a mother's partner_* events keep going to lib/partnerSync.ts.
 */
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { queryClient } from './queryClient';

type SignOut = () => Promise<void>;

/** Set by NotificationContext while a partner is signed in (null otherwise). */
let partnerSignOut: SignOut | null = null;
export function setPartnerSession(signOut: SignOut | null) {
  partnerSignOut = signOut;
}
export function isPartnerSession(): boolean {
  return partnerSignOut !== null;
}

/** Event types a partner gets. Ride events are not here: emergency rides are off for the MVP. */
export function isPartnerSideEvent(type: unknown): type is string {
  return typeof type === 'string' && (type.startsWith('partner_') || type === 'pregnancy_update');
}

/** Refetch everything a partner sees (after reconnecting, or when her sharing / stage changed). */
export function refreshPartnerViews() {
  queryClient.invalidateQueries({ queryKey: ['partner'] });
  queryClient.invalidateQueries({ queryKey: ['notifications'] });
}

let removedHandled = false;

export function applyPartnerSideEvent(type: string, _data?: unknown) {
  // She removed this partner: the account is gone, so sign out (once - WS and push both arrive).
  if (type === 'partner_removed') {
    if (removedHandled || !partnerSignOut) return;
    removedHandled = true;
    const signOut = partnerSignOut;
    Alert.alert('Connection ended', 'She removed you from her support circle, so this account has been closed.');
    signOut()
      .then(() => router.replace('/(auth)'))
      .catch(() => {})
      .finally(() => {
        removedHandled = false;
      });
    return;
  }
  if (type === 'pregnancy_update') {
    queryClient.invalidateQueries({ queryKey: ['partner', 'dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['partner', 'updates'] });
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
    return;
  }
  // partner_sharing_changed / partner_stage_changed (and anything new): everything on screen may differ.
  refreshPartnerViews();
}

/** Where tapping a partner notification (push or Notification Centre row) leads. */
export function partnerTargetFor(type: string | undefined | null): string | null {
  if (type === 'pregnancy_update' || type === 'partner_stage_changed') return '/partner/pregnancy-updates';
  if (type === 'partner_sharing_changed') return '/(partner)/profile';
  return null;
}

/** A tapped push while a partner is signed in. */
export function openPartnerPush(type: string | undefined | null) {
  router.push((partnerTargetFor(type) ?? '/partner/notifications') as any);
}
