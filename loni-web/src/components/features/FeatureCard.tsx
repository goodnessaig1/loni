import type { ReactNode } from 'react';
import type { StaticImageData } from 'next/image';
import { ChevronRight } from 'lucide-react';

export interface FeatureCardData {
  id: string;
  title: string;
  image: StaticImageData;
  /** Small label with an icon on the bottom row ("Partner Access"); for the nurse card it sits above the title. */
  label: string;
  labelIcon: ReactNode;
  labelAboveTitle?: boolean;
  cta: { text: string; href: string };
  /** Optional glass chip in a top corner ("102+ Replies"). */
  chip?: { text: ReactNode; side: 'left' | 'right'; tone?: 'glass' | 'green' };
}

const glass = 'border border-white/25 bg-white/20 backdrop-blur-md';

/**
 * A photo card from the "What you can do" stage (the parent sets its aspect ratio): the photo fills the card, a dark gradient rises
 * from the bottom and the copy sits on it. Sized in `em`, so the parent's font-size scales it.
 */
export function FeatureCard({ card, className = '' }: { card: FeatureCardData; className?: string }) {
  const label = (
    <span className="inline-flex items-center gap-[0.45em] text-[0.82em] text-white/85">
      {card.labelIcon}
      {card.label}
    </span>
  );

  return (
    <article
      aria-label={card.title}
      className={`relative isolate flex flex-col justify-end overflow-hidden rounded-[1.4em] bg-neutral-800 p-[1.15em] text-white shadow-[0_24px_48px_-24px_rgb(0_0_0/0.45)] ${className}`}
    >
      <img
        src={card.image.src}
        alt=""
        width={card.image.width}
        height={card.image.height}
        loading="lazy"
        decoding="async"
        draggable={false}
        className="absolute inset-0 -z-10 size-full select-none object-cover"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/75 via-black/25 to-transparent" aria-hidden="true" />

      {card.chip && (
        <span
          className={`absolute top-[0.9em] inline-flex items-center gap-[0.3em] rounded-full px-[0.8em] py-[0.35em] text-[0.75em] ${
            card.chip.side === 'left' ? 'left-[0.9em]' : 'right-[0.9em]'
          } ${card.chip.tone === 'green' ? 'border border-[#9BE08A]/40 bg-[#55AF33]/35 text-[#DDF7D3] backdrop-blur-md' : glass}`}
        >
          {card.chip.text}
        </span>
      )}

      {card.labelAboveTitle && <div className="mb-[0.5em]">{label}</div>}
      <h3 className="max-w-[12em] font-dm text-[1.2em] leading-[1.2] font-bold tracking-[-0.01em]">{card.title}</h3>

      <div className={`mt-[0.85em] flex items-center ${card.labelAboveTitle ? 'justify-start' : 'justify-between'} gap-[0.6em]`}>
        {!card.labelAboveTitle && label}
        <a
          href={card.cta.href}
          className={`inline-flex items-center gap-[0.2em] rounded-full px-[0.95em] py-[0.45em] text-[0.8em] font-medium transition-colors hover:bg-white hover:text-black ${glass}`}
        >
          {card.cta.text}
          <ChevronRight className="size-[1.1em]" aria-hidden="true" />
        </a>
      </div>
    </article>
  );
}
