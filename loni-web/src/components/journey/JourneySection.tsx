'use client';

import { useId, useState } from 'react';
import { MotionConfig, motion } from 'framer-motion';
import { SITE } from '../../config/site';
import { TagBadge } from '../ui/TagBadge';

const EASE = [0.22, 1, 0.36, 1] as const;

const STAGES = [
  {
    title: 'Pregnancy',
    body: "Your journey begins here. Track your baby's growth, follow important pregnancy milestones, and get daily guidance, helpful tips and support as your body changes.",
  },
  {
    title: 'Birth Preparation',
    body: "Getting ready for your little one's arrival? Access useful checklists, prepare your birth plans, learn what to expect and get the support you need as your due date approaches.",
  },
  {
    title: 'Delivery',
    body: "When it's time to welcome your baby, LONI helps you stay connected to the support you need, with access to important people who can be there when it matters most.",
  },
  {
    title: 'Postpartum',
    body: 'Your care doesn’t end after delivery. Continue receiving personalised guidance, recovery support and helpful resources as you heal, adjust to motherhood and care for your newborn.',
  },
  {
    title: 'When Things Take a Turn',
    body: 'Not every moment goes according to plan. When unexpected situations arise, LONI helps you access the right support, connect with available services and understand what steps to take next.',
  },
] as const;

const num = (i: number) => String(i + 1).padStart(2, '0');

/** The pink "Explore Now" tab tucked into the active card's bottom-right corner. */
function ExploreTab() {
  return (
    <a
      href={SITE.downloadHref}
      className="absolute right-0 bottom-0 rounded-tl-[1.6rem] bg-brand px-6 py-3.5 font-dm text-sm font-semibold lg:px-9 lg:py-[17px] lg:text-[15px] text-white transition-colors hover:bg-[#bf2477] focus-visible:outline-offset-[-4px]"
    >
      Explore Now
    </a>
  );
}

/**
 * "We provide support that grows with you." Five stages as an accordion:
 * ≥ lg the cards sit side by side and the open one widens (black, with its copy); the closed ones
 *      are light grey with the title running vertically.
 * < lg the cards stack and the open one grows downwards.
 * Hover, focus or tap opens a card. Every stage's copy is in the HTML, so all of it is indexable.
 */
export function JourneySection() {
  const [active, setActive] = useState(1);
  const baseId = useId();

  return (
    <MotionConfig reducedMotion="user">
      <section id="journey" aria-labelledby="journey-title" className="overflow-hidden bg-white text-black lg:-mx-3">
        <div className="mx-auto max-w-[90rem] px-5 py-16 sm:px-8 sm:py-20 lg:px-[3.4%] lg:pt-[clamp(4rem,6vw,6rem)] lg:pb-[clamp(2rem,3vw,3rem)]">
          <TagBadge variant="green">The full journey</TagBadge>
          <motion.h2
            id="journey-title"
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.6 }}
            transition={{ duration: 0.7, ease: EASE }}
            className="mt-7 max-w-[17ch] font-dm text-[2rem] leading-[1.3] font-semibold sm:text-4xl lg:mt-8 lg:max-w-[42rem] lg:text-[clamp(2.4rem,3.05vw,2.75rem)]"
          >
            We provide support that grows with you.
          </motion.h2>

          <motion.ol
            initial={{ opacity: 0, y: 40 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.8, delay: 0.1, ease: EASE }}
            className="mt-10 flex flex-col gap-2.5 lg:mt-[clamp(3rem,4.5vw,4.25rem)] lg:h-[clamp(25rem,31vw,28rem)] lg:flex-row lg:gap-[0.85rem]"
          >
            {STAGES.map((stage, i) => {
              const open = i === active;
              const panelId = `${baseId}-panel-${i}`;
              return (
                <li
                  key={stage.title}
                  onMouseEnter={() => setActive(i)}
                  className={`relative overflow-hidden rounded-[1.6rem] transition-[flex-grow,background-color,min-height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] lg:min-w-0 lg:basis-0 ${
                    open ? 'min-h-[19rem] grow-[2.45] bg-black text-white' : 'min-h-[4.5rem] grow bg-[#F4F4F4] text-black'
                  }`}
                >
                  <h3>
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={panelId}
                      onClick={() => setActive(i)}
                      onFocus={() => setActive(i)}
                      className={`w-full text-left font-dm focus-visible:outline-2 focus-visible:outline-offset-[-6px] focus-visible:outline-brand ${
                        open ? 'cursor-default px-6 pt-6 sm:px-7 sm:pt-7 lg:px-9 lg:pt-10' : 'flex cursor-pointer flex-col items-center justify-center gap-2 px-6 py-7 lg:justify-start lg:gap-5 lg:pt-11'
                      }`}
                    >
                      <span className="block text-2xl font-semibold lg:text-[1.6rem]">{num(i)}</span>
                      <span
                        className={
                          open
                            ? 'mt-3 block text-[1.7rem] leading-tight font-semibold whitespace-nowrap lg:text-[clamp(1.5rem,2.05vw,1.9rem)]'
                            : 'block text-lg text-[#8C8C8C] lg:max-h-[20rem] lg:text-[clamp(1.3rem,1.67vw,1.55rem)] lg:whitespace-nowrap lg:[writing-mode:vertical-rl]'
                        }
                      >
                        {stage.title}
                      </span>
                    </button>
                  </h3>

                  <div
                    id={panelId}
                    role="region"
                    aria-label={stage.title}
                    className={open ? 'px-6 pt-8 pb-20 sm:px-7 lg:px-9 lg:pt-[clamp(2rem,4.2vw,3.75rem)]' : 'sr-only'}
                  >
                    {open ? (
                      <motion.p
                        key={i}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.45, delay: 0.15, ease: EASE }}
                        className="max-w-[28rem] font-inter text-sm leading-[1.8] text-white/90 lg:max-w-[23.5rem] lg:min-w-[21rem]"
                      >
                        {stage.body}
                      </motion.p>
                    ) : (
                      <p>{stage.body}</p>
                    )}
                  </div>

                  {open && <ExploreTab />}
                </li>
              );
            })}
          </motion.ol>
        </div>
      </section>
    </MotionConfig>
  );
}
