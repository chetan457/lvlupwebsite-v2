'use client';

import { useState } from 'react';

import { rupees } from '@/lib/admin/billing';

/**
 * The day's total on the day sheet, covered until someone taps it.
 *
 * Same reasoning as the takings on the floor (summary-strip.tsx): the console
 * sits on the counter, and the day's money should not be readable over a
 * shoulder. Starts covered on every load and is not remembered; unlike the
 * floor it does not re-cover itself, because the day sheet is opened on purpose
 * to read the numbers.
 */
export function HiddenTotalTile({ label, amount }: { label: string; amount: number }) {
  const [shown, setShown] = useState(false);

  return (
    <div className="col-span-2 border border-accent/40 bg-accent/5 p-4 lg:col-span-1">
      <dt className="eyebrow text-dimmer">{label}</dt>
      <dd className="mt-1.5">
        <button
          type="button"
          onClick={() => setShown((was) => !was)}
          aria-pressed={shown}
          aria-label={shown ? `Hide the ${label.toLowerCase()}` : `Show the ${label.toLowerCase()}`}
          className="flex w-full items-baseline justify-between gap-2 text-left transition-colors hover:text-accent"
        >
          {shown ? (
            <span className="font-mono text-2xl text-paper tabular-nums">{rupees(amount)}</span>
          ) : (
            <span aria-hidden="true" className="font-mono text-2xl tracking-[0.08em] text-dimmer">
              ₹••••
            </span>
          )}
          <span aria-hidden="true" className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-dimmer">
            {shown ? 'Hide' : 'Show'}
          </span>
        </button>
      </dd>
    </div>
  );
}
