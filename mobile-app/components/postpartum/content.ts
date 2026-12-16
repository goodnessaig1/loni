import type { CheckinSection, PostpartumSummary } from '../../api/maternal';

/**
 * Copy for the postpartum check-in (Figma "Flow for Postpartum woman", Check-in 1/4-4/4).
 * Labels are what she sees; `value`s are the API option keys in backend maternal/content.py QUESTIONS.
 */

export type Option = { value: string; label: string };
export type Question =
  | { key: string; kind: 'one' | 'many'; title: string; options: Option[]; required: boolean; exclusive?: string }
  | { key: string; kind: 'scale'; title: string; required: boolean; low: string; high: string }
  | { key: string; kind: 'text'; title: string; required: boolean; placeholder: string };

export interface SectionSpec {
  key: CheckinSection;
  title: string;
  subtitle: string;
  heading: string;
  intro?: string;
  questions: Question[];
}

export const SECTION_ORDER: CheckinSection[] = ['physical', 'baby', 'wellbeing', 'routine'];

export const SECTIONS: Record<CheckinSection, SectionSpec> = {
  physical: {
    key: 'physical',
    title: 'Physical Recovery',
    subtitle: 'Healing, rest and body changes',
    heading: 'Your Recovery',
    intro: "Tell us how you're feeling physically after delivery.",
    questions: [
      {
        key: 'overall', kind: 'one', required: true, title: 'How is your overall recovery this week?',
        options: [
          { value: 'getting_better', label: 'Getting better' },
          { value: 'feeling_great', label: 'Feeling great' },
          { value: 'about_same', label: 'About the same' },
          { value: 'not_so_well', label: 'Not so well' },
        ],
      },
      {
        key: 'symptoms', kind: 'many', required: false, title: 'Are you still experiencing any of these?',
        options: [
          { value: 'pain', label: 'Pain or discomfort' },
          { value: 'heavy_bleeding', label: 'Heavy bleeding' },
          { value: 'fatigue', label: 'Fatigue' },
          { value: 'breast_discomfort', label: 'Breast discomfort' },
          { value: 'other', label: 'Other' },
        ],
      },
      { key: 'rest', kind: 'scale', required: true, title: 'How well are you able to rest?', low: 'Not well at all', high: 'Resting very well' },
      { key: 'notes', kind: 'text', required: false, title: 'Any other concerns? (optional)', placeholder: 'Tell us anything else about how your body feels…' },
    ],
  },
  baby: {
    key: 'baby',
    title: 'Baby Care',
    subtitle: 'Feeding, sleep and daily care',
    heading: "Let's check on your baby",
    questions: [
      {
        key: 'feeding', kind: 'one', required: true, title: 'How is your baby feeding?',
        options: [
          { value: 'not_feeding_well', label: 'Not feeding well' },
          { value: 'formula', label: 'Formula feeding' },
          { value: 'mixed', label: 'Mixed (breast & formula)' },
          { value: 'breastfeeding', label: 'Breastfeeding' },
        ],
      },
      {
        key: 'frequency', kind: 'one', required: true, title: 'How often is your baby feeding?',
        options: [
          { value: '1_2h', label: 'Every 1–2 hours' },
          { value: '2_3h', label: 'Every 2–3 hours' },
          { value: '3_4h', label: 'Every 3–4 hours' },
          { value: 'irregular', label: 'Irregular' },
        ],
      },
      {
        key: 'sleep', kind: 'one', required: true, title: 'How is your baby sleeping?',
        options: [
          { value: 'sleeping_well', label: 'Sleeping well' },
          { value: 'wakes_often', label: 'Wakes often' },
          { value: 'trouble_sleeping', label: 'Having trouble sleeping' },
        ],
      },
      {
        key: 'wellbeing', kind: 'one', required: true, title: "How is your baby's overall wellbeing?",
        options: [
          { value: 'doing_great', label: 'Doing great' },
          { value: 'doing_okay', label: 'Doing okay' },
          { value: 'a_bit_fussy', label: 'A bit fussy' },
          { value: 'not_well', label: 'Not well' },
        ],
      },
      { key: 'notes', kind: 'text', required: false, title: 'Any concerns about your baby? (optional)', placeholder: 'Share anything you have noticed…' },
    ],
  },
  wellbeing: {
    key: 'wellbeing',
    title: 'Emotional Wellbeing',
    subtitle: 'Mood, stress and mental health',
    heading: "Let's check on your wellbeing",
    intro: 'Your mental and emotional health matters just as much as your physical recovery.',
    questions: [
      {
        key: 'feeling', kind: 'one', required: true, title: 'How are you feeling emotionally?',
        options: [
          { value: 'good', label: 'Good' },
          { value: 'overwhelmed', label: 'A bit overwhelmed' },
          { value: 'okay', label: 'Okay' },
          { value: 'not_okay', label: 'Not okay' },
        ],
      },
      {
        key: 'experiences', kind: 'many', required: false, exclusive: 'none', title: 'Have you experienced any of these lately?',
        options: [
          { value: 'anxious', label: 'Feeling anxious' },
          { value: 'down', label: 'Feeling down or sad' },
          { value: 'mood_swings', label: 'Mood swings' },
          { value: 'irritable', label: 'Easily irritable' },
          { value: 'loss_of_interest', label: 'Loss of interest' },
          { value: 'none', label: 'None of these' },
        ],
      },
      {
        key: 'support', kind: 'one', required: true, title: 'How supported do you feel by the people around you?',
        options: [
          { value: 'very', label: 'Very supported' },
          { value: 'somewhat', label: 'Somewhat supported' },
          { value: 'barely', label: 'Barely supported' },
          { value: 'not', label: 'Not supported' },
        ],
      },
      {
        key: 'call_nurse', kind: 'one', required: true, title: 'Would you like to speak with a LONI care professional?',
        options: [
          { value: 'yes', label: "Yes, I'd like a call" },
          { value: 'not_now', label: "Not now — I'm okay for now" },
        ],
      },
    ],
  },
  routine: {
    key: 'routine',
    title: 'Gentle Return to Routine',
    subtitle: 'Slow steps to your normal activities',
    heading: "Let's check on your daily routine",
    questions: [
      {
        key: 'activities', kind: 'one', required: true, title: 'How are you managing your daily activities?',
        options: [
          { value: 'managing_well', label: 'Managing well' },
          { value: 'difficult', label: 'Finding it difficult' },
          { value: 'some_effort', label: 'Managing with some effort' },
          { value: 'not_managing', label: 'Not managing' },
        ],
      },
      {
        key: 'rest', kind: 'one', required: true, title: 'Are you getting enough rest?',
        options: [
          { value: 'most_days', label: 'Yes, most days' },
          { value: 'some_days', label: 'Some days' },
          { value: 'rarely', label: 'Rarely' },
          { value: 'not_at_all', label: 'Not at all' },
        ],
      },
      {
        key: 'routine', kind: 'many', required: false, title: 'What does your routine look like now?',
        options: [
          { value: 'resting', label: 'Resting when needed' },
          { value: 'caring_for_baby', label: 'Able to care for my baby' },
          { value: 'light_activity', label: 'Doing light activities (e.g. short walks)' },
          { value: 'household', label: 'Managing household tasks' },
          { value: 'work_study', label: 'Returning to work/study' },
          { value: 'other', label: 'Other' },
        ],
      },
      { key: 'notes', kind: 'text', required: false, title: 'Any concerns about your routine? (optional)', placeholder: 'Tell us what feels hard right now…' },
    ],
  },
};

