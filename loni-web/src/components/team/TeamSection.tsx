'use client';

import { MotionConfig, motion } from 'framer-motion';
import { TagBadge } from '../ui/TagBadge';
import { TEAM, type TeamMember } from './team';

const EASE = [0.22, 1, 0.36, 1] as const;

function MemberCard({ member, index, className = '' }: { member: TeamMember; index: number; className?: string }) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 32 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ duration: 0.6, delay: (index % 4) * 0.08, ease: EASE }}
      className={`group rounded-2xl border border-[#EFEFEF] bg-white p-[7px] shadow-[0_2px_10px_rgb(0_0_0/0.04)] ${className}`}
    >
      <figure>
        <div className="relative aspect-[283/245] overflow-hidden rounded-xl bg-[#ADA5A0]">
          <img
            src={member.photo.src}
            width={member.photo.width}
            height={member.photo.height}
            alt={`${member.name}, ${member.role}`}
            loading="lazy"
            decoding="async"
            draggable={false}
            className={`select-none transition-transform duration-500 group-hover:scale-[1.04] ${
              member.fit === 'photo'
                ? 'size-full object-cover object-top'
                : // Cutouts: centred, scaled and dropped per the design's framing, cropped at the bottom.
                  'absolute left-1/2 h-auto max-w-none -translate-x-1/2 origin-top'
            }`}
            style={
              member.fit === 'photo'
                ? undefined
                : { width: `${member.frame?.width ?? 80}%`, top: `${member.frame?.top ?? 10}%` }
            }
          />
        </div>
        <figcaption className="px-2.5 pt-6 pb-5 font-inter">
          <p className="text-base leading-tight font-medium text-black">{member.name}</p>
          <p className="mt-2 text-xs leading-snug text-[#475467]">{member.role}</p>
        </figcaption>
      </figure>
    </motion.article>
  );
}

function Intro() {
  return (
    <div>
      <TagBadge variant="green">Behind LONI</TagBadge>
      <motion.h2
        id="team-title"
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 0.7, ease: EASE }}
        className="mt-7 max-w-[14ch] font-dm text-[2rem] leading-[1.3] font-semibold text-black sm:text-4xl lg:mt-9 lg:max-w-[11ch] lg:text-[clamp(2.25rem,3.05vw,2.75rem)]"
      >
        The minds shaping LONI.
      </motion.h2>
      <motion.p
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 0.7, delay: 0.1, ease: EASE }}
        className="mt-6 max-w-[22rem] font-inter text-base leading-[1.95] text-[#111] lg:mt-12 lg:text-[17px]"
      >
        A multidisciplinary team bringing strategic, technical and healthcare expertise to make healthcare support more
        accessible through technology.
      </motion.p>
    </div>
  );
}

/**
 * "The minds shaping LONI."
 * ≥ lg: a five-column grid (a narrow gutter + four card columns). The intro spans the first two
 *       columns of row one beside three cards; the other four cards fill row two, so row two
 *       reaches further left than row one, as in the design.
 * < lg: the intro, then the cards in two swipeable rows, the second offset to the right.
 */
export function TeamSection() {
  const firstRow = TEAM.slice(0, 3);
  const secondRow = TEAM.slice(3);

  return (
    <MotionConfig reducedMotion="user">
      <section id="team" aria-labelledby="team-title" className="overflow-hidden bg-white lg:-mx-3">
        <div className="mx-auto max-w-[90rem] px-5 py-16 sm:px-8 sm:py-20 lg:px-[3.4%] lg:py-[clamp(4rem,6vw,6rem)]">
          {/* Desktop */}
          <div className="hidden gap-x-[0.75%] gap-y-3 lg:grid lg:grid-cols-[8.8%_repeat(4,minmax(0,1fr))]">
            <div className="col-span-2 pr-8">
              <Intro />
            </div>
            {/* Row one starts a little below the tag, level with the heading. */}
            {firstRow.map((m, i) => (
              <MemberCard key={m.name} member={m} index={i} className="mt-[3.7rem]" />
            ))}
            {secondRow.map((m, i) => (
              <MemberCard key={m.name} member={m} index={i} className={i === 0 ? 'col-start-2' : ''} />
            ))}
          </div>

          {/* Mobile / tablet */}
          <div className="lg:hidden">
            <Intro />
            <div className="-mx-5 mt-10 flex flex-col gap-3 sm:-mx-8">
              {[firstRow, secondRow].map((row, r) => (
                <div
                  key={r}
                  className={`flex snap-x snap-mandatory gap-3 overflow-x-auto pr-5 pb-1 [scrollbar-width:none] sm:pr-8 [&::-webkit-scrollbar]:hidden ${
                    r === 1 ? 'scroll-pl-16 pl-16 sm:scroll-pl-24 sm:pl-24' : 'scroll-pl-5 pl-5 sm:scroll-pl-8 sm:pl-8'
                  }`}
                >
                  {row.map((m, i) => (
                    <MemberCard key={m.name} member={m} index={i} className="w-[62%] max-w-[15rem] shrink-0 snap-start" />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </MotionConfig>
  );
}
