import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { StatsFiltersBar } from '@/components/admin/stats-filters';
import { StatsHeatmap } from '@/components/admin/stats-heatmap';
import { ExpensesPanel, TargetCard } from '@/components/admin/stats-money';
import { StatsTrend } from '@/components/admin/stats-trend';
import { businessDay, rupees } from '@/lib/admin/billing';
import {
  getExpenses,
  getMonthlyTarget,
  getStaffRoster,
  getStatsCancels,
  getStatsSessions,
  getStatsStations,
  pageStaffWith,
} from '@/lib/admin/queries';
import {
  OPEN_HOUR,
  CLOSE_HOUR,
  PAY_SERIES,
  autoBucket,
  byBay,
  expensesByCategory,
  monthStart,
  targetProgress,
  byGroup,
  byLength,
  byStaff,
  heatmap,
  topGuests,
  dayCount,
  delta,
  matches,
  openHoursFor,
  parseFilters,
  previousRange,
  summarise,
  trend,
  type StatsStation,
  type Summary,
} from '@/lib/admin/stats';

export const metadata: Metadata = { title: 'Stats' };

/* Reads the signed-in staff row and live money: never prerendered, never cached. */
export const dynamic = 'force-dynamic';

/** The hour of the day in the shop, whatever timezone the server runs in. */
function shopHour(now = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
    timeZone: 'Asia/Kolkata',
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get('hour') + get('minute') / 60;
}

const RANGE_LABEL = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const label = (day: string) => RANGE_LABEL.format(new Date(`${day}T00:00:00Z`));

/**
 * How the business is doing, for the owner.
 *
 * One read covers the chosen range and the period before it (for the deltas);
 * every filter after that is arithmetic in lib/admin/stats.ts. Only closed
 * sessions count: a running one has no bill yet. Money in is cash + UPI;
 * pending is shown on its own, as what is still owed.
 */
