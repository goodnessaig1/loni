'use client';

import { motion } from 'framer-motion';
import { TagBadge } from '../ui/TagBadge';

const QUESTION_PILLS = [
  {
    id: 1,
    text: '“I Have A Question.”',
    icon: (
      <svg className="size-5 shrink-0 text-neutral-900" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
        <line x1="12" y1="17" x2="12.01" y2="17" />
      </svg>
    ),
  },
  {
    id: 2,
    text: '“I Don’t Feel Quite Right.”',
    icon: (
      <svg className="size-5 shrink-0 text-neutral-900" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <path d="M16 16s-1.5-2-4-2-4 2-4 2" />
        <line x1="9" y1="9" x2="9.01" y2="9" />
        <line x1="15" y1="9" x2="15.01" y2="9" />
      </svg>
    ),
  },
  {
    id: 3,
    text: '“I Need Someone To Talk To.”',
    icon: (
      <svg className="size-5 shrink-0 text-neutral-900" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        <line x1="8" y1="10" x2="8.01" y2="10" />
        <line x1="12" y1="10" x2="12.01" y2="10" />
        <line x1="16" y1="10" x2="16.01" y2="10" />
      </svg>
    ),
  },
];

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * "The problem." Heading and tag on the left; the statement starts lower, at about a third of the
 * width, then a rule and the three things mothers say. Spacing follows the 1440 design frame.
 */
export function ProblemSection() {
  return (
    <section aria-labelledby="problem-title" className="overflow-x-clip bg-white lg:-mx-3">
      <div className="mx-auto grid max-w-[90rem] gap-10 px-5 pt-10 pb-20 sm:px-8 sm:pt-14 lg:grid-cols-[33.8%_1fr] lg:gap-0 lg:px-[3.4%] lg:pt-[clamp(2.5rem,4vw,3.5rem)] lg:pb-[clamp(6rem,13vw,12rem)]">
        <motion.div
          initial={{ opacity: 0, x: -30 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.7, ease: EASE }}
          className="flex flex-col items-start gap-5"
        >
          <h2
            id="problem-title"
            className="font-dm text-[2.6rem] leading-[1.1] font-bold text-black sm:text-5xl lg:text-[clamp(3rem,4vw,3.6rem)]"
          >
            The problem<span className="text-brand">.</span>
          </h2>
          <TagBadge variant="green">Loni exists for you</TagBadge>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, x: 30 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.7, delay: 0.15, ease: EASE }}
          className="lg:pt-[clamp(6.5rem,10.5vw,9.5rem)]"
        >
          <p className="indent-[2.75em] font-dm text-[1.3rem] leading-[1.4] font-medium text-black sm:text-2xl lg:text-[clamp(1.45rem,1.88vw,1.7rem)] lg:leading-[1.3]">
            Because pregnancy comes with questions and unexpected concerns. LONI brings the answers, support, and care you
            need closer, so you never have to figure it all out alone.
          </p>

          <hr className="mt-10 border-0 border-t border-[#E9EAEB] lg:mt-[3.6rem]" />

          <ul className="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:gap-[14px] lg:mt-[2.5rem]">
            {QUESTION_PILLS.map((pill, index) => (
              <motion.li
                key={pill.id}
                initial={{ opacity: 0, y: 20, scale: 0.92 }}
                whileInView={{ opacity: 1, y: 0, scale: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: 0.25 + index * 0.08, ease: EASE }}
                whileHover={{ y: -2 }}
                className="inline-flex items-center gap-2.5 rounded-full border border-neutral-900 bg-white px-5 py-[15px] font-dm text-sm font-medium lg:text-base whitespace-nowrap text-black"
              >
                {pill.icon}
                <span>{pill.text}</span>
              </motion.li>
            ))}
          </ul>
        </motion.div>
      </div>
    </section>
  );
}
