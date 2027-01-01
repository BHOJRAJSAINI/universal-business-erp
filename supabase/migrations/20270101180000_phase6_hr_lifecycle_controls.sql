-- Phase 6 hardening: enforce HR lifecycle permissions and transitions in PostgreSQL.
-- HR records remain in the tenant/company-scoped business_records table.

drop policy if exists "permitted members read business records" on public.business_records;
create policy "permitted members read business records"
on public.business_records for select to authenticated
using (
  (module_key = 'hr' and (
    private.has_tenant_permission(tenant_id, 'hr.read')
    or private.has_tenant_permission(tenant_id, 'hr.manage')
  ))
  or
  (module_key <> 'hr' and (
    private.has_tenant_permission(tenant_id, 'records.read')
    or private.has_tenant_permission(tenant_id, 'records.manage')
  ))
);

drop policy if exists "permitted members create business records" on public.business_records;
create policy "permitted members create business records"
on public.business_records for insert to authenticated
with check (
  (
    (module_key = 'hr' and private.has_tenant_permission(tenant_id, 'hr.manage'))
    or
    (module_key <> 'hr' and private.has_tenant_permission(tenant_id, 'records.manage'))
  )
  and created_by = (select auth.uid())
  and updated_by = (select auth.uid())
);

drop policy if exists "permitted members update business records" on public.business_records;
create policy "permitted members update business records"
on public.business_records for update to authenticated
using (
  (module_key = 'hr' and private.has_tenant_permission(tenant_id, 'hr.manage'))
  or
  (module_key <> 'hr' and private.has_tenant_permission(tenant_id, 'records.manage'))
)
with check (
  (
    (module_key = 'hr' and private.has_tenant_permission(tenant_id, 'hr.manage'))
    or
    (module_key <> 'hr' and private.has_tenant_permission(tenant_id, 'records.manage'))
  )
  and updated_by = (select auth.uid())
);

drop policy if exists "permitted members delete business records" on public.business_records;
create policy "permitted members delete business records"
on public.business_records for delete to authenticated
using (
  (module_key = 'hr' and private.has_tenant_permission(tenant_id, 'hr.manage'))
  or
  (module_key <> 'hr' and private.has_tenant_permission(tenant_id, 'records.manage'))
);

create or replace function public.enforce_hr_lifecycle_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb;
  v_old jsonb;
  v_status text;
  v_old_status text;
  v_payroll_days numeric;
  v_payable_days numeric;
  v_monthly_gross numeric;
  v_salary numeric;
  v_leave numeric;
  v_additions numeric;
  v_deductions numeric;
  v_shortfall numeric;
  v_employee text;
  v_clearance_keys text[] := array[
    'department_clearance','it_clearance','admin_clearance',
    'finance_clearance','inventory_clearance','hr_clearance'
  ];
  v_key text;
begin
  if tg_op = 'UPDATE' then
    if old.tenant_id is distinct from new.tenant_id
      or old.company_id is distinct from new.company_id
      or old.branch_id is distinct from new.branch_id
      or old.module_key is distinct from new.module_key
      or old.entity_type is distinct from new.entity_type
      or old.record_code is distinct from new.record_code
      or old.created_by is distinct from new.created_by
      or old.created_at is distinct from new.created_at then
      raise exception 'Record scope and identity fields cannot be changed';
    end if;
  end if;

  if new.module_key <> 'hr' and (tg_op <> 'UPDATE' or old.module_key <> 'hr') then
    return new;
  end if;

  if not private.has_tenant_permission(new.tenant_id, 'hr.manage') then
    raise exception 'HR management permission is required';
  end if;

  v_payload := coalesce(new.payload, '{}'::jsonb);
  v_old := case when tg_op = 'UPDATE' then coalesce(old.payload, '{}'::jsonb) else '{}'::jsonb end;

  if new.entity_type = 'attendance' then
    if nullif(v_payload->>'check_in','') is not null and nullif(v_payload->>'check_out','') is not null then
      if (v_payload->>'check_in') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or (v_payload->>'check_out') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
        raise exception 'Attendance check-in/check-out must use HH:MM';
      end if;
      if (v_payload->>'check_in')::time >= (v_payload->>'check_out')::time then
        raise exception 'Check-out must be later than check-in; overnight shifts need a configured shift rule';
      end if;
      if coalesce(nullif(v_payload->>'break_minutes','')::numeric,0) < 0
        or coalesce(nullif(v_payload->>'break_minutes','')::numeric,0) >=
          extract(epoch from ((v_payload->>'check_out')::time - (v_payload->>'check_in')::time))/60 then
        raise exception 'Attendance break duration is invalid';
      end if;
      if round(coalesce(nullif(v_payload->>'total_hours','')::numeric,0),2) <>
        round((extract(epoch from ((v_payload->>'check_out')::time - (v_payload->>'check_in')::time))/60
          - coalesce(nullif(v_payload->>'break_minutes','')::numeric,0))/60,2) then
        raise exception 'Attendance total hours do not match check-in/check-out';
      end if;
    end if;
  elsif new.entity_type = 'leave' then
    if nullif(v_payload->>'from_date','') is not null and nullif(v_payload->>'to_date','') is not null then
      if (v_payload->>'to_date')::date < (v_payload->>'from_date')::date then
        raise exception 'Leave end date cannot be before start date';
      end if;
      if coalesce(nullif(v_payload->>'days','')::numeric,0) <>
        ((v_payload->>'to_date')::date - (v_payload->>'from_date')::date + 1) then
        raise exception 'Leave days do not match the selected inclusive calendar dates';
      end if;
    end if;
    if tg_op = 'INSERT' and coalesce(v_payload->>'approval_status','Pending') <> 'Pending' then
      raise exception 'New leave applications must start in Pending status';
    end if;
  elsif new.entity_type = 'payroll' then
    v_additions :=
      coalesce(nullif(v_payload->>'basic_salary','')::numeric,0)
      + coalesce(nullif(v_payload->>'hra','')::numeric,0)
      + coalesce(nullif(v_payload->>'allowances','')::numeric,0)
      + coalesce(nullif(v_payload->>'overtime','')::numeric,0);
    v_deductions :=
      coalesce(nullif(v_payload->>'pf','')::numeric,0)
      + coalesce(nullif(v_payload->>'esi','')::numeric,0)
      + coalesce(nullif(v_payload->>'tds','')::numeric,0)
      + coalesce(nullif(v_payload->>'other_deductions','')::numeric,0);
    if v_deductions > v_additions then raise exception 'Payroll deductions cannot exceed gross earnings'; end if;
    if round(coalesce(nullif(v_payload->>'gross_earnings','')::numeric,0),2) <> round(v_additions,2)
      or round(coalesce(nullif(v_payload->>'total_deductions','')::numeric,0),2) <> round(v_deductions,2)
      or round(coalesce(nullif(v_payload->>'net_pay','')::numeric,0),2) <> round(v_additions-v_deductions,2) then
      raise exception 'Payroll totals do not match earnings and deductions';
    end if;
  elsif new.entity_type = 'resignation' then
    if nullif(v_payload->>'resignation_date','') is not null
      and nullif(v_payload->>'proposed_last_working_day','') is not null then
      if (v_payload->>'proposed_last_working_day')::date < (v_payload->>'resignation_date')::date then
        raise exception 'Proposed last working day cannot be before resignation date';
      end if;
      v_shortfall := greatest(0,
        coalesce(nullif(v_payload->>'notice_period_days','')::numeric,0)
        - coalesce(nullif(v_payload->>'notice_waived_days','')::numeric,0)
        - ((v_payload->>'proposed_last_working_day')::date - (v_payload->>'resignation_date')::date)
      );
      if coalesce(nullif(v_payload->>'notice_shortfall_days','')::numeric,0) <> v_shortfall then
        raise exception 'Notice shortfall does not match notice period, waiver and served days';
      end if;
    end if;
    if v_payload->>'resignation_status' in ('Accepted','Notice Period','Completed')
      and nullif(v_payload->>'approved_last_working_day','') is null then
      raise exception 'Approved last working day is required before accepting resignation';
    end if;
    if v_payload->>'resignation_status' = 'Completed' then
      v_employee := v_payload->>'employee';
      if not exists (
        select 1 from public.business_records f
        where f.tenant_id=new.tenant_id and f.company_id=new.company_id
          and f.module_key='hr' and f.entity_type='fnf_settlement'
          and f.payload->>'employee'=v_employee
          and f.payload->>'approval_status'='Paid'
      ) then
        raise exception 'Resignation cannot be completed until the employee Full & Final settlement is Paid';
      end if;
    end if;
  elsif new.entity_type = 'exit_clearance' then
    if v_payload->>'noc_status' = 'Issued' then
      foreach v_key in array v_clearance_keys loop
        if coalesce(v_payload->>v_key,'') not in ('Cleared','Not Applicable') then
          raise exception 'NOC cannot be issued until all exit clearance items are Cleared or Not Applicable';
        end if;
      end loop;
    end if;
  elsif new.entity_type = 'fnf_settlement' then
    v_status := coalesce(v_payload->>'approval_status','Draft');
    v_old_status := coalesce(v_old->>'approval_status','Draft');

    if v_status in ('Pending Approval','Approved','Paid','Rejected') then
      foreach v_key in array v_clearance_keys loop
        if coalesce(v_payload->>v_key,'') not in ('Cleared','Not Applicable') then
          raise exception 'Full & Final settlement requires all six exit clearances to be Cleared or Not Applicable';
        end if;
      end loop;

      v_payroll_days := coalesce(nullif(v_payload->>'payroll_days','')::numeric,0);
      v_payable_days := coalesce(nullif(v_payload->>'payable_days','')::numeric,0);
      v_monthly_gross := coalesce(nullif(v_payload->>'monthly_gross_salary','')::numeric,0);
      if v_payroll_days <= 0 or v_payable_days <= 0 or v_payable_days > v_payroll_days or v_monthly_gross <= 0 then
        raise exception 'Valid monthly gross salary, payroll days and payable days are required for Full & Final';
      end if;
      v_salary := v_monthly_gross / v_payroll_days * v_payable_days;
      v_leave := coalesce(nullif(v_payload->>'leave_balance_days','')::numeric,0)
        * coalesce(nullif(v_payload->>'leave_encashment_rate','')::numeric,0);
      v_additions := v_salary + v_leave
        + coalesce(nullif(v_payload->>'salary_arrears','')::numeric,0)
        + coalesce(nullif(v_payload->>'incentives_bonus','')::numeric,0)
        + coalesce(nullif(v_payload->>'reimbursements','')::numeric,0)
        + coalesce(nullif(v_payload->>'gratuity_amount','')::numeric,0)
        + coalesce(nullif(v_payload->>'other_additions','')::numeric,0);
      v_deductions :=
        coalesce(nullif(v_payload->>'notice_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'salary_advance_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'loan_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'asset_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'pf_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'esi_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'tds_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'other_deductions','')::numeric,0);
      if v_deductions > v_additions then raise exception 'Full & Final deductions cannot exceed gross settlement'; end if;
      if round(coalesce(nullif(v_payload->>'salary_payable','')::numeric,0),2) <> round(v_salary,2)
        or round(coalesce(nullif(v_payload->>'leave_encashment','')::numeric,0),2) <> round(v_leave,2)
        or round(coalesce(nullif(v_payload->>'gross_settlement','')::numeric,0),2) <> round(v_additions,2)
        or round(coalesce(nullif(v_payload->>'total_deductions','')::numeric,0),2) <> round(v_deductions,2)
        or round(coalesce(nullif(v_payload->>'net_settlement','')::numeric,0),2) <> round(v_additions-v_deductions,2) then
        raise exception 'Full & Final totals do not match the supplied salary, additions and recoveries';
      end if;
    end if;

    if v_status = 'Approved' then
      if v_old_status <> 'Pending Approval' and v_old_status <> 'Approved' then
        raise exception 'Full & Final must be submitted for approval before it can be approved';
      end if;
      if not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Finance management permission is required to approve Full & Final';
      end if;
      if nullif(v_payload->>'approved_by','') is null then raise exception 'Approved By is required'; end if;
    elsif v_status = 'Paid' then
      if v_old_status <> 'Approved' and v_old_status <> 'Paid' then
        raise exception 'Full & Final must be approved before it can be marked Paid';
      end if;
      if not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Finance management permission is required to mark Full & Final Paid';
      end if;
      if nullif(v_payload->>'approved_by','') is null
        or nullif(v_payload->>'payment_date','') is null
        or nullif(v_payload->>'payment_reference','') is null then
        raise exception 'Approver, payment date and payment reference are required before marking Paid';
      end if;
    elsif v_status = 'Rejected' then
      if v_old_status <> 'Pending Approval' or not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Only Finance can reject a submitted Full & Final settlement';
      end if;
    elsif v_status = 'Pending Approval' and v_old_status not in ('Draft','Pending Approval') then
      raise exception 'Invalid Full & Final approval transition';
    end if;

    if tg_op = 'UPDATE' and v_old_status = 'Paid' then
      if (v_payload - 'employee_acknowledgement' - 'settlement_notes')
        is distinct from (v_old - 'employee_acknowledgement' - 'settlement_notes') then
        raise exception 'Paid Full & Final financial details are locked';
      end if;
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists enforce_hr_lifecycle_record on public.business_records;
create trigger enforce_hr_lifecycle_record
before insert or update on public.business_records
for each row execute function public.enforce_hr_lifecycle_record();

create or replace function public.audit_hr_lifecycle_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.module_key = 'hr' then
      insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,after_data)
      values(new.tenant_id,auth.uid(),'hr.record.created','hr_'||new.entity_type,new.id::text,
        jsonb_build_object('record_code',new.record_code,'status',new.status,'payload',new.payload));
    end if;
    return new;
  end if;
  if new.module_key = 'hr' and (
    new.payload is distinct from old.payload or new.status is distinct from old.status
  ) then
    insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,before_data,after_data)
    values(new.tenant_id,auth.uid(),'hr.record.updated','hr_'||new.entity_type,new.id::text,
      jsonb_build_object('record_code',old.record_code,'status',old.status,'payload',old.payload),
      jsonb_build_object('record_code',new.record_code,'status',new.status,'payload',new.payload));
  end if;
  return new;
