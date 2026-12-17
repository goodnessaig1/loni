/**
 * Single place that reacts to the backend telling us a nurse account
 * was approved (pending -> active).
 *
 * The backend fires this from `PATCH /admin/users/{id}/status` over THREE
 * transports by design (see backend-new/app/modules/admin/router.py):
 *   - the call-signaling WebSocket  -> `account_status` event (instant, app foregrounded)
 *   - an FCM data+notification push -> `type: account_approved` (wakes a backgrounded/killed app)
 *   - the verification-progress screen also polls `/users/me` as a last resort
 * All of them funnel through `handleAccountApproved()` here so double
 * delivery is a safe no-op rather than a double refresh / navigation race.
 *
 * `refreshUser` lives on the React AuthContext and can't be imported at
 * module scope, so NotificationContext registers it here once on mount.
 */
import { router } from 'expo-router';
import type { User } from '../context/AuthContext';
import { getPostAuthRoute } from './postAuthRoute';

type RefreshFn = () => Promise<User | null>;

let refreshUser: RefreshFn | null = null;
let lastHandledAt = 0;

export function registerAuthRefresh(fn: RefreshFn | null) {
  refreshUser = fn;
}

/**
 * Refresh the cached user (so `account_status` is now `active`) and send
 * them to the dashboard. De-duped across the ~few seconds it takes all
 * three transports to land.
 */
export async function handleAccountApproved() {
  const now = Date.now();
  if (now - lastHandledAt < 4000) return;
  lastHandledAt = now;

  try {
    await refreshUser?.();
  } catch (e) {
    console.warn('[AccountStatus] refresh after approval failed', e);
  }

  // The approval screen shows the "You're ready" copy and then routes to the nurse tabs.
  router.replace('/(auth)/approved' as any);
}

/**
 * The application was rejected or the nurse was suspended (`account_status` -> `suspended` over the
 * call socket). Refresh the cached user and leave the dashboard / verification screen: the backend
 * no longer lets this account take calls. A rejected application goes back to the form with the
 * reviewer's reason, since she may fix it and apply again; a suspended nurse gets the "isn't active"
 * screen. getPostAuthRoute tells the two apart.
 */
export async function handleAccountSuspended() {
  let fresh: User | null = null;
  try {
    fresh = (await refreshUser?.()) ?? null;
  } catch (e) {
    console.warn('[AccountStatus] refresh after suspension failed', e);
  }
  router.replace(fresh ? getPostAuthRoute(fresh) : { pathname: '/(auth)/not-supported', params: { reason: 'suspended' } });
}

/**
 * Staff asked for changes to the nurse application (push `type: application_changes_requested`). The
 * account stays pending and the backend lets a pending nurse resubmit, so open the credentials form.
 * The backend puts the staff reason in the push body only (not in `/users/me`), so it is passed along
 * from the notification for the form to show.
 */
export function handleApplicationChangesRequested(reason?: string | null) {
  const text = reason?.trim();
  router.replace({ pathname: '/(auth)/complete-profile-nurse', params: text ? { reason: text } : {} });
}
