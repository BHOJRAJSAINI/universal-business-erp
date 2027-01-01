-- Universal ERP master engine: additive, tenant-scoped registry and records.
create table if not exists public.erp_module_registry (
  module_key text primary key check (module_key ~ '^[a-z][a-z0-9_]{1,63}$'),
  module_name text not null,
  description text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.master_group_registry (
  group_key text primary key check (group_key ~ '^[a-z][a-z0-9_]{1,63}$'),
  module_key text not null references public.erp_module_registry(module_key) on update cascade,
  group_name text not null,
  description text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.master_definition_registry (
  id uuid primary key default gen_random_uuid(),
  group_key text not null references public.master_group_registry(group_key) on update cascade,
  definition_key text not null unique check (definition_key ~ '^[a-z][a-z0-9_]{1,63}$'),
  definition_name text not null,
  code_prefix text not null default 'MST',
  field_schema jsonb not null default '[]'::jsonb check (jsonb_typeof(field_schema)='array'),
  supports_hierarchy boolean not null default false,
  supports_branch_scope boolean not null default true,
  requires_approval boolean not null default false,
  is_system boolean not null default true,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.master_records (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid null,
  definition_id uuid not null references public.master_definition_registry(id),
  master_code text not null,
  master_name text not null,
  display_name text,
  description text,
  parent_master_id uuid,
  status text not null default 'active' check (status in ('draft','active','inactive','archived')),
  effective_start_date date,
  effective_end_date date,
  sort_order integer not null default 0,
  custom_values jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_values)='object'),
  approval_status text not null default 'not_required' check (approval_status in ('not_required','pending','approved','rejected')),
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint master_records_company_scope_fk foreign key (tenant_id,company_id) references public.companies(tenant_id,id) on delete cascade,
  constraint master_records_branch_scope_fk foreign key (tenant_id,company_id,branch_id) references public.branches(tenant_id,company_id,id) on delete restrict,
  constraint master_records_parent_scope_fk foreign key (tenant_id,parent_master_id) references public.master_records(tenant_id,id) on delete restrict,
  constraint master_records_code_scope_uq unique (tenant_id,company_id,definition_id,master_code),
  constraint master_records_tenant_id_id_uq unique (tenant_id,id)
);
create unique index if not exists master_records_name_scope_uq
  on public.master_records(tenant_id,company_id,definition_id,lower(master_name))
  where status <> 'archived';
create index if not exists master_records_lookup_idx
  on public.master_records(tenant_id,company_id,definition_id,status,master_name);
create index if not exists master_records_parent_idx on public.master_records(parent_master_id);
create table if not exists public.master_relationships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  source_master_id uuid not null,
  target_master_id uuid not null,
  relationship_type text not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  constraint master_relationship_source_fk foreign key (tenant_id,source_master_id) references public.master_records(tenant_id,id) on delete cascade,
  constraint master_relationship_target_fk foreign key (tenant_id,target_master_id) references public.master_records(tenant_id,id) on delete cascade,
  constraint master_relationship_no_self check (source_master_id <> target_master_id),
  constraint master_relationship_unique unique (source_master_id,target_master_id,relationship_type)
);
create table if not exists public.master_audit_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  master_record_id uuid not null,
  action text not null check (action in ('created','updated','activated','deactivated','archived','restored','duplicated')),
  old_values jsonb,
  new_values jsonb,
  changed_by uuid references auth.users(id),
  changed_at timestamptz not null default now(),
  constraint master_audit_record_fk foreign key (tenant_id,master_record_id) references public.master_records(tenant_id,id) on delete cascade
);
create table if not exists public.master_import_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  definition_id uuid not null references public.master_definition_registry(id),
  file_name text not null,
  file_type text not null check (file_type in ('csv','xlsx')),
  status text not null default 'queued' check (status in ('queued','processing','completed','failed')),
  total_rows integer not null default 0,
  imported_rows integer not null default 0,
  error_report jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create table if not exists public.master_export_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  definition_id uuid not null references public.master_definition_registry(id),
  export_format text not null check (export_format in ('csv','xlsx','pdf')),
  filters jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued','processing','completed','failed')),
  file_path text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

alter table public.erp_module_registry enable row level security;
alter table public.master_group_registry enable row level security;
alter table public.master_definition_registry enable row level security;
alter table public.master_records enable row level security;
alter table public.master_relationships enable row level security;
alter table public.master_audit_logs enable row level security;
alter table public.master_import_jobs enable row level security;
alter table public.master_export_jobs enable row level security;

