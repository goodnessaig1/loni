'use client';

import { MotionConfig, motion } from 'framer-motion';
import { ArrowRight, Clock, Heart, ImageIcon, MessageCircle, MessageSquareText, MoreHorizontal, Search } from 'lucide-react';
import { SITE } from '../../config/site';
import { ArrowPillButton } from '../ui/ArrowPillButton';
import { TagBadge } from '../ui/TagBadge';
import kitchen from '../../assets/community/olivia-kitchen.webp';
import avatarOlivia from '../../assets/community/avatar-olivia.webp';
import viewer1 from '../../assets/community/viewer-1.webp';
import viewer2 from '../../assets/community/viewer-2.webp';
import viewer3 from '../../assets/community/viewer-3.webp';
import conversationPhone from '../../assets/community/conversation-phone.webp';

const EASE = [0.22, 1, 0.36, 1] as const;

const rise = (delay = 0) => ({
  initial: { opacity: 0, y: 40 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.25 },
  transition: { duration: 0.75, delay, ease: EASE },
});

const card = 'relative overflow-hidden rounded-[1.6rem] lg:h-full';

/** Photo of a mother on her phone with one of her community posts laid over it. */
function PostCard() {
  return (
    <motion.article {...rise(0)} aria-label="A community post from Olivia" className={`${card} min-h-[26rem] bg-neutral-200 lg:min-h-0`}>
      <img
        src={kitchen.src}
        width={kitchen.width}
        height={kitchen.height}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        className="absolute inset-0 size-full select-none object-cover object-[60%_center]"
      />

      <div className="absolute inset-x-[5%] bottom-[5%] rounded-2xl bg-white p-4 font-inter text-black shadow-[0_12px_32px_-12px_rgb(0_0_0/0.35)]">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <img src={avatarOlivia.src} alt="" width={36} height={36} className="size-9 rounded-full object-cover" />
            <div>
              <p className="text-sm font-semibold leading-tight">Olivia</p>
              <p className="mt-0.5 flex items-center gap-1 text-[11px] text-neutral-500">
                <Clock className="size-3" aria-hidden="true" /> 30 min
              </p>
            </div>
          </div>
          <MoreHorizontal className="size-4 text-neutral-400" aria-hidden="true" />
        </div>

        <p className="mt-3 text-[13px] leading-[1.55] text-neutral-800">
          Question for the mamas here, how did you handle the first few weeks of night feeds? I feel like I am running on
          empty and could use any gentle tips you have.
        </p>

        <div className="mt-3 flex items-center justify-between text-[11px] text-neutral-500">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1">
              <MessageCircle className="size-3.5" aria-hidden="true" /> 61<span className="sr-only"> comments</span>
            </span>
            <span className="flex items-center gap-1">
              <Heart className="size-3.5" aria-hidden="true" /> 6.2K<span className="sr-only"> likes</span>
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="flex -space-x-2" aria-hidden="true">
              {[viewer1, viewer2, viewer3].map((v) => (
                <img key={v.src} src={v.src} alt="" width={22} height={22} className="size-[22px] rounded-full border-2 border-white object-cover" />
              ))}
            </span>
            <span className="rounded-full bg-[#FCE7F3] px-1.5 py-0.5 text-[10px] font-semibold text-brand">17k</span>
            Viewers
          </div>
        </div>
      </div>
    </motion.article>
  );
}

