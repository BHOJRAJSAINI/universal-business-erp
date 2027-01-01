-- Enterprise master engine: additive, tenant-scoped schema.
create table if not exists public.master_module_registry (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  module_key text not null,
  display_name text not null,
  sort_order integer not null default 0,
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, module_key)
);
create table if not exists public.master_group_registry (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  module_key text not null,
  group_key text not null,
  display_name text not null,
  description text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (tenant_id, module_key, group_key),
  foreign key (tenant_id, module_key) references public.master_module_registry(tenant_id, module_key) on delete cascade
);
create table if not exists public.master_definitions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  module_key text not null,
  group_key text not null,
  master_key text not null,
  display_name text not null,
  description text,
  scope_level text not null default 'company' check (scope_level in ('tenant','company','branch')),
  code_prefix text not null default 'MST-',
  approval_required boolean not null default false,
  is_system boolean not null default true,
  is_enabled boolean not null default true,
  config jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, master_key),
  foreign key (tenant_id, module_key, group_key) references public.master_group_registry(tenant_id, module_key, group_key) on delete cascade
);
create table if not exists public.master_fields (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  definition_id uuid not null references public.master_definitions(id) on delete cascade,
  field_key text not null,
  display_label text not null,
  field_type text not null default 'text' check (field_type in ('text','textarea','number','decimal','date','datetime','boolean','email','phone','url','select','multiselect','reference')),
  is_required boolean not null default false,
  is_unique boolean not null default false,
  is_searchable boolean not null default true,
  sort_order integer not null default 0,
  default_value jsonb,
  options jsonb not null default '[]'::jsonb,
  validation jsonb not null default '{}'::jsonb,
  dependency jsonb not null default '{}'::jsonb,
  reference_definition_id uuid references public.master_definitions(id),
  is_system boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, definition_id, field_key)
);
create table if not exists public.master_records (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  definition_id uuid not null references public.master_definitions(id),
  company_id uuid references public.companies(id),
  branch_id uuid references public.branches(id),
  parent_record_id uuid references public.master_records(id),
  master_code text not null,
  master_name text not null,
  display_name text,
  description text,
  status text not null default 'active' check (status in ('active','inactive','archived','pending_approval','rejected')),
  effective_start_date date,
  effective_end_date date,
  sort_order integer not null default 0,
  custom_values jsonb not null default '{}'::jsonb,
  approval_status text not null default 'not_required' check (approval_status in ('not_required','pending','approved','rejected')),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, definition_id, master_code),
  check (effective_end_date is null or effective_start_date is null or effective_end_date >= effective_start_date)
);
create unique index if not exists master_records_code_scope_uidx on public.master_records
  (tenant_id, definition_id, coalesce(company_id,'00000000-0000-0000-0000-000000000000'::uuid),
   coalesce(branch_id,'00000000-0000-0000-0000-000000000000'::uuid), master_code);
create index if not exists master_records_scope_idx on public.master_records(tenant_id, definition_id, company_id, branch_id, status);
create index if not exists master_records_name_search_idx on public.master_records using gin (to_tsvector('simple', master_name || ' ' || coalesce(master_code,'')));
create unique index if not exists master_records_name_scope_uidx on public.master_records
  (tenant_id, definition_id, coalesce(company_id,'00000000-0000-0000-0000-000000000000'::uuid),
   coalesce(branch_id,'00000000-0000-0000-0000-000000000000'::uuid), lower(master_name))
  where status <> 'archived';
