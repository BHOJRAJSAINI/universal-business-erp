drop policy if exists "members read companies" on public.companies;
create policy "members read companies" on public.companies for select to authenticated using(private.is_active_tenant_member(tenant_id));
create policy "permitted members create companies" on public.companies for insert to authenticated with check(private.has_tenant_permission(tenant_id,'company.create'));
create policy "permitted members update companies" on public.companies for update to authenticated using(private.has_tenant_permission(tenant_id,'company.update')) with check(private.has_tenant_permission(tenant_id,'company.update'));
drop policy if exists "members read branches" on public.branches;
create policy "members read branches" on public.branches for select to authenticated using(private.is_active_tenant_member(tenant_id));
create policy "permitted members create branches" on public.branches for insert to authenticated with check(private.has_tenant_permission(tenant_id,'branch.create') and exists(select 1 from public.companies c where c.id=company_id and c.tenant_id=branches.tenant_id));
create policy "permitted members update branches" on public.branches for update to authenticated using(private.has_tenant_permission(tenant_id,'branch.update')) with check(private.has_tenant_permission(tenant_id,'branch.update') and exists(select 1 from public.companies c where c.id=company_id and c.tenant_id=branches.tenant_id));
grant insert,update on public.companies,public.branches to authenticated;

create or replace function private.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.user_profiles(user_id,full_name) values(new.id,coalesce(new.raw_user_meta_data->>'full_name',new.raw_user_meta_data->>'name'))
 on conflict(user_id) do update set full_name=coalesce(excluded.full_name,public.user_profiles.full_name),updated_at=now();
 return new;
end $$;
revoke all on function private.handle_new_auth_user() from public,anon,authenticated;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert on auth.users for each row execute function private.handle_new_auth_user();