end;
$$;

drop trigger if exists audit_hr_lifecycle_record on public.business_records;
create trigger audit_hr_lifecycle_record
after insert or update on public.business_records
for each row execute function public.audit_hr_lifecycle_record();

revoke all on function public.enforce_hr_lifecycle_record() from public;
revoke all on function public.audit_hr_lifecycle_record() from public;

        or (v_payload->>'check_out') !~ '^[0-2][0-9]:[0-5][0-9]$' then
        raise exception 'Attendance check-in/check-out must use HH:MM';
      end if;
      if (v_payload->>'check_in')::time >= (v_payload->>'check_out')::time then
        raise exception 'Check-out must be later than check-in; overnight shifts need a configured shift rule';
      end if;
      if coalesce(nullif(v_payload->>'break_minutes','')::numeric,0) < 0
        or coalesce(nullif(v_payload->>'break_minutes','')::numeric,0) >=
          extract(epoch from ((v_payload->>'check_out')::time - (v_payload->>'check_in')::time))/60 then
        raise exception 'Attendance break duration is invalid';
      end if;
      if round(coalesce(nullif(v_payload->>'total_hours','')::numeric,0),2) <>
        round((extract(epoch from ((v_payload->>'check_out')::time - (v_payload->>'check_in')::time))/60
          - coalesce(nullif(v_payload->>'break_minutes','')::numeric,0))/60,2) then
        raise exception 'Attendance total hours do not match check-in/check-out';
      end if;
    end if;
  elsif new.entity_type = 'leave' then
    if nullif(v_payload->>'from_date','') is not null and nullif(v_payload->>'to_date','') is not null then
      if (v_payload->>'to_date')::date < (v_payload->>'from_date')::date then
        raise exception 'Leave end date cannot be before start date';
      end if;
      if coalesce(nullif(v_payload->>'days','')::numeric,0) <>
        ((v_payload->>'to_date')::date - (v_payload->>'from_date')::date + 1) then
        raise exception 'Leave days do not match the selected inclusive calendar dates';
      end if;
    end if;
    if tg_op = 'INSERT' and coalesce(v_payload->>'approval_status','Pending') <> 'Pending' then
      raise exception 'New leave applications must start in Pending status';
    end if;
  elsif new.entity_type = 'payroll' then
    v_additions :=
      coalesce(nullif(v_payload->>'basic_salary','')::numeric,0)
      + coalesce(nullif(v_payload->>'hra','')::numeric,0)
      + coalesce(nullif(v_payload->>'allowances','')::numeric,0)
      + coalesce(nullif(v_payload->>'overtime','')::numeric,0);
    v_deductions :=
      coalesce(nullif(v_payload->>'pf','')::numeric,0)
      + coalesce(nullif(v_payload->>'esi','')::numeric,0)
      + coalesce(nullif(v_payload->>'tds','')::numeric,0)
      + coalesce(nullif(v_payload->>'other_deductions','')::numeric,0);
    if v_deductions > v_additions then raise exception 'Payroll deductions cannot exceed gross earnings'; end if;
    if round(coalesce(nullif(v_payload->>'gross_earnings','')::numeric,0),2) <> round(v_additions,2)
      or round(coalesce(nullif(v_payload->>'total_deductions','')::numeric,0),2) <> round(v_deductions,2)
      or round(coalesce(nullif(v_payload->>'net_pay','')::numeric,0),2) <> round(v_additions-v_deductions,2) then
      raise exception 'Payroll totals do not match earnings and deductions';
    end if;
  elsif new.entity_type = 'resignation' then
    if nullif(v_payload->>'resignation_date','') is not null
      and nullif(v_payload->>'proposed_last_working_day','') is not null then
      if (v_payload->>'proposed_last_working_day')::date < (v_payload->>'resignation_date')::date then
        raise exception 'Proposed last working day cannot be before resignation date';
      end if;
      v_shortfall := greatest(0,
        coalesce(nullif(v_payload->>'notice_period_days','')::numeric,0)
        - coalesce(nullif(v_payload->>'notice_waived_days','')::numeric,0)
        - ((v_payload->>'proposed_last_working_day')::date - (v_payload->>'resignation_date')::date)
      );
      if coalesce(nullif(v_payload->>'notice_shortfall_days','')::numeric,0) <> v_shortfall then
        raise exception 'Notice shortfall does not match notice period, waiver and served days';
      end if;
    end if;
    if v_payload->>'resignation_status' in ('Accepted','Notice Period','Completed')
      and nullif(v_payload->>'approved_last_working_day','') is null then
      raise exception 'Approved last working day is required before accepting resignation';
    end if;
    if v_payload->>'resignation_status' = 'Completed' then
      v_employee := v_payload->>'employee';
      if not exists (
        select 1 from public.business_records f
        where f.tenant_id=new.tenant_id and f.company_id=new.company_id
          and f.module_key='hr' and f.entity_type='fnf_settlement'
          and f.payload->>'employee'=v_employee
          and f.payload->>'approval_status'='Paid'
      ) then
        raise exception 'Resignation cannot be completed until the employee Full & Final settlement is Paid';
      end if;
    end if;
  elsif new.entity_type = 'exit_clearance' then
    if v_payload->>'noc_status' = 'Issued' then
      foreach v_key in array v_clearance_keys loop
        if coalesce(v_payload->>v_key,'') not in ('Cleared','Not Applicable') then
          raise exception 'NOC cannot be issued until all exit clearance items are Cleared or Not Applicable';
        end if;
      end loop;
    end if;
  elsif new.entity_type = 'fnf_settlement' then
    v_status := coalesce(v_payload->>'approval_status','Draft');
    v_old_status := coalesce(v_old->>'approval_status','Draft');

    if v_status in ('Pending Approval','Approved','Paid','Rejected') then
      foreach v_key in array v_clearance_keys loop
        if coalesce(v_payload->>v_key,'') not in ('Cleared','Not Applicable') then
          raise exception 'Full & Final settlement requires all six exit clearances to be Cleared or Not Applicable';
        end if;
      end loop;

      v_payroll_days := coalesce(nullif(v_payload->>'payroll_days','')::numeric,0);
      v_payable_days := coalesce(nullif(v_payload->>'payable_days','')::numeric,0);
      v_monthly_gross := coalesce(nullif(v_payload->>'monthly_gross_salary','')::numeric,0);
      if v_payroll_days <= 0 or v_payable_days <= 0 or v_payable_days > v_payroll_days or v_monthly_gross <= 0 then
        raise exception 'Valid monthly gross salary, payroll days and payable days are required for Full & Final';
      end if;
      v_salary := v_monthly_gross / v_payroll_days * v_payable_days;
      v_leave := coalesce(nullif(v_payload->>'leave_balance_days','')::numeric,0)
        * coalesce(nullif(v_payload->>'leave_encashment_rate','')::numeric,0);
      v_additions := v_salary + v_leave
        + coalesce(nullif(v_payload->>'salary_arrears','')::numeric,0)
        + coalesce(nullif(v_payload->>'incentives_bonus','')::numeric,0)
        + coalesce(nullif(v_payload->>'reimbursements','')::numeric,0)
        + coalesce(nullif(v_payload->>'gratuity_amount','')::numeric,0)
        + coalesce(nullif(v_payload->>'other_additions','')::numeric,0);
      v_deductions :=
        coalesce(nullif(v_payload->>'notice_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'salary_advance_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'loan_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'asset_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'pf_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'esi_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'tds_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'other_deductions','')::numeric,0);
      if v_deductions > v_additions then raise exception 'Full & Final deductions cannot exceed gross settlement'; end if;
      if round(coalesce(nullif(v_payload->>'salary_payable','')::numeric,0),2) <> round(v_salary,2)
        or round(coalesce(nullif(v_payload->>'leave_encashment','')::numeric,0),2) <> round(v_leave,2)
        or round(coalesce(nullif(v_payload->>'gross_settlement','')::numeric,0),2) <> round(v_additions,2)
        or round(coalesce(nullif(v_payload->>'total_deductions','')::numeric,0),2) <> round(v_deductions,2)
        or round(coalesce(nullif(v_payload->>'net_settlement','')::numeric,0),2) <> round(v_additions-v_deductions,2) then
        raise exception 'Full & Final totals do not match the supplied salary, additions and recoveries';
      end if;
    end if;

    if v_status = 'Approved' then
      if v_old_status <> 'Pending Approval' and v_old_status <> 'Approved' then
        raise exception 'Full & Final must be submitted for approval before it can be approved';
      end if;
      if not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Finance management permission is required to approve Full & Final';
      end if;
      if nullif(v_payload->>'approved_by','') is null then raise exception 'Approved By is required'; end if;
    elsif v_status = 'Paid' then
      if v_old_status <> 'Approved' and v_old_status <> 'Paid' then
        raise exception 'Full & Final must be approved before it can be marked Paid';
      end if;
      if not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Finance management permission is required to mark Full & Final Paid';
      end if;
      if nullif(v_payload->>'approved_by','') is null
        or nullif(v_payload->>'payment_date','') is null
        or nullif(v_payload->>'payment_reference','') is null then
        raise exception 'Approver, payment date and payment reference are required before marking Paid';
      end if;
    elsif v_status = 'Rejected' then
      if v_old_status <> 'Pending Approval' or not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Only Finance can reject a submitted Full & Final settlement';
      end if;
    elsif v_status = 'Pending Approval' and v_old_status not in ('Draft','Pending Approval') then
      raise exception 'Invalid Full & Final approval transition';
    end if;

    if tg_op = 'UPDATE' and v_old_status = 'Paid' then
      if (v_payload - 'employee_acknowledgement' - 'settlement_notes')
        is distinct from (v_old - 'employee_acknowledgement' - 'settlement_notes') then
        raise exception 'Paid Full & Final financial details are locked';
      end if;
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists enforce_hr_lifecycle_record on public.business_records;
create trigger enforce_hr_lifecycle_record
before insert or update on public.business_records
for each row execute function public.enforce_hr_lifecycle_record();

create or replace function public.audit_hr_lifecycle_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.module_key = 'hr' then
      insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,after_data)
      values(new.tenant_id,auth.uid(),'hr.record.created','hr_'||new.entity_type,new.id::text,
        jsonb_build_object('record_code',new.record_code,'status',new.status,'payload',new.payload));
    end if;
    return new;
  end if;
  if new.module_key = 'hr' and (
    new.payload is distinct from old.payload or new.status is distinct from old.status
  ) then
    insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,before_data,after_data)
    values(new.tenant_id,auth.uid(),'hr.record.updated','hr_'||new.entity_type,new.id::text,
      jsonb_build_object('record_code',old.record_code,'status',old.status,'payload',old.payload),
      jsonb_build_object('record_code',new.record_code,'status',new.status,'payload',new.payload));
  end if;
  return new;
