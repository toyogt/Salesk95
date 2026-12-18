-- Align the legacy user_invites table with the current K95 admin role model.

begin;

drop policy if exists "Managers can manage user invites" on public.user_invites;
drop policy if exists "Managers can read user invites" on public.user_invites;
drop policy if exists user_invites_select on public.user_invites;
drop policy if exists user_invites_insert on public.user_invites;
drop policy if exists user_invites_update on public.user_invites;
drop policy if exists user_invites_delete on public.user_invites;

alter table public.user_invites enable row level security;

create policy user_invites_select on public.user_invites
for select to authenticated
using (private.k95_is_admin());

create policy user_invites_insert on public.user_invites
for insert to authenticated
with check (private.k95_is_admin());

create policy user_invites_update on public.user_invites
for update to authenticated
using (private.k95_is_admin())
with check (private.k95_is_admin());

create policy user_invites_delete on public.user_invites
for delete to authenticated
using (private.k95_is_admin());

grant select, insert, update, delete on public.user_invites to authenticated;

commit;
