create unique index if not exists master_records_short_code_scope_uq
on public.master_records(tenant_id,company_id,definition_id,upper(custom_values->>'short_code'))
where nullif(custom_values->>'short_code','') is not null and status <> 'archived';