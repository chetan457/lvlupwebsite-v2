'use server';

import { revalidatePath } from 'next/cache';

import { supabaseServer } from '@/lib/supabase/server';

import { currentStaff, pageUserId } from './queries';
import { isExpenseCategory } from './stats';
import type { PaymentMethod } from './types';

/**
 * Every change the console makes.
 *
 * Amounts, idempotency and "is this day already closed" live in the Postgres
 * functions these call, not here: the client sends an intent, the database
 * decides what it costs. Each action returns `{ error }` rather than throwing,
 * so a failed stop shows a message on the card instead of a crash page.
 */

type Result = { error: string | null };

const GENERIC = 'Something went wrong. Try again.';

/** Readable versions of the errors the SQL functions raise. */
function explain(message: string): string {
  if (/already in play/i.test(message)) return 'That station is already in play — refresh the floor.';
  if (/day is closed/i.test(message)) return 'That day is closed. Reopen it before changing anything.';
  if (/not allowed/i.test(message)) return 'Your account cannot do that.';
  if (/only the owner can reopen/i.test(message)) return 'Only the owner can reopen a day.';
  if (/stop every running session/i.test(message)) return 'Stop every running session before closing the day.';
  if (/only a manager or owner can close/i.test(message)) return 'Only a manager or owner can close the day.';
  if (/has not happened yet/i.test(message)) return 'That day has not happened yet.';
  if (/nothing was played/i.test(message)) return 'Nothing was played on that day, so there is nothing to close.';
  if (/station not available/i.test(message)) return 'That station is retired.';
  if (/already billed/i.test(message)) return 'That session is already stopped. Fix it on the day sheet.';
  if (/delete a session this old/i.test(message))
    return 'This session has been running over ten minutes — a manager or owner has to delete it.';
  if (/session not found/i.test(message)) return 'That session is gone. Refresh the floor.';
  if (/phone number does not look right/i.test(message)) return 'Check the phone number, or leave it blank.';
  if (/amount looks wrong/i.test(message)) return 'That amount looks wrong. Check it and try again.';
  if (/bill cannot be negative/i.test(message)) return 'A bill cannot be negative.';
  return GENERIC;
}

async function guard() {
  const staff = await currentStaff();
  if (!staff) return { staff: null, error: 'Sign in again.' };
  return { staff, error: null };
}

/**
 * The gate for the session actions, which are every tap at the counter: a
 * verified signed-in user, checked locally from the access token.
 *
 * `guard()` would cost two more sequential round trips (Auth, then `staff`)
 * before the write, and neither adds a check that is not already made: the
 * middleware has run `getUser()` on this very POST, and each of these calls a
 * SECURITY DEFINER function that raises 'not allowed' unless `auth.uid()` has
 * an active staff row. Actions that check a role in code still use `guard()`.
 */
async function signedIn(): Promise<string | null> {
  return (await pageUserId()) ? null : 'Sign in again.';
}

export async function startSession(
  stationId: string,
  guestName: string,
  players: number,
  phone = '',
): Promise<Result> {
  const denied = await signedIn();
  if (denied) return { error: denied };

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('start_session', {
    p_station: stationId,
    // capped: a guest name is written on a card by a busy person, not pasted
    p_guest: guestName.trim().slice(0, 80) || null,
    p_players: Number.isFinite(players) ? Math.max(1, Math.min(50, Math.trunc(players))) : 1,
    // never required: the database normalises it and rejects only obvious nonsense
    p_phone: phone.trim().slice(0, 24) || null,
  });

  revalidatePath('/admin');
  revalidatePath('/admin/day');
  return { error: error ? explain(error.message) : null };
}

/**
 * `settledAmount` is what the guest actually paid, when that differs from what
 * the timer worked out — a regular, a goodwill rounding, a frozen screen. Leave
 * it undefined to charge the quoted figure. Both are stored.
 */
