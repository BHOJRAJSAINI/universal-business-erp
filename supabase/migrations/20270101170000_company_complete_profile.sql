alter table public.companies
  add column if not exists company_details jsonb not null default '{}'::jsonb;

comment on column public.companies.company_details is
  'Extended company profile: contact, registration, address, tax, banking and operational details. Tenant-scoped under companies RLS.';
