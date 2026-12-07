/**
 * The Stats screen's arithmetic: filters in, numbers out.
 *
 * Pure on purpose — no database, no clock except the `today` passed in — so the
 * page can fetch once and everything here can be checked by hand. Days are the
 * `day` column (the session's start date in Asia/Kolkata), never a timestamp
 * re-read in the server's own timezone.
 */

import type { PaymentMethod } from './types';

/** Opening hours, 11:00–23:00 every day. Bay usage is played time over this. */
export const OPEN_HOUR = 11;
export const CLOSE_HOUR = 23;
export const OPEN_HOURS_PER_DAY = CLOSE_HOUR - OPEN_HOUR;

/**
 * Payment colours, validated for the console's dark surface #0c0f14 with the
 * dataviz palette validator (lightness, chroma, CVD and contrast all pass).
 * Fixed order, bottom of a stack upwards.
 */
export const PAY_SERIES = [
  { id: 'upi', label: 'UPI', color: '#3987e5' },
  { id: 'cash', label: 'Cash', color: '#199e70' },
  { id: 'pending', label: 'Pending', color: '#c98500' },
] as const;

export const PRESETS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
  { id: 'month', label: 'This month' },
  { id: 'lastmonth', label: 'Last month' },
  { id: 'custom', label: 'Custom' },
] as const;
export type Preset = (typeof PRESETS)[number]['id'];

export type Bucket = 'day' | 'week' | 'month';
export type PlayersFilter = '1' | '2' | '3' | '4+';

export type StatsFilters = {
  preset: Preset;
  from: string;
  to: string;
  /** Station id, or null for every bay. */
  bay: string | null;
  /** Station kind id, or null for every kind. */
  kind: string | null;
  pay: PaymentMethod | null;
  players: PlayersFilter | null;
  compare: boolean;
  /** The trend's bar width. Null picks one from the range length. */
  by: Bucket | null;
};

/** One closed session, as much of it as the numbers need. */
export type StatsSession = {
  id: string;
  station_id: string;
  station_name: string;
  kind_id: string;
  players: number;
  day: string;
  started_at: string;
  ended_at: string | null;
  billed_minutes: number | null;
  quoted_amount: number | null;
  amount: number | null;
  payment_method: PaymentMethod | null;
  guest_phone: string | null;
  guest_name: string;
  opened_by: string | null;
  closed_by: string | null;
};

/** One `session.cancel` entry from the audit log. */
export type StatsCancel = { actor: string | null; actor_name: string | null; at: string };

export type StatsStation = { id: string; name: string; kind_id: string; kind_label: string; active: boolean };

