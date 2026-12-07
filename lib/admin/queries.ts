import 'server-only';

import { cache } from 'react';

import { supabaseConfigured, supabaseServer } from '@/lib/supabase/server';

import { businessDay } from './billing';
import type { Expense, StatsCancel, StatsSession, StatsStation } from './stats';
import { devTiming, logTiming, since } from './timing';
import type {
  DayClosure,
  DayTotals,
  FloorStation,
  OpenSession,
  PlaySession,
  RateTier,
  SessionSegment,
  Staff,
  StationKind,
} from './types';

/**
 * A failed read is raised, not swallowed.
 *
 * Returning [] on error makes a database outage look like a quiet night: the
 * day sheet shows nothing played, the floor offers to set up stations that
 * already exist, and — worst — an unread closure makes a closed day look open,
 * so pressing Close overwrites the original record. app/admin/error.tsx turns
 * the throw into a retry screen. `currentStaff` is the deliberate exception: it
 * fails closed, to the sign-in page.
 */
function unwrap<T>(result: { data: T | null; error: { message: string } | null }, what: string): T | null {
  if (result.error) throw new Error(`Could not load ${what}: ${result.error.message}`);
  return result.data;
}

/** A closed session with the station it was played on, for the day sheet. */
export type DaySession = PlaySession & { station_name: string; segments: SessionSegment[] };

/** Oldest first, so a bill reads in the order the group changed size. */
function inOrder(segments: SessionSegment[] | null): SessionSegment[] {
  return [...(segments ?? [])].sort((a, b) => a.started_at.localeCompare(b.started_at));
}

/**
 * The running total so far, split into what is already settled and what is
 * still ticking. A session started before segments existed has none, in which
 * case the whole session is its own stretch.
 */
function withSegments(session: PlaySession, segments: SessionSegment[] | null): OpenSession {
  const ordered = inOrder(segments);
  const open = ordered.find((segment) => segment.ended_at === null) ?? null;
  const prior = ordered.reduce((sum, segment) => sum + (segment.ended_at ? segment.amount ?? 0 : 0), 0);
  // every stretch closed and the session still open is what a pause looks like;
  // no stretches at all is a session from before segments existed, which is running
  const paused = ordered.length > 0 && !open;
  return {
    ...session,
    segments: ordered,
    prior_amount: prior,
    segment_started_at: open ? open.started_at : ordered.length ? null : session.started_at,
    segment_rate: open?.rate_per_hour ?? session.rate_snapshot,
    paused,
  };
}

/*
 * Who-is-signed-in lookups are wrapped in React `cache()`: memoised for one
 * server request only, so a second call in the same render costs nothing. Never
 * 'use cache', unstable_cache or any other cross-request cache on these or on
 * any admin query — that would hand one person's staff row or data to another.
 */

/** The staff row for a signed-in user, or null when it is missing or switched off. */
async function activeStaff(supabase: Awaited<ReturnType<typeof supabaseServer>>, id: string): Promise<Staff | null> {
  const { data } = await supabase.from('staff').select('*').eq('id', id).maybeSingle();
  return data && data.active ? (data as Staff) : null;
}

/**
 * The signed-in staff member, or null when nobody is signed in or the account is switched off.
 *
 * Asks the Auth server (`getUser()`), so a session revoked elsewhere is refused
 * here even if its access token has not expired yet. This is the gate every
 * Server Action passes before it writes; pages use `pageStaffWith()` instead.
 */
export const currentStaff = cache(async (): Promise<Staff | null> => {
  if (!supabaseConfigured) return null;
  const supabase = await supabaseServer();

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  return activeStaff(supabase, auth.user.id);
});