export async function stopSession(
  sessionId: string,
  payment: PaymentMethod,
  settledAmount?: number,
): Promise<Result> {
  const denied = await signedIn();
  if (denied) return { error: denied };

  let amount: number | null = null;
  if (settledAmount !== undefined) {
    if (!Number.isFinite(settledAmount) || settledAmount < 0) return { error: 'Enter the amount taken, or leave it as it is.' };
    amount = Math.round(settledAmount);
  }

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('stop_session', {
    p_session: sessionId,
    p_payment: payment,
    p_amount: amount,
  });

  revalidatePath('/admin');
  revalidatePath('/admin/day');
  return { error: error ? explain(error.message) : null };
}

/**
 * Someone joined, or left, mid-session.
 *
 * The stretch at the old head count is closed and priced where it stands; the
 * new one starts at the new rate. Nothing already played is re-rated, so a
 * group that goes 1 → 2 → 4 pays each stretch at its own price.
 */
export async function setSessionPlayers(sessionId: string, players: number): Promise<Result> {
  const denied = await signedIn();
  if (denied) return { error: denied };

  const heads = Math.trunc(players);
  if (!Number.isFinite(heads) || heads < 1 || heads > 50) return { error: 'Players must be between 1 and 50.' };

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('set_session_players', { p_session: sessionId, p_players: heads });

  revalidatePath('/admin');
  revalidatePath('/admin/day');
  return { error: error ? explain(error.message) : null };
}

/**
 * Stop the clock without ending the session: a power cut, dead controllers, a
 * group that has gone for food and left their things on the seat. The bay stays
 * theirs and the bill stops moving. Resuming opens a fresh stretch at whatever
 * the head count costs then.
 *
 * Pausing closes a stretch, and every stretch rounds its last minute up, so
 * pausing twice inside a minute is not free.
 */
export async function pauseSession(sessionId: string): Promise<Result> {
  const denied = await signedIn();
  if (denied) return { error: denied };

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('pause_session', { p_session: sessionId });

  revalidatePath('/admin');
  revalidatePath('/admin/day');
  return { error: error ? explain(error.message) : null };
}

export async function resumeSession(sessionId: string): Promise<Result> {
  const denied = await signedIn();
  if (denied) return { error: denied };

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('resume_session', { p_session: sessionId });

  revalidatePath('/admin');
  revalidatePath('/admin/day');
  return { error: error ? explain(error.message) : null };
}

/**
 * Started by mistake — wrong bay, wrong card, a double tap.
 *
 * The row is deleted rather than billed at ₹0, so the day sheet is not left
 * with a session nobody played; the audit log keeps the station, the guest, how
 * long the clock had been running and the reason. The SQL refuses a session
 * that has already been billed, a closed day, and anything over ten minutes old
 * unless a manager or owner is asking.
 */
export async function cancelSession(sessionId: string, reason = ''): Promise<Result> {
  const denied = await signedIn();
  if (denied) return { error: denied };

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('cancel_session', {
    p_session: sessionId,
    p_reason: reason.trim().slice(0, 140) || null,
  });

  revalidatePath('/admin');
  revalidatePath('/admin/day');
  return { error: error ? explain(error.message) : null };
}

export async function addStation(input: {
  name: string;
  kindId: string;
  seats: number;
  ratePerHour: number;
}): Promise<Result> {
  const { staff, error: denied } = await guard();
  if (denied || !staff) return { error: denied ?? GENERIC };
  if (staff.role === 'staff') return { error: 'Only a manager or owner can add a station.' };

  const name = input.name.trim().slice(0, 60);
  if (!name) return { error: 'Give the station a name.' };
  // a station at ₹0 bills nothing, for ever, silently — almost always a cleared field
  const rate = Math.trunc(input.ratePerHour);
  if (!Number.isFinite(rate) || rate < 1) return { error: 'Set a rate per hour above zero.' };

  const supabase = await supabaseServer();
  // the floor is ordered by `sort`, so a new station needs its own place in the
  // line: identical values leave Postgres free to reshuffle the grid between
  // refreshes, and a card can move under a thumb that is already on its way down
  const { data: last } = await supabase
    .from('stations')
    .select('sort')
    .order('sort', { ascending: false })
    .limit(1)
    .maybeSingle();

  const { error } = await supabase.from('stations').insert({
    name,
    kind_id: input.kindId,
    seats: Math.max(1, Math.min(50, Math.trunc(input.seats) || 1)),
    rate_per_hour: rate,
    sort: (last?.sort ?? 0) + 1,
  });

  revalidatePath('/admin');
  revalidatePath('/admin/stations');
  if (error) return { error: /duplicate key/i.test(error.message) ? 'A station already has that name.' : GENERIC };
  return { error: null };
}

