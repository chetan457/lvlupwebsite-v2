-- Money out, and what the month is aiming for.
--
-- The Stats screen knows every rupee that came in through a bay. It knows
-- nothing about rent, the electricity bill, salaries or the snack restock, so
-- it can show takings but not profit. Two small tables close that gap:
--
-- 1. EXPENSES. One row per payment out: the day it was paid, a category, the
--    amount in whole rupees and an optional note. Owner only — what the shop
--    pays its people is not something every staff phone should be able to
--    read with the public key. Every add, change and delete lands in the audit
--    log, so a figure that moved can always be traced.
--
-- 2. MONTHLY TARGETS. One row per month (keyed by its first day): the takings
--    the owner is aiming for. Stats shows progress, pace and what each
--    remaining day needs.
--
-- Re-runnable, like every migration here.

-- ------------------------------------------------------------ expenses ----
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  category text not null check (category in (
    'rent', 'electricity', 'internet', 'salaries', 'snacks', 'games',
    'maintenance', 'marketing', 'other'
  )),
  amount integer not null check (amount > 0 and amount <= 10000000),
  note text check (note is null or char_length(note) <= 200),
  created_by uuid references public.staff (id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.expenses is 'Money paid out, by day and category, in whole rupees. Owner only.';

create index if not exists expenses_day_idx on public.expenses (day);

alter table public.expenses enable row level security;

drop policy if exists expenses_owner on public.expenses;
create policy expenses_owner on public.expenses for all
  using (public.current_staff_role() = 'owner')
  with check (public.current_staff_role() = 'owner');

-- every change is written down; SECURITY DEFINER because write_audit is not
-- callable by a signed-in client directly
create or replace function public.audit_expense()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    perform public.write_audit('expense.delete', 'expense', old.id,
      jsonb_build_object('day', old.day, 'category', old.category, 'amount', old.amount, 'note', old.note));
    return old;
  end if;
  perform public.write_audit(case when tg_op = 'INSERT' then 'expense.add' else 'expense.edit' end,
    'expense', new.id,
    jsonb_build_object('day', new.day, 'category', new.category, 'amount', new.amount, 'note', new.note)
      || case when tg_op = 'UPDATE'
           then jsonb_build_object('before', jsonb_build_object('day', old.day, 'category', old.category, 'amount', old.amount))
           else '{}'::jsonb end);
  return new;
end;
$$;

drop trigger if exists expenses_audit on public.expenses;
create trigger expenses_audit
  after insert or update or delete on public.expenses
  for each row execute function public.audit_expense();

-- ---------------------------------------------------------- targets -------
create table if not exists public.monthly_targets (
  month date primary key check (extract(day from month) = 1),
  revenue integer not null check (revenue > 0 and revenue <= 100000000),
  set_by uuid references public.staff (id) on delete set null,
  updated_at timestamptz not null default now()
);

comment on table public.monthly_targets is 'Takings the owner is aiming for, per calendar month (keyed by the 1st).';

alter table public.monthly_targets enable row level security;

drop policy if exists targets_owner on public.monthly_targets;
create policy targets_owner on public.monthly_targets for all
  using (public.current_staff_role() = 'owner')
  with check (public.current_staff_role() = 'owner');

revoke all on public.expenses, public.monthly_targets from anon;
