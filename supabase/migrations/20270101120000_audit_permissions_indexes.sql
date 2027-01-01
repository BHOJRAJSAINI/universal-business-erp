create index if not exists tenant_memberships_user_status_idx on public.tenant_memberships(user_id,status);
create index if not exists tenants_created_by_idx on public.tenants(created_by);
create index if not exists audit_events_tenant_created_idx on public.audit_events(tenant_id,created_at desc);
create index if not exists audit_events_actor_idx on public.audit_events(actor_user_id);
create index if not exists approval_policies_tenant_idx on public.approval_policies(tenant_id);
create index if not exists approval_policies_company_idx on public.approval_policies(company_id);
create index if not exists membership_roles_role_idx on public.membership_roles(role_id);
create index if not exists role_permissions_permission_idx on public.role_permissions(permission_id);
create index if not exists numbering_series_company_idx on public.numbering_series(company_id);
create index if not exists numbering_series_branch_idx on public.numbering_series(branch_id);
create index if not exists business_records_company_idx on public.business_records(company_id);
create index if not exists business_records_branch_idx on public.business_records(branch_id);
create index if not exists business_records_created_by_idx on public.business_records(created_by);
create index if not exists business_records_updated_by_idx on public.business_records(updated_by);
create unique index if not exists branches_tenant_company_id_uidx on public.branches(tenant_id,company_id,id);
alter table public.business_records drop constraint if exists business_records_branch_scope_fk;
alter table public.business_records add constraint business_records_branch_scope_fk foreign key(tenant_id,company_id,branch_id) references public.branches(tenant_id,company_id,id);

insert into public.permissions(permission_key,description) values
('company.read','View company records'),('company.create','Create company records'),('company.update','Update company records'),
('branch.read','View branches'),('branch.create','Create branches'),('branch.update','Update branches'),
('master.read','View master data'),('master.manage','Manage master data'),
('crm.read','View CRM'),('crm.manage','Manage CRM'),
('sales.read','View sales'),('sales.manage','Manage sales'),
('purchase.read','View purchases'),('purchase.manage','Manage purchases'),
('inventory.read','View inventory'),('inventory.manage','Manage inventory'),
('manufacturing.read','View manufacturing'),('manufacturing.manage','Manage manufacturing'),
('finance.read','View finance'),('finance.manage','Manage finance'),
('tax.read','View tax'),('tax.manage','Manage tax'),
('hr.read','View HR'),('hr.manage','Manage HR'),
('logistics.read','View logistics'),('logistics.manage','Manage logistics'),
('reports.read','View reports'),('settings.manage','Manage tenant settings'),
('users.manage','Manage tenant users'),('audit.read','View audit history')
on conflict(permission_key) do nothing;

create or replace function private.audit_business_record_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_row jsonb; v_action text; v_tenant uuid; v_id uuid; v_module text; v_entity text;
begin
 if tg_op='DELETE' then v_row:=to_jsonb(old); v_action:='delete'; v_tenant:=old.tenant_id;v_id:=old.id;v_module:=old.module_key;v_entity:=old.entity_type;
 else v_row:=to_jsonb(new);v_action:=lower(tg_op);v_tenant:=new.tenant_id;v_id:=new.id;v_module:=new.module_key;v_entity:=new.entity_type;end if;
 insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,before_data,after_data)
 values(v_tenant,auth.uid(),'business_record.'||v_action,v_module||'.'||v_entity,v_id::text,
 case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end,
 case when tg_op in ('INSERT','UPDATE') then v_row else null end);
 if tg_op='DELETE' then return old; else return new; end if;
end $$;
revoke all on function private.audit_business_record_change() from public,anon,authenticated;
drop trigger if exists business_records_audit on public.business_records;
create trigger business_records_audit after insert or update or delete on public.business_records
for each row execute function private.audit_business_record_change();

create or replace function public.bootstrap_tenant(
 p_tenant_name text,p_tenant_slug text,p_company_code text,p_legal_name text,p_display_name text,p_branch_code text,p_branch_name text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid();v_tenant uuid;v_company uuid;v_branch uuid;v_membership uuid;v_role uuid;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='28000';end if;
 if length(trim(coalesce(p_tenant_name,'')))<2 or p_tenant_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'Invalid tenant name or slug' using errcode='22023';end if;
 if coalesce(trim(p_company_code),'')='' or coalesce(trim(p_legal_name),'')='' or coalesce(trim(p_display_name),'')='' or coalesce(trim(p_branch_code),'')='' or coalesce(trim(p_branch_name),'')='' then raise exception 'Company and branch fields are required' using errcode='22023';end if;
 if exists(select 1 from public.tenant_memberships where user_id=v_user and status='active') then raise exception 'User already belongs to an active tenant; ask an administrator to add another membership' using errcode='23505';end if;
 insert into public.tenants(name,slug,created_by) values(trim(p_tenant_name),p_tenant_slug,v_user) returning id into v_tenant;
 insert into public.tenant_memberships(tenant_id,user_id,status,joined_at) values(v_tenant,v_user,'active',now()) returning id into v_membership;
 insert into public.roles(tenant_id,role_key,role_name,is_system) values(v_tenant,'tenant_owner','Tenant Owner',true) returning id into v_role;
 insert into public.membership_roles(membership_id,role_id) values(v_membership,v_role);
 insert into public.role_permissions(role_id,permission_id) select v_role,id from public.permissions;
 insert into public.companies(tenant_id,company_code,legal_name,display_name) values(v_tenant,upper(trim(p_company_code)),trim(p_legal_name),trim(p_display_name)) returning id into v_company;
 insert into public.branches(tenant_id,company_id,branch_code,branch_name) values(v_tenant,v_company,upper(trim(p_branch_code)),trim(p_branch_name)) returning id into v_branch;
 insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,after_data)
 values(v_tenant,v_user,'tenant.bootstrap','tenant',v_tenant::text,jsonb_build_object('company_id',v_company,'branch_id',v_branch));
 return jsonb_build_object('tenant_id',v_tenant,'membership_id',v_membership,'role_id',v_role,'company_id',v_company,'branch_id',v_branch);
end $$;
revoke all on function public.bootstrap_tenant(text,text,text,text,text,text,text) from public,anon;
grant execute on function public.bootstrap_tenant(text,text,text,text,text,text,text) to authenticated;