create table if not exists public.master_relationships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  source_record_id uuid not null references public.master_records(id) on delete cascade,
  target_record_id uuid not null references public.master_records(id) on delete cascade,
  relationship_type text not null,
  relationship_data jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, source_record_id, target_record_id, relationship_type),
  check (source_record_id <> target_record_id)
);
create table if not exists public.master_dropdown_mappings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  source_module text not null,
  source_entity text not null,
  source_field text not null,
  target_definition_id uuid not null references public.master_definitions(id) on delete cascade,
  filters jsonb not null default '{}'::jsonb,
  is_required boolean not null default false,
  created_at timestamptz not null default now(),
  unique (tenant_id, source_module, source_entity, source_field)
);
create table if not exists public.master_numbering_series (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  definition_id uuid not null references public.master_definitions(id) on delete cascade,
  company_id uuid references public.companies(id),
  branch_id uuid references public.branches(id),
  prefix text not null default 'MST-',
  next_number bigint not null default 1 check (next_number > 0),
  padding smallint not null default 5 check (padding between 1 and 12),
  updated_at timestamptz not null default now()
);
create unique index if not exists master_numbering_scope_uidx on public.master_numbering_series
  (tenant_id, definition_id, coalesce(company_id,'00000000-0000-0000-0000-000000000000'::uuid),
   coalesce(branch_id,'00000000-0000-0000-0000-000000000000'::uuid));
create table if not exists public.master_permissions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  definition_id uuid not null references public.master_definitions(id) on delete cascade,
  role_key text not null,
  can_read boolean not null default true,
  can_create boolean not null default false,
  can_update boolean not null default false,
  can_archive boolean not null default false,
  created_at timestamptz not null default now(),
  unique (tenant_id, definition_id, role_key)
);
create table if not exists public.master_approvals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  record_id uuid not null references public.master_records(id) on delete cascade,
  approval_level integer not null default 1,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  assigned_to uuid references auth.users(id),
  action_by uuid references auth.users(id),
  action_at timestamptz,
  remarks text,
  created_at timestamptz not null default now(),
  unique (tenant_id, record_id, approval_level)
);
create table if not exists public.master_audit_logs (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  definition_id uuid references public.master_definitions(id),
  record_id uuid,
  action text not null,
  before_data jsonb,
  after_data jsonb,
  actor_id uuid references auth.users(id),
  occurred_at timestamptz not null default now()
);
create index if not exists master_audit_scope_idx on public.master_audit_logs(tenant_id, definition_id, occurred_at desc);
create table if not exists public.master_import_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  definition_id uuid not null references public.master_definitions(id),
  file_name text,
  file_format text check (file_format in ('csv','xlsx')),
  status text not null default 'queued' check (status in ('queued','processing','completed','failed')),
  total_rows integer not null default 0,
  success_rows integer not null default 0,
  failed_rows integer not null default 0,
  error_report jsonb not null default '[]'::jsonb,
  requested_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create table if not exists public.master_export_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  definition_id uuid not null references public.master_definitions(id),
  file_format text not null default 'csv' check (file_format in ('csv','xlsx','pdf','json')),
  filters jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued','processing','completed','failed')),
  file_path text,
  requested_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create or replace function public.next_master_code(p_definition_id uuid, p_company_id uuid default null, p_branch_id uuid default null)
returns text language plpgsql security definer set search_path = public, private, pg_temp as $$
declare v_tenant uuid; v_prefix text; v_padding smallint; v_next bigint; v_code text;
begin
  select tenant_id, code_prefix into v_tenant, v_prefix from public.master_definitions where id=p_definition_id and is_enabled=true;
  if v_tenant is null or not private.has_tenant_permission(v_tenant,'records.manage') then raise exception 'Not authorized to generate master code'; end if;
  insert into public.master_numbering_series(tenant_id,definition_id,company_id,branch_id,prefix,next_number)
  values(v_tenant,p_definition_id,p_company_id,p_branch_id,v_prefix,1)
  on conflict do nothing;
  update public.master_numbering_series set next_number=next_number+1,updated_at=now()
   where tenant_id=v_tenant and definition_id=p_definition_id
     and company_id is not distinct from p_company_id and branch_id is not distinct from p_branch_id
   returning prefix,padding,next_number-1 into v_prefix,v_padding,v_next;
  v_code := v_prefix || lpad(v_next::text,v_padding,'0');
  return v_code;
end; $$;
revoke all on function public.next_master_code(uuid,uuid,uuid) from public;
grant execute on function public.next_master_code(uuid,uuid,uuid) to authenticated;

