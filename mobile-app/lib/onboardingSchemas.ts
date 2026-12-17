import * as Yup from 'yup';
import {
  MAX_POSTPARTUM_WEEKS,
  MIN_PASSWORD_LENGTH,
  PHONE_CODE_LENGTH,
  PHONE_LOCAL_DIGITS,
} from './onboarding';

export const profileSchema = Yup.object({
  name: Yup.string().trim().required('Please enter your name'),
  email: Yup.string()
    .trim()
    .email('Enter a valid email address')
    .required('Please enter your email'),
  status: Yup.string()
    .oneOf(['pregnant', 'newMom', 'general'], 'Choose one')
    .required('Choose one'),
  trimester: Yup.string().when('status', {
    is: 'pregnant',
    then: (s) => s.oneOf(['1st', '2nd', '3rd']).required('Choose your trimester'),
    otherwise: (s) => s.notRequired(),
  }),
  babyAgeWeeks: Yup.string().when('status', {
    is: 'newMom',
    then: (s) =>
      s
        .required("Enter your baby's age in weeks")
        .matches(/^\d{1,2}$/, 'Use whole weeks, e.g. 2')
        .test('range', `Between 0 and ${MAX_POSTPARTUM_WEEKS} weeks`, (v) => {
          const n = Number(v);
          return Number.isInteger(n) && n >= 0 && n <= MAX_POSTPARTUM_WEEKS;
        }),
    otherwise: (s) => s.notRequired(),
  }),
  password: Yup.string()
    .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`)
    .required('Create a password'),
});

export interface ContactDraft {
  name: string;
  phone: string;
  email: string;
  relationship: string;
}

export const EMPTY_CONTACT: ContactDraft = { name: '', phone: '', email: '', relationship: '' };

/** Nigerian numbers as people type them: 080..., +234..., 234..., with optional spaces or dashes. */
const PHONE_PATTERN = /^\+?[0-9][0-9\s-]{6,17}$/;

export const contactsSchema = Yup.object({
  contacts: Yup.array()
    .of(
      Yup.object({
        name: Yup.string().trim().required('Enter their name'),
        phone: Yup.string()
          .trim()
          .matches(PHONE_PATTERN, 'Enter a valid phone number')
          .required('Enter their phone number'),
        // Each contact becomes a support partner, invited by email (POST /users/emergency-contacts).
        email: Yup.string()
          .trim()
          .email('Enter a valid email address')
          .required('Enter their email'),
        relationship: Yup.string().trim().required('e.g. Partner, Mother'),
      })
    )
    .min(1)
    .test('unique-emails', 'Each contact needs a different email', (list) => {
      const emails = (list ?? []).map((c) => c?.email?.trim().toLowerCase()).filter(Boolean);
      return new Set(emails).size === emails.length;
    }),
});

/** Phone step: the national digits (see `localPhoneDigits`), complete once all 10 are typed. */
export const phoneSchema = Yup.object({
  phone: Yup.string()
    .matches(new RegExp(`^[1-9][0-9]{${PHONE_LOCAL_DIGITS - 1}}$`), 'Enter a valid phone number')
    .required('Enter your phone number'),
});

export const phoneCodeSchema = Yup.object({
  code: Yup.string()
    .matches(
      new RegExp(`^[0-9]{${PHONE_CODE_LENGTH}}$`),
      `Enter the ${PHONE_CODE_LENGTH}-digit code`
    )
    .required('Enter the code'),
});

// ---- password reset (Forgot Password -> Verify Your Identity -> Create New Password) ----------------------------

/** POST /auth/forgot-password emails a 4-digit `reset_password` code (backend auth/service.py). */
export const RESET_CODE_LENGTH = 4;

export const forgotPasswordSchema = Yup.object({
  email: Yup.string()
    .trim()
    .email('Enter a valid email address')
    .required('Please enter your email'),
});

export const resetCodeSchema = Yup.object({
  code: Yup.string()
    .matches(
      new RegExp(`^[0-9]{${RESET_CODE_LENGTH}}$`),
      `Enter the ${RESET_CODE_LENGTH}-digit code`
    )
    .required('Enter the code'),
});

export const newPasswordSchema = Yup.object({
  password: Yup.string()
    .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`)
    .required('Enter a new password'),
  confirmPassword: Yup.string()
    .oneOf([Yup.ref('password')], 'Passwords must match')
    .required('Re-enter your password'),
});
