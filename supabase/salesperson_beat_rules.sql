-- Per-salesperson beat rotation rules.
-- Admins manage rows via Table Manager; field users read their own rules.

begin;

create table if not exists public.salesperson_beat_rules (
  id bigserial primary key,
  user_email text not null,
  week_parity smallint not null check (week_parity >= 1),
  visit_days text[] not null default '{}'::text[],
  distributor_ids text[] not null default '{}'::text[],
  label text null,
  cycle_weeks smallint not null default 2 check (cycle_weeks >= 1),
  anchor_monday date not null default '2026-11-02'::date,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamp with time zone null default now(),
  updated_at timestamp with time zone null default now(),
  constraint salesperson_beat_rules_week_parity_cycle_check check (week_parity <= cycle_weeks)
);

create index if not exists idx_salesperson_beat_rules_email
  on public.salesperson_beat_rules using btree (lower(user_email));

create index if not exists idx_salesperson_beat_rules_active
  on public.salesperson_beat_rules using btree (is_active);

alter table public.salesperson_beat_rules enable row level security;

drop policy if exists salesperson_beat_rules_select on public.salesperson_beat_rules;
drop policy if exists salesperson_beat_rules_insert on public.salesperson_beat_rules;
drop policy if exists salesperson_beat_rules_update on public.salesperson_beat_rules;
drop policy if exists salesperson_beat_rules_delete on public.salesperson_beat_rules;

create policy salesperson_beat_rules_select on public.salesperson_beat_rules
  for select to authenticated
  using (
    private.k95_is_elevated()
    or lower(user_email) = private.k95_email()
  );

create policy salesperson_beat_rules_insert on public.salesperson_beat_rules
  for insert to authenticated
  with check (private.k95_is_admin());

create policy salesperson_beat_rules_update on public.salesperson_beat_rules
  for update to authenticated
  using (private.k95_is_admin())
  with check (private.k95_is_admin());

create policy salesperson_beat_rules_delete on public.salesperson_beat_rules
  for delete to authenticated
  using (private.k95_is_admin());

grant select, insert, update, delete on public.salesperson_beat_rules to authenticated;
grant usage, select on sequence public.salesperson_beat_rules_id_seq to authenticated;

-- Seed Praveen 2-week rotation (idempotent on email + label + week_parity).
insert into public.salesperson_beat_rules (
  user_email, week_parity, visit_days, distributor_ids, label, cycle_weeks, anchor_monday, sort_order
)
select *
from (
  values
    (
      'praveen@k95foods.com'::text,
      1::smallint,
      array['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']::text[],
      array['MANJU-GURAGON']::text[],
      'Manju all outlets'::text,
      2::smallint,
      '2026-11-02'::date,
      10
    ),
    (
      'praveen@k95foods.com',
      2,
      array['Monday','Tuesday','Wednesday','Thursday']::text[],
      array['TALWAR-DELHI']::text[],
      'Talwar outlets',
      2,
      '2026-11-02'::date,
      20
    ),
    (
      'praveen@k95foods.com',
      2,
      array['Friday','Saturday']::text[],
      array['PATREEK-FARIDABAD']::text[],
      'Patreek outlets',
      2,
      '2026-11-02'::date,
      30
    )
) as seed(user_email, week_parity, visit_days, distributor_ids, label, cycle_weeks, anchor_monday, sort_order)
where not exists (
  select 1
  from public.salesperson_beat_rules existing
  where lower(existing.user_email) = lower(seed.user_email)
    and existing.week_parity = seed.week_parity
    and existing.label = seed.label
);

commit;