export default async function StatsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const today = businessDay();

  const page = await pageStaffWith('stats', async () => {
    const stations = await getStatsStations();
    const filters = parseFilters(params, today, stations);
    const prev = previousRange(filters);
    const readFrom = filters.compare ? prev.from : filters.from;
    const month = monthStart(today);
    // the target card is always this month, whatever range is on screen
    const coversMonth = readFrom <= month && filters.to === today;
    const [rows, cancels, roster, expenses, target, monthRows] = await Promise.all([
      getStatsSessions(readFrom, filters.to),
      getStatsCancels(filters.from, filters.to),
      getStaffRoster(),
      getExpenses(readFrom, filters.to),
      getMonthlyTarget(month),
      coversMonth ? Promise.resolve(null) : getStatsSessions(month, today),
    ]);
    return { stations, filters, prev, rows, cancels, roster, expenses, target, month, monthRows: monthRows ?? rows };
  });
  if (!page) redirect('/admin/login');

  if (page.staff.role !== 'owner') {
    return (
      <div className="mx-auto max-w-md border border-edge bg-surface p-6 text-center">
        <p className="eyebrow text-dimmer">Stats</p>
        <p className="mt-2 text-paper">Only the owner can see the business numbers.</p>
      </div>
    );
  }

  const { stations, filters, prev, rows, cancels, roster, expenses, target, month, monthRows } = page.data;
  const inRange = (from: string, to: string) => rows.filter((r) => r.day >= from && r.day <= to && matches(r, filters));
  const current = inRange(filters.from, filters.to);
  const before = filters.compare ? inRange(prev.from, prev.to) : null;

  // bays that could have been sold under this filter: the chosen one, or every active one of the kind
  const forSale: StatsStation[] = stations.filter(
    (s) => (filters.bay ? s.id === filters.bay : s.active) && (!filters.kind || s.kind_id === filters.kind),
  );
  const nowHour = shopHour();
  const perBayNow = openHoursFor(filters.from, filters.to, 1, today, nowHour);
  const perBayBefore = openHoursFor(prev.from, prev.to, 1, today, nowHour);
  const now = summarise(current, perBayNow * forSale.length);
  const then = before ? summarise(before, perBayBefore * forSale.length) : null;

  const bucket = filters.by ?? autoBucket(filters.from, filters.to);
  const points = trend(current, filters, bucket, before ? { rows: before, ...prev } : null);
  const bays = byBay(current, forSale, perBayNow);
  const days = dayCount(filters.from, filters.to);
  const heat = heatmap(current, filters.from, filters.to, forSale.length);
  const groups = byGroup(current);
  const lengths = byLength(current);
  const guests = topGuests(current);
  const team = byStaff(current, cancels, roster);

  // money out: null when 0008 has not been run on the live project yet
  const spentRows = expenses?.filter((e) => e.day >= filters.from && e.day <= filters.to) ?? null;
  const spentBefore = expenses && filters.compare ? expenses.filter((e) => e.day >= prev.from && e.day <= prev.to) : null;
  const spent = spentRows ? spentRows.reduce((sum, e) => sum + e.amount, 0) : null;
  const spentThen = spentBefore ? spentBefore.reduce((sum, e) => sum + e.amount, 0) : null;
  // expenses belong to the whole shop: profit against one bay or one payment method would lie
  const sliced = Boolean(filters.bay || filters.kind || filters.pay || filters.players);
  const monthEarned = monthRows
    .filter((r) => r.day >= month && (r.payment_method === 'cash' || r.payment_method === 'upi'))
    .reduce((sum, r) => sum + (r.amount ?? 0), 0);
  const progress = target === null ? null : targetProgress(month, target, monthEarned, today, nowHour);
  const exportQuery = new URLSearchParams(
    Object.entries(params).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : [])),
  ).toString();

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <p className="eyebrow">Stats</p>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-paper sm:text-4xl">
            {filters.from === filters.to ? label(filters.from) : `${label(filters.from)} – ${label(filters.to)}`}
          </h1>
          <p className="mt-1 text-[0.85rem] text-dim">
            {days} day{days > 1 ? 's' : ''} · open {OPEN_HOUR}:00–{CLOSE_HOUR}:00
            {filters.compare ? ` · compared with ${label(prev.from)} – ${label(prev.to)}` : ''}
          </p>
        </div>
        <div className="flex gap-2">
          <a href={`/admin/stats/export?${exportQuery}`} className={exportClass} download>
            ⬇ Sessions CSV
          </a>
          {spentRows !== null && (
            <a href={`/admin/stats/export?${exportQuery}${exportQuery ? '&' : ''}what=expenses`} className={exportClass} download>
              ⬇ Expenses CSV
            </a>
          )}
        </div>
      </header>

      <StatsFiltersBar
        key={`${filters.from}-${filters.to}`}
        filters={filters}
        stations={stations}
        today={today}
        bucket={bucket}
      />

      <KpiGrid now={now} then={then} spent={sliced ? null : spent} spentThen={sliced ? null : spentThen} />
      {sliced && spent !== null && (
        <p className="-mt-2 px-1 text-[0.8rem] text-dimmer">Profit is hidden while a bay, type, payment or group filter is on: expenses belong to the whole shop.</p>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
        <Card title="Monthly target" note="Money in this month against what you are aiming for. The tick is where the month should be by today.">
          {progress ? <TargetCard progress={progress} /> : <NeedsMigration />}
        </Card>
        <Card title="Money out" note="Expenses in the range, by category.">
          {spentRows === null ? (
            <NeedsMigration />
          ) : spentRows.length === 0 ? (
            <p className="py-6 text-center text-[0.9rem] text-dim">No expenses in this range. Add them below.</p>
          ) : (
            <Bars
              lines={expensesByCategory(spentRows).map((c) => ({
                label: c.label,
                value: c.amount,
                shown: rupees(c.amount),
                sub: `${c.count} payment${c.count > 1 ? 's' : ''} · ${percent(spent ? c.amount / spent : 0)} of money out`,
              }))}
            />
          )}
        </Card>
      </div>

      <Card title="Money in" note="Cash + UPI. Pending stacked on top until it is collected.">
        {now.sessions === 0 ? <Empty /> : <StatsTrend points={points} compare={filters.compare} />}
      </Card>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="By bay" note="Money in, with play time and how full each bay was while open.">
          <BayBars bays={bays} />
        </Card>
        <Card title="Cash vs UPI" note="Every bill in the range, by how it was paid.">
          <PaySplit summary={now} />
        </Card>
      </div>

      <Card
        title="Busy hours"
        note="Average bays in use for each weekday and hour, start to stop. Plan offers for the dark cells, staff for the bright ones."
      >
        {now.sessions === 0 ? <Empty /> : <StatsHeatmap data={heat} />}
      </Card>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
        <Card title="Group size" note="Who comes in: money in and the average bill per group size.">
          {now.sessions === 0 ? (
            <Empty />
          ) : (
            <Bars
              lines={groups.map((g) => ({
                label: g.label,
                value: g.revenue,
                shown: rupees(g.revenue),
                sub: `${g.sessions} sessions · avg bill ${rupees(Math.round(g.avgBill))}`,
              }))}
            />
          )}
        </Card>
        <Card title="Session length" note="How long a group stays, by billed time.">
          {now.sessions === 0 ? (
            <Empty />
          ) : (
            <Bars
              lines={lengths.map((l) => ({
                label: l.label,
                value: l.sessions,
                shown: `${l.sessions}`,
                sub: `${percent(now.sessions ? l.sessions / now.sessions : 0)} of sessions · ${hours(l.minutes)}`,
              }))}
            />
          )}
        </Card>
      </div>

      <Card title="Top guests" note="By money paid, grouped by phone number. Only the last four digits are shown.">
        {guests.length === 0 ? (
          <p className="py-6 text-center text-[0.9rem] text-dim">No guest phone numbers in this range.</p>
        ) : (
          <Table
            head={['Guest', 'Visits', 'Played', 'Paid', 'Owes', 'Last visit']}
            rows={guests.map((g) => [
              <span key="n">
                {g.name || 'Guest'} <span className="font-mono text-dimmer">··{g.phoneTail}</span>
              </span>,
              g.visits,
              hours(g.minutes),
              rupees(g.spent),
              g.owed ? <span className="text-alarm">{rupees(g.owed)}</span> : '—',
              label(g.lastDay),
            ])}
          />
        )}
      </Card>

      <Card
        title="Staff"
        note="Sessions each person started and billed, discounts they gave, bills left pending and sessions cancelled (cancels count every bay)."
      >
        {team.length === 0 ? (
          <Empty />
        ) : (
          <Table
            head={['Staff', 'Started', 'Billed', 'Money in', 'Discounts', 'Pending', 'Cancelled']}
            rows={team.map((t) => [
              t.name,
              t.started,
              t.closed,
              rupees(t.revenue),
              t.discounts ? `${t.discounts} · ${rupees(t.discountTotal)}` : '—',
              t.pending || '—',
              t.cancels ? <span className="text-alarm">{t.cancels}</span> : '—',
            ])}
          />
        )}
      </Card>

      <Card title="Expenses" note="Rent, bills, salaries, restocks: everything paid out. Only you can see or change these; every change is kept in the log.">
        {spentRows === null ? <NeedsMigration /> : <ExpensesPanel expenses={spentRows} today={today} />}
      </Card>
    </div>
  );
}