drop policy if exists "authenticated read module registry" on public.erp_module_registry;
create policy "authenticated read module registry" on public.erp_module_registry for select to authenticated using (true);
drop policy if exists "authenticated read master groups" on public.master_group_registry;
create policy "authenticated read master groups" on public.master_group_registry for select to authenticated using (true);
drop policy if exists "authenticated read master definitions" on public.master_definition_registry;
create policy "authenticated read master definitions" on public.master_definition_registry for select to authenticated using (true);

do $$
declare t text;
begin
 foreach t in array array['master_records','master_relationships','master_audit_logs','master_import_jobs','master_export_jobs'] loop
  execute format('drop policy if exists %I on public.%I', t||'_tenant_select', t);
  execute format('create policy %I on public.%I for select to authenticated using (exists (select 1 from public.tenant_memberships tm where tm.tenant_id = %I.tenant_id and tm.user_id = auth.uid() and tm.status = ''active''))', t||'_tenant_select',t,t);
  execute format('drop policy if exists %I on public.%I', t||'_tenant_insert', t);
  execute format('create policy %I on public.%I for insert to authenticated with check (exists (select 1 from public.tenant_memberships tm where tm.tenant_id = %I.tenant_id and tm.user_id = auth.uid() and tm.status = ''active''))', t||'_tenant_insert',t,t);
  execute format('drop policy if exists %I on public.%I', t||'_tenant_update', t);
  execute format('create policy %I on public.%I for update to authenticated using (exists (select 1 from public.tenant_memberships tm where tm.tenant_id = %I.tenant_id and tm.user_id = auth.uid() and tm.status = ''active'')) with check (exists (select 1 from public.tenant_memberships tm where tm.tenant_id = %I.tenant_id and tm.user_id = auth.uid() and tm.status = ''active''))', t||'_tenant_update',t,t,t);
  execute format('drop policy if exists %I on public.%I', t||'_tenant_delete', t);
  execute format('create policy %I on public.%I for delete to authenticated using (exists (select 1 from public.tenant_memberships tm where tm.tenant_id = %I.tenant_id and tm.user_id = auth.uid() and tm.status = ''active''))', t||'_tenant_delete',t,t);
 end loop;
end $$;

insert into public.erp_module_registry(module_key,module_name,description,sort_order) values
('organization','Organization & Company Management','Legal entities, branches, locations and registrations',1),
('administration','User & Administration','Users, roles, permissions and access configuration',2),
('crm','Customer & CRM','Customer lifecycle, segments and relationship configuration',3),
('supplier','Vendor & Supplier','Supplier profiles, categories and payment setup',4),
('product','Item & Product','Items, variants, units, brands and product classification',5),
('purchase','Purchase','Procurement policies and purchasing configuration',6),
('sales','Sales','Sales channels, pricing and order configuration',7),
('inventory','Inventory & Stock','Stock policies, valuation and tracking',8),
('warehouse','Warehouse & Logistics','Warehouse structure, bins and logistics configuration',9),
('finance','Finance & Accounting','Chart of accounts and financial dimensions',10),
('tax','GST & Taxation','GST, tax rates and statutory classifications',11),
('banking','Banking & Payments','Banks, payment methods and terms',12),
('hr','HR & Employee','People, departments, grades and designations',13),
('payroll','Payroll','Salary components and payroll rules',14),
('attendance','Attendance & Leave','Shifts, holidays, leave types and attendance rules',15),
('recruitment','Recruitment & Training','Hiring, skills and training catalogues',16),
('manufacturing','Manufacturing & Production','BOM, work centres and production configuration',17),
('quality','Quality Control','Inspection plans, defects and quality standards',18),
('project','Project Management','Project types, phases and cost categories',19),
('service','Service & Maintenance','Service categories, warranties and maintenance plans',20),
('assets','Fixed Assets','Asset classes, depreciation and locations',21),
('documents','Document Management','Document types, categories and retention',22),
('workflow','Workflow & Approval','Approval matrices and workflow definitions',23),
('mis','MIS & Reporting','KPIs, report groups and dashboards',24),
('communication','Communication & Notification','Channels, templates and notification rules',25),
('ecommerce','E-Commerce','Stores, marketplaces and fulfillment setup',26),
('pos','POS & Retail','POS terminals, price books and retail setup',27),
('trade','Import & Export','Trade terms, ports, customs and currencies',28),
('compliance','Compliance & Legal','Licenses, statutory registers and legal classifications',29),
('system','System Configuration','Numbering, custom fields and system settings',30)
on conflict (module_key) do update set module_name=excluded.module_name,description=excluded.description,sort_order=excluded.sort_order;