/* ---------- days: plain calendar dates, shifted in UTC so nothing drifts ---------- */

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isRealDay(value: string | undefined | null): value is string {
  if (!value || !DAY.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function addDays(day: string, days: number): string {
  const moved = new Date(`${day}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/** Inclusive: the same day twice is one day. */
export function dayCount(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

export const monthStart = (day: string) => `${day.slice(0, 7)}-01`;
const monthEnd = (day: string) => addDays(monthStart(addDays(monthStart(day), 32)), -1);

/* ---------- filters from the URL ---------- */

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Anything hand-typed or stale falls back to "last 7 days" rather than a broken query. */
export function parseFilters(params: Params, today: string, stations: StatsStation[]): StatsFilters {
  const asked = one(params.range);
  let preset: Preset = PRESETS.some((p) => p.id === asked) ? (asked as Preset) : '7d';
  let from: string;
  let to = today;

  switch (preset) {
    case 'today':
      from = today;
      break;
    case 'yesterday':
      from = to = addDays(today, -1);
      break;
    case '30d':
      from = addDays(today, -29);
      break;
    case 'month':
      from = monthStart(today);
      break;
    case 'lastmonth':
      from = monthStart(addDays(monthStart(today), -1));
      to = monthEnd(from);
      break;
    case 'custom': {
      const a = one(params.from);
      const b = one(params.to);
      if (isRealDay(a) && isRealDay(b)) {
        [from, to] = a <= b ? [a, b] : [b, a];
        if (to > today) to = today;
        if (from > to) from = to;
        // two years is plenty, and keeps one page load from reading the whole history
        if (dayCount(from, to) > 731) from = addDays(to, -730);
      } else {
        preset = '7d';
        from = addDays(today, -6);
      }
      break;
    }
    default:
      from = addDays(today, -6);
  }

  const bay = one(params.bay);
  const kind = one(params.kind);
  const pay = one(params.pay);
  const players = one(params.players);
  const by = one(params.by);

  return {
    preset,
    from,
    to,
    bay: bay && stations.some((s) => s.id === bay) ? bay : null,
    kind: kind && stations.some((s) => s.kind_id === kind) ? kind : null,
    pay: pay === 'cash' || pay === 'upi' || pay === 'pending' ? pay : null,
    players: players === '1' || players === '2' || players === '3' || players === '4+' ? players : null,
    compare: one(params.cmp) !== '0',
    by: by === 'day' || by === 'week' || by === 'month' ? by : null,
  };
}

/** The period the deltas are measured against. */
export function previousRange(filters: Pick<StatsFilters, 'preset' | 'from' | 'to'>): { from: string; to: string } {
  const { preset, from, to } = filters;
  if (preset === 'month' || preset === 'lastmonth') {
    // calendar months: 1–8 Dec is compared with 1–8 Nov, not 23–30 Nov
    const prevFrom = monthStart(addDays(from, -1));
    const prevEnd = monthEnd(prevFrom);
    const span = addDays(prevFrom, dayCount(from, to) - 1);
    return { from: prevFrom, to: preset === 'lastmonth' || span > prevEnd ? prevEnd : span };
  }
  const length = dayCount(from, to);
  return { from: addDays(from, -length), to: addDays(from, -1) };
}

export function autoBucket(from: string, to: string): Bucket {
  const days = dayCount(from, to);
  return days <= 45 ? 'day' : days <= 200 ? 'week' : 'month';
}

/* ---------- the numbers ---------- */

export function matches(row: StatsSession, filters: StatsFilters): boolean {
  if (filters.bay && row.station_id !== filters.bay) return false;
  if (filters.kind && row.kind_id !== filters.kind) return false;
  if (filters.pay && row.payment_method !== filters.pay) return false;
  if (filters.players) {
    if (filters.players === '4+' ? row.players < 4 : row.players !== Number(filters.players)) return false;
  }
  return true;
}

export type Summary = {
  /** Money in: cash + UPI. */
  revenue: number;
  cash: number;
  upi: number;
  /** Billed but not collected. */
  pending: number;
  sessions: number;
  minutes: number;
  /** Quoted minus settled, where the counter settled lower. */
  discount: number;
  /** Bay-hours the filter could have sold. */
  openHours: number;
  guests: number;
  repeatGuests: number;
};

/**
 * How many bay-hours were for sale: open hours × bays × days. Today only counts
 * the hours already gone, so a quiet morning does not read as a dead day.
 */
export function openHoursFor(from: string, to: string, bays: number, today: string, nowHour: number): number {
  let days = dayCount(from, to);
  let partial = 0;
  if (to === today) {
    days -= 1;
    partial = Math.min(Math.max(nowHour - OPEN_HOUR, 0), OPEN_HOURS_PER_DAY);
  }
  return bays * (Math.max(days, 0) * OPEN_HOURS_PER_DAY + partial);
}

export function summarise(rows: StatsSession[], openHours: number): Summary {
  const visits = new Map<string, number>();
  const sum: Summary = {
    revenue: 0,
    cash: 0,
    upi: 0,
    pending: 0,
    sessions: 0,
    minutes: 0,
    discount: 0,
    openHours,
    guests: 0,
    repeatGuests: 0,
  };
  for (const row of rows) {
    const amount = row.amount ?? 0;
    sum.sessions += 1;
    sum.minutes += row.billed_minutes ?? 0;
    if (row.payment_method === 'cash') sum.cash += amount;
    else if (row.payment_method === 'upi') sum.upi += amount;
    else if (row.payment_method === 'pending') sum.pending += amount;
    if (row.quoted_amount !== null && row.quoted_amount > amount) sum.discount += row.quoted_amount - amount;
    const phone = row.guest_phone?.replace(/\D/g, '').slice(-10);
    if (phone) visits.set(phone, (visits.get(phone) ?? 0) + 1);
  }
  sum.revenue = sum.cash + sum.upi;
  sum.guests = visits.size;
  sum.repeatGuests = [...visits.values()].filter((n) => n > 1).length;
  return sum;
}

export type TrendPoint = {
  key: string;
  /** Short axis label. */
  label: string;
  /** Full label for the readout. */
  title: string;
  upi: number;
  cash: number;
  pending: number;
  sessions: number;
  /** The previous period's money in at the same position, when comparing. */
  previous: number | null;
};

const SHORT = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const LONG = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const MONTH = new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });

/** Monday of the day's week. */
function weekStart(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

function bucketKeys(from: string, to: string, by: Bucket): { key: string; label: string; title: string }[] {
  const out: { key: string; label: string; title: string }[] = [];
  if (by === 'day') {
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const date = new Date(`${d}T00:00:00Z`);
      out.push({ key: d, label: SHORT.format(date), title: LONG.format(date) });
    }
  } else if (by === 'week') {
    for (let d = weekStart(from); d <= to; d = addDays(d, 7)) {
      const start = d < from ? from : d;
      const end = addDays(d, 6) > to ? to : addDays(d, 6);
      out.push({
        key: d,
        label: SHORT.format(new Date(`${start}T00:00:00Z`)),
        title: `${SHORT.format(new Date(`${start}T00:00:00Z`))} – ${SHORT.format(new Date(`${end}T00:00:00Z`))}`,
      });
    }
  } else {
    for (let d = monthStart(from); d <= to; d = addDays(monthEnd(d), 1)) {
      const date = new Date(`${d}T00:00:00Z`);
      out.push({ key: d.slice(0, 7), label: MONTH.format(date), title: MONTH.format(date) });
    }
  }
  return out;
}

const keyFor = (day: string, by: Bucket) => (by === 'day' ? day : by === 'week' ? weekStart(day) : day.slice(0, 7));

export function trend(
  rows: StatsSession[],
  range: { from: string; to: string },
  by: Bucket,
  previous: { rows: StatsSession[]; from: string; to: string } | null,
): TrendPoint[] {
  const points = bucketKeys(range.from, range.to, by).map((b) => ({
    ...b,
    upi: 0,
    cash: 0,
    pending: 0,
    sessions: 0,
    previous: previous ? 0 : null,
  }));
  const index = new Map(points.map((p, i) => [p.key, i]));
  for (const row of rows) {
    const point = points[index.get(keyFor(row.day, by)) ?? -1];
    if (!point) continue;
    point.sessions += 1;
    if (row.payment_method === 'cash' || row.payment_method === 'upi' || row.payment_method === 'pending') {
      point[row.payment_method] += row.amount ?? 0;
    }
  }
  if (previous) {
    // matched by position: bar 3 of this week against bar 3 of last week
    const prevKeys = bucketKeys(previous.from, previous.to, by);
    const prevIndex = new Map(prevKeys.map((p, i) => [p.key, i]));
    for (const row of previous.rows) {
      if (row.payment_method !== 'cash' && row.payment_method !== 'upi') continue;
      const point = points[prevIndex.get(keyFor(row.day, by)) ?? -1];
      if (point) point.previous = (point.previous ?? 0) + (row.amount ?? 0);
    }
  }
  return points;
}

export type BayLine = {
  id: string;
  name: string;
  kind_label: string;
  revenue: number;
  sessions: number;
  minutes: number;
  /** Played hours over open hours, 0–1, or null when nothing was open yet. */
  usage: number | null;
};

export function byBay(rows: StatsSession[], stations: StatsStation[], openHoursPerBay: number): BayLine[] {
  const lines = new Map<string, BayLine>();
  for (const s of stations) {
    lines.set(s.id, { id: s.id, name: s.name, kind_label: s.kind_label, revenue: 0, sessions: 0, minutes: 0, usage: null });
  }
  for (const row of rows) {
    let line = lines.get(row.station_id);
    if (!line) {
      line = { id: row.station_id, name: row.station_name, kind_label: '', revenue: 0, sessions: 0, minutes: 0, usage: null };
      lines.set(row.station_id, line);
    }
    line.sessions += 1;
    line.minutes += row.billed_minutes ?? 0;
    if (row.payment_method === 'cash' || row.payment_method === 'upi') line.revenue += row.amount ?? 0;
  }
  return [...lines.values()]
    .map((line) => ({ ...line, usage: openHoursPerBay > 0 ? line.minutes / 60 / openHoursPerBay : null }))
    .sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));
}

/** Change against the previous period, or null when there is nothing to compare with. */
export function delta(now: number, before: number | null | undefined): number | null {
  if (before === null || before === undefined || before === 0) return null;
  return (now - before) / before;
}

/* ---------- phase 2: when, who, how long ---------- */

const IST_MS = 5.5 * 3_600_000;
const HOUR_MS = 3_600_000;
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** Monday = 0 … Sunday = 6, and the hour, both in the shop's clock. */
function shopSlot(ms: number): { weekday: number; hour: number } {
  const local = new Date(ms + IST_MS);
  return { weekday: (local.getUTCDay() + 6) % 7, hour: local.getUTCHours() };
}

export type Heatmap = {
  /** Column hours, in the order the day runs (opening first, after-midnight last). */
  hours: number[];
  /** [weekday][column]: average bays busy in that hour. */
  cells: number[][];
  max: number;
  bays: number;
};

/**
 * How many bays were busy, on average, in each weekday-hour.
 *
 * Every session is spread over the hours it covered (start to stop in the
 * shop's clock), and each cell is divided by how many of that weekday the
 * range holds, so a 30-day range and a 7-day one read on the same scale.
 * A paused stretch still counts as busy: the bay was held.
 */
export function heatmap(rows: StatsSession[], from: string, to: string, bays: number): Heatmap {
  const minutes = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const row of rows) {
    const start = Date.parse(row.started_at);
    const end = row.ended_at ? Date.parse(row.ended_at) : start + (row.billed_minutes ?? 0) * 60_000;
    if (!(end > start)) continue;
    // never smear a forgotten timer across a whole week
    const stop = Math.min(end, start + 16 * HOUR_MS);
    for (let t = start; t < stop; ) {
      const next = Math.min(stop, Math.floor((t + IST_MS) / HOUR_MS) * HOUR_MS - IST_MS + HOUR_MS);
      const { weekday, hour } = shopSlot(t);
      minutes[weekday][hour] += (next - t) / 60_000;
      t = next;
    }
  }

  const weekdayCount = new Array<number>(7).fill(0);
  for (let d = from; d <= to; d = addDays(d, 1)) weekdayCount[(new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7] += 1;

  const used = new Set<number>();
  for (let h = OPEN_HOUR; h < CLOSE_HOUR; h += 1) used.add(h);
  minutes.forEach((day) => day.forEach((m, h) => m > 0.5 && used.add(h)));
  // the shop's day starts at 6 in the morning: 0–5 belong to the night before
  const hours = [...used].sort((a, b) => ((a + 18) % 24) - ((b + 18) % 24));

  let max = 0;
  const cells = minutes.map((day, w) =>
    hours.map((h) => {
      const v = weekdayCount[w] ? day[h] / 60 / weekdayCount[w] : 0;
      if (v > max) max = v;
      return v;
    }),
  );
  return { hours, cells, max, bays };
}

export type GroupLine = { label: string; sessions: number; revenue: number; avgBill: number };

export function byGroup(rows: StatsSession[]): GroupLine[] {
  const groups = [
    { label: 'Solo', test: (n: number) => n === 1 },
    { label: 'Duo', test: (n: number) => n === 2 },
    { label: '3 players', test: (n: number) => n === 3 },
    { label: '4+ squad', test: (n: number) => n >= 4 },
  ];
  return groups.map((g) => {
    const these = rows.filter((r) => g.test(r.players));
    const revenue = these.reduce((sum, r) => sum + (r.payment_method === 'cash' || r.payment_method === 'upi' ? r.amount ?? 0 : 0), 0);
    const billed = these.reduce((sum, r) => sum + (r.amount ?? 0), 0);
    return { label: g.label, sessions: these.length, revenue, avgBill: these.length ? billed / these.length : 0 };
  });
}

export type LengthLine = { label: string; sessions: number; minutes: number };

export function byLength(rows: StatsSession[]): LengthLine[] {
  const buckets = [
    { label: 'Under 30 min', lo: 0, hi: 30 },
    { label: '30–59 min', lo: 30, hi: 60 },
    { label: '1–2 h', lo: 60, hi: 120 },
    { label: '2–3 h', lo: 120, hi: 180 },
    { label: '3 h +', lo: 180, hi: Infinity },
  ];
  return buckets.map((b) => {
    const these = rows.filter((r) => (r.billed_minutes ?? 0) >= b.lo && (r.billed_minutes ?? 0) < b.hi);
    return { label: b.label, sessions: these.length, minutes: these.reduce((sum, r) => sum + (r.billed_minutes ?? 0), 0) };
  });
}

export type GuestLine = {
  /** Last four digits only: enough to tell regulars apart, not enough to leak a number. */
  phoneTail: string;
  name: string;
  visits: number;
  minutes: number;
  spent: number;
  owed: number;
  lastDay: string;
};

export function topGuests(rows: StatsSession[], limit = 10): GuestLine[] {
  const guests = new Map<string, GuestLine>();
  for (const row of rows) {
    const phone = row.guest_phone?.replace(/\D/g, '').slice(-10);
    if (!phone || phone.length < 6) continue;
    let g = guests.get(phone);
    if (!g) {
      g = { phoneTail: phone.slice(-4), name: '', visits: 0, minutes: 0, spent: 0, owed: 0, lastDay: row.day };
      guests.set(phone, g);
    }
    g.visits += 1;
    g.minutes += row.billed_minutes ?? 0;
    if (row.payment_method === 'pending') g.owed += row.amount ?? 0;
    else g.spent += row.amount ?? 0;
    // rows are oldest first, so the latest real name wins
    if (row.guest_name && row.guest_name !== 'Walk-in') g.name = row.guest_name;
    if (row.day > g.lastDay) g.lastDay = row.day;
  }
  return [...guests.values()].sort((a, b) => b.spent - a.spent || b.visits - a.visits).slice(0, limit);
}

export type StaffLine = {
  id: string;
  name: string;
  started: number;
  closed: number;
  revenue: number;
  /** Bills settled below the quote, and by how much in all. */
  discounts: number;
  discountTotal: number;
  /** Bills left pending. */
  pending: number;
  cancels: number;
};

export function byStaff(
  rows: StatsSession[],
  cancels: StatsCancel[],
  roster: { id: string; display_name: string }[],
): StaffLine[] {
  const names = new Map(roster.map((s) => [s.id, s.display_name]));
  const lines = new Map<string, StaffLine>();
  const line = (id: string | null, fallback?: string | null) => {
    const key = id ?? `name:${fallback ?? '?'}`;
    let l = lines.get(key);
    if (!l) {
      l = {
        id: key,
        name: (id && names.get(id)) || fallback || 'Former staff',
        started: 0,
        closed: 0,
        revenue: 0,
        discounts: 0,
        discountTotal: 0,
        pending: 0,
        cancels: 0,
      };
      lines.set(key, l);
    }
    return l;
  };
  for (const row of rows) {
    if (row.opened_by) line(row.opened_by).started += 1;
    if (!row.closed_by) continue;
    const l = line(row.closed_by);
    l.closed += 1;
    if (row.payment_method === 'cash' || row.payment_method === 'upi') l.revenue += row.amount ?? 0;
    if (row.payment_method === 'pending') l.pending += 1;
    if (row.quoted_amount !== null && row.amount !== null && row.quoted_amount > row.amount) {
      l.discounts += 1;
      l.discountTotal += row.quoted_amount - row.amount;
    }
  }
  for (const c of cancels) line(c.actor, c.actor_name).cancels += 1;
  return [...lines.values()].sort((a, b) => b.closed - a.closed || b.started - a.started);
}

/* ---------- phase 3: money out and the month's target ---------- */

export const EXPENSE_CATEGORIES = [
  { id: 'rent', label: 'Rent' },
  { id: 'electricity', label: 'Electricity' },
  { id: 'internet', label: 'Internet' },
  { id: 'salaries', label: 'Salaries' },
  { id: 'snacks', label: 'Snacks & drinks' },
  { id: 'games', label: 'Games & subscriptions' },
  { id: 'maintenance', label: 'Repairs & maintenance' },
  { id: 'marketing', label: 'Marketing' },
  { id: 'other', label: 'Other' },
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]['id'];

export const isExpenseCategory = (value: string): value is ExpenseCategory =>
  EXPENSE_CATEGORIES.some((c) => c.id === value);

export const categoryLabel = (id: string) => EXPENSE_CATEGORIES.find((c) => c.id === id)?.label ?? id;

export type Expense = {
  id: string;
  day: string;
  category: ExpenseCategory;
  amount: number;
  note: string | null;
  created_at: string;
};

export function expensesByCategory(expenses: Expense[]): { id: ExpenseCategory; label: string; amount: number; count: number }[] {
  return EXPENSE_CATEGORIES.map((c) => {
    const these = expenses.filter((e) => e.category === c.id);
    return { id: c.id, label: c.label, amount: these.reduce((sum, e) => sum + e.amount, 0), count: these.length };
  })
    .filter((c) => c.count > 0)
    .sort((a, b) => b.amount - a.amount);
}

export type TargetProgress = {
  month: string;
  target: number;
  earned: number;
  daysInMonth: number;
  /** Days gone, today counted as half (the shop is open part of it). */
  daysGone: number;
  /** Where the month lands if the rest goes like the days so far. */
  projected: number;
  /** What each remaining day needs to hit the target, today included. */
  perDayNeeded: number;
};

export function targetProgress(month: string, target: number, earned: number, today: string, nowHour: number): TargetProgress {
  const daysInMonth = dayCount(monthStart(month), monthEnd(month));
  const isCurrent = today.slice(0, 7) === month.slice(0, 7);
  const todayShare = Math.min(Math.max((nowHour - OPEN_HOUR) / OPEN_HOURS_PER_DAY, 0), 1);
  const daysGone = isCurrent ? Number(today.slice(8, 10)) - 1 + todayShare : daysInMonth;
  const projected = daysGone > 0 ? Math.round((earned / daysGone) * daysInMonth) : 0;
  const daysLeft = Math.max(daysInMonth - daysGone, 0);
  const perDayNeeded = daysLeft > 0 ? Math.max(Math.ceil((target - earned) / daysLeft), 0) : 0;
  return { month, target, earned, daysInMonth, daysGone, projected, perDayNeeded };
}


/* ---------- CSV ---------- */

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // a cell starting with = + - @ runs as a formula in Excel and Sheets
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(head: string[], rows: unknown[][]): string {
  // BOM so Excel opens ₹ and Gujarati names as UTF-8
  return '﻿' + [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