/* ---------- pieces ---------- */

function Card({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 border border-edge bg-surface p-4 sm:p-5">
      <h2 className="font-display text-[1.15rem] font-semibold text-paper">{title}</h2>
      <p className="mb-4 mt-0.5 text-[0.8rem] text-dimmer">{note}</p>
      {children}
    </section>
  );
}

function Empty() {
  return <p className="py-10 text-center text-[0.9rem] text-dim">No closed sessions match these filters.</p>;
}

const hours = (minutes: number) => `${(minutes / 60).toFixed(minutes < 600 ? 1 : 0)} h`;
const percent = (v: number) => `${Math.round(v * 100)}%`;

type Kpi = {
  label: string;
  value: string;
  sub?: string;
  /** Change against the previous period. */
  change: number | null;
  /** True where a rise is bad news (discounts, money owed). */
  upIsBad?: boolean;
};

function KpiGrid({
  now,
  then,
  spent,
  spentThen,
}: {
  now: Summary;
  then: Summary | null;
  /** Null hides the money-out tiles (no table yet, or a filter that makes profit meaningless). */
  spent: number | null;
  spentThen: number | null;
}) {
  const avgBill = now.sessions ? (now.revenue + now.pending) / now.sessions : 0;
  const avgBillBefore = then?.sessions ? (then.revenue + then.pending) / then.sessions : null;
  const avgLen = now.sessions ? now.minutes / now.sessions : 0;
  const avgLenBefore = then?.sessions ? then.minutes / then.sessions : null;
  const usage = now.openHours ? now.minutes / 60 / now.openHours : null;
  const usageBefore = then?.openHours ? then.minutes / 60 / then.openHours : null;

  const tiles: Kpi[] = [
    {
      label: 'Money in',
      value: rupees(now.revenue),
      sub: `UPI ${rupees(now.upi)} · Cash ${rupees(now.cash)}`,
      change: delta(now.revenue, then?.revenue),
    },
    { label: 'Sessions', value: String(now.sessions), sub: `${hours(now.minutes)} played`, change: delta(now.sessions, then?.sessions) },
    { label: 'Average bill', value: rupees(Math.round(avgBill)), change: delta(avgBill, avgBillBefore) },
    {
      label: 'Average session',
      value: `${Math.round(avgLen)} min`,
      change: delta(avgLen, avgLenBefore),
    },
    {
      label: 'Bay usage',
      value: usage === null ? '—' : percent(usage),
      sub: `${hours(now.minutes)} of ${Math.round(now.openHours)} h open`,
      change: usage !== null && usageBefore ? delta(usage, usageBefore) : null,
    },
    {
      label: 'Discounts',
      value: rupees(now.discount),
      sub: 'quoted minus settled',
      change: delta(now.discount, then?.discount),
      upIsBad: true,
    },
    {
      label: 'Pending dues',
      value: rupees(now.pending),
      sub: 'billed, not collected',
      change: delta(now.pending, then?.pending),
      upIsBad: true,
    },
    {
      label: 'Repeat guests',
      value: now.guests ? percent(now.repeatGuests / now.guests) : '—',
      sub: `${now.repeatGuests} of ${now.guests} phone numbers came back`,
      change: null,
    },
  ];

  if (spent !== null) {
    const profit = now.revenue - spent;
    const profitThen = then && spentThen !== null ? then.revenue - spentThen : null;
    tiles.splice(
      1,
      0,
      { label: 'Money out', value: rupees(spent), sub: 'expenses entered', change: delta(spent, spentThen), upIsBad: true },
      {
        label: 'Profit',
        value: `${profit < 0 ? '−' : ''}${rupees(Math.abs(profit))}`,
        sub: now.revenue ? `${percent(profit / now.revenue)} of money in` : undefined,
        // a swing from loss to profit has no honest percentage
        change: profitThen !== null && profitThen > 0 ? delta(profit, profitThen) : null,
      },
    );
  }

  return (
    <dl className={`grid grid-cols-2 gap-3 ${tiles.length > 8 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
      {tiles.map((t) => (
        <div key={t.label} className="min-w-0 border border-edge bg-surface p-4">
          <dt className="eyebrow text-dimmer">{t.label}</dt>
          <dd className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
            <span className="font-mono text-2xl tabular-nums text-paper">{t.value}</span>
            {then && <Change value={t.change} upIsBad={t.upIsBad} />}
          </dd>
          {t.sub && <dd className="mt-1 truncate text-[0.78rem] text-dimmer">{t.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** Arrow + sign + number: never colour alone. */
function Change({ value, upIsBad = false }: { value: number | null; upIsBad?: boolean }) {
  if (value === null) return <span className="font-mono text-[0.78rem] text-dimmer">—</span>;
  const flat = Math.abs(value) < 0.005;
  const good = flat ? null : value > 0 !== upIsBad;
  const arrow = flat ? '■' : value > 0 ? '▲' : '▼';
  return (
    <span
      className={`font-mono text-[0.8rem] tabular-nums ${good === null ? 'text-dim' : good ? 'text-live' : 'text-alarm'}`}
      title="Against the previous period"
    >
      {arrow} {flat ? '0%' : `${value > 0 ? '+' : '−'}${Math.round(Math.abs(value) * 100)}%`}
    </span>
  );
}

function BayBars({ bays }: { bays: ReturnType<typeof byBay> }) {
  const top = Math.max(...bays.map((b) => b.revenue), 0);
  if (!bays.length || bays.every((b) => b.sessions === 0)) return <Empty />;
  return (
    <ul className="grid gap-3.5">
      {bays.map((b) => (
        <li key={b.id} className="grid gap-1.5">
          <div className="flex items-baseline justify-between gap-3 text-[0.88rem]">
            <span className="truncate text-paper">
              {b.name}
              {b.kind_label ? <span className="text-dimmer"> · {b.kind_label}</span> : null}
            </span>
            <span className="shrink-0 font-mono tabular-nums text-paper">{rupees(b.revenue)}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.04]">
            <div
              className="h-full rounded-full bg-accent"
              style={{ width: top ? `${Math.max((b.revenue / top) * 100, b.revenue ? 1.5 : 0)}%` : 0 }}
            />
          </div>
          <p className="font-mono text-[0.75rem] tabular-nums text-dimmer">
            {b.sessions} sessions · {hours(b.minutes)}
            {b.usage !== null ? ` · ${percent(b.usage)} used` : ''}
          </p>
        </li>
      ))}
    </ul>
  );
}

function PaySplit({ summary }: { summary: Summary }) {
  const total = summary.upi + summary.cash + summary.pending;
  if (!total) return <Empty />;
  return (
    <div className="grid gap-4">
      <div className="flex h-4 gap-[2px] overflow-hidden rounded-full" role="img" aria-label="Share of bills by payment method">
        {PAY_SERIES.map((s) =>
          summary[s.id] ? <div key={s.id} style={{ flexGrow: summary[s.id], background: s.color }} /> : null,
        )}
      </div>
      <dl className="grid gap-2.5">
        {PAY_SERIES.map((s) => (
          <div key={s.id} className="flex items-center justify-between gap-3 text-[0.9rem]">
            <dt className="flex items-center gap-2 text-dim">
              <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: s.color }} />
              {s.label}
            </dt>
            <dd className="font-mono tabular-nums text-paper">
              {rupees(summary[s.id])}{' '}
              <span className="text-dimmer">{percent(summary[s.id] / total)}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Single-series horizontal bars: one hue, value text in ink, never in the bar colour. */
function Bars({ lines }: { lines: { label: string; value: number; shown: string; sub: string }[] }) {
  const top = Math.max(...lines.map((l) => l.value), 0);
  return (
    <ul className="grid gap-3.5">
      {lines.map((l) => (
        <li key={l.label} className="grid gap-1.5">
          <div className="flex items-baseline justify-between gap-3 text-[0.88rem]">
            <span className="text-paper">{l.label}</span>
            <span className="font-mono tabular-nums text-paper">{l.shown}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.04]">
            <div
              className="h-full rounded-full bg-accent"
              style={{ width: top ? `${Math.max((l.value / top) * 100, l.value ? 1.5 : 0)}%` : 0 }}
            />
          </div>
          <p className="font-mono text-[0.75rem] tabular-nums text-dimmer">{l.sub}</p>
        </li>
      ))}
    </ul>
  );
}

function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
      <table className="w-full min-w-[34rem] text-[0.88rem]">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`border-b border-edge-hi pb-2 font-mono text-[0.66rem] font-normal uppercase tracking-[0.16em] text-dimmer ${i ? 'text-right' : 'text-left'}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, i) => (
                <td
                  key={i}
                  className={`border-b border-edge py-2.5 ${i ? 'text-right font-mono tabular-nums' : 'text-left'} text-paper`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const exportClass =
  'inline-flex min-h-10 items-center rounded-full border border-edge-hi px-3.5 text-[0.82rem] text-dim transition-colors hover:border-accent hover:text-paper';

function NeedsMigration() {
  return (
    <p className="border border-edge-hi bg-surface-hi/60 p-3 text-[0.85rem] text-dim">
      One-time setup: run <span className="font-mono text-paper">supabase/migrations/0008_expenses_and_targets.sql</span> in
      the Supabase SQL editor, then reload.
    </p>
  );
}