export const isSection = (s: unknown): s is CheckinSection => typeof s === 'string' && (SECTION_ORDER as string[]).includes(s);

/** Plain words for backend FLAG_RULES flag keys. */
export const FLAG_TEXT: Record<string, string> = {
  heavy_bleeding: 'You mentioned heavy bleeding',
  not_recovering_well: "You said your recovery isn't going well",
  baby_not_feeding: "Your baby isn't feeding well",
  baby_not_well: "Your baby isn't doing well",
  emotionally_not_okay: "You're not feeling okay emotionally",
  loss_of_interest: "You've been losing interest in things",
  no_support: "You don't feel supported",
  asked_for_nurse: 'You asked to speak with a nurse',
  not_managing: "You're not managing daily activities",
};
export const flagText = (f: string) => FLAG_TEXT[f] ?? f.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export const STAGE_LABEL: Record<PostpartumSummary['recovery_stage'], string> = {
  early: 'Early Recovery',
  active: 'Active Recovery',
  extended: 'Extended Recovery',
};
/** Same thresholds as backend users/stage.recovery_stage_of (weeks, at least 1). */
export const stageOf = (weeks: number): PostpartumSummary['recovery_stage'] => {
  const w = Math.max(weeks, 1);
  return w <= 6 ? 'early' : w <= 12 ? 'active' : 'extended';
};

/** Next section still to do after `from` (wrapping round), or null when all are done. */
export function nextSection(from: CheckinSection, done: Set<CheckinSection>): CheckinSection | null {
  const i = SECTION_ORDER.indexOf(from);
  for (let n = 1; n < SECTION_ORDER.length; n++) {
    const s = SECTION_ORDER[(i + n) % SECTION_ORDER.length];
    if (!done.has(s)) return s;
  }
  return null;
}
