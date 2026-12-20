-- Business Finance OS (SamTeck Digital)
-- Migration 0005: Platform Admin Business Status Management Policy
-- Allows authorized platform_admins to suspend/reactivate businesses without granting access to tenant financial ledgers.

drop policy if exists "businesses_update_platform_admin" on public.businesses;
create policy "businesses_update_platform_admin" on public.businesses
  for update
  using (public.is_platform_admin(auth.uid()))
  with check (public.is_platform_admin(auth.uid()));

drop policy if exists "branches_select_platform_admin" on public.branches;
create policy "branches_select_platform_admin" on public.branches
  for select
  using (public.is_platform_admin(auth.uid()));

drop policy if exists "subscriptions_admin_manage" on public.subscriptions;
create policy "subscriptions_admin_manage" on public.subscriptions
  for all
  using (public.is_platform_admin(auth.uid()))
  with check (public.is_platform_admin(auth.uid()));