end;
$$;

drop trigger if exists audit_hr_lifecycle_record on public.business_records;
create trigger audit_hr_lifecycle_record
after insert or update on public.business_records
for each row execute function public.audit_hr_lifecycle_record();

revoke all on function public.enforce_hr_lifecycle_record() from public;
revoke all on function public.audit_hr_lifecycle_record() from public;

        or (v_payload->>'check_out') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]
        raise exception 'Attendance check-in/check-out must use HH:MM';
      end if;
      if (v_payload->>'check_in')::time >= (v_payload->>'check_out')::time then
        raise exception 'Check-out must be later than check-in; overnight shifts need a configured shift rule';
      end if;
      if coalesce(nullif(v_payload->>'break_minutes','')::numeric,0) < 0
        or coalesce(nullif(v_payload->>'break_minutes','')::numeric,0) >=
          extract(epoch from ((v_payload->>'check_out')::time - (v_payload->>'check_in')::time))/60 then
        raise exception 'Attendance break duration is invalid';
      end if;
      if round(coalesce(nullif(v_payload->>'total_hours','')::numeric,0),2) <>
        round((extract(epoch from ((v_payload->>'check_out')::time - (v_payload->>'check_in')::time))/60
          - coalesce(nullif(v_payload->>'break_minutes','')::numeric,0))/60,2) then
        raise exception 'Attendance total hours do not match check-in/check-out';
      end if;
    end if;
  elsif new.entity_type = 'leave' then
    if nullif(v_payload->>'from_date','') is not null and nullif(v_payload->>'to_date','') is not null then
      if (v_payload->>'to_date')::date < (v_payload->>'from_date')::date then
        raise exception 'Leave end date cannot be before start date';
      end if;
      if coalesce(nullif(v_payload->>'days','')::numeric,0) <>
        ((v_payload->>'to_date')::date - (v_payload->>'from_date')::date + 1) then
        raise exception 'Leave days do not match the selected inclusive calendar dates';
      end if;
    end if;
    if tg_op = 'INSERT' and coalesce(v_payload->>'approval_status','Pending') <> 'Pending' then
      raise exception 'New leave applications must start in Pending status';
    end if;
  elsif new.entity_type = 'payroll' then
    v_additions :=
      coalesce(nullif(v_payload->>'basic_salary','')::numeric,0)
      + coalesce(nullif(v_payload->>'hra','')::numeric,0)
      + coalesce(nullif(v_payload->>'allowances','')::numeric,0)
      + coalesce(nullif(v_payload->>'overtime','')::numeric,0);
    v_deductions :=
      coalesce(nullif(v_payload->>'pf','')::numeric,0)
      + coalesce(nullif(v_payload->>'esi','')::numeric,0)
      + coalesce(nullif(v_payload->>'tds','')::numeric,0)
      + coalesce(nullif(v_payload->>'other_deductions','')::numeric,0);
    if v_deductions > v_additions then raise exception 'Payroll deductions cannot exceed gross earnings'; end if;
    if round(coalesce(nullif(v_payload->>'gross_earnings','')::numeric,0),2) <> round(v_additions,2)
      or round(coalesce(nullif(v_payload->>'total_deductions','')::numeric,0),2) <> round(v_deductions,2)
      or round(coalesce(nullif(v_payload->>'net_pay','')::numeric,0),2) <> round(v_additions-v_deductions,2) then
      raise exception 'Payroll totals do not match earnings and deductions';
    end if;
  elsif new.entity_type = 'resignation' then
    if nullif(v_payload->>'resignation_date','') is not null
      and nullif(v_payload->>'proposed_last_working_day','') is not null then
      if (v_payload->>'proposed_last_working_day')::date < (v_payload->>'resignation_date')::date then
        raise exception 'Proposed last working day cannot be before resignation date';
      end if;
      v_shortfall := greatest(0,
        coalesce(nullif(v_payload->>'notice_period_days','')::numeric,0)
        - coalesce(nullif(v_payload->>'notice_waived_days','')::numeric,0)
        - ((v_payload->>'proposed_last_working_day')::date - (v_payload->>'resignation_date')::date)
      );
      if coalesce(nullif(v_payload->>'notice_shortfall_days','')::numeric,0) <> v_shortfall then
        raise exception 'Notice shortfall does not match notice period, waiver and served days';
      end if;
    end if;
    if v_payload->>'resignation_status' in ('Accepted','Notice Period','Completed')
      and nullif(v_payload->>'approved_last_working_day','') is null then
      raise exception 'Approved last working day is required before accepting resignation';
    end if;
    if v_payload->>'resignation_status' = 'Completed' then
      v_employee := v_payload->>'employee';
      if not exists (
        select 1 from public.business_records f
        where f.tenant_id=new.tenant_id and f.company_id=new.company_id
          and f.module_key='hr' and f.entity_type='fnf_settlement'
          and f.payload->>'employee'=v_employee
          and f.payload->>'approval_status'='Paid'
      ) then
        raise exception 'Resignation cannot be completed until the employee Full & Final settlement is Paid';
      end if;
    end if;
  elsif new.entity_type = 'exit_clearance' then
    if v_payload->>'noc_status' = 'Issued' then
      foreach v_key in array v_clearance_keys loop
        if coalesce(v_payload->>v_key,'') not in ('Cleared','Not Applicable') then
          raise exception 'NOC cannot be issued until all exit clearance items are Cleared or Not Applicable';
        end if;
      end loop;
    end if;
  elsif new.entity_type = 'fnf_settlement' then
    v_status := coalesce(v_payload->>'approval_status','Draft');
    v_old_status := coalesce(v_old->>'approval_status','Draft');

    if v_status in ('Pending Approval','Approved','Paid','Rejected') then
      foreach v_key in array v_clearance_keys loop
        if coalesce(v_payload->>v_key,'') not in ('Cleared','Not Applicable') then
          raise exception 'Full & Final settlement requires all six exit clearances to be Cleared or Not Applicable';
        end if;
      end loop;

      v_payroll_days := coalesce(nullif(v_payload->>'payroll_days','')::numeric,0);
      v_payable_days := coalesce(nullif(v_payload->>'payable_days','')::numeric,0);
      v_monthly_gross := coalesce(nullif(v_payload->>'monthly_gross_salary','')::numeric,0);
      if v_payroll_days <= 0 or v_payable_days <= 0 or v_payable_days > v_payroll_days or v_monthly_gross <= 0 then
        raise exception 'Valid monthly gross salary, payroll days and payable days are required for Full & Final';
      end if;
      v_salary := v_monthly_gross / v_payroll_days * v_payable_days;
      v_leave := coalesce(nullif(v_payload->>'leave_balance_days','')::numeric,0)
        * coalesce(nullif(v_payload->>'leave_encashment_rate','')::numeric,0);
      v_additions := v_salary + v_leave
        + coalesce(nullif(v_payload->>'salary_arrears','')::numeric,0)
        + coalesce(nullif(v_payload->>'incentives_bonus','')::numeric,0)
        + coalesce(nullif(v_payload->>'reimbursements','')::numeric,0)
        + coalesce(nullif(v_payload->>'gratuity_amount','')::numeric,0)
        + coalesce(nullif(v_payload->>'other_additions','')::numeric,0);
      v_deductions :=
        coalesce(nullif(v_payload->>'notice_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'salary_advance_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'loan_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'asset_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'pf_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'esi_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'tds_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'other_deductions','')::numeric,0);
      if v_deductions > v_additions then raise exception 'Full & Final deductions cannot exceed gross settlement'; end if;
      if round(coalesce(nullif(v_payload->>'salary_payable','')::numeric,0),2) <> round(v_salary,2)
        or round(coalesce(nullif(v_payload->>'leave_encashment','')::numeric,0),2) <> round(v_leave,2)
        or round(coalesce(nullif(v_payload->>'gross_settlement','')::numeric,0),2) <> round(v_additions,2)
        or round(coalesce(nullif(v_payload->>'total_deductions','')::numeric,0),2) <> round(v_deductions,2)
        or round(coalesce(nullif(v_payload->>'net_settlement','')::numeric,0),2) <> round(v_additions-v_deductions,2) then
        raise exception 'Full & Final totals do not match the supplied salary, additions and recoveries';
      end if;
    end if;

    if v_status = 'Approved' then
      if v_old_status <> 'Pending Approval' and v_old_status <> 'Approved' then
        raise exception 'Full & Final must be submitted for approval before it can be approved';
      end if;
      if not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Finance management permission is required to approve Full & Final';
      end if;
      if nullif(v_payload->>'approved_by','') is null then raise exception 'Approved By is required'; end if;
    elsif v_status = 'Paid' then
      if v_old_status <> 'Approved' and v_old_status <> 'Paid' then
        raise exception 'Full & Final must be approved before it can be marked Paid';
      end if;
      if not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Finance management permission is required to mark Full & Final Paid';
      end if;
      if nullif(v_payload->>'approved_by','') is null
        or nullif(v_payload->>'payment_date','') is null
        or nullif(v_payload->>'payment_reference','') is null then
        raise exception 'Approver, payment date and payment reference are required before marking Paid';
      end if;
    elsif v_status = 'Rejected' then
      if v_old_status <> 'Pending Approval' or not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Only Finance can reject a submitted Full & Final settlement';
      end if;
    elsif v_status = 'Pending Approval' and v_old_status not in ('Draft','Pending Approval') then
      raise exception 'Invalid Full & Final approval transition';
    end if;

    if tg_op = 'UPDATE' and v_old_status = 'Paid' then
      if (v_payload - 'employee_acknowledgement' - 'settlement_notes')
        is distinct from (v_old - 'employee_acknowledgement' - 'settlement_notes') then
        raise exception 'Paid Full & Final financial details are locked';
      end if;
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists enforce_hr_lifecycle_record on public.business_records;
create trigger enforce_hr_lifecycle_record
before insert or update on public.business_records
for each row execute function public.enforce_hr_lifecycle_record();

create or replace function public.audit_hr_lifecycle_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.module_key = 'hr' then
      insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,after_data)
      values(new.tenant_id,auth.uid(),'hr.record.created','hr_'||new.entity_type,new.id::text,
        jsonb_build_object('record_code',new.record_code,'status',new.status,'payload',new.payload));
    end if;
    return new;
  end if;
  if new.module_key = 'hr' and (
    new.payload is distinct from old.payload or new.status is distinct from old.status
  ) then
    insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,before_data,after_data)
    values(new.tenant_id,auth.uid(),'hr.record.updated','hr_'||new.entity_type,new.id::text,
      jsonb_build_object('record_code',old.record_code,'status',old.status,'payload',old.payload),
      jsonb_build_object('record_code',new.record_code,'status',new.status,'payload',new.payload));
  end if;
  return new;
