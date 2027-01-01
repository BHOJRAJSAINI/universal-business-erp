insert into public.permissions(permission_key,description) values('records.read','Read module records'),('records.manage','Create, update and delete module records') on conflict(permission_key) do nothing;
create or replace function private.has_tenant_permission(target_tenant_id uuid,target_permission_key text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(
  select 1 from public.tenant_memberships tm
  join public.membership_roles mr on mr.membership_id=tm.id
  join public.roles r on r.id=mr.role_id
  join public.role_permissions rp on rp.role_id=r.id
  join public.permissions p on p.id=rp.permission_id
  where tm.tenant_id=target_tenant_id and tm.user_id=auth.uid() and tm.status='active'
    and (r.tenant_id is null or r.tenant_id=target_tenant_id)
    and p.permission_key=target_permission_key
 );
$$;
revoke all on function private.has_tenant_permission(uuid,text) from public,anon,authenticated;
grant execute on function private.has_tenant_permission(uuid,text) to authenticated;
drop policy if exists "members read business records" on public.business_records;
drop policy if exists "members create business records" on public.business_records;
drop policy if exists "members update business records" on public.business_records;
drop policy if exists "members delete business records" on public.business_records;
create policy "permitted members read business records" on public.business_records for select to authenticated using(private.has_tenant_permission(tenant_id,'records.read') or private.has_tenant_permission(tenant_id,'records.manage'));
create policy "permitted members create business records" on public.business_records for insert to authenticated with check(private.has_tenant_permission(tenant_id,'records.manage') and created_by=(select auth.uid()) and updated_by=(select auth.uid()));
create policy "permitted members update business records" on public.business_records for update to authenticated using(private.has_tenant_permission(tenant_id,'records.manage')) with check(private.has_tenant_permission(tenant_id,'records.manage') and updated_by=(select auth.uid()));
create policy "permitted members delete business records" on public.business_records for delete to authenticated using(private.has_tenant_permission(tenant_id,'records.manage'));