/** Retiring hides a station from the floor; its past sessions stay in the day sheets. */
export async function setStationActive(stationId: string, active: boolean): Promise<Result> {
  const { staff, error: denied } = await guard();
  if (denied || !staff) return { error: denied ?? GENERIC };
  if (staff.role === 'staff') return { error: 'Only a manager or owner can retire a station.' };

  const supabase = await supabaseServer();

  // Retiring a station that is in play would hide a running, billing session:
  // the card leaves the floor, the timer keeps going, and the day cannot be
  // closed because of a session nobody can see to stop.
  if (!active) {
    const { data: live } = await supabase
      .from('play_sessions')
      .select('id')
      .eq('station_id', stationId)
      .is('ended_at', null)
      .maybeSingle();
    if (live) return { error: 'That station is in play. Stop the session on the floor first.' };
  }

  const { error } = await supabase.from('stations').update({ active }).eq('id', stationId);

  revalidatePath('/admin');
  revalidatePath('/admin/stations');
  return { error: error ? GENERIC : null };
}

export async function setStationRate(stationId: string, ratePerHour: number): Promise<Result> {
  const { staff, error: denied } = await guard();
  if (denied || !staff) return { error: denied ?? GENERIC };
  if (staff.role === 'staff') return { error: 'Only a manager or owner can change a rate.' };

  const rate = Math.trunc(ratePerHour);
  if (!Number.isFinite(rate) || rate < 1) return { error: 'Set a rate per hour above zero.' };

  const supabase = await supabaseServer();
  const { error } = await supabase.from('stations').update({ rate_per_hour: rate }).eq('id', stationId);

  // the floor prints the rate on every idle card, so it has to hear about this too
  revalidatePath('/admin');
  revalidatePath('/admin/stations');
  return { error: error ? GENERIC : null };
}

/** The way back from a close pressed by mistake. The SQL refuses anyone but the owner. */
export async function reopenDay(day: string): Promise<Result> {
  const { error: denied } = await guard();
  if (denied) return { error: denied };
  if (!validDay(day)) return { error: 'That is not a real date.' };

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('reopen_day', { p_day: day });

  revalidatePath('/admin/day');
  return { error: error ? explain(error.message) : null };
}

/** A real calendar date, not merely four-two-two digits: 2026-02-31 reaches Postgres as a cast error. */
function validDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const parsed = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

/** The day must be named by the caller: after midnight, "today" is no longer the shift being closed. */
/**
 * Set what an hour costs at a given head count. Tiers are rows rather than
 * arithmetic because a lounge charges the second head differently from the
 * fourth; the highest tier at or below a group's size is the one that bills.
 */
export async function setRateTier(stationId: string, players: number, ratePerHour: number): Promise<Result> {
  const { staff, error: denied } = await guard();
  if (denied || !staff) return { error: denied ?? GENERIC };
  if (staff.role === 'staff') return { error: 'Only a manager or owner can change a rate.' };

  const heads = Math.trunc(players);
  const rate = Math.trunc(ratePerHour);
  if (!Number.isFinite(heads) || heads < 1 || heads > 50) return { error: 'Players must be between 1 and 50.' };
  if (!Number.isFinite(rate) || rate < 1) return { error: 'Set a rate per hour above zero.' };

  const supabase = await supabaseServer();
  const { error } = await supabase
    .from('station_rates')
    .upsert({ station_id: stationId, players: heads, rate_per_hour: rate }, { onConflict: 'station_id,players' });

  revalidatePath('/admin');
  revalidatePath('/admin/stations');
  return { error: error ? GENERIC : null };
}

