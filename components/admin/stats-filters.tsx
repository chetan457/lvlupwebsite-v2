'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { PRESETS, type Bucket, type StatsFilters, type StatsStation } from '@/lib/admin/stats';

/**
 * One row of filters above the charts. Every change is a new URL, so a view
 * can be bookmarked, shared, or reached again with the back button, and the
 * server recomputes from the database each time.
 */
export function StatsFiltersBar({
  filters,
  stations,
  today,
  bucket,
}: {
  filters: StatsFilters;
  stations: StatsStation[];
  today: string;
  bucket: Bucket;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [from, setFrom] = useState(filters.from);
  const [to, setTo] = useState(filters.to);

  const kinds = [...new Map(stations.map((s) => [s.kind_id, s.kind_label])).entries()];

  const go = (patch: Record<string, string | null>) => {
    const next: Record<string, string | null> = {
      range: filters.preset,
      from: filters.preset === 'custom' ? filters.from : null,
      to: filters.preset === 'custom' ? filters.to : null,
      bay: filters.bay,
      kind: filters.kind,
      pay: filters.pay,
      players: filters.players,
      cmp: filters.compare ? null : '0',
      by: filters.by,
      ...patch,
    };
    if (next.range !== 'custom') {
      next.from = null;
      next.to = null;
    }
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) if (value) query.set(key, value);
    start(() => router.push(`/admin/stats?${query.toString()}`, { scroll: false }));
  };

  const chip = (active: boolean) =>
    `min-h-10 whitespace-nowrap rounded-full border px-3.5 text-[0.85rem] font-medium transition-colors ${
      active ? 'border-accent bg-accent/15 text-paper' : 'border-edge-hi text-dim hover:border-accent/60 hover:text-paper'
    }`;
  const select =
    'min-h-10 rounded-full border border-edge-hi bg-surface px-3 text-[0.85rem] text-paper focus:border-accent focus:outline-none';

  const active = [filters.bay, filters.kind, filters.pay, filters.players].filter(Boolean).length;

  return (
    <section aria-label="Filters" className={`grid gap-3 transition-opacity ${pending ? 'opacity-60' : ''}`} aria-busy={pending}>
      <div className="no-scrollbar -mx-2 flex gap-2 overflow-x-auto px-2" role="group" aria-label="Date range">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={filters.preset === p.id}
            onClick={() => (p.id === 'custom' ? go({ range: 'custom', from, to }) : go({ range: p.id }))}
            className={chip(filters.preset === p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>

      {filters.preset === 'custom' && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            go({ range: 'custom', from, to });
          }}
        >
          <label className="grid gap-1">
            <span className="eyebrow text-dimmer">From</span>
            <input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} className={select} />
          </label>
          <label className="grid gap-1">
            <span className="eyebrow text-dimmer">To</span>
            <input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} className={select} />
          </label>
          <button type="submit" className={chip(true)}>
            Apply
          </button>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Bay"
          value={filters.bay ?? ''}
          onChange={(e) => go({ bay: e.target.value || null })}
          className={select}
        >
          <option value="">All bays</option>
          {stations.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.active ? '' : ' (retired)'}
            </option>
          ))}
        </select>
        {kinds.length > 1 && (
          <select
            aria-label="Station type"
            value={filters.kind ?? ''}
            onChange={(e) => go({ kind: e.target.value || null })}
            className={select}
          >
            <option value="">All types</option>
            {kinds.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label="Payment"
          value={filters.pay ?? ''}
          onChange={(e) => go({ pay: e.target.value || null })}
          className={select}
        >
          <option value="">All payments</option>
          <option value="cash">Cash</option>
          <option value="upi">UPI</option>
          <option value="pending">Pending</option>
        </select>
        <select
          aria-label="Players"
          value={filters.players ?? ''}
          onChange={(e) => go({ players: e.target.value || null })}
          className={select}
        >
          <option value="">Any group</option>
          <option value="1">Solo</option>
          <option value="2">Duo</option>
          <option value="3">3 players</option>
          <option value="4+">4+ squad</option>
        </select>
        <select
          aria-label="Bar per"
          value={bucket}
          onChange={(e) => go({ by: e.target.value })}
          className={select}
        >
          <option value="day">Per day</option>
          <option value="week">Per week</option>
          <option value="month">Per month</option>
        </select>
        <button type="button" aria-pressed={filters.compare} onClick={() => go({ cmp: filters.compare ? '0' : null })} className={chip(filters.compare)}>
          {filters.compare ? '✓ ' : ''}Compare
        </button>
        {active > 0 && (
          <button
            type="button"
            onClick={() => go({ bay: null, kind: null, pay: null, players: null })}
            className="min-h-10 px-2 text-[0.85rem] text-dim underline decoration-white/20 underline-offset-4 hover:text-paper"
          >
            Clear {active} filter{active > 1 ? 's' : ''}
          </button>
        )}
      </div>
    </section>
  );
}