/**
 * The signed-in user's id, from the access token, verified on this server.
 *
 * The project signs its tokens with an asymmetric key (ES256), so `getClaims()`
 * checks the signature locally against the project's public keys, which
 * auth-js fetches once and keeps for ten minutes per server process — no Auth
 * round trip per page. With a legacy HS256 secret it would fall back to
 * `getUser()` and still be correct, just not faster.
 *
 * Trade-off, accepted in docs/perf-seo-plan.md §5.1: a token is trusted until
 * it expires, so a sign-out on another device is enforced by middleware (which
 * still calls `getUser()` on every /admin request) rather than here. Deactivating
 * someone still takes effect on the next page load: the `staff` row is always
 * re-read, and RLS (`is_staff()`) refuses every read for an inactive row.
 *
 * Fails closed: any error, an unverifiable token or a missing `sub` is "nobody".
 */
export const pageUserId = cache(async (): Promise<string | null> => {
  if (!supabaseConfigured) return null;
  try {
    const supabase = await supabaseServer();
    const { data, error } = await supabase.auth.getClaims();
    if (error || !data) return null;
    const sub = data.claims.sub;
    return typeof sub === 'string' && sub ? sub : null;
  } catch {
    return null;
  }
});

/** The active staff row for a user id, once per request. */
const staffById = cache(async (id: string): Promise<Staff | null> => activeStaff(await supabaseServer(), id));

/**
 * The signed-in staff member and a page's reads, fetched side by side.
 *
 * Once the user id is known (locally, from the token), the `staff` lookup and
 * the page's own queries go out together: one round trip instead of two. That
 * is safe because RLS (`is_staff()`, which needs an active row) returns nothing
 * to anyone else — and the staff row is still checked first: when it is null
 * the reads are thrown away unseen (a failed read included) and the caller
 * redirects before rendering anything.
 *
 * Pages only. Server Actions keep `currentStaff()` and finish it before any write.
 */
export async function pageStaffWith<T>(
  screen: string,
  reads: () => Promise<T>,
): Promise<{ staff: Staff; data: T } | null> {
  const start = devTiming ? performance.now() : 0;
  const id = await pageUserId();
  const claimsMs = devTiming ? since(start) : 0;
  if (!id) {
    logTiming(screen, { 'getClaims (local)': claimsMs, total: claimsMs });
    return null;
  }

  const pending = reads();
  // a non-staff session's read may fail; it must not surface as an unhandled rejection.
  // (Middleware has already refreshed an expired token for this request, so these
  // concurrent clients should never each try a refresh — if the idle-tab test
  // signs someone out, look here first.)
  pending.catch(() => {});
  const staff = await staffById(id);
  if (!staff) {
    logTiming(screen, { 'getClaims (local)': claimsMs, 'staff (no active row)': since(start) - claimsMs });
    return null;
  }

  const data = await pending;
  if (devTiming) {
    const total = since(start);
    logTiming(screen, { 'getClaims (local)': claimsMs, 'staff + reads (1 parallel trip)': total - claimsMs, total });
  }
  return { staff, data };
}

/** Every bookable station with whatever is playing on it. One query, so the floor cannot show a stale pairing. */
export async function getFloor(): Promise<FloorStation[]> {
  const supabase = await supabaseServer();

  const [stationRows, openRows] = await Promise.all([
    supabase
      .from('stations')
      .select('*, station_kinds(label), station_rates(players, rate_per_hour)')
      .eq('active', true)
      // name breaks ties: equal sort values let Postgres reorder the grid between
      // refreshes, and a card must never move under a thumb on its way down
      .order('sort', { ascending: true })
      .order('name', { ascending: true }),
    supabase
      .from('play_sessions')
      .select('*, session_segments(players, rate_per_hour, started_at, ended_at, billed_minutes, amount)')
      .is('ended_at', null),
  ]);

  const stations = unwrap(stationRows, 'the floor');
  const open = unwrap(openRows, 'the sessions in play');
  const live = new Map(
    (open ?? []).map((row) => {
      const { session_segments: segments, ...session } = row as typeof row & {
        session_segments: SessionSegment[] | null;
      };
      return [session.station_id as string, withSegments(session as PlaySession, segments)];
    }),
  );

  return (stations ?? []).map((row) => {
    const { station_kinds: kind, station_rates: rates, ...station } = row as typeof row & {
      station_kinds: { label: string } | null;
      station_rates: RateTier[] | null;
    };
    return {
      ...(station as Omit<FloorStation, 'kind_label' | 'rates' | 'open_session'>),
      kind_label: kind?.label ?? station.kind_id,
      rates: [...(rates ?? [])].sort((a, b) => a.players - b.players),
      open_session: live.get(station.id) ?? null,
    };
  });
}

