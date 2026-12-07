import { businessDay } from '@/lib/admin/billing';
import { currentStaff, getExpenses, getStaffRoster, getStatsSessions, getStatsStations } from '@/lib/admin/queries';
import { categoryLabel, matches, parseFilters, toCsv } from '@/lib/admin/stats';

/**
 * The Stats screen's rows as a spreadsheet, for the accountant.
 *
 * Takes the same query string as the screen, so "export" always means "what I
 * am looking at". Owner only, checked against the Auth server (as a write
 * would be), and never cached. Guest phone numbers are left out on purpose:
 * a file gets forwarded, and nobody doing the books needs them.
 */
export const dynamic = 'force-dynamic';

const TIME = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' });
const clock = (value: string | null) => (value ? TIME.format(new Date(value)) : '');

export async function GET(request: Request) {
  const staff = await currentStaff();
  if (!staff) return new Response('Sign in again.', { status: 401 });
  if (staff.role !== 'owner') return new Response('Only the owner can export.', { status: 403 });

  const url = new URL(request.url);
  const params = Object.fromEntries(url.searchParams.entries());
  const today = businessDay();
  const stations = await getStatsStations();
  const filters = parseFilters(params, today, stations);
  const name = `lvlup-${params.what === 'expenses' ? 'expenses' : 'sessions'}-${filters.from}-to-${filters.to}.csv`;

  let body: string;
  if (params.what === 'expenses') {
    const expenses = (await getExpenses(filters.from, filters.to)) ?? [];
    body = toCsv(
      ['Date', 'Category', 'Amount (INR)', 'Note'],
      [...expenses].reverse().map((e) => [e.day, categoryLabel(e.category), e.amount, e.note ?? '']),
    );
  } else {
    const [rows, roster] = await Promise.all([getStatsSessions(filters.from, filters.to), getStaffRoster()]);
    const names = new Map(roster.map((s) => [s.id, s.display_name]));
    const kinds = new Map(stations.map((s) => [s.kind_id, s.kind_label]));
    body = toCsv(
      ['Date', 'Start', 'End', 'Bay', 'Type', 'Guest', 'Players', 'Minutes', 'Quoted (INR)', 'Settled (INR)', 'Payment', 'Started by', 'Billed by'],
      rows
        .filter((r) => matches(r, filters))
        .map((r) => [
          r.day,
          clock(r.started_at),
          clock(r.ended_at),
          r.station_name,
          kinds.get(r.kind_id) ?? r.kind_id,
          r.guest_name,
          r.players,
          r.billed_minutes ?? '',
          r.quoted_amount ?? '',
          r.amount ?? '',
          r.payment_method ?? '',
          (r.opened_by && names.get(r.opened_by)) || '',
          (r.closed_by && names.get(r.closed_by)) || '',
        ]),
    );
  }

  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'no-store',
    },
  });
}