end;
$$;

drop trigger if exists audit_hr_lifecycle_record on public.business_records;
create trigger audit_hr_lifecycle_record
after insert or update on public.business_records
for each row execute function public.audit_hr_lifecycle_record();

revoke all on function public.enforce_hr_lifecycle_record() from public;
revoke all on function public.audit_hr_lifecycle_record() from public;

        or (v_payload->>'check_out') !~ '^[0-2][0-9]:[0-5][0-9]$' then
        raise exception 'Attendance check-in/check-out must use HH:MM';
      end if;
      if (v_payload->>'check_in')::time >= (v_payload->>'check_out')::time then
        raise exception 'Check-out must be later than check-in; overnight shifts need a configured shift rule';
      end if;
      if coalesce(nullif(v_payload->>'break_minutes','')::numeric,0) < 0
        or coalesce(nullif(v_payload->>'break_minutes','')::numeric,0) >=
          extract(epoch from ((v_payload->>'check_out')::time - (v_payload->>'check_in')::time))/60 then
        raise exception 'Attendance break duration is invalid';
      end if;
      if round(coalesce(nullif(v_payload->>'total_hours','')::numeric,0),2) <>
        round((extract(epoch from ((v_payload->>'check_out')::time - (v_payload->>'check_in')::time))/60
          - coalesce(nullif(v_payload->>'break_minutes','')::numeric,0))/60,2) then
        raise exception 'Attendance total hours do not match check-in/check-out';
      end if;
    end if;
  elsif new.entity_type = 'leave' then
    if nullif(v_payload->>'from_date','') is not null and nullif(v_payload->>'to_date','') is not null then
      if (v_payload->>'to_date')::date < (v_payload->>'from_date')::date then
        raise exception 'Leave end date cannot be before start date';
      end if;
      if coalesce(nullif(v_payload->>'days','')::numeric,0) <>
        ((v_payload->>'to_date')::date - (v_payload->>'from_date')::date + 1) then
        raise exception 'Leave days do not match the selected inclusive calendar dates';
      end if;
    end if;
    if tg_op = 'INSERT' and coalesce(v_payload->>'approval_status','Pending') <> 'Pending' then
      raise exception 'New leave applications must start in Pending status';
    end if;
  elsif new.entity_type = 'payroll' then
    v_additions :=
      coalesce(nullif(v_payload->>'basic_salary','')::numeric,0)
      + coalesce(nullif(v_payload->>'hra','')::numeric,0)
      + coalesce(nullif(v_payload->>'allowances','')::numeric,0)
      + coalesce(nullif(v_payload->>'overtime','')::numeric,0);
    v_deductions :=
      coalesce(nullif(v_payload->>'pf','')::numeric,0)
      + coalesce(nullif(v_payload->>'esi','')::numeric,0)
      + coalesce(nullif(v_payload->>'tds','')::numeric,0)
      + coalesce(nullif(v_payload->>'other_deductions','')::numeric,0);
    if v_deductions > v_additions then raise exception 'Payroll deductions cannot exceed gross earnings'; end if;
    if round(coalesce(nullif(v_payload->>'gross_earnings','')::numeric,0),2) <> round(v_additions,2)
      or round(coalesce(nullif(v_payload->>'total_deductions','')::numeric,0),2) <> round(v_deductions,2)
      or round(coalesce(nullif(v_payload->>'net_pay','')::numeric,0),2) <> round(v_additions-v_deductions,2) then
      raise exception 'Payroll totals do not match earnings and deductions';
    end if;
  elsif new.entity_type = 'resignation' then
    if nullif(v_payload->>'resignation_date','') is not null
      and nullif(v_payload->>'proposed_last_working_day','') is not null then
      if (v_payload->>'proposed_last_working_day')::date < (v_payload->>'resignation_date')::date then
        raise exception 'Proposed last working day cannot be before resignation date';
      end if;
      v_shortfall := greatest(0,
        coalesce(nullif(v_payload->>'notice_period_days','')::numeric,0)
        - coalesce(nullif(v_payload->>'notice_waived_days','')::numeric,0)
        - ((v_payload->>'proposed_last_working_day')::date - (v_payload->>'resignation_date')::date)
      );
      if coalesce(nullif(v_payload->>'notice_shortfall_days','')::numeric,0) <> v_shortfall then
        raise exception 'Notice shortfall does not match notice period, waiver and served days';
      end if;
    end if;
    if v_payload->>'resignation_status' in ('Accepted','Notice Period','Completed')
      and nullif(v_payload->>'approved_last_working_day','') is null then
      raise exception 'Approved last working day is required before accepting resignation';
    end if;
    if v_payload->>'resignation_status' = 'Completed' then
      v_employee := v_payload->>'employee';
      if not exists (
        select 1 from public.business_records f
        where f.tenant_id=new.tenant_id and f.company_id=new.company_id
          and f.module_key='hr' and f.entity_type='fnf_settlement'
          and f.payload->>'employee'=v_employee
          and f.payload->>'approval_status'='Paid'
      ) then
        raise exception 'Resignation cannot be completed until the employee Full & Final settlement is Paid';
      end if;
    end if;
  elsif new.entity_type = 'exit_clearance' then
    if v_payload->>'noc_status' = 'Issued' then
      foreach v_key in array v_clearance_keys loop
        if coalesce(v_payload->>v_key,'') not in ('Cleared','Not Applicable') then
          raise exception 'NOC cannot be issued until all exit clearance items are Cleared or Not Applicable';
        end if;
      end loop;
    end if;
  elsif new.entity_type = 'fnf_settlement' then
    v_status := coalesce(v_payload->>'approval_status','Draft');
    v_old_status := coalesce(v_old->>'approval_status','Draft');

    if v_status in ('Pending Approval','Approved','Paid','Rejected') then
      foreach v_key in array v_clearance_keys loop
        if coalesce(v_payload->>v_key,'') not in ('Cleared','Not Applicable') then
          raise exception 'Full & Final settlement requires all six exit clearances to be Cleared or Not Applicable';
        end if;
      end loop;

      v_payroll_days := coalesce(nullif(v_payload->>'payroll_days','')::numeric,0);
      v_payable_days := coalesce(nullif(v_payload->>'payable_days','')::numeric,0);
      v_monthly_gross := coalesce(nullif(v_payload->>'monthly_gross_salary','')::numeric,0);
      if v_payroll_days <= 0 or v_payable_days <= 0 or v_payable_days > v_payroll_days or v_monthly_gross <= 0 then
        raise exception 'Valid monthly gross salary, payroll days and payable days are required for Full & Final';
      end if;
      v_salary := v_monthly_gross / v_payroll_days * v_payable_days;
      v_leave := coalesce(nullif(v_payload->>'leave_balance_days','')::numeric,0)
        * coalesce(nullif(v_payload->>'leave_encashment_rate','')::numeric,0);
      v_additions := v_salary + v_leave
        + coalesce(nullif(v_payload->>'salary_arrears','')::numeric,0)
        + coalesce(nullif(v_payload->>'incentives_bonus','')::numeric,0)
        + coalesce(nullif(v_payload->>'reimbursements','')::numeric,0)
        + coalesce(nullif(v_payload->>'gratuity_amount','')::numeric,0)
        + coalesce(nullif(v_payload->>'other_additions','')::numeric,0);
      v_deductions :=
        coalesce(nullif(v_payload->>'notice_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'salary_advance_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'loan_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'asset_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'pf_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'esi_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'tds_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'other_deductions','')::numeric,0);
      if v_deductions > v_additions then raise exception 'Full & Final deductions cannot exceed gross settlement'; end if;
      if round(coalesce(nullif(v_payload->>'salary_payable','')::numeric,0),2) <> round(v_salary,2)
        or round(coalesce(nullif(v_payload->>'leave_encashment','')::numeric,0),2) <> round(v_leave,2)
        or round(coalesce(nullif(v_payload->>'gross_settlement','')::numeric,0),2) <> round(v_additions,2)
        or round(coalesce(nullif(v_payload->>'total_deductions','')::numeric,0),2) <> round(v_deductions,2)
        or round(coalesce(nullif(v_payload->>'net_settlement','')::numeric,0),2) <> round(v_additions-v_deductions,2) then
        raise exception 'Full & Final totals do not match the supplied salary, additions and recoveries';
      end if;
    end if;

    if v_status = 'Approved' then
      if v_old_status <> 'Pending Approval' and v_old_status <> 'Approved' then
        raise exception 'Full & Final must be submitted for approval before it can be approved';
      end if;
      if not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Finance management permission is required to approve Full & Final';
      end if;
      if nullif(v_payload->>'approved_by','') is null then raise exception 'Approved By is required'; end if;
    elsif v_status = 'Paid' then
      if v_old_status <> 'Approved' and v_old_status <> 'Paid' then
        raise exception 'Full & Final must be approved before it can be marked Paid';
      end if;
      if not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Finance management permission is required to mark Full & Final Paid';
      end if;
      if nullif(v_payload->>'approved_by','') is null
        or nullif(v_payload->>'payment_date','') is null
        or nullif(v_payload->>'payment_reference','') is null then
        raise exception 'Approver, payment date and payment reference are required before marking Paid';
      end if;
    elsif v_status = 'Rejected' then
      if v_old_status <> 'Pending Approval' or not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Only Finance can reject a submitted Full & Final settlement';
      end if;
    elsif v_status = 'Pending Approval' and v_old_status not in ('Draft','Pending Approval') then
      raise exception 'Invalid Full & Final approval transition';
    end if;

    if tg_op = 'UPDATE' and v_old_status = 'Paid' then
      if (v_payload - 'employee_acknowledgement' - 'settlement_notes')
        is distinct from (v_old - 'employee_acknowledgement' - 'settlement_notes') then
        raise exception 'Paid Full & Final financial details are locked';
      end if;
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists enforce_hr_lifecycle_record on public.business_records;
create trigger enforce_hr_lifecycle_record
before insert or update on public.business_records
for each row execute function public.enforce_hr_lifecycle_record();

create or replace function public.audit_hr_lifecycle_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.module_key = 'hr' then
      insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,after_data)
      values(new.tenant_id,auth.uid(),'hr.record.created','hr_'||new.entity_type,new.id::text,
        jsonb_build_object('record_code',new.record_code,'status',new.status,'payload',new.payload));
    end if;
    return new;
  end if;
  if new.module_key = 'hr' and (
    new.payload is distinct from old.payload or new.status is distinct from old.status
  ) then
    insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,before_data,after_data)
    values(new.tenant_id,auth.uid(),'hr.record.updated','hr_'||new.entity_type,new.id::text,
      jsonb_build_object('record_code',old.record_code,'status',old.status,'payload',old.payload),
      jsonb_build_object('record_code',new.record_code,'status',new.status,'payload',new.payload));
  end if;
  return new;