export async function getStationKinds(): Promise<StationKind[]> {
  const supabase = await supabaseServer();
  const result = await supabase.from('station_kinds').select('*').order('sort', { ascending: true });
  return (unwrap(result, 'the station kinds') ?? []) as StationKind[];
}

/** Every station, retired ones included, for the stations screen. */
export async function getAllStations() {
  const supabase = await supabaseServer();
  const result = await supabase
    .from('stations')
    .select('*, station_kinds(label), station_rates(players, rate_per_hour)')
    .order('sort', { ascending: true })
    .order('name', { ascending: true });
  return (unwrap(result, 'the stations') ?? []).map((row) => {
    const { station_kinds: kind, station_rates: rates, ...station } = row as typeof row & {
      station_kinds: { label: string } | null;
      station_rates: RateTier[] | null;
    };
    return {
      ...station,
      kind_label: kind?.label ?? station.kind_id,
      rates: [...(rates ?? [])].sort((a, b) => a.players - b.players),
    } as FloorStation;
  });
}

export async function getDaySessions(day: string = businessDay()): Promise<DaySession[]> {
  const supabase = await supabaseServer();
  const result = await supabase
    .from('play_sessions')
    .select('*, stations(name), session_segments(players, rate_per_hour, started_at, ended_at, billed_minutes, amount)')
    .eq('day', day)
    .order('started_at', { ascending: false });

  return (unwrap(result, 'the day sheet') ?? []).map((row) => {
    const { stations: station, session_segments: segments, ...session } = row as typeof row & {
      stations: { name: string } | null;
      session_segments: SessionSegment[] | null;
    };
    return {
      ...(session as PlaySession),
      station_name: station?.name ?? '—',
      // only shown when there is more than one: a bill the group changed size during
      segments: inOrder(segments),
    };
  });
}

/** Totals for one day, counting only closed sessions — a running one has no amount yet. */
export function totalsFor(sessions: DaySession[]): DayTotals {
  return sessions.reduce<DayTotals>(
    (sum, row) => {
      if (!row.ended_at) return sum;
      sum.sessions += 1;
      sum.minutes += row.billed_minutes ?? 0;
      sum.total += row.amount ?? 0;
      if (row.payment_method === 'cash') sum.cash += row.amount ?? 0;
      if (row.payment_method === 'upi') sum.upi += row.amount ?? 0;
      return sum;
    },
    { sessions: 0, minutes: 0, total: 0, cash: 0, upi: 0 },
  );
}

export async function getClosure(day: string = businessDay()): Promise<DayClosure | null> {
  const supabase = await supabaseServer();
  // the join puts a name on the close without a second round trip to the roster
  const result = await supabase
    .from('day_closures')
    .select('*, staff:closed_by(display_name)')
    .eq('day', day)
    .maybeSingle();

  const data = unwrap(result, 'the closing record');
  if (!data) return null;

  const { staff, ...closure } = data as typeof data & { staff: { display_name: string } | null };
  return { ...(closure as Omit<DayClosure, 'closed_by_name'>), closed_by_name: staff?.display_name ?? null };
}

export async function getStaffRoster(): Promise<Staff[]> {
  const supabase = await supabaseServer();
  const result = await supabase.from('staff').select('*').order('created_at', { ascending: true });
  return (unwrap(result, 'the roster') ?? []) as Staff[];
}

/**
 * The signed-in staff row for chrome that is not a page (the nav), once per
 * request — the same cached lookups a page's guard makes, so no extra trip.
 */
export const pageStaff = cache(async (): Promise<Staff | null> => {
  const id = await pageUserId();
  return id ? staffById(id) : null;
});

