/**
 * The mother app's onboarding flow, in one place: the order of the screens, the answers the profile step
 * offers, how those answers map onto the backend's register payload, and the one flag that survives a
 * restart (whether the intro carousel was already seen).
 *
 * Flow (Figma page "moodboard", section "Entry & Onboarding"):
 *   splash (/(auth)) -> intro carousel (first launch only) -> welcome -> profile (creates the account and
 *   signs in) -> phone number -> verification code -> permissions -> emergency contacts (skippable)
 *   -> all set -> pregnancy set-up (pregnant) or home
 *
 * Screens import routes and options from here instead of hard-coding them, so the flow can be reordered
 * without hunting through components.
 */
import * as SecureStore from 'expo-secure-store';

export const ONBOARDING_ROUTES = {
  splash: '/(auth)',
  intro: '/(auth)/intro',
  welcome: '/(auth)/welcome',
  // Not "profile": that URL belongs to the signed-in Profile tab.
  profile: '/(auth)/setup-profile',
  phone: '/(auth)/phone',
  verifyPhone: '/(auth)/verify-phone',
  permissions: '/(auth)/permissions',
  emergencyContacts: '/(auth)/emergency-contacts',
  allSet: '/(auth)/all-set',
  login: '/(auth)/login',
  home: '/(tabs)',
  pregnancySetup: '/pregnancy-status',
} as const;

// ---- intro carousel: shown once per install --------------------------------------------------------------

const INTRO_SEEN_KEY = 'onboarding.introSeen';

export async function hasSeenIntro(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(INTRO_SEEN_KEY)) === '1';
  } catch {
    // Unreadable storage must not trap someone in the carousel; showing it again is harmless.
    return false;
  }
}

export async function markIntroSeen(): Promise<void> {
  try {
    await SecureStore.setItemAsync(INTRO_SEEN_KEY, '1');
  } catch {
    // Not worth interrupting onboarding for: the worst case is seeing the intro once more.
  }
}

// ---- system permission prompts during sign-up ----------------------------------------------------------

/**
 * The account exists (and is signed in) from the profile step on, but the notification and microphone prompts
 * belong to the permissions screen, which explains them first. The root providers (context/
 * NotificationContext.tsx) hold their own prompts while this is set; the permissions screen releases it.
 * In memory only: if the app is closed mid sign-up, the next launch behaves like any signed-in start.
 */
let promptsDeferred = false;
const promptListeners = new Set<() => void>();

export const signUpPrompts = {
  /** Called just before the account is created on the profile step. */
  defer() {
    promptsDeferred = true;
  },
  /** The permissions step is done (or sign-up failed): the providers may ask / register now. */
  release() {
    if (!promptsDeferred) return;
    promptsDeferred = false;
    promptListeners.forEach((fn) => {
      try { fn(); } catch { /* one listener must not stop the others */ }
    });
  },
  isDeferred(): boolean {
    return promptsDeferred;
  },
  onRelease(fn: () => void): () => void {
    promptListeners.add(fn);
    return () => promptListeners.delete(fn);
  },
};

// ---- profile step ----------------------------------------------------------------------------------------

/** Backend `StatusEnum`: "Just a girl" is `general` (no pregnancy or baby to track). */
export type MaternalStatus = 'pregnant' | 'newMom' | 'general';

export const STATUS_OPTIONS: { value: MaternalStatus; title: string; subtitle: string }[] = [
  { value: 'pregnant', title: 'Pregnant', subtitle: 'Currently expecting' },
  { value: 'newMom', title: 'A new mom', subtitle: '0-8 weeks postpartum' },
  { value: 'general', title: 'Just a girl', subtitle: 'Here for the community & AI support.' },
];

export type Trimester = '1st' | '2nd' | '3rd';

/**
 * The design asks for the trimester only, but pregnancy progress (home card, baby size, due date) is worked
 * out from a gestational week. Each trimester maps to its middle week, which keeps the estimate within about
 * six weeks either way; the mother can set her exact week later on the Pregnancy status screen.
 */
export const TRIMESTER_OPTIONS: { value: Trimester; label: string; estimatedWeek: number }[] = [
  { value: '1st', label: '1st', estimatedWeek: 7 },
  { value: '2nd', label: '2nd', estimatedWeek: 20 },
  { value: '3rd', label: '3rd', estimatedWeek: 34 },
];

/** "A new mom" covers the first 8 weeks after birth (the card says 0-8 weeks postpartum). */
export const MAX_POSTPARTUM_WEEKS = 8;

export const MIN_PASSWORD_LENGTH = 8;

