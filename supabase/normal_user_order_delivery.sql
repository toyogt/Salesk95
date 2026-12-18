-- Run once in Supabase SQL Editor.
-- Allows admin/NSM to deliver any accessible Draft/Pending order and a normal
-- user to deliver one for an assigned distributor. The function
-- owner performs the existing inventory trigger atomically without weakening
-- distributor_inventory RLS for direct client updates.
create or replace function public.mark_own_draft_order_delivered(
  p_order_id uuid,
  p_delivery_date date default null,
  p_delivery_remarks text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders;
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null or v_email = '' then
    raise exception 'Authentication required';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then raise exception 'Order not found'; end if;
  if v_order.order_status not in ('Draft','Pending') then raise exception 'Only Draft or Pending orders can be delivered'; end if;
  if not private.k95_has_distributor(v_order.distributor_id) then
    raise exception 'Distributor access denied';
  end if;

  update public.orders
  set order_status = 'Delivered',
      delivery_date = coalesce(p_delivery_date, current_date),
      delivery_remarks = coalesce(nullif(trim(p_delivery_remarks), ''), delivery_remarks)
  where id = p_order_id
  returning * into v_order;

  return jsonb_build_object(
    'success', true,
    'order_id', v_order.id,
    'order_status', v_order.order_status
  );
end;
$$;

revoke all on function public.mark_own_draft_order_delivered(uuid,date,text) from public;
grant execute on function public.mark_own_draft_order_delivered(uuid,date,text) to authenticated;
