import type { Metadata } from 'next';

import { ReviewPicker } from '@/components/review-picker';
import { site } from '@/content/site';

export const metadata: Metadata = {
  title: 'Leave a review',
  description: `Tell people what playing at ${site.name} was like.`,
  // reached from the QR at the counter, not from search
  robots: { index: false, follow: false },
  alternates: { canonical: '/review' },
};

/**
 * Where the counter QR lands.
 *
 * Outside the (site) route group on purpose: a guest standing at the till with
 * one bar of signal should not wait for the 3D boot screen to get to a text box.
 *
 * Every guest sees the same page — no "were you happy?" gate in front of it,
 * which Google treats as review gating and removes reviews for — and nothing
 * is offered in exchange.
 */
export default function ReviewPage() {
  return (
    <main
      id="main"
      className="mx-auto min-h-dvh w-full max-w-[34rem] bg-room px-4 text-paper"
      style={{
        paddingTop: 'calc(env(safe-area-inset-top, 0px) + 1.5rem)',
        paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 2rem)',
      }}
    >
      <p className="font-mono text-[0.68rem] uppercase tracking-[0.2em] text-accent">LVL UP · Nadiad</p>
      <h1 className="mt-2 font-display text-[1.9rem] font-semibold uppercase leading-[1.05] tracking-[0.02em]">
        How was your game?
      </h1>
      <p className="mt-2 text-[0.95rem] leading-relaxed text-dim">
        A review on Google helps the next group find us. Pick a line to start from, change it to say what you
        actually thought, and we&apos;ll open Google with it copied, ready to paste.
      </p>
      <ReviewPicker reviewUrl={site.googleReviewUrl} />
    </main>
  );
}
