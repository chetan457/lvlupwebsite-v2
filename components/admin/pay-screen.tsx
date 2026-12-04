'use client';

import { useState } from 'react';

import { ReviewQrImage, ReviewQrOverlay, UpiQrImage, UpiQrOverlay } from './upi-qr';

/**
 * The Pay tab. An optional amount, the code, and a button that turns it into a
 * full-screen white card for the guest. Nothing here records a payment: the
 * money is booked when a session is stopped as UPI on the floor, so this
 * screen cannot double-count the till.
 */
export function PayScreen() {
  const [amount, setAmount] = useState('');
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState(false);
  const typed = amount.trim();
  const value = typed === '' || Number.isNaN(Number(typed)) || Number(typed) <= 0 ? null : Number(typed);

  return (
    <div className="grid gap-3">
      <header className="px-1">
        <h1 className="font-display text-[1.3rem] font-semibold uppercase leading-none tracking-[0.03em]">Pay</h1>
        <p className="mt-1 text-[0.85rem] text-dim">
          Show the guest this code. It records nothing: stop the bay as UPI on the floor to book the money.
        </p>
      </header>

      <div className="grid gap-3 border border-edge bg-surface p-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <label className="grid gap-1">
          <span className="font-mono text-[0.62rem] uppercase tracking-[0.16em] text-dimmer">
            Amount <span className="normal-case tracking-normal">(optional, shown above the code)</span>
          </span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="₹"
            className="min-h-11 border border-edge-hi bg-room px-2 font-mono text-[1.05rem] tabular-nums text-paper"
          />
        </label>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="min-h-11 border border-accent/60 bg-accent/10 px-4 font-mono text-[0.8rem] uppercase tracking-[0.12em] text-paper transition-colors hover:bg-accent/20"
        >
          Show full screen
        </button>
      </div>

      <div className="mx-auto w-full max-w-[22rem] overflow-hidden rounded-sm">
        <UpiQrImage />
      </div>

      {open && <UpiQrOverlay amount={value} onClose={() => setOpen(false)} />}

      {/* after the money, never instead of it — and to every guest, not only the happy
          ones: asking selectively is review gating, which Google removes reviews for */}
      <section className="mt-3 grid gap-3 border-t border-edge pt-4">
        <div className="flex flex-wrap items-end justify-between gap-3 px-1">
          <div>
            <h2 className="font-display text-[1.05rem] font-semibold uppercase leading-none tracking-[0.03em]">
              Google review
            </h2>
            <p className="mt-1 text-[0.85rem] text-dim">
              Opens lvlupzone.in/review: the guest picks a line, edits it, and Google opens with it copied.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setReview(true)}
            className="min-h-11 border border-edge-hi bg-surface-hi px-4 font-mono text-[0.8rem] uppercase tracking-[0.12em] text-paper transition-colors hover:border-accent"
          >
            Show full screen
          </button>
        </div>
        <div className="mx-auto w-full max-w-[16rem] bg-white">
          <ReviewQrImage />
        </div>
      </section>

      {review && <ReviewQrOverlay onClose={() => setReview(false)} />}
    </div>
  );
}