export async function removeRateTier(stationId: string, players: number): Promise<Result> {
  const { staff, error: denied } = await guard();
  if (denied || !staff) return { error: denied ?? GENERIC };
  if (staff.role === 'staff') return { error: 'Only a manager or owner can change a rate.' };

  const supabase = await supabaseServer();
  const { error } = await supabase
    .from('station_rates')
    .delete()
    .eq('station_id', stationId)
    .eq('players', Math.trunc(players));

  revalidatePath('/admin');
  revalidatePath('/admin/stations');
  return { error: error ? GENERIC : null };
}

export async function closeDay(day: string): Promise<Result> {
  const { error: denied } = await guard();
  if (denied) return { error: denied };
  if (!validDay(day)) return { error: 'That is not a real date.' };

  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('close_day', { p_day: day });

  revalidatePath('/admin/day');
  return { error: error ? explain(error.message) : null };
}

/* ---------- owner-only: expenses and the monthly target ---------- */

const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;

async function ownerOnly() {
  const { staff, error } = await guard();
  if (error || !staff) return error ?? GENERIC;
  if (staff.role !== 'owner') return 'Only the owner can do that.';
  return null;
}

function explainMoney(message: string): string {
  if (/does not exist|schema cache/i.test(message)) return 'Run supabase/migrations/0008_expenses_and_targets.sql in Supabase first.';
  return GENERIC;
}

export async function addExpense(input: { day: string; category: string; amount: number; note: string }): Promise<Result> {
  const denied = await ownerOnly();
  if (denied) return { error: denied };
  if (!DAY_ONLY.test(input.day)) return { error: 'Pick the day it was paid.' };
  if (!isExpenseCategory(input.category)) return { error: 'Pick a category.' };
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount < 1) return { error: 'Enter an amount above zero.' };
  if (amount > 10_000_000) return { error: 'That amount looks wrong. Check it and try again.' };

  const staff = await currentStaff();
  const supabase = await supabaseServer();
  const { error } = await supabase.from('expenses').insert({
    day: input.day,
    category: input.category,
    amount,
    note: input.note.trim().slice(0, 200) || null,
    created_by: staff?.id ?? null,
  });
  revalidatePath('/admin/stats');
  return { error: error ? explainMoney(error.message) : null };
}

export async function deleteExpense(id: string): Promise<Result> {
  const denied = await ownerOnly();
  if (denied) return { error: denied };
  const supabase = await supabaseServer();
  const { error } = await supabase.from('expenses').delete().eq('id', id);
  revalidatePath('/admin/stats');
  return { error: error ? explainMoney(error.message) : null };
}

/** Zero or blank clears the month's target. */
export async function setMonthlyTarget(month: string, revenue: number): Promise<Result> {
  const denied = await ownerOnly();
  if (denied) return { error: denied };
  if (!DAY_ONLY.test(month) || !month.endsWith('-01')) return { error: GENERIC };
  const amount = Math.round(Number(revenue) || 0);
  if (amount < 0 || amount > 100_000_000) return { error: 'That target looks wrong.' };

  const staff = await currentStaff();
  const supabase = await supabaseServer();
  const { error } = amount
    ? await supabase
        .from('monthly_targets')
        .upsert({ month, revenue: amount, set_by: staff?.id ?? null, updated_at: new Date().toISOString() })
    : await supabase.from('monthly_targets').delete().eq('month', month);
  revalidatePath('/admin/stats');
  return { error: error ? explainMoney(error.message) : null };
}
