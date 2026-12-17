import type { Href } from 'expo-router';
import type { User } from '../context/AuthContext';

/**
 * Accounts this app can't serve: nurses (and legacy drivers) use the LONI Care app, and admin is a staff role
 * (the backend's mother-only endpoints refuse it, so the mother tabs would only show errors).
 */
const OTHER_APP_TYPES = new Set(['nurse', 'driver', 'admin']);

/** Who is signed in, as far as this app is concerned. */
export type AccountRole = 'mother' | 'partner' | 'other';

/**
 * 'mother': user_type 'user' (or none, or legacy 'rider'); 'partner': a support partner; 'other': nurse /
 * driver / admin accounts, which only see "use the LONI Care app". null when signed out (or the user is
 * still loading). Root-level providers use this so a partner or a nurse never fires mother-only requests.
 */
export function accountRole(user: Pick<User, 'user_type'> | null | undefined): AccountRole | null {
  if (!user) return null;
  if (user.user_type === 'partner') return 'partner';
  if (user.user_type && OTHER_APP_TYPES.has(user.user_type)) return 'other';
  return 'mother';
}

/**
 * The single place that decides where a signed-in user lands: the root index redirect and the role-guarded
 * layouts all use it, so they never drift apart.
 *  - support partner (user_type 'partner') -> the partner home
 *  - nurse / driver / admin -> "use the LONI Care app" (with Sign Out)
 *  - everyone else (mothers: 'user', legacy 'rider') -> the mother tabs
 */
export function getPostAuthRoute(user: Pick<User, 'user_type'> | null | undefined): Href {
  switch (accountRole(user)) {
    case null:
      return '/(auth)';
    case 'partner':
      return '/(partner)';
    case 'other':
      return '/(auth)/not-supported';
    default:
      return '/(tabs)';
  }
}