/** A preview of the in-app community feed: search, a composer and a post button. Decorative, not a form. */
function FeedCard() {
  return (
    <motion.article {...rise(0.1)} aria-labelledby="community-feed-title" className={`${card} flex flex-col bg-[#F6C0F1] px-6 pt-8 pb-7 font-inter text-black sm:px-7 lg:pt-12`}>
      <span className="grid size-11 place-items-center rounded-full bg-white">
        <MessageSquareText className="size-5" aria-hidden="true" />
      </span>
      <h3 id="community-feed-title" className="mt-6 font-dm text-[1.75rem] leading-tight font-semibold">
        Community
      </h3>
      <p className="mt-2 max-w-[22rem] text-sm leading-[1.6] text-neutral-800">A warm space to share, ask, and encourage one another.</p>

      <div className="mt-7 lg:mt-auto lg:pt-10" aria-hidden="true">
        <div className="flex items-center justify-between rounded-xl bg-white px-4 py-3 text-xs text-neutral-400">
          Search
          <Search className="size-4 text-neutral-500" />
        </div>
        <div className="mt-1.5 flex items-center gap-3 rounded-xl bg-white px-4 py-5 text-xs text-neutral-400">
          <img src={avatarOlivia.src} alt="" width={32} height={32} className="size-8 shrink-0 rounded-full object-cover" />
          What&apos;s on your mind?
        </div>
        <div className="mt-4 flex items-center justify-between text-xs text-neutral-600">
          <span className="flex items-center gap-1.5">
            <ImageIcon className="size-4" /> Add an image
          </span>
          <span className="rounded-full bg-black px-5 py-2 font-medium text-white">Post</span>
        </div>
      </div>
    </motion.article>
  );
}

/** Black card: a chat screen on a tilted phone and a download call to action. */
function ConversationCard() {
  return (
    <motion.article {...rise(0.2)} aria-labelledby="community-chat-title" className={`${card} flex min-h-[34rem] flex-col justify-end bg-black p-6 text-white sm:p-8 lg:min-h-0`}>
      {/* Hands holding a phone with a LONI chat open, composited from the design's layers. */}
      <img
        src={conversationPhone.src}
        width={conversationPhone.width}
        height={conversationPhone.height}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        className="pointer-events-none absolute inset-0 size-full select-none object-cover object-top"
      />
      <div className="absolute inset-0 bg-gradient-to-tr from-black via-black/55 to-black/10" aria-hidden="true" />
      <h3 id="community-chat-title" className="relative max-w-[12ch] font-dm text-[1.75rem] leading-[1.3] font-semibold lg:text-[clamp(1.75rem,2.2vw,2rem)]">
        Start new conversations with new people
      </h3>
      <motion.a
        href={SITE.downloadHref}
        whileHover={{ scale: 1.04 }}
        whileTap={{ scale: 0.96 }}
        className="group relative mt-6 inline-flex items-center self-start"
      >
        <span className="-mr-0.5 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black">Download Now</span>
        <span className="grid size-10 place-items-center rounded-full border border-black bg-white text-black">
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" strokeWidth={2.5} aria-hidden="true" />
        </span>
      </motion.a>
    </motion.article>
  );
}

export function CommunitySection() {
  return (
    <MotionConfig reducedMotion="user">
      <section id="community" aria-labelledby="community-title" className="overflow-hidden bg-white text-black lg:-mx-3">
        <div className="mx-auto max-w-[90rem] px-5 py-16 sm:px-8 sm:py-20 lg:px-[3.4%] lg:py-[clamp(4rem,6vw,6rem)]">
          <div className="grid gap-6 lg:grid-cols-[61.5%_1fr] lg:items-start lg:gap-0">
            <div>
              <TagBadge variant="green">The LONI Community</TagBadge>
              <motion.h2
                id="community-title"
                {...rise(0)}
                className="mt-7 max-w-[38rem] font-dm text-[2rem] leading-[1.3] font-semibold sm:text-4xl lg:mt-8 lg:text-[clamp(2.4rem,3.05vw,2.75rem)]"
              >
                Pregnancy feels better with people who understand.
              </motion.h2>
            </div>
            <motion.div {...rise(0.1)} className="flex flex-col items-start gap-5 lg:pt-6">
              <p className="max-w-[31rem] font-inter text-base leading-[1.85] text-neutral-800">
                Share, learn, and connect with other mothers going through their own journeys. Sometimes it helps to hear
                from someone who&apos;s been there too.
              </p>
              <ArrowPillButton href={SITE.joinCommunityHref} arrow="up-right">
                Join the Community
              </ArrowPillButton>
            </motion.div>
          </div>

          <div className="mt-12 grid gap-3 lg:mt-[clamp(3rem,5vw,4.5rem)] lg:h-[clamp(30rem,38vw,34rem)] lg:grid-cols-[1.07fr_1fr_1.18fr] lg:gap-[0.6rem]">
            <PostCard />
            <FeedCard />
            <ConversationCard />
          </div>
        </div>
      </section>
    </MotionConfig>
  );
}