insert into public.master_group_registry(group_key,module_key,group_name,description,sort_order) values
('company_type','organization','Company Types','Legal entity classifications',1),
('branch_type','organization','Branch Types','Branch and location categories',2),
('business_location','organization','Business Locations','Locations and operating sites',3),
('user_role','administration','User Roles','Role and access classifications',1),
('user_group','administration','User Groups','User grouping and teams',2),
('customer_category','crm','Customer Categories','Customer segmentation',1),
('customer_type','crm','Customer Types','Retail, wholesale, corporate and other types',2),
('customer_group','crm','Customer Groups','Customer account groups',3),
('lead_source','crm','Lead Sources','Lead acquisition channels',4),
('lead_stage','crm','Lead Stages','Sales pipeline stages',5),
('supplier_category','supplier','Supplier Categories','Vendor classification',1),
('supplier_type','supplier','Supplier Types','Supplier legal and commercial types',2),
('payment_terms','supplier','Supplier Payment Terms','Supplier credit and payment terms',3),
('item_category','product','Item Categories','Product hierarchy',1),
('item_group','product','Item Groups','Product groups',2),
('brand','product','Brands','Product brands',3),
('unit_of_measure','product','Units of Measure','Stock and sales units',4),
('unit_conversion','product','Unit Conversions','Conversion factors between units',5),
('item_variant','product','Item Variants','Size, colour and variant attributes',6),
('price_list','sales','Price Lists','Sales price books',1),
('sales_channel','sales','Sales Channels','Retail, online, direct and partner channels',2),
('sales_return_reason','sales','Sales Return Reasons','Return and credit reasons',3),
('purchase_category','purchase','Purchase Categories','Procurement categories',1),
('purchase_reason','purchase','Purchase Reasons','Purchase request reasons',2),
('warehouse_type','warehouse','Warehouse Types','Warehouse and storage classes',1),
('bin_location','warehouse','Bin Locations','Warehouse racks, zones and bins',2),
('stock_valuation','inventory','Stock Valuation Methods','Inventory valuation policies',1),
('stock_adjustment_reason','inventory','Stock Adjustment Reasons','Stock correction reasons',2),
('batch_attribute','inventory','Batch & Serial Attributes','Traceability attributes',3),
('account_group','finance','Account Groups','Chart of accounts hierarchy',1),
('account_type','finance','Account Types','Asset, liability, equity, income and expense',2),
('cost_center','finance','Cost Centres','Financial cost allocation',3),
('profit_center','finance','Profit Centres','Profit responsibility units',4),
('tax_rate','tax','Tax Rates','GST and other tax rates',1),
('hsn_sac','tax','HSN / SAC Codes','Indian tax classification codes',2),
('gst_registration_type','tax','GST Registration Types','Regular, composition and other registrations',3),
('place_of_supply','tax','Places of Supply','State and territory codes',4),
('bank','banking','Banks','Bank directory',1),
('bank_account_type','banking','Bank Account Types','Current, savings, OD and other types',2),
('payment_mode','banking','Payment Modes','Cash, UPI, NEFT, RTGS, card and cheque',3),
('department','hr','Departments','Organization departments',1),
('designation','hr','Designations','Job titles and designations',2),
('employee_grade','hr','Employee Grades','Grade and band structure',3),
('employment_type','hr','Employment Types','Permanent, contract, trainee and more',4),
('salary_component','payroll','Salary Components','Earnings and deductions',1),
('payroll_frequency','payroll','Payroll Frequencies','Monthly, weekly and other cycles',2),
('shift','attendance','Shifts','Work shifts and timings',1),
('leave_type','attendance','Leave Types','Annual, sick, casual and other leave',2),
('holiday_calendar','attendance','Holiday Calendars','Company and branch holiday schedules',3),
('recruitment_source','recruitment','Recruitment Sources','Hiring channels',1),
('skill','recruitment','Skills','Employee skill catalogue',2),
('training_type','recruitment','Training Types','Training programmes',3),
('work_center','manufacturing','Work Centres','Production work centres',1),
('bom_category','manufacturing','BOM Categories','Bill of materials classes',2),
('routing_operation','manufacturing','Routing Operations','Production operation catalogue',3),
('defect_category','quality','Defect Categories','Quality defect classification',1),
('inspection_plan','quality','Inspection Plans','Incoming, in-process and final inspection',2),
('project_type','project','Project Types','Project classifications',1),
('project_phase','project','Project Phases','Project lifecycle phases',2),
('expense_category','project','Project Expense Categories','Project cost classifications',3),
('service_category','service','Service Categories','Service and support categories',1),
('warranty_type','service','Warranty Types','Warranty coverage types',2),
('maintenance_type','service','Maintenance Types','Preventive and corrective maintenance',3),
('asset_category','assets','Asset Categories','Fixed asset classes',1),
('depreciation_method','assets','Depreciation Methods','Depreciation policies',2),
('document_type','documents','Document Types','Document classification',1),
('document_category','documents','Document Categories','Document folders and categories',2),
('approval_level','workflow','Approval Levels','Approval hierarchy',1),
('workflow_type','workflow','Workflow Types','Workflow classifications',2),
('kpi_category','mis','KPI Categories','Management KPI groups',1),
('report_category','mis','Report Categories','Report classification',2),
('communication_channel','communication','Communication Channels','Email, SMS, WhatsApp and in-app',1),
('message_template_type','communication','Message Template Types','Template categories',2),
('store_platform','ecommerce','Store Platforms','E-commerce platform types',1),
('fulfillment_mode','ecommerce','Fulfillment Modes','Fulfillment methods',2),
('pos_terminal_type','pos','POS Terminal Types','Retail terminal categories',1),
('discount_type','pos','Discount Types','Retail discount rules',2),
('incoterm','trade','Incoterms','International commercial terms',1),
('port','trade','Ports','Air, sea and inland ports',2),
('customs_document_type','trade','Customs Document Types','Import/export documents',3),
('license_type','compliance','License Types','Business permits and licenses',1),
('compliance_type','compliance','Compliance Types','Statutory and regulatory compliance',2),
('numbering_series','system','Numbering Series','Document and master code sequences',1),
('custom_field_group','system','Custom Field Groups','Dynamic field group definitions',2),
('industry_template','system','Industry Templates','Industry-specific ERP configuration',3),
('currency','banking','Currencies','Currency and exchange configuration',4),
('country','organization','Countries','Country directory',4),
('state','organization','States & Provinces','State and province directory',5),
('city','organization','Cities','City and district directory',6),
('transport_mode','warehouse','Transport Modes','Road, rail, air and sea modes',3)
on conflict (group_key) do update set module_key=excluded.module_key,group_name=excluded.group_name,description=excluded.description,sort_order=excluded.sort_order;

