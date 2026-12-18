-- K95 application Row Level Security migration.
-- Review in staging first. Run as the Supabase database owner.
-- This intentionally replaces existing policies on the listed application tables.

begin;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.k95_email()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

create or replace function private.k95_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.access_manager a
    where lower(a.user_email) = private.k95_email()
      and lower(a.role_name) = 'admin'
  );
$$;

create or replace function private.k95_is_elevated()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.access_manager a
    where lower(a.user_email) = private.k95_email()
      and lower(a.role_name) in ('admin', 'nsm')
  );
$$;

create or replace function private.k95_has_distributor(p_distributor_id text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select private.k95_is_elevated() or exists (
    select 1 from public.access_manager a
    where lower(a.user_email) = private.k95_email()
      and p_distributor_id = any(coalesce(a.distributor_ids, '{}'::text[]))
  );
$$;

create or replace function private.k95_can_manage_stock(p_distributor_id text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select private.k95_is_admin() or exists (
    select 1 from public.access_manager a
    where lower(a.user_email) = private.k95_email()
      and p_distributor_id = any(coalesce(a.distributor_ids, '{}'::text[]))
      and lower(coalesce(a.tile_permissions #>> '{stock_management,access}', 'none'))
          in ('edit', 'write', 'manage', 'full')
  );
$$;

revoke all on function private.k95_email() from public, anon;
revoke all on function private.k95_is_admin() from public, anon;
revoke all on function private.k95_is_elevated() from public, anon;
revoke all on function private.k95_has_distributor(text) from public, anon;
revoke all on function private.k95_can_manage_stock(text) from public, anon;
grant execute on function private.k95_email() to authenticated;
grant execute on function private.k95_is_admin() to authenticated;
grant execute on function private.k95_is_elevated() to authenticated;
grant execute on function private.k95_has_distributor(text) to authenticated;
grant execute on function private.k95_can_manage_stock(text) to authenticated;

-- Remove old policies so a previous permissive policy cannot bypass this model.
do $$
declare r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = any(array[
        'access_manager','activity_log','calendar','holidays','distributor_inventory',
        'distributor_stock_requests','distributors','inventory_transactions','order_items',
        'orders','products','sales_targets','visits','outlets','non_buyers','users',
        'visit_products','attendance_records'
      ])
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

alter table if exists public.access_manager enable row level security;
alter table if exists public.activity_log enable row level security;
alter table if exists public.calendar enable row level security;
alter table if exists public.holidays enable row level security;
alter table if exists public.distributor_inventory enable row level security;
alter table if exists public.distributor_stock_requests enable row level security;
alter table if exists public.distributors enable row level security;
alter table if exists public.inventory_transactions enable row level security;
alter table if exists public.order_items enable row level security;
alter table if exists public.orders enable row level security;
alter table if exists public.products enable row level security;
alter table if exists public.sales_targets enable row level security;
alter table if exists public.visits enable row level security;
alter table if exists public.outlets enable row level security;
alter table if exists public.non_buyers enable row level security;
alter table if exists public.users enable row level security;
alter table if exists public.visit_products enable row level security;
alter table if exists public.attendance_records enable row level security;

-- Access manager: users see their own access record; admins manage all records.
create policy access_manager_select on public.access_manager for select to authenticated
using (lower(user_email) = private.k95_email() or private.k95_is_admin());
create policy access_manager_insert on public.access_manager for insert to authenticated
with check (private.k95_is_admin());
create policy access_manager_update on public.access_manager for update to authenticated
using (private.k95_is_admin()) with check (private.k95_is_admin());
create policy access_manager_delete on public.access_manager for delete to authenticated
using (private.k95_is_admin());

-- Shared reference data.
create policy products_select on public.products for select to authenticated using (true);
create policy products_admin_insert on public.products for insert to authenticated with check (private.k95_is_admin());
create policy products_admin_update on public.products for update to authenticated using (private.k95_is_admin()) with check (private.k95_is_admin());
create policy products_admin_delete on public.products for delete to authenticated using (private.k95_is_admin());
create policy calendar_select on public.calendar for select to authenticated using (true);
create policy calendar_admin_all on public.calendar for all to authenticated using (private.k95_is_admin()) with check (private.k95_is_admin());

-- Distributors and distributor-scoped master/transaction data.
create policy distributors_select on public.distributors for select to authenticated
using (private.k95_has_distributor(distributor_id));
create policy distributors_admin_insert on public.distributors for insert to authenticated with check (private.k95_is_admin());
create policy distributors_admin_update on public.distributors for update to authenticated using (private.k95_is_admin()) with check (private.k95_is_admin());
create policy distributors_admin_delete on public.distributors for delete to authenticated using (private.k95_is_admin());

create policy outlets_select on public.outlets for select to authenticated
using (private.k95_has_distributor(distributor_id));
create policy outlets_insert on public.outlets for insert to authenticated
with check (private.k95_has_distributor(distributor_id));
create policy outlets_update on public.outlets for update to authenticated
using (private.k95_has_distributor(distributor_id)) with check (private.k95_has_distributor(distributor_id));
create policy outlets_admin_delete on public.outlets for delete to authenticated using (private.k95_is_admin());

create policy inventory_select on public.distributor_inventory for select to authenticated
using (private.k95_has_distributor(distributor_id));
create policy inventory_insert on public.distributor_inventory for insert to authenticated
with check (private.k95_can_manage_stock(distributor_id));
create policy inventory_update on public.distributor_inventory for update to authenticated
using (private.k95_can_manage_stock(distributor_id)) with check (private.k95_can_manage_stock(distributor_id));
create policy inventory_delete on public.distributor_inventory for delete to authenticated
using (private.k95_is_admin());

create policy inventory_transactions_select on public.inventory_transactions for select to authenticated
using (private.k95_has_distributor(distributor_id));
create policy inventory_transactions_insert on public.inventory_transactions for insert to authenticated
with check (
  private.k95_can_manage_stock(distributor_id)
  and lower(created_by_email) = private.k95_email()
);
create policy inventory_transactions_admin_update on public.inventory_transactions for update to authenticated
using (private.k95_is_admin()) with check (private.k95_is_admin());
create policy inventory_transactions_admin_delete on public.inventory_transactions for delete to authenticated
using (private.k95_is_admin());

create policy stock_requests_select on public.distributor_stock_requests for select to authenticated
using (private.k95_has_distributor(distributor_id));
create policy stock_requests_insert on public.distributor_stock_requests for insert to authenticated
with check (
  private.k95_has_distributor(distributor_id)
  and lower(requested_by_email) = private.k95_email()
);
create policy stock_requests_update on public.distributor_stock_requests for update to authenticated
using (private.k95_can_manage_stock(distributor_id)) with check (private.k95_can_manage_stock(distributor_id));
create policy stock_requests_admin_delete on public.distributor_stock_requests for delete to authenticated
using (private.k95_is_admin());

create policy sales_targets_select on public.sales_targets for select to authenticated
using (private.k95_has_distributor(distributor_id));
create policy sales_targets_admin_insert on public.sales_targets for insert to authenticated with check (private.k95_is_admin());
create policy sales_targets_admin_update on public.sales_targets for update to authenticated using (private.k95_is_admin()) with check (private.k95_is_admin());
create policy sales_targets_admin_delete on public.sales_targets for delete to authenticated using (private.k95_is_admin());

-- Orders and order lines.
create policy orders_select on public.orders for select to authenticated
using (private.k95_has_distributor(distributor_id));
create policy orders_insert on public.orders for insert to authenticated
with check (
  private.k95_has_distributor(distributor_id)
  and lower(created_by_email) = private.k95_email()
);
create policy orders_update on public.orders for update to authenticated
using (
  private.k95_is_admin()
  or lower(created_by_email) = private.k95_email()
  or private.k95_can_manage_stock(distributor_id)
)
with check (
  private.k95_is_admin()
  or lower(created_by_email) = private.k95_email()
  or private.k95_can_manage_stock(distributor_id)
);
create policy orders_admin_delete on public.orders for delete to authenticated using (private.k95_is_admin());

create policy order_items_select on public.order_items for select to authenticated
using (exists (
  select 1 from public.orders o
  where o.id = order_items.order_id
    and private.k95_has_distributor(o.distributor_id)
));
create policy order_items_insert on public.order_items for insert to authenticated
with check (exists (
  select 1 from public.orders o
  where o.id = order_items.order_id
    and (private.k95_is_admin() or lower(o.created_by_email) = private.k95_email() or private.k95_can_manage_stock(o.distributor_id))
));
create policy order_items_update on public.order_items for update to authenticated
using (exists (
  select 1 from public.orders o where o.id = order_items.order_id
    and (private.k95_is_admin() or lower(o.created_by_email) = private.k95_email() or private.k95_can_manage_stock(o.distributor_id))
))
with check (exists (
  select 1 from public.orders o where o.id = order_items.order_id
    and (private.k95_is_admin() or lower(o.created_by_email) = private.k95_email() or private.k95_can_manage_stock(o.distributor_id))
));
create policy order_items_delete on public.order_items for delete to authenticated
using (exists (
  select 1 from public.orders o where o.id = order_items.order_id
    and (private.k95_is_admin() or lower(o.created_by_email) = private.k95_email() or private.k95_can_manage_stock(o.distributor_id))
));

-- Visits and visit products.
create policy visits_select on public.visits for select to authenticated
using (private.k95_has_distributor(distributor_id));
create policy visits_insert on public.visits for insert to authenticated
with check (private.k95_has_distributor(distributor_id) and lower(created_by_email) = private.k95_email());
create policy visits_update on public.visits for update to authenticated
using (private.k95_is_admin() or lower(created_by_email) = private.k95_email())
with check (private.k95_is_admin() or lower(created_by_email) = private.k95_email());
create policy visits_admin_delete on public.visits for delete to authenticated using (private.k95_is_admin());

create policy visit_products_select on public.visit_products for select to authenticated
using (exists (
  select 1 from public.visits v where v.id = visit_products.visit_id
    and private.k95_has_distributor(v.distributor_id)
));
create policy visit_products_insert on public.visit_products for insert to authenticated
with check (exists (
  select 1 from public.visits v where v.id = visit_products.visit_id
    and (private.k95_is_admin() or lower(v.created_by_email) = private.k95_email())
));
create policy visit_products_update on public.visit_products for update to authenticated
using (exists (select 1 from public.visits v where v.id = visit_products.visit_id and (private.k95_is_admin() or lower(v.created_by_email) = private.k95_email())))
with check (exists (select 1 from public.visits v where v.id = visit_products.visit_id and (private.k95_is_admin() or lower(v.created_by_email) = private.k95_email())));
create policy visit_products_delete on public.visit_products for delete to authenticated
using (exists (select 1 from public.visits v where v.id = visit_products.visit_id and (private.k95_is_admin() or lower(v.created_by_email) = private.k95_email())));

create policy non_buyers_select on public.non_buyers for select to authenticated
using (private.k95_has_distributor(distributor_id));
create policy non_buyers_insert on public.non_buyers for insert to authenticated
with check (private.k95_is_admin());
create policy non_buyers_update on public.non_buyers for update to authenticated
using (private.k95_has_distributor(distributor_id)) with check (private.k95_has_distributor(distributor_id));
create policy non_buyers_admin_delete on public.non_buyers for delete to authenticated using (private.k95_is_admin());

-- Attendance: users manage only themselves; admins manage team records.
create policy attendance_select on public.attendance_records for select to authenticated
using (user_id = auth.uid() or private.k95_is_admin());
create policy attendance_insert on public.attendance_records for insert to authenticated
with check (
  (user_id = auth.uid() and lower(user_email) = private.k95_email())
  or private.k95_is_admin()
);
create policy attendance_update on public.attendance_records for update to authenticated
using (user_id = auth.uid() or private.k95_is_admin())
with check (user_id = auth.uid() or private.k95_is_admin());
create policy attendance_admin_delete on public.attendance_records for delete to authenticated
using (private.k95_is_admin());

-- Application users and audit events.
create policy users_select on public.users for select to authenticated
using (id = auth.uid() or lower(coalesce(email, email_id, '')) = private.k95_email() or private.k95_is_admin());
create policy users_admin_insert on public.users for insert to authenticated with check (private.k95_is_admin());
create policy users_admin_update on public.users for update to authenticated using (private.k95_is_admin()) with check (private.k95_is_admin());
create policy users_admin_delete on public.users for delete to authenticated using (private.k95_is_admin());

create policy activity_log_select on public.activity_log for select to authenticated
using (user_id = auth.uid() or private.k95_is_admin());
create policy activity_log_insert on public.activity_log for insert to authenticated
with check (user_id = auth.uid());

-- holidays is used by attendance reports but is absent from the repository schema snapshot.
-- Create policies only when the live table exists.
do $$
begin
  if to_regclass('public.holidays') is not null then
    execute 'create policy holidays_select on public.holidays for select to authenticated using (true)';
    execute 'create policy holidays_admin_all on public.holidays for all to authenticated using (private.k95_is_admin()) with check (private.k95_is_admin())';
  end if;
end $$;

-- Ensure browser requests have table privileges; RLS still filters every operation.
grant select, insert, update, delete on table
  public.access_manager, public.activity_log, public.calendar,
  public.distributor_inventory, public.distributor_stock_requests, public.distributors,
  public.inventory_transactions, public.order_items, public.orders, public.products,
  public.sales_targets, public.visits, public.outlets, public.non_buyers, public.users,
  public.visit_products, public.attendance_records
to authenticated;

commit;

-- Verification: every returned application table should show rowsecurity = true.
select schemaname, tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename = any(array[
    'access_manager','activity_log','calendar','holidays','distributor_inventory',
    'distributor_stock_requests','distributors','inventory_transactions','order_items',
    'orders','products','sales_targets','visits','outlets','non_buyers','users',
    'visit_products','attendance_records'
  ])
order by tablename;
