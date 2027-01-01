create unique index if not exists companies_tenant_id_id_uidx on public.companies(tenant_id,id);
create table if not exists public.business_records (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 company_id uuid not null references public.companies(id) on delete restrict,
 branch_id uuid references public.branches(id) on delete set null,
 module_key text not null check (module_key ~ '^[a-z][a-z0-9_]{1,63}$'),
 entity_type text not null check (entity_type ~ '^[a-z][a-z0-9_]{1,63}$'),
 record_code text not null,
 payload jsonb not null default '{}'::jsonb,
 status text not null default 'active' check(status in ('draft','active','inactive','cancelled','archived')),
 created_by uuid not null references auth.users(id),
 updated_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(tenant_id, company_id, module_key, entity_type, record_code),
 constraint business_records_company_tenant_fk foreign key (tenant_id, company_id) references public.companies(tenant_id,id)
);
create index if not exists business_records_scope_idx on public.business_records(tenant_id,company_id,module_key,entity_type,updated_at desc);
alter table public.business_records enable row level security;
create policy "members read business records" on public.business_records for select to authenticated using(private.is_active_tenant_member(tenant_id));
create policy "members create business records" on public.business_records for insert to authenticated with check(private.is_active_tenant_member(tenant_id) and created_by=(select auth.uid()) and updated_by=(select auth.uid()));
create policy "members update business records" on public.business_records for update to authenticated using(private.is_active_tenant_member(tenant_id)) with check(private.is_active_tenant_member(tenant_id) and updated_by=(select auth.uid()));
create policy "members delete business records" on public.business_records for delete to authenticated using(private.is_active_tenant_member(tenant_id));
grant select,insert,update,delete on public.business_records to authenticated;

drop policy if exists "members create audit events" on public.audit_events;
create policy "members create audit events" on public.audit_events for insert to authenticated with check(private.is_active_tenant_member(tenant_id) and actor_user_id=(select auth.uid()));
grant insert on public.audit_events to authenticated;

create or replace function public.bootstrap_tenant(
 p_tenant_name text, p_tenant_slug text, p_company_code text, p_legal_name text, p_display_name text, p_branch_code text, p_branch_name text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_tenant uuid; v_company uuid; v_branch uuid; v_membership uuid; v_role uuid;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if length(trim(coalesce(p_tenant_name,'')))<2 or p_tenant_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'Invalid tenant name or slug' using errcode='22023'; end if;
 if exists(select 1 from public.tenant_memberships where user_id=v_user and status='active') then raise exception 'User already belongs to an active tenant; ask an administrator to add another membership' using errcode='23505'; end if;
 insert into public.tenants(name,slug,created_by) values(trim(p_tenant_name),p_tenant_slug,v_user) returning id into v_tenant;
 insert into public.tenant_memberships(tenant_id,user_id,status,joined_at) values(v_tenant,v_user,'active',now()) returning id into v_membership;
 insert into public.roles(tenant_id,role_key,role_name,is_system) values(v_tenant,'tenant_owner','Tenant Owner',true) returning id into v_role;
 insert into public.membership_roles(membership_id,role_id) values(v_membership,v_role);
 insert into public.companies(tenant_id,company_code,legal_name,display_name) values(v_tenant,upper(trim(p_company_code)),trim(p_legal_name),trim(p_display_name)) returning id into v_company;
 insert into public.branches(tenant_id,company_id,branch_code,branch_name) values(v_tenant,v_company,upper(trim(p_branch_code)),trim(p_branch_name)) returning id into v_branch;
 insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,after_data)
 values(v_tenant,v_user,'tenant.bootstrap','tenant',v_tenant::text,jsonb_build_object('company_id',v_company,'branch_id',v_branch));
 return jsonb_build_object('tenant_id',v_tenant,'membership_id',v_membership,'role_id',v_role,'company_id',v_company,'branch_id',v_branch);
end $$;
revoke all on function public.bootstrap_tenant(text,text,text,text,text,text,text) from public,anon;
grant execute on function public.bootstrap_tenant(text,text,text,text,text,text,text) to authenticated;

create or replace function public.next_document_number(p_tenant_id uuid,p_company_id uuid,p_branch_id uuid,p_document_type text,p_prefix text default '',p_padding smallint default 5)
returns text language plpgsql security definer set search_path='' as $$
declare v_next bigint; v_prefix text; v_padding smallint;
begin
 if auth.uid() is null or not private.is_active_tenant_member(p_tenant_id) then raise exception 'Tenant access denied' using errcode='42501'; end if;
 if not exists(select 1 from public.companies c where c.id=p_company_id and c.tenant_id=p_tenant_id) then raise exception 'Company does not belong to tenant' using errcode='22023'; end if;
 if p_branch_id is not null and not exists(select 1 from public.branches b where b.id=p_branch_id and b.company_id=p_company_id and b.tenant_id=p_tenant_id) then raise exception 'Branch does not belong to company' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_tenant_id::text||':'||p_company_id::text||':'||coalesce(p_branch_id::text,'')||':'||p_document_type,0));
 select next_value,prefix,padding into v_next,v_prefix,v_padding from public.numbering_series
 where tenant_id=p_tenant_id and company_id=p_company_id and branch_id is not distinct from p_branch_id and document_type=p_document_type for update;
 if not found then
  v_next:=1;v_prefix:=coalesce(p_prefix,'');v_padding:=greatest(1,least(coalesce(p_padding,5),12));
  insert into public.numbering_series(tenant_id,company_id,branch_id,document_type,prefix,padding,next_value)
  values(p_tenant_id,p_company_id,p_branch_id,p_document_type,v_prefix,v_padding,2);
 else
  update public.numbering_series set next_value=v_next+1,updated_at=now()
  where tenant_id=p_tenant_id and company_id=p_company_id and branch_id is not distinct from p_branch_id and document_type=p_document_type;
 end if;
 return v_prefix||lpad(v_next::text,v_padding,'0');
end $$;
revoke all on function public.next_document_number(uuid,uuid,uuid,text,text,smallint) from public,anon;
grant execute on function public.next_document_number(uuid,uuid,uuid,text,text,smallint) to authenticated;
