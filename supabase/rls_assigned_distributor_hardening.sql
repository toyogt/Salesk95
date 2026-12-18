-- Apply after all_tables_rls.sql if its earlier version was already installed.
-- Removes the historical creator exception: business data is visible only while
-- its distributor is assigned to the user (admins/NSM remain elevated).

begin;

drop policy if exists orders_select on public.orders;
create policy orders_select on public.orders for select to authenticated
using (private.k95_has_distributor(distributor_id));

drop policy if exists order_items_select on public.order_items;
create policy order_items_select on public.order_items for select to authenticated
using (exists (
  select 1 from public.orders o
  where o.id = order_items.order_id
    and private.k95_has_distributor(o.distributor_id)
));

drop policy if exists visits_select on public.visits;
create policy visits_select on public.visits for select to authenticated
using (private.k95_has_distributor(distributor_id));

drop policy if exists visit_products_select on public.visit_products;
create policy visit_products_select on public.visit_products for select to authenticated
using (exists (
  select 1 from public.visits v
  where v.id = visit_products.visit_id
    and private.k95_has_distributor(v.distributor_id)
));

commit;
