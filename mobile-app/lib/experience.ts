import type { User } from '../context/AuthContext';

/**
 * One answer to "which LONI is this?", so every screen branches the same way.
 *  - pregnant-setup: pregnant but LONI doesn't know the due date yet (home shows "Set up your pregnancy")
 *  - pregnant / postpartum: the journey screens
 *  - girl: "Just a girl" (general health or trying to conceive): no hero, no stage screens
 *  - partner: support partner (own home, read-only view of the mother)
 */
export type Experience = 'pregnant-setup' | 'pregnant' | 'postpartum' | 'girl' | 'partner';

export function experienceOf(user: User | null | undefined): Experience {
  if (user?.user_type === 'partner') return 'partner';
  switch (user?.status) {
    case 'newMom':
      return 'postpartum';
    case 'pregnant':
      return user.pregnancy_setup_complete === false || (!user.edd && !user.pregnancyStartDate) ? 'pregnant-setup' : 'pregnant';
    default:
      return 'girl';
  }
}

/** Copy that changes with the journey. */
export const journeyNoun = (e: Experience) =>
  e === 'postpartum' ? 'postpartum journey' : e === 'girl' ? 'Just a Girl journey' : 'pregnancy journey';
