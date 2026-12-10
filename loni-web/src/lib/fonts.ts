import { DM_Sans, Inter, Public_Sans } from 'next/font/google';

/** Body face for the whole site. */
export const publicSans = Public_Sans({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-public-sans',
});

/** Hero copy and store buttons. */
export const inter = Inter({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  display: 'swap',
  variable: '--font-inter-face',
});

/**
 * Section headings, the nurse ribbon, hero pills, rating and the connected card. Loaded without the optical-size
 * axis: Figma uses the standard (14 pt) cut, which the `opsz` axis would tighten at heading sizes.
 */
export const dmSans = DM_Sans({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-dm-sans',
});

export const fontVariables = [publicSans.variable, inter.variable, dmSans.variable].join(' ');
