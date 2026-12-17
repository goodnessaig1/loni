import { useContext } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AuthContext, type User } from '../context/AuthContext';
import { apiClient } from '../api/client';
import type { RegisterPayload } from '../lib/onboarding';

export const useAuth = () => {
  return useContext(AuthContext);
};

/**
 * Creates the account and signs straight in: /auth/register already returns a login token, so onboarding
 * continues to the (authenticated) emergency-contacts step without a separate log-in. Email verification is
 * not a step in the new flow; the backend does not gate anything on it.
 */
export const useSignUp = () => {
  const { loginUser } = useAuth();
  return useMutation({
    mutationFn: async (payload: RegisterPayload) => {
      const res = await apiClient.post('/auth/register', payload);
      const token: string | undefined = res.data?.data?.token;
      if (!token) throw new Error('We could not create your account. Please try again.');
      // The token is not stored yet, so send it on this one request.
      const me = await apiClient.get('/users/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      await loginUser(token, me.data.data.user as User);
      return me.data.data.user as User;
    },
  });
};

export const useLogin = () => {
  const { loginUser, refreshUser } = useAuth();
  return useMutation({
    mutationFn: async ({
      remember = true,
      ...credentials
    }: {
      email: string;
      password: string;
      /** "Remember me": off ends the session the next time the app starts. */
      remember?: boolean;
    }) => {
      const res = await apiClient.post('/auth/login', credentials);
      const me = await loginUser(res.data.data.token, res.data.data.user, { remember });
      // Fetch user details via auth/me (the login response's user stands in if this fails)
      await refreshUser();
      // The signed-in account, so the caller can send it to its own home (lib/postAuthRoute.ts).
      return me;
    },
  });
};

/**
 * Onboarding phone step. POST /auth/add-phone saves the number and sends a verification code; calling it again
 * is how a code is resent. The backend has no SMS provider yet, so the code is emailed (see PHONE_CODE_LENGTH).
 */
export const useAddPhone = () =>
  useMutation({
    mutationFn: async (phone: string) => (await apiClient.post('/auth/add-phone', { phone })).data,
  });

export const useVerifyPhone = () => {
  const { refreshUser } = useAuth();
  return useMutation({
    mutationFn: async (otp: string) => {
      const res = await apiClient.post('/auth/verify-phone', { otp });
      // Picks up `isPhoneVerified` (and the number) on the signed-in user.
      await refreshUser().catch(() => {});
      return res.data;
    },
  });
};

/**
 * POST /auth/verify-email. A matching code returns a login token and signs in (`signedIn: true`). An email that
 * is already verified answers 200 with NO token whatever the code, so `signedIn: false` means "send them to
 * log in" (e.g. `router.replace(ONBOARDING_ROUTES.login)` with a toast), never wait for a session.
 * 429 (too many wrong codes): the error message is the server's; point them to "Resend Code".
 */
export const useVerifyEmail = () => {
  const { loginUser } = useAuth();
  return useMutation({
    mutationFn: async (data: { email: string; otp: string; type: 'email_verification' | 'phone_verification' | 'reset_password' }) => {
      const res = await apiClient.post('/auth/verify-email', data);
      const token: string | undefined = res.data.data?.token;
      if (token) await loginUser(token, res.data.data.user);
      return { ...res.data, signedIn: !!token } as { success: boolean; message: string; signedIn: boolean };
    },
  });
};

export const useResendOtp = () => {
  return useMutation({
    mutationFn: async (data: any) => {
      const res = await apiClient.post('/auth/resend-otp', data);
      return res.data;
    },
  });
};

export const useForgotPassword = () => {
  return useMutation({
    mutationFn: async (data: any) => {
      const res = await apiClient.post('/auth/forgot-password', data);
      return res.data;
    },
  });
};

export const useResetPassword = () => {
  return useMutation({
    mutationFn: async (data: any) => {
      const res = await apiClient.post('/auth/reset-password', data);
      return res.data;
    },
  });
};

export const useUploadProfilePicture = () => {
  const { refreshUser } = useAuth();
  return useMutation({
    mutationFn: async (formData: FormData) => {
      const res = await apiClient.post('/users/profile-picture', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      await refreshUser();
      return res.data;
    },
  });
};

export const useChangePassword = () => {
  return useMutation({
    mutationFn: async (data: any) => {
      const res = await apiClient.put('/users/me/password', data);
      return res.data;
    },
  });
};

/**
 * DELETE /account with the password as confirmation. Permanent: the server removes every record and, for a
 * mother, her support partners' accounts. 400 = wrong password, 429 = too many attempts (5 an hour).
 */
export const useDeleteAccount = () =>
  useMutation({
    mutationFn: async (password: string) => (await apiClient.delete('/account', { data: { password } })).data,
  });
