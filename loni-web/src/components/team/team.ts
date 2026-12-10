import type { StaticImageData } from 'next/image';
import kennedy from '../../assets/team/cc-kennedy.webp';
import goodness from '../../assets/team/goodness-aigbokhan.webp';
import ifeoma from '../../assets/team/ifeoma-ewim.webp';
import lawrence from '../../assets/team/lawrence-oghor.webp';
import dabo from '../../assets/team/dabo-ranglat.webp';
import david from '../../assets/team/david-motilayo.webp';
import ifeyinwa from '../../assets/team/ifeyinwa-anosike.webp';

export interface TeamMember {
  name: string;
  role: string;
  photo: StaticImageData;
  /** `cutout`: transparent portrait, sat on the grey card bottom-aligned with headroom (default).
   *  `photo`: a portrait with its own backdrop, cropped to fill the card. */
  fit?: 'cutout' | 'photo';
  /** Cutout framing measured from the design: image width (% of the card) and head offset from the top (%). */
  frame?: { width: number; top: number };
}

/** In the design's order: the first three share a row with the heading, the other four sit below. */
export const TEAM: TeamMember[] = [
  { name: 'C.C Kennedy', role: 'Co-founder & CEO', photo: kennedy, frame: { width: 84, top: 11 } },
  { name: 'Goodness Aigbokhan', role: 'Co-founder & CTO', photo: goodness, frame: { width: 78, top: 9 } },
  { name: 'Ifeoma Ewim', role: 'Co-founder & Chief Product Officer', photo: ifeoma, frame: { width: 84, top: 8 } },
  { name: 'Lawrence Oghor', role: 'Co-founder & CMO', photo: lawrence, frame: { width: 86, top: 12 } },
  { name: 'Dabo Jane-Anne Ranglat', role: 'Chief of Staff & Executive Operations Lead', photo: dabo, fit: 'photo' },
  { name: 'David Motilayo', role: 'Product Design Lead & Founding Member', photo: david, frame: { width: 97, top: 13 } },
  { name: 'Ifeyinwa Anosike', role: 'Chief Research & Public Health Officer & PM', photo: ifeyinwa, frame: { width: 84, top: 11 } },
];
