'use client';

import { useState } from 'react';

import { QrLauncher, QrSheet } from './upi-qr';

/**
 * The Pay tab: two big buttons that open the full-screen QR sheet, plus an
 * optional amount for a bill that is not a running bay. Nothing here records a
 * payment: the money is booked when a session is stopped as UPI on the floor,
 * so this screen cannot double-count the till.
 */
export function PayScreen() {
  const [amount, setAmount] = useState('');
  const [open, setOpen] = useState(false);
  const typed = amount.trim();
  const value = typed === '' || Number.isNaN(Number(typed)) || Number(typed) <= 0 ? null : Number(typed);

  return (
    <div className="grid gap-4">
      <header className="px-1">
        <h1 className="font-display text-[1.3rem] font-semibold uppercase leading-none tracking-[0.03em]">Pay</h1>
        <p className="mt-1 text-[0.85rem] text-dim">
          Tap to show the guest a code full screen. Nothing is recorded here: stop the bay as UPI on the floor.
        </p>
      </header>

      <QrLauncher size="lg" />

      {/* after the money, never instead of it — and to every guest, not only the happy
          ones: asking selectively is review gating, which Google removes reviews for */}
      <p className="px-1 text-[0.8rem] text-dimmer">
        Show the review code to every guest after they pay. No discounts or free time for reviews.
      </p>

      <div className="grid gap-3 border border-edge bg-surface p-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <label className="grid gap-1">
          <span className="font-mono text-[0.62rem] uppercase tracking-[0.16em] text-dimmer">
            Other bill <span className="normal-case tracking-normal">(snacks, deposit: shown above the code)</span>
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
          disabled={value === null}
          onClick={() => setOpen(true)}
          className="min-h-11 border border-accent/60 bg-accent/10 px-4 font-mono text-[0.8rem] uppercase tracking-[0.12em] text-paper transition-colors hover:bg-accent/20 disabled:opacity-40"
        >
          Show with amount
        </button>
      </div>

      {open && <QrSheet initial="pay" amount={value} onClose={() => setOpen(false)} />}
    </div>
  );
}
