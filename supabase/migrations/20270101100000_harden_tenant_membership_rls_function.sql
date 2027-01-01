create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.is_active_tenant_member(target_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.tenant_memberships tm
      where tm.tenant_id = target_tenant_id
        and tm.user_id = auth.uid()
        and tm.status = 'active'
    );
$$;

revoke all on function private.is_active_tenant_member(uuid) from public, anon, authenticated;
grant execute on function private.is_active_tenant_member(uuid) to authenticated;

alter policy "members read tenant" on public.tenants
  using (private.is_active_tenant_member(id));
alter policy "members read memberships" on public.tenant_memberships
  using (user_id = auth.uid() or private.is_active_tenant_member(tenant_id));
alter policy "members read companies" on public.companies
  using (private.is_active_tenant_member(tenant_id));
alter policy "members read branches" on public.branches
  using (private.is_active_tenant_member(tenant_id));
alter policy "members read roles" on public.roles
  using (tenant_id is null or private.is_active_tenant_member(tenant_id));
alter policy "members read role permissions" on public.role_permissions
  using (exists (
    select 1 from public.roles r
    where r.id = role_id
      and (r.tenant_id is null or private.is_active_tenant_member(r.tenant_id))
  ));
alter policy "members read membership roles" on public.membership_roles
  using (exists (
    select 1 from public.tenant_memberships tm
    where tm.id = membership_id
      and (tm.user_id = auth.uid() or private.is_active_tenant_member(tm.tenant_id))
  ));
alter policy "members read audit events" on public.audit_events
  using (private.is_active_tenant_member(tenant_id));
alter policy "members read numbering series" on public.numbering_series
  using (private.is_active_tenant_member(tenant_id));
alter policy "members read approval policies" on public.approval_policies
  using (private.is_active_tenant_member(tenant_id));

drop function public.is_active_tenant_member(uuid);
