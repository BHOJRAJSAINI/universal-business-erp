create table if not exists public.finance_accounts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid null references public.branches(id) on delete set null,
  account_code text not null,
  account_name text not null,
  account_type text not null check (account_type in ('Assets','Liabilities','Equity','Income','Expenses')),
  parent_account_id uuid null references public.finance_accounts(id) on delete restrict,
  normal_balance text not null default 'Debit' check (normal_balance in ('Debit','Credit')),
  opening_balance numeric(18,2) not null default 0,
  is_control_account boolean not null default false,
  is_active boolean not null default true,
  created_by uuid null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, company_id, account_code),
  unique (tenant_id, company_id, id)
);

create table if not exists public.finance_journals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid null references public.branches(id) on delete set null,
  journal_no text not null,
  journal_date date not null default current_date,
  voucher_type text not null default 'Journal' check (voucher_type in ('Journal','Contra','Adjustment','Opening')),
  narration text null,
  status text not null default 'draft' check (status in ('draft','posted','cancelled')),
  posted_at timestamptz null,
  created_by uuid null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, company_id, journal_no),
  unique (tenant_id, company_id, id)
);

create table if not exists public.finance_journal_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  company_id uuid not null,
  journal_id uuid not null,
  account_id uuid not null,
  line_no integer not null check (line_no > 0),
  description text null,
  debit numeric(18,2) not null default 0 check (debit >= 0),
  credit numeric(18,2) not null default 0 check (credit >= 0),
  created_at timestamptz not null default now(),
  constraint finance_lines_journal_scope_fk foreign key (tenant_id, company_id, journal_id)
    references public.finance_journals(tenant_id, company_id, id) on delete cascade,
  constraint finance_lines_account_scope_fk foreign key (tenant_id, company_id, account_id)
    references public.finance_accounts(tenant_id, company_id, id) on delete restrict,
  constraint finance_lines_one_side check ((debit > 0 and credit = 0) or (credit > 0 and debit = 0)),
  unique (journal_id, line_no)
);

create index if not exists finance_accounts_scope_idx on public.finance_accounts(tenant_id, company_id, account_code);
create index if not exists finance_journals_scope_date_idx on public.finance_journals(tenant_id, company_id, journal_date desc);
create index if not exists finance_journal_lines_account_idx on public.finance_journal_lines(tenant_id, company_id, account_id);

alter table public.finance_accounts enable row level security;
alter table public.finance_journals enable row level security;
alter table public.finance_journal_lines enable row level security;

drop policy if exists finance_accounts_member_access on public.finance_accounts;
create policy finance_accounts_member_access on public.finance_accounts for all to authenticated
using (exists (select 1 from public.tenant_memberships tm where tm.tenant_id=finance_accounts.tenant_id and tm.user_id=auth.uid() and tm.status='active'))
with check (exists (select 1 from public.tenant_memberships tm where tm.tenant_id=finance_accounts.tenant_id and tm.user_id=auth.uid() and tm.status='active'));

drop policy if exists finance_journals_member_access on public.finance_journals;
create policy finance_journals_member_access on public.finance_journals for all to authenticated
using (exists (select 1 from public.tenant_memberships tm where tm.tenant_id=finance_journals.tenant_id and tm.user_id=auth.uid() and tm.status='active'))
with check (exists (select 1 from public.tenant_memberships tm where tm.tenant_id=finance_journals.tenant_id and tm.user_id=auth.uid() and tm.status='active'));

drop policy if exists finance_lines_member_access on public.finance_journal_lines;
create policy finance_lines_member_access on public.finance_journal_lines for all to authenticated
using (exists (select 1 from public.tenant_memberships tm where tm.tenant_id=finance_journal_lines.tenant_id and tm.user_id=auth.uid() and tm.status='active'))
with check (exists (select 1 from public.tenant_memberships tm where tm.tenant_id=finance_journal_lines.tenant_id and tm.user_id=auth.uid() and tm.status='active'));

create or replace function public.post_finance_journal(p_journal_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_journal public.finance_journals%rowtype;
  v_debit numeric(18,2);
  v_credit numeric(18,2);
  v_count integer;
begin
  select * into v_journal from public.finance_journals where id=p_journal_id for update;
  if not found then raise exception 'Journal not found'; end if;
  if not exists (select 1 from public.tenant_memberships tm where tm.tenant_id=v_journal.tenant_id and tm.user_id=auth.uid() and tm.status='active') then
    raise exception 'Not authorized for this tenant';
  end if;
  if v_journal.status='posted' then
    return jsonb_build_object('ok',true,'already_posted',true,'journal_no',v_journal.journal_no);
  end if;
  if v_journal.status <> 'draft' then raise exception 'Only draft journals can be posted'; end if;
  select count(*), coalesce(sum(debit),0), coalesce(sum(credit),0)
    into v_count,v_debit,v_credit
    from public.finance_journal_lines where journal_id=p_journal_id and tenant_id=v_journal.tenant_id and company_id=v_journal.company_id;
  if v_count < 2 then raise exception 'At least two journal lines are required'; end if;
  if v_debit <= 0 or v_debit <> v_credit then raise exception 'Journal is not balanced: debit % and credit %',v_debit,v_credit; end if;
  if exists (
    select 1 from public.finance_journal_lines l
    join public.finance_accounts a on a.id=l.account_id
    where l.journal_id=p_journal_id and (not a.is_active or a.tenant_id<>v_journal.tenant_id or a.company_id<>v_journal.company_id)
  ) then raise exception 'Journal contains an inactive or out-of-scope account'; end if;
  update public.finance_journals set status='posted',posted_at=now(),updated_at=now() where id=p_journal_id;
  insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,after_data)
  values(v_journal.tenant_id,auth.uid(),'finance.journal.post','finance_journal',p_journal_id::text,
    jsonb_build_object('journal_no',v_journal.journal_no,'debit',v_debit,'credit',v_credit));
  return jsonb_build_object('ok',true,'journal_no',v_journal.journal_no,'debit',v_debit,'credit',v_credit);
end;
$$;

revoke all on function public.post_finance_journal(uuid) from public;
grant execute on function public.post_finance_journal(uuid) to authenticated;
