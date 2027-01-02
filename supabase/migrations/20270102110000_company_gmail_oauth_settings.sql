alter table public.company_integrations drop constraint if exists company_integrations_provider_check;
alter table public.company_integrations add constraint company_integrations_provider_check check (provider in ('maytapi','google_gmail'));
alter table public.company_integrations add column if not exists settings jsonb not null default '{}'::jsonb;
create or replace function public.can_manage_company_integrations(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_tenant_permission(p_tenant_id,'settings.manage');
$$;
revoke all on function public.can_manage_company_integrations(uuid) from public, anon;
grant execute on function public.can_manage_company_integrations(uuid) to authenticated;

create table if not exists public.company_email_logs (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 company_id uuid not null references public.companies(id) on delete cascade,
 provider text not null default 'google_gmail' check(provider='google_gmail'),
 recipient_email text not null,
 subject text not null,
 status text not null check(status in ('sent','failed')),
 provider_message_id text,
 error_message text,
 sent_by uuid references auth.users(id),
 created_at timestamptz not null default now(),
 constraint company_email_logs_company_tenant_fk foreign key(tenant_id,company_id) references public.companies(tenant_id,id) on delete cascade
);
create index if not exists company_email_logs_company_created_idx on public.company_email_logs(company_id,created_at desc);
alter table public.company_email_logs enable row level security;
revoke all on public.company_email_logs from anon;
grant select on public.company_email_logs to authenticated;
drop policy if exists "company email logs read by authorized members" on public.company_email_logs;
create policy "company email logs read by authorized members" on public.company_email_logs for select to authenticated using (
 private.has_tenant_permission(tenant_id,'settings.manage') or private.has_tenant_permission(tenant_id,'crm.manage')
);