/** Every station with its kind's label, for the Stats filters. Retired ones included: old sessions still name them. */
export async function getStatsStations(): Promise<StatsStation[]> {
  const supabase = await supabaseServer();
  const result = await supabase
    .from('stations')
    .select('id, name, kind_id, active, station_kinds(label)')
    .order('sort', { ascending: true })
    .order('name', { ascending: true });
  return (unwrap(result, 'the stations') ?? []).map((row) => {
    const { station_kinds: kind, ...station } = row as typeof row & { station_kinds: { label: string } | null };
    return { ...station, kind_label: kind?.label ?? station.kind_id } as StatsStation;
  });
}

const STATS_PAGE = 1000;

/**
 * Every closed session whose day falls in [from, to], oldest first.
 *
 * Read in pages: PostgREST caps one response at 1,000 rows, and a quiet cap
 * would make a busy month look like a slow one.
 */
export async function getStatsSessions(from: string, to: string): Promise<StatsSession[]> {
  const supabase = await supabaseServer();
  const out: StatsSession[] = [];
  for (let offset = 0; ; offset += STATS_PAGE) {
    const result = await supabase
      .from('play_sessions')
      .select(
        'id, station_id, players, day, started_at, ended_at, billed_minutes, quoted_amount, amount, payment_method, guest_phone, guest_name, opened_by, closed_by, stations(name, kind_id)',
      )
      .gte('day', from)
      .lte('day', to)
      .not('ended_at', 'is', null)
      .order('started_at', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + STATS_PAGE - 1);
    const rows = unwrap(result, 'the sessions for stats') ?? [];
    for (const row of rows) {
      const { stations: station, ...session } = row as typeof row & {
        stations: { name: string; kind_id: string } | null;
      };
      out.push({
        ...(session as Omit<StatsSession, 'station_name' | 'kind_id'>),
        station_name: station?.name ?? '—',
        kind_id: station?.kind_id ?? '',
      });
    }
    if (rows.length < STATS_PAGE) return out;
  }
}

/**
 * Sessions cancelled in [from, to] (shop days), from the audit log: a cancel
 * deletes the session row, so the log is the only place it is still counted.
 * Owner and manager only, by RLS.
 */
export async function getStatsCancels(from: string, to: string): Promise<StatsCancel[]> {
  const supabase = await supabaseServer();
  const end = new Date(`${to}T00:00:00+05:30`);
  end.setUTCDate(end.getUTCDate() + 1);
  const result = await supabase
    .from('audit_log')
    .select('actor, actor_name, at')
    .eq('action', 'session.cancel')
    .gte('at', new Date(`${from}T00:00:00+05:30`).toISOString())
    .lt('at', end.toISOString())
    .order('at', { ascending: true })
    .limit(1000);
  return (unwrap(result, 'the cancellations') ?? []) as StatsCancel[];
}

/**
 * A table from a migration that may not have been run on the live project
 * yet. Stats keeps working without it and says which file to run, instead of
 * the whole screen failing.
 */
function missingTable(error: { message: string; code?: string } | null): boolean {
  return !!error && (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|schema cache/i.test(error.message));
}

/** Expenses with a day in [from, to], newest first. Null when 0008 has not been run. */
export async function getExpenses(from: string, to: string): Promise<Expense[] | null> {
  const supabase = await supabaseServer();
  const result = await supabase
    .from('expenses')
    .select('id, day, category, amount, note, created_at')
    .gte('day', from)
    .lte('day', to)
    .order('day', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(2000);
  if (missingTable(result.error)) return null;
  return (unwrap(result, 'the expenses') ?? []) as Expense[];
}

/** The month's target in rupees, 0 when none is set, null when 0008 has not been run. */
export async function getMonthlyTarget(month: string): Promise<number | null> {
  const supabase = await supabaseServer();
  const result = await supabase.from('monthly_targets').select('revenue').eq('month', month).maybeSingle();
  if (missingTable(result.error)) return null;
  return (unwrap(result, 'the monthly target') as { revenue: number } | null)?.revenue ?? 0;
}
