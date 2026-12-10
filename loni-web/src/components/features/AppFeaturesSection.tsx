'use client';

import type { CSSProperties } from 'react';
import { MotionConfig, motion } from 'framer-motion';
import { MessageCircle, Stethoscope, Timer, Users, CheckCircle2, ChevronRight } from 'lucide-react';
import { SITE } from '../../config/site';
import phoneScreen from '../../assets/app/phone-screen.webp';
import partnerPhoto from '../../assets/app/partner.webp';
import communityPhoto from '../../assets/app/community.webp';
import nursePhoto from '../../assets/app/nurse.webp';
import { FeatureCard, type FeatureCardData } from './FeatureCard';

const EASE = [0.22, 1, 0.36, 1] as const;
const icon = 'size-[1.15em]';

const CARDS: FeatureCardData[] = [
  {
    id: 'partner',
    title: 'Invite your partner, stay in control.',
    image: partnerPhoto,
    label: 'Partner Access',
    labelIcon: <Users className={icon} aria-hidden="true" />,
    cta: { text: 'Add Partner', href: SITE.partnerSupportHref },
    chip: {
      side: 'right',
      tone: 'green',
      text: (
        <>
          <CheckCircle2 className="size-[1.1em]" aria-hidden="true" />
          Connected
        </>
      ),
    },
  },
  {
    id: 'community',
    title: 'Share your own Experiences',
    image: communityPhoto,
    label: 'My community',
    labelIcon: <MessageCircle className={icon} aria-hidden="true" />,
    cta: { text: 'Chat Now', href: SITE.joinCommunityHref },
    chip: {
      side: 'right',
      text: (
        <>
          102+ Replies
          <ChevronRight className="size-[1.1em]" aria-hidden="true" />
        </>
      ),
    },
  },
  {
    id: 'nurse',
    title: 'Talk to a Nurse on LONI.',
    image: nursePhoto,
    label: 'Nurse Support',
    labelIcon: <Stethoscope className={icon} aria-hidden="true" />,
    labelAboveTitle: true,
    cta: { text: 'Call Now', href: SITE.talkToNurseHref },
    chip: { side: 'left', text: <Timer className="size-[1.5em]" aria-hidden="true" /> },
  },
];

/** The app's "Your Baby" screen in a black phone frame. Width comes from the parent. */
function Phone({ className = '', priority = false }: { className?: string; priority?: boolean }) {
  return (
    <div className={`rounded-[13.5%/6.2%] bg-black p-[2.6%] shadow-[0_0_0_2px_#3a3a3a,0_40px_80px_-30px_rgb(0_0_0/0.45)] ${className}`}>
      <img
        src={phoneScreen.src}
        width={phoneScreen.width}
        height={phoneScreen.height}
        alt="The LONI app's Your Baby screen: week 34 of 40, the baby's growth, pregnancy progress and today's tip"
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
        className="block h-auto w-full select-none rounded-[11.5%/5.3%]"
      />
    </div>
  );
}

/**
 * Where each card sits on the 1440 × 760 desktop stage (design px), and the side it flies in from.
 * Everything is in `cqw` of the stage, so the composition scales as one piece.
 */
const STAGE_W = 1440;
const STAGE_H = 760;
const c = (px: number) => `${(px / STAGE_W) * 100}cqw`;
const PLACEMENT: Record<string, { left: number; top: number; width: number; from: number; delay: number; float: number }> = {
  partner: { left: 182, top: 115, width: 315, from: -40, delay: 0.25, float: 0 },
  community: { left: 941, top: 13, width: 339, from: 40, delay: 0.35, float: 1.2 },
  nurse: { left: 920, top: 473, width: 318, from: 40, delay: 0.45, float: 2.4 },
};

function Heading({ className = '' }: { className?: string }) {
  return (
    <div className={`flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between ${className}`}>
      <motion.h2
        id="app-features-title"
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 0.7, ease: EASE }}
        className="max-w-[15ch] font-dm text-[2.25rem] leading-[1.25] font-semibold text-black sm:text-4xl lg:text-[clamp(2.5rem,3.33vw,3rem)]"
      >
        What you can do with the Lonimum app.
      </motion.h2>
      <motion.p
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 0.7, delay: 0.1, ease: EASE }}
        className="max-w-[31rem] font-inter text-base leading-[1.9] text-neutral-700 lg:mt-3 lg:mr-[2.3%] lg:w-[37.5%] lg:max-w-none lg:text-[clamp(0.95rem,1.1vw,1.05rem)]"
      >
        LONI connects you with the information, the people and support you need throughout your maternity journey.
      </motion.p>
    </div>
  );
}

/** ≥ lg: the phone in the middle with the three cards floating around it. */
function DesktopStage() {
  return (
    <div className="@container relative mx-auto mt-[clamp(5rem,10vw,9rem)] hidden max-w-[90rem] lg:block" style={{ aspectRatio: `${STAGE_W} / ${STAGE_H}` }}>
      <motion.div
        initial={{ opacity: 0, y: 60 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 0.9, ease: EASE }}
        className="absolute top-0"
        style={{ left: c(544), width: c(351) }}
      >
        <Phone />
      </motion.div>

      {CARDS.map((card) => {
        const p = PLACEMENT[card.id];
        const style: CSSProperties = { left: c(p.left), top: c(p.top), width: c(p.width), fontSize: c(16) };
        return (
          <motion.div
            key={card.id}
            className="absolute"
            style={style}
            initial={{ opacity: 0, x: p.from, scale: 0.94 }}
            whileInView={{ opacity: 1, x: 0, scale: 1 }}
            viewport={{ once: true, amount: 0.4 }}
            transition={{ duration: 0.8, delay: p.delay, ease: EASE }}
          >
            <motion.div
              animate={{ y: [0, -10, 0] }}
              transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut', delay: p.float }}
              whileHover={{ scale: 1.03 }}
            >
              <FeatureCard card={card} className="aspect-[318/281] w-full" />
            </motion.div>
          </motion.div>
        );
      })}
    </div>
  );
}

/** < lg: the phone, then the cards in a swipeable row (snap scrolling, no JS). */
function MobileStage() {
  return (
    <div className="lg:hidden">
      <motion.div
        initial={{ opacity: 0, y: 40 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 0.8, ease: EASE }}
        className="mx-auto mt-10 w-[64%] max-w-[17.5rem]"
      >
        <Phone />
      </motion.div>

      <ul
        aria-label="What you can do with LONI"
        className="-mx-5 mt-10 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-5 px-5 pb-4 [scrollbar-width:none] sm:-mx-8 sm:scroll-px-8 sm:px-8 [&::-webkit-scrollbar]:hidden"
      >
        {CARDS.map((card) => (
          <li key={card.id} className="w-[66%] max-w-[19rem] shrink-0 snap-start text-[14px]">
            <FeatureCard card={card} className="aspect-[250/172]" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AppFeaturesSection() {
  return (
    <MotionConfig reducedMotion="user">
      <section id="features" aria-labelledby="app-features-title" className="overflow-hidden bg-white lg:-mx-3">
        <div className="mx-auto max-w-[90rem] px-5 pt-16 sm:px-8 sm:pt-20 lg:px-[3.4%] lg:pt-[clamp(5rem,8.75vw,8rem)]">
          <Heading />
        </div>
        {/* Full width: the card positions are measured across the whole 1440 design frame. */}
        <DesktopStage />
        <div className="mx-auto max-w-[90rem] px-5 pb-14 sm:px-8 lg:pb-[clamp(3rem,5vw,5rem)]">
          <MobileStage />
        </div>
      </section>
    </MotionConfig>
  );
}
