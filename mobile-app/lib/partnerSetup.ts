/**
 * What a partner typed on Create Account, kept in memory only (never in route params or storage) until the
 * emailed code is entered: "Resend Code" sends it to /auth/setup-partner again, and once the code is right
 * the same email + password sign them in. If the app was closed in between, they simply log in.
 */
export interface PendingPartnerSetup {
  email: string;
  password: string;
  name?: string;
}

let pending: PendingPartnerSetup | null = null;

export const pendingPartnerSetup = {
  set(value: PendingPartnerSetup) {
    pending = value;
  },
  get(): PendingPartnerSetup | null {
    return pending;
  },
  clear() {
    pending = null;
  },
};