end;
$$;

drop trigger if exists audit_hr_lifecycle_record on public.business_records;
create trigger audit_hr_lifecycle_record
after insert or update on public.business_records
for each row execute function public.audit_hr_lifecycle_record();

revoke all on function public.enforce_hr_lifecycle_record() from public;
revoke all on function public.audit_hr_lifecycle_record() from public;
 then
        raise exception 'Attendance check-in/check-out must use HH:MM';
      end if;
      if (v_payload->>'check_in')::time >= (v_payload->>'check_out')::time then
        raise exception 'Check-out must be later than check-in; overnight shifts need a configured shift rule';
      end if;
      if coalesce(nullif(v_payload->>'break_minutes','')::numeric,0) < 0
        or coalesce(nullif(v_payload->>'break_minutes','')::numeric,0) >=
          extract(epoch from ((v_payload->>'check_out')::time - (v_payload->>'check_in')::time))/60 then
        raise exception 'Attendance break duration is invalid';
      end if;
      if round(coalesce(nullif(v_payload->>'total_hours','')::numeric,0),2) <>
        round((extract(epoch from ((v_payload->>'check_out')::time - (v_payload->>'check_in')::time))/60
          - coalesce(nullif(v_payload->>'break_minutes','')::numeric,0))/60,2) then
        raise exception 'Attendance total hours do not match check-in/check-out';
      end if;
    end if;
  elsif new.entity_type = 'leave' then
    if nullif(v_payload->>'from_date','') is not null and nullif(v_payload->>'to_date','') is not null then
      if (v_payload->>'to_date')::date < (v_payload->>'from_date')::date then
        raise exception 'Leave end date cannot be before start date';
      end if;
      if coalesce(nullif(v_payload->>'days','')::numeric,0) <>
        ((v_payload->>'to_date')::date - (v_payload->>'from_date')::date + 1) then
        raise exception 'Leave days do not match the selected inclusive calendar dates';
      end if;
    end if;
    if tg_op = 'INSERT' and coalesce(v_payload->>'approval_status','Pending') <> 'Pending' then
      raise exception 'New leave applications must start in Pending status';
    end if;
  elsif new.entity_type = 'payroll' then
    v_additions :=
      coalesce(nullif(v_payload->>'basic_salary','')::numeric,0)
      + coalesce(nullif(v_payload->>'hra','')::numeric,0)
      + coalesce(nullif(v_payload->>'allowances','')::numeric,0)
      + coalesce(nullif(v_payload->>'overtime','')::numeric,0);
    v_deductions :=
      coalesce(nullif(v_payload->>'pf','')::numeric,0)
      + coalesce(nullif(v_payload->>'esi','')::numeric,0)
      + coalesce(nullif(v_payload->>'tds','')::numeric,0)
      + coalesce(nullif(v_payload->>'other_deductions','')::numeric,0);
    if v_deductions > v_additions then raise exception 'Payroll deductions cannot exceed gross earnings'; end if;
    if round(coalesce(nullif(v_payload->>'gross_earnings','')::numeric,0),2) <> round(v_additions,2)
      or round(coalesce(nullif(v_payload->>'total_deductions','')::numeric,0),2) <> round(v_deductions,2)
      or round(coalesce(nullif(v_payload->>'net_pay','')::numeric,0),2) <> round(v_additions-v_deductions,2) then
      raise exception 'Payroll totals do not match earnings and deductions';
    end if;
  elsif new.entity_type = 'resignation' then
    if nullif(v_payload->>'resignation_date','') is not null
      and nullif(v_payload->>'proposed_last_working_day','') is not null then
      if (v_payload->>'proposed_last_working_day')::date < (v_payload->>'resignation_date')::date then
        raise exception 'Proposed last working day cannot be before resignation date';
      end if;
      v_shortfall := greatest(0,
        coalesce(nullif(v_payload->>'notice_period_days','')::numeric,0)
        - coalesce(nullif(v_payload->>'notice_waived_days','')::numeric,0)
        - ((v_payload->>'proposed_last_working_day')::date - (v_payload->>'resignation_date')::date)
      );
      if coalesce(nullif(v_payload->>'notice_shortfall_days','')::numeric,0) <> v_shortfall then
        raise exception 'Notice shortfall does not match notice period, waiver and served days';
      end if;
    end if;
    if v_payload->>'resignation_status' in ('Accepted','Notice Period','Completed')
      and nullif(v_payload->>'approved_last_working_day','') is null then
      raise exception 'Approved last working day is required before accepting resignation';
    end if;
    if v_payload->>'resignation_status' = 'Completed' then
      v_employee := v_payload->>'employee';
      if not exists (
        select 1 from public.business_records f
        where f.tenant_id=new.tenant_id and f.company_id=new.company_id
          and f.module_key='hr' and f.entity_type='fnf_settlement'
          and f.payload->>'employee'=v_employee
          and f.payload->>'approval_status'='Paid'
      ) then
        raise exception 'Resignation cannot be completed until the employee Full & Final settlement is Paid';
      end if;
    end if;
  elsif new.entity_type = 'exit_clearance' then
    if v_payload->>'noc_status' = 'Issued' then
      foreach v_key in array v_clearance_keys loop
        if coalesce(v_payload->>v_key,'') not in ('Cleared','Not Applicable') then
          raise exception 'NOC cannot be issued until all exit clearance items are Cleared or Not Applicable';
        end if;
      end loop;
    end if;
  elsif new.entity_type = 'fnf_settlement' then
    v_status := coalesce(v_payload->>'approval_status','Draft');
    v_old_status := coalesce(v_old->>'approval_status','Draft');

    if v_status in ('Pending Approval','Approved','Paid','Rejected') then
      foreach v_key in array v_clearance_keys loop
        if coalesce(v_payload->>v_key,'') not in ('Cleared','Not Applicable') then
          raise exception 'Full & Final settlement requires all six exit clearances to be Cleared or Not Applicable';
        end if;
      end loop;

      v_payroll_days := coalesce(nullif(v_payload->>'payroll_days','')::numeric,0);
      v_payable_days := coalesce(nullif(v_payload->>'payable_days','')::numeric,0);
      v_monthly_gross := coalesce(nullif(v_payload->>'monthly_gross_salary','')::numeric,0);
      if v_payroll_days <= 0 or v_payable_days <= 0 or v_payable_days > v_payroll_days or v_monthly_gross <= 0 then
        raise exception 'Valid monthly gross salary, payroll days and payable days are required for Full & Final';
      end if;
      v_salary := v_monthly_gross / v_payroll_days * v_payable_days;
      v_leave := coalesce(nullif(v_payload->>'leave_balance_days','')::numeric,0)
        * coalesce(nullif(v_payload->>'leave_encashment_rate','')::numeric,0);
      v_additions := v_salary + v_leave
        + coalesce(nullif(v_payload->>'salary_arrears','')::numeric,0)
        + coalesce(nullif(v_payload->>'incentives_bonus','')::numeric,0)
        + coalesce(nullif(v_payload->>'reimbursements','')::numeric,0)
        + coalesce(nullif(v_payload->>'gratuity_amount','')::numeric,0)
        + coalesce(nullif(v_payload->>'other_additions','')::numeric,0);
      v_deductions :=
        coalesce(nullif(v_payload->>'notice_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'salary_advance_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'loan_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'asset_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'pf_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'esi_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'tds_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'other_deductions','')::numeric,0);
      if v_deductions > v_additions then raise exception 'Full & Final deductions cannot exceed gross settlement'; end if;
      if round(coalesce(nullif(v_payload->>'salary_payable','')::numeric,0),2) <> round(v_salary,2)
        or round(coalesce(nullif(v_payload->>'leave_encashment','')::numeric,0),2) <> round(v_leave,2)
        or round(coalesce(nullif(v_payload->>'gross_settlement','')::numeric,0),2) <> round(v_additions,2)
        or round(coalesce(nullif(v_payload->>'total_deductions','')::numeric,0),2) <> round(v_deductions,2)
        or round(coalesce(nullif(v_payload->>'net_settlement','')::numeric,0),2) <> round(v_additions-v_deductions,2) then
        raise exception 'Full & Final totals do not match the supplied salary, additions and recoveries';
      end if;
    end if;

    if v_status = 'Approved' then
      if v_old_status <> 'Pending Approval' and v_old_status <> 'Approved' then
        raise exception 'Full & Final must be submitted for approval before it can be approved';
      end if;
      if not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Finance management permission is required to approve Full & Final';
      end if;
      if nullif(v_payload->>'approved_by','') is null then raise exception 'Approved By is required'; end if;
    elsif v_status = 'Paid' then
      if v_old_status <> 'Approved' and v_old_status <> 'Paid' then
        raise exception 'Full & Final must be approved before it can be marked Paid';
      end if;
      if not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Finance management permission is required to mark Full & Final Paid';
      end if;
      if nullif(v_payload->>'approved_by','') is null
        or nullif(v_payload->>'payment_date','') is null
        or nullif(v_payload->>'payment_reference','') is null then
        raise exception 'Approver, payment date and payment reference are required before marking Paid';
      end if;
    elsif v_status = 'Rejected' then
      if v_old_status <> 'Pending Approval' or not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Only Finance can reject a submitted Full & Final settlement';
      end if;
    elsif v_status = 'Pending Approval' and v_old_status not in ('Draft','Pending Approval') then
      raise exception 'Invalid Full & Final approval transition';
    end if;

    if tg_op = 'UPDATE' and v_old_status = 'Paid' then
      if (v_payload - 'employee_acknowledgement' - 'settlement_notes')
        is distinct from (v_old - 'employee_acknowledgement' - 'settlement_notes') then
        raise exception 'Paid Full & Final financial details are locked';
      end if;
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists enforce_hr_lifecycle_record on public.business_records;
create trigger enforce_hr_lifecycle_record
before insert or update on public.business_records
for each row execute function public.enforce_hr_lifecycle_record();

create or replace function public.audit_hr_lifecycle_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.module_key = 'hr' then
      insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,after_data)
      values(new.tenant_id,auth.uid(),'hr.record.created','hr_'||new.entity_type,new.id::text,
        jsonb_build_object('record_code',new.record_code,'status',new.status,'payload',new.payload));
    end if;
    return new;
  end if;
  if new.module_key = 'hr' and (
    new.payload is distinct from old.payload or new.status is distinct from old.status
  ) then
    insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,before_data,after_data)
    values(new.tenant_id,auth.uid(),'hr.record.updated','hr_'||new.entity_type,new.id::text,
      jsonb_build_object('record_code',old.record_code,'status',old.status,'payload',old.payload),
      jsonb_build_object('record_code',new.record_code,'status',new.status,'payload',new.payload));
  end if;
  return new;
