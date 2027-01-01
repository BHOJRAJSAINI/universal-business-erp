create table if not exists public.gst_tax_rates (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  tax_code text not null,
  tax_name text not null,
  tax_type text not null default 'GST' check (tax_type in ('GST','CESS','OTHER')),
  rate numeric(7,3) not null default 0 check (rate >= 0 and rate <= 100),
  cess_rate numeric(7,3) not null default 0 check (cess_rate >= 0 and cess_rate <= 100),
  is_inclusive boolean not null default false,
  effective_from date,
  effective_to date,
  is_active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, company_id, tax_code),
  unique (tenant_id, company_id, id),
  check (effective_to is null or effective_from is null or effective_to >= effective_from)
);

create table if not exists public.gst_hsn_sac_codes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  code text not null,
  description text not null,
  code_type text not null check (code_type in ('HSN','SAC')),
  default_rate numeric(7,3) not null default 0 check (default_rate >= 0 and default_rate <= 100),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, company_id, code_type, code),
  unique (tenant_id, company_id, id)
);

create table if not exists public.gst_transactions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  document_type text not null check (document_type in ('sales_invoice','sales_return','purchase_bill','purchase_return','debit_note','credit_note')),
  document_id uuid,
  document_number text not null,
  document_date date not null,
  party_name text not null,
  party_gstin text,
  place_of_supply text not null,
  supply_type text not null check (supply_type in ('intra_state','inter_state','export','exempt','nil_rated')),
  taxable_value numeric(18,2) not null default 0 check (taxable_value >= 0),
  cgst_amount numeric(18,2) not null default 0 check (cgst_amount >= 0),
  sgst_amount numeric(18,2) not null default 0 check (sgst_amount >= 0),
  igst_amount numeric(18,2) not null default 0 check (igst_amount >= 0),
  cess_amount numeric(18,2) not null default 0 check (cess_amount >= 0),
  total_tax numeric(18,2) generated always as (cgst_amount + sgst_amount + igst_amount + cess_amount) stored,
  invoice_value numeric(18,2) not null default 0 check (invoice_value >= 0),
  filing_period text not null check (filing_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  status text not null default 'draft' check (status in ('draft','posted','cancelled')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  posted_at timestamptz,
  unique (tenant_id, company_id, document_type, document_number)
);

create index if not exists gst_transactions_period_idx on public.gst_transactions(tenant_id, company_id, filing_period, status);
create index if not exists gst_transactions_document_idx on public.gst_transactions(tenant_id, company_id, document_id);
create index if not exists gst_tax_rates_scope_idx on public.gst_tax_rates(tenant_id, company_id, is_active, tax_code);
create index if not exists gst_hsn_sac_scope_idx on public.gst_hsn_sac_codes(tenant_id, company_id, code_type, code);

alter table public.gst_tax_rates enable row level security;
alter table public.gst_hsn_sac_codes enable row level security;
alter table public.gst_transactions enable row level security;

drop policy if exists gst_tax_rates_member_access on public.gst_tax_rates;
create policy gst_tax_rates_member_access on public.gst_tax_rates for all to authenticated
using (exists (select 1 from public.tenant_memberships tm where tm.tenant_id=gst_tax_rates.tenant_id and tm.user_id=auth.uid() and tm.status='active'))
with check (exists (select 1 from public.tenant_memberships tm where tm.tenant_id=gst_tax_rates.tenant_id and tm.user_id=auth.uid() and tm.status='active'));

drop policy if exists gst_hsn_sac_member_access on public.gst_hsn_sac_codes;
create policy gst_hsn_sac_member_access on public.gst_hsn_sac_codes for all to authenticated
using (exists (select 1 from public.tenant_memberships tm where tm.tenant_id=gst_hsn_sac_codes.tenant_id and tm.user_id=auth.uid() and tm.status='active'))
with check (exists (select 1 from public.tenant_memberships tm where tm.tenant_id=gst_hsn_sac_codes.tenant_id and tm.user_id=auth.uid() and tm.status='active'));

drop policy if exists gst_transactions_member_access on public.gst_transactions;
create policy gst_transactions_member_access on public.gst_transactions for all to authenticated
using (exists (select 1 from public.tenant_memberships tm where tm.tenant_id=gst_transactions.tenant_id and tm.user_id=auth.uid() and tm.status='active'))
with check (exists (select 1 from public.tenant_memberships tm where tm.tenant_id=gst_transactions.tenant_id and tm.user_id=auth.uid() and tm.status='active'));

create or replace function public.post_gst_transaction(p_transaction_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_tx public.gst_transactions%rowtype;
begin
  select * into v_tx from public.gst_transactions where id=p_transaction_id for update;
  if not found then raise exception 'GST transaction not found'; end if;
  if not exists (select 1 from public.tenant_memberships tm where tm.tenant_id=v_tx.tenant_id and tm.user_id=auth.uid() and tm.status='active') then
    raise exception 'Not authorized for this tenant';
  end if;
  if v_tx.status='posted' then return jsonb_build_object('ok',true,'already_posted',true,'document_number',v_tx.document_number); end if;
  if v_tx.status <> 'draft' then raise exception 'Only draft GST transactions can be posted'; end if;
  if v_tx.supply_type='intra_state' and v_tx.igst_amount <> 0 then raise exception 'Intra-state supply cannot carry IGST';
  end if;
  if v_tx.supply_type in ('inter_state','export') and (v_tx.cgst_amount <> 0 or v_tx.sgst_amount <> 0) then raise exception 'Inter-state/export supply cannot carry CGST or SGST';
  end if;
  if v_tx.invoice_value <> v_tx.taxable_value + v_tx.cgst_amount + v_tx.sgst_amount + v_tx.igst_amount + v_tx.cess_amount then
    raise exception 'Invoice value does not equal taxable value plus taxes';
  end if;
  update public.gst_transactions set status='posted',posted_at=now() where id=p_transaction_id;
  insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,after_data)
  values(v_tx.tenant_id,auth.uid(),'gst.transaction.post','gst_transaction',p_transaction_id::text,
    jsonb_build_object('document_number',v_tx.document_number,'filing_period',v_tx.filing_period,'invoice_value',v_tx.invoice_value));
  return jsonb_build_object('ok',true,'document_number',v_tx.document_number,'filing_period',v_tx.filing_period);
end; $$;

revoke all on function public.post_gst_transaction(uuid) from public;
grant execute on function public.post_gst_transaction(uuid) to authenticated;
