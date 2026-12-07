import type { Metadata, Viewport } from 'next';

import { ReviewPicker } from '@/components/review-picker';
import { reviewLines, reviewTags } from '@/content/review-lines';
import { site } from '@/content/site';

export const metadata: Metadata = {
  title: 'Rate the vibe',
  description: `Tell people what playing at ${site.name} was like.`,
  // reached from the QR at the counter, not from search
  robots: { index: false, follow: false },
  alternates: { canonical: '/review' },
};

export const viewport: Viewport = { themeColor: '#07080c' };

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
    <main id="main" className="relative min-h-dvh overflow-x-clip bg-[#07080c] text-paper">
      {/* two soft glows, not a picture: the page has to paint on one bar of signal */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[28rem]"
        style={{
          background:
            'radial-gradient(60% 55% at 15% 0%, rgba(0,168,255,0.28), transparent 70%), radial-gradient(50% 50% at 95% 10%, rgba(168,85,247,0.25), transparent 70%)',
        }}
      />
      <ReviewPicker lines={reviewLines} tags={reviewTags} reviewUrl={site.googleReviewUrl} appUrl={site.googleReviewAppUrl} />
    </main>
  );
}
