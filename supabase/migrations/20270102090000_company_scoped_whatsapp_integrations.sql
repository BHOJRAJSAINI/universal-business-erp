create table if not exists public.company_integrations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  provider text not null check (provider in ('maytapi')),
  enabled boolean not null default false,
  encrypted_credentials jsonb not null check (jsonb_typeof(encrypted_credentials)='object'),
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(company_id,provider),
  constraint company_integrations_company_tenant_fk foreign key(tenant_id,company_id) references public.companies(tenant_id,id) on delete cascade
);
create index if not exists company_integrations_tenant_company_idx on public.company_integrations(tenant_id,company_id);
alter table public.company_integrations enable row level security;
revoke all on public.company_integrations from anon;
grant select,insert,update,delete on public.company_integrations to authenticated;
drop policy if exists "company integration read by authorized members" on public.company_integrations;
create policy "company integration read by authorized members" on public.company_integrations for select to authenticated using (
 private.has_tenant_permission(tenant_id,'settings.manage') or private.has_tenant_permission(tenant_id,'crm.manage')
);
drop policy if exists "company integration manage by settings admins" on public.company_integrations;
create policy "company integration manage by settings admins" on public.company_integrations for all to authenticated using (
 private.has_tenant_permission(tenant_id,'settings.manage')
) with check (
 private.has_tenant_permission(tenant_id,'settings.manage')
);
