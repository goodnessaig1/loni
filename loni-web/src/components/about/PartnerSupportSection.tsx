'use client';

import type { ReactNode } from 'react';
import { MotionConfig, motion } from 'framer-motion';
import { ArrowRight, BellRing, Flag } from 'lucide-react';
import { ArrowPillButton } from '../ui/ArrowPillButton';
import { OutlinePill } from '../ui/OutlinePill';
import inviteScreen from '../../assets/about/invite-screen.webp';

const EASE = [0.22, 1, 0.36, 1] as const;

const rise = (delay = 0) => ({
  initial: { opacity: 0, y: 32 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.4 },
  transition: { duration: 0.75, delay, ease: EASE },
});

/** A coloured note card beside the phone ("Milestone visibility", "Relevant updates"). */
function NoteCard({
  title,
  icon,
  className,
  delay,
  children,
}: {
  title: string;
  icon: ReactNode;
  className: string;
  delay: number;
  children: ReactNode;
}) {
  return (
    <motion.article
      initial={{ opacity: 0, x: 40, rotate: 2 }}
      whileInView={{ opacity: 1, x: 0, rotate: 0 }}
      viewport={{ once: true, amount: 0.5 }}
      transition={{ duration: 0.8, delay, ease: EASE }}
      className={`rounded-[1.1rem] p-5 font-inter text-white shadow-[0_18px_40px_-22px_rgb(0_0_0/0.45)] ${className}`}
    >
      <div className="flex items-start justify-between gap-4">
        <h3 className="font-dm text-base font-medium">{title}</h3>
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-black text-white [&>svg]:size-4" aria-hidden="true">
          {icon}
        </span>
      </div>
      <p className="mt-3 text-sm leading-[1.75] text-white/90">{children}</p>
    </motion.article>
  );
}

/** The app's "Always Stay Connected!" invite screen in a black phone frame. */
function Phone() {
  return (
    <motion.div
      {...rise(0.1)}
      className="mx-auto w-[62%] max-w-[18.5rem] rounded-[13.5%/6.2%] lg:mt-[clamp(6rem,13vw,12rem)] lg:max-w-none bg-black p-[2.6%] shadow-[0_0_0_2px_#3a3a3a,0_40px_80px_-30px_rgb(0_0_0/0.45)] lg:w-full"
    >
      <img
        src={inviteScreen.src}
        width={inviteScreen.width}
        height={inviteScreen.height}
        alt="The LONI app's invite screen: enter a partner's email and send them an invite to your support circle"
        loading="lazy"
        decoding="async"
        draggable={false}
        className="block h-auto w-full select-none rounded-[11.5%/5.3%]"
      />
    </motion.div>
  );
}

function Pills({ className }: { className: string }) {
  return (
    <div className={`flex-col items-start gap-2 text-sm ${className}`}>
      <OutlinePill index={0}>Support Participation</OutlinePill>
      <OutlinePill index={1}>Emergency Notifications</OutlinePill>
    </div>
  );
}

/**
 * "We know you don't have to do this alone." The About page's closing section: inviting partners and
 * family, with the app's invite screen and two notes on what they get to see.
 */
export function PartnerSupportSection() {
  return (
    <MotionConfig reducedMotion="user">
      <section id="partner-support" aria-labelledby="partner-support-title" className="overflow-hidden bg-white text-black lg:-mx-3">
        <div className="mx-auto max-w-[90rem] px-5 py-16 sm:px-8 sm:py-20 lg:px-[3.4%] lg:pt-[clamp(4rem,6vw,6rem)] lg:pb-[clamp(3rem,5vw,4.5rem)]">
          <div className="grid gap-12 lg:grid-cols-[36.6%_22.4%_1fr] lg:items-start lg:gap-0">
            {/* Copy */}
            <div className="flex flex-col items-start lg:self-stretch">
              <motion.h2
                id="partner-support-title"
                {...rise(0)}
                className="max-w-[13ch] font-dm text-[2rem] leading-[1.3] font-semibold sm:text-4xl lg:text-[clamp(2.25rem,3.05vw,2.75rem)]"
              >
                We know you don&apos;t have to do this alone.
              </motion.h2>
              <motion.p {...rise(0.1)} className="mt-8 max-w-[19rem] font-inter text-base leading-[2] text-neutral-900 lg:mt-[clamp(3rem,5vw,4.5rem)]">
                Invite the people you trust to stay connected and support you throughout pregnancy, in ways that feel
                helpful, not overwhelming.
              </motion.p>
              <motion.div {...rise(0.2)} className="mt-7">
                <ArrowPillButton href="/partners">Explore Partner Support</ArrowPillButton>
              </motion.div>
              <Pills className="hidden lg:mt-auto lg:flex lg:pt-16" />
            </div>

            <div>
              <Phone />
              {/* Phones: the pills sit under the phone. */}
              <Pills className="mt-10 flex lg:hidden" />
            </div>

            {/* Notes: the coral one tucks under the purple one, offset to the left. */}
            <div className="-mt-2 flex flex-col gap-3 sm:mx-auto sm:max-w-md lg:mx-0 lg:mt-[clamp(12rem,26vw,23.5rem)] lg:max-w-none">
              <NoteCard
                title="Milestone visibility"
                icon={<Flag strokeWidth={2.25} />}
                className="ml-[12%] bg-[#9333EA] lg:ml-[24%] lg:w-[69%]"
                delay={0.3}
              >
                Trusted people see the journey milestones that matter, when you choose to share them.
              </NoteCard>
              <NoteCard
                title="Relevant updates"
                icon={<BellRing strokeWidth={2.25} />}
                className="w-[72%] bg-[#EE6764] lg:ml-[15%] lg:w-[56%]"
                delay={0.45}
              >
                Stay in the loop without overwhelming detail, only what&apos;s useful and wanted.
              </NoteCard>
            </div>
          </div>

          <motion.div {...rise(0.2)} className="mt-12 hidden justify-end lg:mt-[clamp(3rem,5vw,4.5rem)] lg:flex">
            <a
              href="/partners#join-partner"
              className="group inline-flex items-center gap-3 rounded-full bg-black px-6 py-3.5 font-dm text-sm font-semibold text-white transition-colors hover:bg-neutral-800"
            >
              Join LONI As A Partner
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" strokeWidth={2.5} aria-hidden="true" />
            </a>
          </motion.div>
        </div>
      </section>
    </MotionConfig>
  );
}
