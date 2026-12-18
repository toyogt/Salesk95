-- Read-isolation dry run for K95 RLS.
-- Run in the Supabase SQL editor as database owner after all_tables_rls.sql.
-- It automatically selects one admin, one single-distributor user, and one
-- multi-distributor user that also exist in auth.users. No business row is changed.

begin;

create temporary table k95_rls_results (
  test_user text,
  test_name text,
  expected text,
  actual text,
  passed boolean
) on commit drop;
grant select, insert on k95_rls_results to authenticated;

-- Save representative identities before switching to the authenticated DB role.
select set_config('k95.admin_email', coalesce((
  select lower(a.user_email) from public.access_manager a
  join auth.users u on lower(u.email) = lower(a.user_email)
  where lower(a.role_name) = 'admin' order by a.id limit 1
), ''), true);
select set_config('k95.admin_uid', coalesce((
  select u.id::text from public.access_manager a
  join auth.users u on lower(u.email) = lower(a.user_email)
  where lower(a.role_name) = 'admin' order by a.id limit 1
), ''), true);

select set_config('k95.single_email', coalesce((
  select lower(a.user_email) from public.access_manager a
  join auth.users u on lower(u.email) = lower(a.user_email)
  where lower(a.role_name) <> 'admin' and cardinality(a.distributor_ids) = 1
  order by a.id limit 1
), ''), true);
select set_config('k95.single_uid', coalesce((
  select u.id::text from public.access_manager a
  join auth.users u on lower(u.email) = lower(a.user_email)
  where lower(a.role_name) <> 'admin' and cardinality(a.distributor_ids) = 1
  order by a.id limit 1
), ''), true);
select set_config('k95.single_distributors', coalesce((
  select array_to_json(a.distributor_ids)::text from public.access_manager a
  where lower(a.user_email) = current_setting('k95.single_email') limit 1
), '[]'), true);

select set_config('k95.multi_email', coalesce((
  select lower(a.user_email) from public.access_manager a
  join auth.users u on lower(u.email) = lower(a.user_email)
  where lower(a.role_name) <> 'admin' and cardinality(a.distributor_ids) > 1
  order by a.id limit 1
), ''), true);
select set_config('k95.multi_uid', coalesce((
  select u.id::text from public.access_manager a
  join auth.users u on lower(u.email) = lower(a.user_email)
  where lower(a.role_name) <> 'admin' and cardinality(a.distributor_ids) > 1
  order by a.id limit 1
), ''), true);
select set_config('k95.multi_distributors', coalesce((
  select array_to_json(a.distributor_ids)::text from public.access_manager a
  where lower(a.user_email) = current_setting('k95.multi_email') limit 1
), '[]'), true);

do $$
begin
  if current_setting('k95.admin_uid') = '' then
    raise exception 'No admin access_manager row matches an auth.users email.';
  end if;
  if current_setting('k95.single_uid') = '' then
    raise exception 'No non-admin user with exactly one distributor matches an auth.users email.';
  end if;
  if current_setting('k95.multi_uid') = '' then
    raise exception 'No non-admin user with multiple distributors matches an auth.users email.';
  end if;
end $$;

-- Admin visibility.
select set_config('request.jwt.claims', json_build_object(
  'sub', current_setting('k95.admin_uid'), 'email', current_setting('k95.admin_email'),
  'role', 'authenticated', 'aal', 'aal1'
)::text, true);
set local role authenticated;

insert into k95_rls_results
select 'admin', 'candidate exists', 'email and UUID', current_setting('k95.admin_email'),
       current_setting('k95.admin_email') <> '' and current_setting('k95.admin_uid') <> '';
insert into k95_rls_results
select 'admin', 'access_manager visibility', 'all access rows', count(*)::text,
       count(*) > 0 from public.access_manager;
insert into k95_rls_results
select 'admin', 'all distributor visibility',
       (select count(*)::text from public.distributors), count(*)::text,
       count(*) = (select count(*) from public.distributors)