do $$ declare t text; begin
  foreach t in array array['master_module_registry','master_group_registry','master_definitions','master_fields','master_records','master_relationships','master_dropdown_mappings','master_numbering_series','master_permissions','master_approvals','master_audit_logs','master_import_jobs','master_export_jobs'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('drop policy if exists master_read on public.%I',t);
    execute format('drop policy if exists master_manage on public.%I',t);
    execute format('create policy master_read on public.%I for select to authenticated using (private.has_tenant_permission(tenant_id,''records.read'') or private.has_tenant_permission(tenant_id,''records.manage''))',t);
    execute format('create policy master_manage on public.%I for all to authenticated using (private.has_tenant_permission(tenant_id,''records.manage'')) with check (private.has_tenant_permission(tenant_id,''records.manage''))',t);
  end loop;
end $$;
create or replace function public.audit_master_record_change()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if tg_op='INSERT' then
  insert into public.master_audit_logs(tenant_id,definition_id,record_id,action,after_data,actor_id)
  values(new.tenant_id,new.definition_id,new.id,'create',to_jsonb(new),auth.uid()); return new;
 elsif tg_op='UPDATE' then
  insert into public.master_audit_logs(tenant_id,definition_id,record_id,action,before_data,after_data,actor_id)
  values(new.tenant_id,new.definition_id,new.id,'update',to_jsonb(old),to_jsonb(new),auth.uid()); return new;
 elsif tg_op='DELETE' then
  insert into public.master_audit_logs(tenant_id,definition_id,record_id,action,before_data,actor_id)
  values(old.tenant_id,old.definition_id,old.id,'delete',to_jsonb(old),auth.uid()); return old;
 end if; return null;
end $$;
drop trigger if exists master_records_audit_trg on public.master_records;
create trigger master_records_audit_trg after insert or update or delete on public.master_records for each row execute function public.audit_master_record_change();

-- Enforce tenant-consistent references in addition to ordinary UUID foreign keys.
create unique index if not exists master_definitions_tenant_id_uidx on public.master_definitions(tenant_id,id);
create unique index if not exists master_records_tenant_id_uidx on public.master_records(tenant_id,id);
do $$ begin
 if not exists(select 1 from pg_constraint where conname='master_records_company_tenant_fk') then
  alter table public.master_records add constraint master_records_company_tenant_fk
   foreign key(tenant_id,company_id) references public.companies(tenant_id,id);
 end if;
 if not exists(select 1 from pg_constraint where conname='master_records_branch_scope_fk') then
  alter table public.master_records add constraint master_records_branch_scope_fk
   foreign key(tenant_id,company_id,branch_id) references public.branches(tenant_id,company_id,id);
 end if;
 if not exists(select 1 from pg_constraint where conname='master_records_parent_tenant_fk') then
  alter table public.master_records add constraint master_records_parent_tenant_fk
   foreign key(tenant_id,parent_record_id) references public.master_records(tenant_id,id);
 end if;
 if not exists(select 1 from pg_constraint where conname='master_fields_reference_tenant_fk') then
  alter table public.master_fields add constraint master_fields_reference_tenant_fk
   foreign key(tenant_id,reference_definition_id) references public.master_definitions(tenant_id,id);
 end if;
 if not exists(select 1 from pg_constraint where conname='master_relationship_source_tenant_fk') then
  alter table public.master_relationships add constraint master_relationship_source_tenant_fk
   foreign key(tenant_id,source_record_id) references public.master_records(tenant_id,id);
 end if;
 if not exists(select 1 from pg_constraint where conname='master_relationship_target_tenant_fk') then
  alter table public.master_relationships add constraint master_relationship_target_tenant_fk
   foreign key(tenant_id,target_record_id) references public.master_records(tenant_id,id);
 end if;
 if not exists(select 1 from pg_constraint where conname='master_approvals_record_tenant_fk') then
  alter table public.master_approvals add constraint master_approvals_record_tenant_fk
   foreign key(tenant_id,record_id) references public.master_records(tenant_id,id);
 end if;
end $$;

create or replace function public.touch_master_updated_at()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin new.updated_at=now(); return new; end $$;
do $$ declare t text; begin
 foreach t in array array['master_module_registry','master_definitions','master_fields','master_records','master_numbering_series'] loop
  execute format('drop trigger if exists %I on public.%I',t||'_touch_updated_at',t);
  execute format('create trigger %I before update on public.%I for each row execute function public.touch_master_updated_at()',t||'_touch_updated_at',t);
 end loop;
end $$;

-- Enforce dynamic required/unique fields at the database boundary.
create or replace function public.validate_master_record_fields()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare f record; v text; duplicate_id uuid;
begin
 for f in select field_key,display_label,field_type,is_required,is_unique from public.master_fields
          where tenant_id=new.tenant_id and definition_id=new.definition_id loop
  v := nullif(btrim(new.custom_values->>f.field_key),'');
  if f.is_required and v is null then
   raise exception 'Required master field missing: %', f.display_label using errcode='23502';
  end if;
  if v is not null and f.field_type in ('number','decimal') and v !~ '^[0-9]+([.][0-9]+)?$' then
   raise exception 'Invalid numeric value for master field: %', f.display_label using errcode='22023';
  end if;
  if f.is_unique and v is not null then
   select id into duplicate_id from public.master_records r
    where r.tenant_id=new.tenant_id and r.definition_id=new.definition_id
      and r.company_id is not distinct from new.company_id
      and r.branch_id is not distinct from new.branch_id
      and r.id is distinct from new.id and r.status <> 'archived'
      and lower(coalesce(r.custom_values->>f.field_key,''))=lower(v)
    limit 1;
   if duplicate_id is not null then
    raise exception 'Duplicate value for master field: %', f.display_label using errcode='23505';
   end if;
  end if;
 end loop;
 return new;
end $$;
drop trigger if exists master_records_validate_fields_trg on public.master_records;
create trigger master_records_validate_fields_trg before insert or update on public.master_records
for each row execute function public.validate_master_record_fields();

create or replace function public.apply_master_approval_state()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare needs_approval boolean;
begin
 select approval_required into needs_approval from public.master_definitions
  where id=new.definition_id and tenant_id=new.tenant_id;
 if coalesce(needs_approval,false) then
  new.status := 'pending_approval';
  new.approval_status := 'pending';
 end if;
 return new;
end $$;
drop trigger if exists master_records_approval_state_trg on public.master_records;
create trigger master_records_approval_state_trg before insert on public.master_records
for each row execute function public.apply_master_approval_state();

create or replace function public.review_master_record(p_record_id uuid,p_decision text,p_remarks text default null)
returns void language plpgsql security definer set search_path=public,private,pg_temp as $$
declare v_tenant uuid; v_definition uuid;
begin
 if p_decision not in ('approved','rejected') then raise exception 'Invalid approval decision'; end if;
 select tenant_id,definition_id into v_tenant,v_definition from public.master_records where id=p_record_id;
 if v_tenant is null or not private.has_tenant_permission(v_tenant,'records.manage') then raise exception 'Not authorized to review this master'; end if;
 update public.master_records set approval_status=p_decision,
  status=case when p_decision='approved' then 'active' else 'rejected' end,
  approved_by=case when p_decision='approved' then auth.uid() else null end,
  approved_at=case when p_decision='approved' then now() else null end,updated_by=auth.uid()
  where id=p_record_id and tenant_id=v_tenant and approval_status='pending';
 update public.master_approvals set status=p_decision,action_by=auth.uid(),action_at=now(),remarks=p_remarks
  where record_id=p_record_id and tenant_id=v_tenant and status='pending';
end $$;
revoke all on function public.review_master_record(uuid,text,text) from public;
grant execute on function public.review_master_record(uuid,text,text) to authenticated;

create or replace function public.create_master_approval_request()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.approval_status='pending' then
  insert into public.master_approvals(tenant_id,record_id,approval_level,status)
  values(new.tenant_id,new.id,1,'pending') on conflict(tenant_id,record_id,approval_level) do nothing;
 end if;
 return new;
end $$;
drop trigger if exists master_records_approval_create_trg on public.master_records;
create trigger master_records_approval_create_trg after insert on public.master_records
for each row execute function public.create_master_approval_request();
