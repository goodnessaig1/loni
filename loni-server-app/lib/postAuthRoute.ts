import type { Href } from 'expo-router';
import type { User } from '../context/AuthContext';

/**
 * The single place that decides where a signed-in user lands. Used by the
 * root index redirect and by the login / verify / approved screens so they
 * never drift apart.
 *
 * This app is nurse-only. Support partners use the mother app (LONI) now, so
 * they get the same "not supported" screen as mothers and drivers.
 */
export function getPostAuthRoute(user: User | null): Href {
  if (!user) return '/(auth)';

  // Freshly registered account that hasn't become a nurse yet. Mothers share the 'user' type, but the
  // LONI app always records her maternal stage at sign-up (this app's sign-up never does). Without this
  // check a mother signing in here would be sent to the nurse application, and submitting it
  // (POST /users/profile/nurse) would turn her account into a nurse account.
  // (Current builds sign up with userType 'nurse'; this 'user' branch keeps accounts created by older builds working.)
  if (user.user_type === 'user') return user.status ? '/(auth)/not-supported' : '/(auth)/complete-profile-nurse';

  if (user.user_type === 'nurse') {
    // Rejected applications and suspended nurses (backend: account_status 'suspended') cannot take
    // calls (the backend refuses their accept and their call socket); don't show them the dashboard.
    // Checked first so a suspended nurse without credentials isn't sent to a form the backend refuses.
    // A rejected application or one sent back for changes can be fixed and resubmitted (the backend allows it).
    const review = user.review?.state;
    if (review === 'rejected' || review === 'changes_requested') {
      return { pathname: '/(auth)/complete-profile-nurse', params: { review, reason: user.review?.reason ?? '' } };
    }
    if (user.account_status === 'suspended') return { pathname: '/(auth)/not-supported', params: { reason: 'suspended' } };
    // New sign-ups start as a pending nurse with no credentials yet.
    if (!user.nurse_profile) return '/(auth)/complete-profile-nurse';
    if (user.account_status === 'pending') return '/(auth)/verification-progress';
    return '/(tabs)';
  }

  // Support partners, drivers, riders/mothers, or any other role: this app is for LONI nurses.
  return '/(auth)/not-supported';
}
