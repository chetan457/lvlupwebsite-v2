'use client';

import { useState, useTransition } from 'react';

import { addExpense, deleteExpense, setMonthlyTarget } from '@/lib/admin/actions';
import { rupees } from '@/lib/admin/billing';
import { EXPENSE_CATEGORIES, categoryLabel, type Expense, type TargetProgress } from '@/lib/admin/stats';

const field =
  'min-h-11 w-full rounded-lg border border-edge-hi bg-room px-3 text-[0.95rem] text-paper focus:border-accent focus:outline-none';
const primary =
  'min-h-11 rounded-lg border border-accent/60 bg-accent/15 px-4 text-[0.9rem] font-semibold text-paper transition-colors hover:bg-accent/25 disabled:opacity-50';

const DAY = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayLabel = (day: string) => DAY.format(new Date(`${day}T00:00:00Z`));

/** Add a payment out, and see (and undo) the ones in the range. */
export function ExpensesPanel({ expenses, today }: { expenses: Expense[]; today: string }) {
  const [day, setDay] = useState(today);
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    start(async () => {
      const result = await addExpense({ day, category, amount: Number(amount), note });
      if (result.error) setError(result.error);
      else {
        setAmount('');
        setNote('');
      }
    });
  };

  const remove = (id: string) =>
    start(async () => {
      const result = await deleteExpense(id);
      setConfirming(null);
      if (result.error) setError(result.error);
    });

  return (
    <div className="grid gap-5">
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)_8rem]">
        <label className="grid gap-1">
          <span className="eyebrow text-dimmer">Paid on</span>
          <input type="date" required value={day} max={today} onChange={(e) => setDay(e.target.value)} className={field} />
        </label>
        <label className="grid gap-1">
          <span className="eyebrow text-dimmer">Category</span>
          <select required value={category} onChange={(e) => setCategory(e.target.value)} className={field}>
            <option value="" disabled>
              Pick one
            </option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="eyebrow text-dimmer">Amount ₹</span>
          <input
            type="number"
            inputMode="numeric"
            required
            min={1}
            step={1}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${field} font-mono tabular-nums`}
          />
        </label>
        <label className="grid gap-1 sm:col-span-2">
          <span className="eyebrow text-dimmer">Note (optional)</span>
          <input
            value={note}
            maxLength={200}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. December rent, 2 new controllers"
            className={field}
          />
        </label>
        <button type="submit" disabled={pending} className={`${primary} self-end`}>
          {pending ? 'Saving…' : 'Add expense'}
        </button>
      </form>

      {error && (
        <p role="alert" className="border border-alarm/40 bg-alarm/10 p-3 text-[0.88rem] text-paper">
          {error}
        </p>
      )}

      {expenses.length === 0 ? (
        <p className="py-4 text-center text-[0.9rem] text-dim">No expenses in this range yet.</p>
      ) : (
        <ul className="grid">
          {expenses.map((e) => (
            <li key={e.id} className="flex items-center gap-3 border-b border-edge py-2.5 text-[0.9rem]">
              <span className="w-14 shrink-0 font-mono text-[0.8rem] tabular-nums text-dimmer">{dayLabel(e.day)}</span>
              <span className="min-w-0 flex-1">
                <span className="text-paper">{categoryLabel(e.category)}</span>
                {e.note ? <span className="block truncate text-[0.8rem] text-dimmer">{e.note}</span> : null}
              </span>
              <span className="shrink-0 font-mono tabular-nums text-paper">{rupees(e.amount)}</span>
              {confirming === e.id ? (
                <span className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => remove(e.id)}
                    className="min-h-9 rounded-md border border-alarm/60 bg-alarm/15 px-2.5 text-[0.8rem] text-paper"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(null)}
                    className="min-h-9 rounded-md border border-edge-hi px-2.5 text-[0.8rem] text-dim"
                  >
                    Keep
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  aria-label={`Delete ${categoryLabel(e.category)} ${rupees(e.amount)} on ${dayLabel(e.day)}`}
                  onClick={() => setConfirming(e.id)}
                  className="grid size-9 shrink-0 place-items-center rounded-md text-dimmer transition-colors hover:bg-white/5 hover:text-alarm"
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const MONTH = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** This month against its target: progress, pace, and what each day left needs. */
export function TargetCard({ progress }: { progress: TargetProgress }) {
  const { month, target, earned, projected, perDayNeeded, daysInMonth, daysGone } = progress;
  const [editing, setEditing] = useState(target === 0);
  const [value, setValue] = useState(target ? String(target) : '');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    start(async () => {
      const result = await setMonthlyTarget(month, Number(value) || 0);
      if (result.error) setError(result.error);
      else setEditing(false);
    });
  };

  const share = target ? Math.min(earned / target, 1) : 0;
  // where the month "should" be by now, as a tick on the bar
  const expected = daysInMonth ? Math.min(daysGone / daysInMonth, 1) : 0;
  const ahead = target ? earned >= target * expected : true;
  const done = target > 0 && earned >= target;

  return (
    <div className="grid gap-4">
      <p className="text-[0.85rem] text-dim">{MONTH.format(new Date(`${month}T00:00:00Z`))} · every bay, cash + UPI</p>

      {target > 0 && !editing && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-mono text-2xl tabular-nums text-paper">
              {rupees(earned)} <span className="text-[0.95rem] text-dim">of {rupees(target)}</span>
            </p>
            <p className={`font-mono text-[0.9rem] tabular-nums ${done || ahead ? 'text-live' : 'text-alarm'}`}>
              {done ? '✓ target hit' : ahead ? '▲ on pace' : '▼ behind pace'} · {Math.round((earned / target) * 100)}%
            </p>
          </div>
          <div className="relative h-3 rounded-full bg-white/[0.05]">
            <div className="h-full rounded-full bg-accent" style={{ width: `${share * 100}%` }} />
            <div
              aria-hidden
              className="absolute -top-1 h-5 w-0.5 rounded-full bg-paper/70"
              style={{ left: `calc(${expected * 100}% - 1px)` }}
              title="Where the month should be by now"
            />
          </div>
          <dl className="grid grid-cols-2 gap-3 text-[0.85rem]">
            <div>
              <dt className="text-dimmer">At this pace</dt>
              <dd className="font-mono tabular-nums text-paper">{rupees(projected)}</dd>
            </div>
            <div>
              <dt className="text-dimmer">Needed per day left</dt>
              <dd className="font-mono tabular-nums text-paper">{done ? '—' : rupees(perDayNeeded)}</dd>
            </div>
          </dl>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="justify-self-start text-[0.85rem] text-dim underline decoration-white/20 underline-offset-4 hover:text-paper"
          >
            Change target
          </button>
        </>
      )}

      {(editing || target === 0) && (
        <form onSubmit={save} className="flex flex-wrap items-end gap-2">
          <label className="grid flex-1 gap-1">
            <span className="eyebrow text-dimmer">Target for the month ₹</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={500}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="e.g. 150000"
              className={`${field} font-mono tabular-nums`}
            />
          </label>
          <button type="submit" disabled={pending} className={primary}>
            {pending ? 'Saving…' : 'Set target'}
          </button>
          {target > 0 && (
            <button type="button" onClick={() => setEditing(false)} className="min-h-11 px-2 text-[0.85rem] text-dim">
              Cancel
            </button>
          )}
        </form>
      )}
      {error && (
        <p role="alert" className="text-[0.85rem] text-alarm">
          {error}
        </p>
      )}
    </div>
  );
}