export interface ProfileValues {
  name: string;
  email: string;
  status: MaternalStatus | '';
  trimester: Trimester | '';
  /** Baby's age in whole weeks, as typed. */
  babyAgeWeeks: string;
  password: string;
}

export const EMPTY_PROFILE: ProfileValues = {
  name: '',
  email: '',
  status: '',
  trimester: '',
  babyAgeWeeks: '',
  password: '',
};

/** Body for POST /auth/register (backend-new app/modules/auth/schemas.py RegisterRequest). */
export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  status: MaternalStatus;
  trimester?: Trimester;
  pregnancyWeek?: string;
  babyAge?: string;
}

/** Call only with values that passed `profileSchema`. */
export function toRegisterPayload(values: ProfileValues): RegisterPayload {
  const base = {
    name: values.name.trim(),
    email: values.email.trim().toLowerCase(),
    password: values.password,
  };
  if (values.status === 'pregnant') {
    const trimester = TRIMESTER_OPTIONS.find((t) => t.value === values.trimester);
    return {
      ...base,
      status: 'pregnant',
      trimester: trimester?.value,
      pregnancyWeek: trimester ? String(trimester.estimatedWeek) : undefined,
    };
  }
  if (values.status === 'newMom') {
    return { ...base, status: 'newMom', babyAge: String(parseInt(values.babyAgeWeeks, 10)) };
  }
  return { ...base, status: 'general' };
}

// ---- phone number + verification code ----------------------------------------------------------------------

/** Nigerian numbers: the design shows them as "(234) 804-3456-574", i.e. country code + 10 digits. */
export const PHONE_COUNTRY_CODE = '234';
export const PHONE_LOCAL_DIGITS = 10;

/** The national digits of whatever was typed: drops a leading +234 / 234 or the trunk 0 (0803... -> 803...). */
export function localPhoneDigits(input: string): string {
  // The "(234) " that formatPhone shows is not part of what was typed.
  const typed = input.replace(new RegExp(`^\\(${PHONE_COUNTRY_CODE}\\)\\s*`), '');
  let d = typed.replace(/\D/g, '');
  if (d.startsWith(PHONE_COUNTRY_CODE) && d.length > PHONE_LOCAL_DIGITS)
    d = d.slice(PHONE_COUNTRY_CODE.length);
  if (d.startsWith('0')) d = d.slice(1);
  return d.slice(0, PHONE_LOCAL_DIGITS);
}

/** "8043456574" -> "(234) 804-3456-574", formatted as far as it is typed. */
export function formatPhone(localDigits: string): string {
  const d = localDigits;
  if (!d) return '';
  const parts = [d.slice(0, 3), d.slice(3, 7), d.slice(7, 10)].filter(Boolean);
  return `(${PHONE_COUNTRY_CODE}) ${parts.join('-')}`;
}

/** What the backend stores: E.164, "+2348043456574". */
export function toE164(localDigits: string): string {
  return `+${PHONE_COUNTRY_CODE}${localDigits}`;
}

/**
 * Length of the code POST /auth/add-phone sends. The design shows 6 digits, but the backend issues 4-digit
 * codes (auth/service.py), and with no SMS provider yet it emails them to the account's address.
 */
export const PHONE_CODE_LENGTH = 4;
/** Seconds before "Resend Code" can be used again. */
export const RESEND_COOLDOWN_SECONDS = 30;

// ---- "You're all set" ------------------------------------------------------------------------------------

/**
 * What the free tier includes, as the design words it. NOTE: the backend does not enforce these weekly
 * limits yet (subscriptions/service.py has none); keep this copy in step with whatever it ends up enforcing.
 */
export const FREE_PLAN_BENEFITS = [
  { key: 'nurse', title: 'Talk to a Nurse', detail: '5 free nurse consultations per week' },
  { key: 'journal', title: 'Journal', detail: 'Create your personal journal' },
  { key: 'recovery', title: 'Recovery Plans', detail: 'Personalized daily care plans' },
] as const;

export type FreePlanBenefitKey = (typeof FREE_PLAN_BENEFITS)[number]['key'];

// ---- partners who were invited ---------------------------------------------------------------------------

/**
 * Support partners accept their invitation in this app: the invite email links to
 * `loni://partner-setup?email=…&inviter=…` (app/(auth)/partner-setup.tsx), and "Partner Login" on Welcome
 * is the normal log-in screen (lib/postAuthRoute.ts sends partners to their own home).
 */

/** Shown as "Contact Support" where a step can get stuck (e.g. a reset code that never arrives). */
export const SUPPORT_EMAIL = 'support@lonimum.com';