-- Generic extensible schema. Administrators can extend field_schema without application-code changes.
insert into public.master_definition_registry(group_key,definition_key,definition_name,code_prefix,field_schema,supports_hierarchy,sort_order)
select g.group_key, g.group_key, g.group_name,
 upper(left(regexp_replace(g.group_key,'[^a-zA-Z0-9]','','g'),4)),
 jsonb_build_array(
  jsonb_build_object('key','name','label','Name','type','text','required',true,'unique',true),
  jsonb_build_object('key','short_code','label','Short Code','type','text','required',false,'unique',true),
  jsonb_build_object('key','description','label','Description','type','textarea','required',false),
  jsonb_build_object('key','parent_master_id','label','Parent Master','type','relation','required',false)
 ), true, g.sort_order
from public.master_group_registry g
on conflict (definition_key) do update set definition_name=excluded.definition_name,field_schema=excluded.field_schema,sort_order=excluded.sort_order;

-- Backfill the existing 17-category catalogue into the new engine; source rows remain untouched.
insert into public.master_records(tenant_id,company_id,branch_id,definition_id,master_code,master_name,display_name,description,status,custom_values,created_by,updated_by,created_at,updated_at)
select br.tenant_id,br.company_id,br.branch_id,d.id,br.record_code,
 coalesce(nullif(br.payload->>'name',''),br.record_code),
 coalesce(nullif(br.payload->>'name',''),br.record_code),
 br.payload->>'description',case when br.status='archived' then 'archived' when br.status='inactive' then 'inactive' else 'active' end,
 br.payload,br.created_by,br.updated_by,br.created_at,br.updated_at
from public.business_records br
join public.master_definition_registry d on d.definition_key =
 case lower(coalesce(br.payload->>'master_type',''))
  when 'unit of measure' then 'unit_of_measure' when 'item category' then 'item_category'
  when 'brand' then 'brand' when 'hsn / sac' then 'hsn_sac' when 'tax rate' then 'tax_rate'
  when 'payment terms' then 'payment_terms' when 'currency' then 'currency' when 'country' then 'country'
  when 'state' then 'state' when 'city' then 'city' when 'department' then 'department'
  when 'designation' then 'designation' when 'cost center' then 'cost_center'
  when 'warehouse type' then 'warehouse_type' when 'transport mode' then 'transport_mode'
  when 'document type' then 'document_type' when 'industry' then 'industry_template'
 end
where br.module_key='masters' and br.entity_type='master'
on conflict (tenant_id,company_id,definition_id,master_code) do nothing;

grant select on public.erp_module_registry,public.master_group_registry,public.master_definition_registry to authenticated;
grant select,insert,update,delete on public.master_records,public.master_relationships,public.master_audit_logs,public.master_import_jobs,public.master_export_jobs to authenticated;