end;
$$;

drop trigger if exists audit_hr_lifecycle_record on public.business_records;
create trigger audit_hr_lifecycle_record
after insert or update on public.business_records
for each row execute function public.audit_hr_lifecycle_record();

revoke all on function public.enforce_hr_lifecycle_record() from public;
revoke all on function public.audit_hr_lifecycle_record() from public;

        or (v_payload->>'check_out') !~ '^[0-2][0-9]:[0-5][0-9]$' then
        raise exception 'Attendance check-in/check-out must use HH:MM';
      end if;
      if (v_payload->>'check_in')::time >= (v_payload->>'check_out')::time then
        raise exception 'Check-out must be later than check-in; overnight shifts need a configured shift rule';
      end if;
      if coalesce(nullif(v_payload->>'break_minutes','')::numeric,0) < 0
        or coalesce(nullif(v_payload->>'break_minutes','')::numeric,0) >=
          extract(epoch from ((v_payload->>'check_out')::time - (v_payload->>'check_in')::time))/60 then
        raise exception 'Attendance break duration is invalid';
      end if;
      if round(coalesce(nullif(v_payload->>'total_hours','')::numeric,0),2) <>
        round((extract(epoch from ((v_payload->>'check_out')::time - (v_payload->>'check_in')::time))/60
          - coalesce(nullif(v_payload->>'break_minutes','')::numeric,0))/60,2) then
        raise exception 'Attendance total hours do not match check-in/check-out';
      end if;
    end if;
  elsif new.entity_type = 'leave' then
    if nullif(v_payload->>'from_date','') is not null and nullif(v_payload->>'to_date','') is not null then
      if (v_payload->>'to_date')::date < (v_payload->>'from_date')::date then
        raise exception 'Leave end date cannot be before start date';
      end if;
      if coalesce(nullif(v_payload->>'days','')::numeric,0) <>
        ((v_payload->>'to_date')::date - (v_payload->>'from_date')::date + 1) then
        raise exception 'Leave days do not match the selected inclusive calendar dates';
      end if;
    end if;
    if tg_op = 'INSERT' and coalesce(v_payload->>'approval_status','Pending') <> 'Pending' then
      raise exception 'New leave applications must start in Pending status';
    end if;
  elsif new.entity_type = 'payroll' then
    v_additions :=
      coalesce(nullif(v_payload->>'basic_salary','')::numeric,0)
      + coalesce(nullif(v_payload->>'hra','')::numeric,0)
      + coalesce(nullif(v_payload->>'allowances','')::numeric,0)
      + coalesce(nullif(v_payload->>'overtime','')::numeric,0);
    v_deductions :=
      coalesce(nullif(v_payload->>'pf','')::numeric,0)
      + coalesce(nullif(v_payload->>'esi','')::numeric,0)
      + coalesce(nullif(v_payload->>'tds','')::numeric,0)
      + coalesce(nullif(v_payload->>'other_deductions','')::numeric,0);
    if v_deductions > v_additions then raise exception 'Payroll deductions cannot exceed gross earnings'; end if;
    if round(coalesce(nullif(v_payload->>'gross_earnings','')::numeric,0),2) <> round(v_additions,2)
      or round(coalesce(nullif(v_payload->>'total_deductions','')::numeric,0),2) <> round(v_deductions,2)
      or round(coalesce(nullif(v_payload->>'net_pay','')::numeric,0),2) <> round(v_additions-v_deductions,2) then
      raise exception 'Payroll totals do not match earnings and deductions';
    end if;
  elsif new.entity_type = 'resignation' then
    if nullif(v_payload->>'resignation_date','') is not null
      and nullif(v_payload->>'proposed_last_working_day','') is not null then
      if (v_payload->>'proposed_last_working_day')::date < (v_payload->>'resignation_date')::date then
        raise exception 'Proposed last working day cannot be before resignation date';
      end if;
      v_shortfall := greatest(0,
        coalesce(nullif(v_payload->>'notice_period_days','')::numeric,0)
        - coalesce(nullif(v_payload->>'notice_waived_days','')::numeric,0)
        - ((v_payload->>'proposed_last_working_day')::date - (v_payload->>'resignation_date')::date)
      );
      if coalesce(nullif(v_payload->>'notice_shortfall_days','')::numeric,0) <> v_shortfall then
        raise exception 'Notice shortfall does not match notice period, waiver and served days';
      end if;
    end if;
    if v_payload->>'resignation_status' in ('Accepted','Notice Period','Completed')
      and nullif(v_payload->>'approved_last_working_day','') is null then
      raise exception 'Approved last working day is required before accepting resignation';
    end if;
    if v_payload->>'resignation_status' = 'Completed' then
      v_employee := v_payload->>'employee';
      if not exists (
        select 1 from public.business_records f
        where f.tenant_id=new.tenant_id and f.company_id=new.company_id
          and f.module_key='hr' and f.entity_type='fnf_settlement'
          and f.payload->>'employee'=v_employee
          and f.payload->>'approval_status'='Paid'
      ) then
        raise exception 'Resignation cannot be completed until the employee Full & Final settlement is Paid';
      end if;
    end if;
  elsif new.entity_type = 'exit_clearance' then
    if v_payload->>'noc_status' = 'Issued' then
      foreach v_key in array v_clearance_keys loop
        if coalesce(v_payload->>v_key,'') not in ('Cleared','Not Applicable') then
          raise exception 'NOC cannot be issued until all exit clearance items are Cleared or Not Applicable';
        end if;
      end loop;
    end if;
  elsif new.entity_type = 'fnf_settlement' then
    v_status := coalesce(v_payload->>'approval_status','Draft');
    v_old_status := coalesce(v_old->>'approval_status','Draft');

    if v_status in ('Pending Approval','Approved','Paid','Rejected') then
      foreach v_key in array v_clearance_keys loop
        if coalesce(v_payload->>v_key,'') not in ('Cleared','Not Applicable') then
          raise exception 'Full & Final settlement requires all six exit clearances to be Cleared or Not Applicable';
        end if;
      end loop;

      v_payroll_days := coalesce(nullif(v_payload->>'payroll_days','')::numeric,0);
      v_payable_days := coalesce(nullif(v_payload->>'payable_days','')::numeric,0);
      v_monthly_gross := coalesce(nullif(v_payload->>'monthly_gross_salary','')::numeric,0);
      if v_payroll_days <= 0 or v_payable_days <= 0 or v_payable_days > v_payroll_days or v_monthly_gross <= 0 then
        raise exception 'Valid monthly gross salary, payroll days and payable days are required for Full & Final';
      end if;
      v_salary := v_monthly_gross / v_payroll_days * v_payable_days;
      v_leave := coalesce(nullif(v_payload->>'leave_balance_days','')::numeric,0)
        * coalesce(nullif(v_payload->>'leave_encashment_rate','')::numeric,0);
      v_additions := v_salary + v_leave
        + coalesce(nullif(v_payload->>'salary_arrears','')::numeric,0)
        + coalesce(nullif(v_payload->>'incentives_bonus','')::numeric,0)
        + coalesce(nullif(v_payload->>'reimbursements','')::numeric,0)
        + coalesce(nullif(v_payload->>'gratuity_amount','')::numeric,0)
        + coalesce(nullif(v_payload->>'other_additions','')::numeric,0);
      v_deductions :=
        coalesce(nullif(v_payload->>'notice_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'salary_advance_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'loan_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'asset_recovery','')::numeric,0)
        + coalesce(nullif(v_payload->>'pf_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'esi_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'tds_deduction','')::numeric,0)
        + coalesce(nullif(v_payload->>'other_deductions','')::numeric,0);
      if v_deductions > v_additions then raise exception 'Full & Final deductions cannot exceed gross settlement'; end if;
      if round(coalesce(nullif(v_payload->>'salary_payable','')::numeric,0),2) <> round(v_salary,2)
        or round(coalesce(nullif(v_payload->>'leave_encashment','')::numeric,0),2) <> round(v_leave,2)
        or round(coalesce(nullif(v_payload->>'gross_settlement','')::numeric,0),2) <> round(v_additions,2)
        or round(coalesce(nullif(v_payload->>'total_deductions','')::numeric,0),2) <> round(v_deductions,2)
        or round(coalesce(nullif(v_payload->>'net_settlement','')::numeric,0),2) <> round(v_additions-v_deductions,2) then
        raise exception 'Full & Final totals do not match the supplied salary, additions and recoveries';
      end if;
    end if;

    if v_status = 'Approved' then
      if v_old_status <> 'Pending Approval' and v_old_status <> 'Approved' then
        raise exception 'Full & Final must be submitted for approval before it can be approved';
      end if;
      if not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Finance management permission is required to approve Full & Final';
      end if;
      if nullif(v_payload->>'approved_by','') is null then raise exception 'Approved By is required'; end if;
    elsif v_status = 'Paid' then
      if v_old_status <> 'Approved' and v_old_status <> 'Paid' then
        raise exception 'Full & Final must be approved before it can be marked Paid';
      end if;
      if not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Finance management permission is required to mark Full & Final Paid';
      end if;
      if nullif(v_payload->>'approved_by','') is null
        or nullif(v_payload->>'payment_date','') is null
        or nullif(v_payload->>'payment_reference','') is null then
        raise exception 'Approver, payment date and payment reference are required before marking Paid';
      end if;
    elsif v_status = 'Rejected' then
      if v_old_status <> 'Pending Approval' or not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Only Finance can reject a submitted Full & Final settlement';
      end if;
    elsif v_status = 'Pending Approval' and v_old_status not in ('Draft','Pending Approval') then
      raise exception 'Invalid Full & Final approval transition';
    end if;

    if tg_op = 'UPDATE' and v_old_status = 'Paid' then
      if (v_payload - 'employee_acknowledgement' - 'settlement_notes')
        is distinct from (v_old - 'employee_acknowledgement' - 'settlement_notes') then
        raise exception 'Paid Full & Final financial details are locked';
      end if;
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists enforce_hr_lifecycle_record on public.business_records;
create trigger enforce_hr_lifecycle_record
before insert or update on public.business_records
for each row execute function public.enforce_hr_lifecycle_record();

create or replace function public.audit_hr_lifecycle_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.module_key = 'hr' then
      insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,after_data)
      values(new.tenant_id,auth.uid(),'hr.record.created','hr_'||new.entity_type,new.id::text,
        jsonb_build_object('record_code',new.record_code,'status',new.status,'payload',new.payload));
    end if;
    return new;
  end if;
  if new.module_key = 'hr' and (
    new.payload is distinct from old.payload or new.status is distinct from old.status
  ) then
    insert into public.audit_events(tenant_id,actor_user_id,action,resource_type,resource_id,before_data,after_data)
    values(new.tenant_id,auth.uid(),'hr.record.updated','hr_'||new.entity_type,new.id::text,
      jsonb_build_object('record_code',old.record_code,'status',old.status,'payload',old.payload),
      jsonb_build_object('record_code',new.record_code,'status',new.status,'payload',new.payload));
  end if;
  return new;
end;
$$;

drop trigger if exists audit_hr_lifecycle_record on public.business_records;
create trigger audit_hr_lifecycle_record
after insert or update on public.business_records
for each row execute function public.audit_hr_lifecycle_record();

revoke all on function public.enforce_hr_lifecycle_record() from public;
revoke all on function public.audit_hr_lifecycle_record() from public;