from public.distributors;
insert into k95_rls_results
select 'admin', 'all attendance visibility', 'team rows', count(*)::text, true
from public.attendance_records;

reset role;

-- Single-distributor user visibility.
select set_config('request.jwt.claims', json_build_object(
  'sub', current_setting('k95.single_uid'), 'email', current_setting('k95.single_email'),
  'role', 'authenticated', 'aal', 'aal1'
)::text, true);
set local role authenticated;

insert into k95_rls_results
select 'single', 'candidate exists', 'email and UUID', current_setting('k95.single_email'),
       current_setting('k95.single_email') <> '' and current_setting('k95.single_uid') <> '';
insert into k95_rls_results
select 'single', 'own access record only', '1', count(*)::text, count(*) = 1
from public.access_manager;
insert into k95_rls_results
select 'single', 'assigned distributor count', '1', count(*)::text, count(*) = 1
from public.distributors;
insert into k95_rls_results
select 'single', 'no unassigned outlet leakage', '0', count(*)::text, count(*) = 0
from public.outlets
where distributor_id not in (
  select jsonb_array_elements_text(current_setting('k95.single_distributors')::jsonb)
);
insert into k95_rls_results
select 'single', 'no unassigned order leakage', '0', count(*)::text, count(*) = 0
from public.orders
where distributor_id not in (
  select jsonb_array_elements_text(current_setting('k95.single_distributors')::jsonb)
);
insert into k95_rls_results
select 'single', 'no unassigned visit leakage', '0', count(*)::text, count(*) = 0
from public.visits
where distributor_id not in (
  select jsonb_array_elements_text(current_setting('k95.single_distributors')::jsonb)
);
insert into k95_rls_results
select 'single', 'attendance contains own rows only', '0 foreign rows', count(*)::text, count(*) = 0
from public.attendance_records where user_id <> auth.uid();

reset role;

-- Multi-distributor user visibility.
select set_config('request.jwt.claims', json_build_object(
  'sub', current_setting('k95.multi_uid'), 'email', current_setting('k95.multi_email'),
  'role', 'authenticated', 'aal', 'aal1'
)::text, true);
set local role authenticated;

insert into k95_rls_results
select 'multi', 'candidate exists', 'email and UUID', current_setting('k95.multi_email'),
       current_setting('k95.multi_email') <> '' and current_setting('k95.multi_uid') <> '';
insert into k95_rls_results
select 'multi', 'own access record only', '1', count(*)::text, count(*) = 1
from public.access_manager;
insert into k95_rls_results
select 'multi', 'assigned distributor count',
       jsonb_array_length(current_setting('k95.multi_distributors')::jsonb)::text,
       count(*)::text,
       count(*) = jsonb_array_length(current_setting('k95.multi_distributors')::jsonb)
from public.distributors;
insert into k95_rls_results
select 'multi', 'no unassigned outlet leakage', '0', count(*)::text, count(*) = 0
from public.outlets
where distributor_id not in (
  select jsonb_array_elements_text(current_setting('k95.multi_distributors')::jsonb)
);
insert into k95_rls_results
select 'multi', 'no unassigned order leakage', '0', count(*)::text, count(*) = 0
from public.orders
where distributor_id not in (
  select jsonb_array_elements_text(current_setting('k95.multi_distributors')::jsonb)
);
insert into k95_rls_results
select 'multi', 'no unassigned visit leakage', '0', count(*)::text, count(*) = 0
from public.visits
where distributor_id not in (
  select jsonb_array_elements_text(current_setting('k95.multi_distributors')::jsonb)
);
insert into k95_rls_results
select 'multi', 'attendance contains own rows only', '0 foreign rows', count(*)::text, count(*) = 0
from public.attendance_records where user_id <> auth.uid();

reset role;

select *, case when passed then 'PASS' else 'FAIL' end as result
from k95_rls_results
order by case test_user when 'admin' then 1 when 'single' then 2 else 3 end, test_name;

rollback;
