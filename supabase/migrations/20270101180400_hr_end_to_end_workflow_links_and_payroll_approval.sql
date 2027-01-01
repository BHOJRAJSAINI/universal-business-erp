-- Approval-gated HR lifecycle links and payroll approval/payment controls.
create index if not exists business_records_hr_workflow_source_idx
  on public.business_records(tenant_id,company_id,((payload->>'workflow_source_id')))
  where module_key='hr' and payload ? 'workflow_source_id';

create or replace function public.validate_hr_workflow_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_source public.business_records%rowtype;
  v_source_id uuid;
  v_source_type text;
  v_allowed boolean := false;
  v_clearance_keys text[] := array[
    'department_clearance','it_clearance','admin_clearance',
    'finance_clearance','inventory_clearance','hr_clearance'
  ];
  v_key text;
begin
  if new.module_key <> 'hr' then return new; end if;

  if tg_op='UPDATE' and (
    new.payload->>'workflow_source_id' is distinct from old.payload->>'workflow_source_id'
    or new.payload->>'workflow_source_code' is distinct from old.payload->>'workflow_source_code'
    or new.payload->>'workflow_source_type' is distinct from old.payload->>'workflow_source_type'
    or new.payload->>'workflow_chain_id' is distinct from old.payload->>'workflow_chain_id'
  ) then
    raise exception 'HR workflow source links are immutable after record creation';
  end if;

  if nullif(new.payload->>'workflow_source_id','') is null then return new; end if;
  begin
    v_source_id := (new.payload->>'workflow_source_id')::uuid;
  exception when others then
    raise exception 'Invalid HR workflow source record ID';
  end;

  select * into v_source
  from public.business_records
  where id=v_source_id
    and tenant_id=new.tenant_id
    and company_id=new.company_id
    and module_key='hr';

  if not found then
    raise exception 'Linked HR source record was not found in the same tenant and company';
  end if;
  v_source_type := v_source.entity_type;
  if coalesce(new.payload->>'workflow_source_type','') <> v_source_type then
    raise exception 'HR workflow source type does not match the linked record';
  end if;
  if coalesce(new.payload->>'workflow_source_code','') <> v_source.record_code then
    raise exception 'HR workflow source code does not match the linked record';
  end if;

  case new.entity_type
    when 'recruitment' then
      v_allowed := v_source_type='manpower_requisition'
        and v_source.payload->>'approval_status'='Approved';
    when 'candidate' then
      v_allowed := v_source_type='recruitment'
        and v_source.payload->>'approval_status'='Approved';
    when 'interview' then
      v_allowed := v_source_type='candidate'
        and (
          lower(coalesce(v_source.payload->>'candidate_status','')) in ('shortlisted','selected','interview')
          or lower(coalesce(v_source.payload->>'pipeline_stage','')) in ('shortlisted','selected','interview')
          or lower(coalesce(v_source.payload->>'screening_status','')) in ('shortlisted','selected')
        );
    when 'offer' then
      v_allowed := v_source_type='interview'
        and (
          lower(coalesce(v_source.payload->>'decision_status','')) in ('selected','recommended','strong hire','hire')
          or lower(coalesce(v_source.payload->>'recommendation','')) in ('select','selected','recommended','strong hire','hire')
        );
    when 'onboarding' then
      v_allowed := v_source_type='offer'
        and v_source.payload->>'approval_status'='Approved'
        and lower(coalesce(v_source.payload->>'offer_status',''))='accepted'
        and lower(coalesce(v_source.payload->>'candidate_response','')) in ('accepted','accepted with changes');
    when 'employee' then
      v_allowed := v_source_type='onboarding'
        and lower(coalesce(v_source.payload->>'onboarding_status',''))='completed'
        and lower(coalesce(v_source.payload->>'documents_verified',''))='yes';
    when 'payroll' then
      v_allowed := v_source_type='employee'
        and lower(coalesce(v_source.payload->>'employment_status',''))='active';
    when 'exit_clearance' then
      v_allowed := v_source_type='resignation'
        and lower(coalesce(v_source.payload->>'resignation_status','')) in ('accepted','notice period')
        and nullif(v_source.payload->>'approved_last_working_day','') is not null;
    when 'fnf_settlement' then
      v_allowed := v_source_type='exit_clearance'
        and lower(coalesce(v_source.payload->>'noc_status',''))='issued';
      if v_allowed then
        foreach v_key in array v_clearance_keys loop
          if coalesce(v_source.payload->>v_key,'') not in ('Cleared','Not Applicable') then
            v_allowed := false;
          end if;
        end loop;
      end if;
    else
      v_allowed := false;
  end case;

  if not v_allowed then
    raise exception 'This HR stage cannot be linked until the previous stage is approved, selected or completed';
  end if;
  return new;
end;
$function$;

drop trigger if exists validate_hr_workflow_link on public.business_records;
create trigger validate_hr_workflow_link
before insert or update on public.business_records
for each row execute function public.validate_hr_workflow_link();

create or replace function public.enforce_hr_payroll_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_old_status text := 'Draft';
  v_status text;
  v_old_payment text := 'Unpaid';
  v_payment text;
begin
  if new.module_key<>'hr' or new.entity_type<>'payroll' then return new; end if;
  if tg_op='UPDATE' then
    v_old_status:=coalesce(nullif(old.payload->>'approval_status',''),'Draft');
    v_old_payment:=coalesce(nullif(old.payload->>'payment_status',''),'Unpaid');
  end if;
  v_status:=coalesce(nullif(new.payload->>'approval_status',''),'Draft');
  v_payment:=coalesce(nullif(new.payload->>'payment_status',''),'Unpaid');

  if tg_op='INSERT' and v_status<>'Draft' then
    raise exception 'New payroll records must start in Draft';
  end if;
  if v_status='Pending Approval' and v_old_status not in ('Draft','Pending Approval') then
    raise exception 'Only Draft payroll can be submitted for approval';
  elsif v_status in ('Approved','Rejected') and v_old_status<>v_status then
    if v_old_status<>'Pending Approval' then raise exception 'Payroll must be submitted before approval or rejection'; end if;
    if not private.has_tenant_permission(new.tenant_id,'finance.manage') then
      raise exception 'Finance permission is required to approve or reject payroll';
    end if;
    if v_status='Approved' and (
      nullif(new.payload->>'approved_by','') is null
      or nullif(new.payload->>'approval_date','') is null
    ) then
      raise exception 'Approver and approval date are required';
    end if;
  elsif v_status='Draft' and v_old_status<>'Draft' then
    raise exception 'Submitted payroll cannot be reverted to Draft';
  end if;

  if v_payment='Paid' and v_old_payment<>'Paid' then
    if v_status<>'Approved' or not private.has_tenant_permission(new.tenant_id,'finance.manage') then
      raise exception 'Only Finance can pay an approved payroll';
    end if;
    if nullif(new.payload->>'payment_date','') is null
      or nullif(new.payload->>'payment_reference','') is null then
      raise exception 'Payment date and UTR / payment reference are required';
    end if;
  elsif v_old_payment='Paid' and v_payment<>'Paid' then
    raise exception 'Paid payroll cannot be reverted to unpaid';
  end if;

  if tg_op='UPDATE' and v_old_payment='Paid' then
    if (new.payload-'payment_reference'-'payment_date'-'payment_status'-'remarks')
      is distinct from (old.payload-'payment_reference'-'payment_date'-'payment_status'-'remarks') then
      raise exception 'Paid payroll financial details are locked';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists enforce_hr_payroll_approval on public.business_records;
create trigger enforce_hr_payroll_approval
before insert or update on public.business_records
for each row execute function public.enforce_hr_payroll_approval();

revoke all on function public.validate_hr_workflow_link() from public;
revoke all on function public.enforce_hr_payroll_approval() from public;

-- Finance users may review and pay payroll while HR retains preparation access.
drop policy if exists "permitted members read business records" on public.business_records;
create policy "permitted members read business records"
on public.business_records for select to authenticated
using (
  (module_key='hr' and (
    private.has_tenant_permission(tenant_id,'hr.read')
    or private.has_tenant_permission(tenant_id,'hr.manage')
    or (entity_type in ('fnf_settlement','payroll') and (
      private.has_tenant_permission(tenant_id,'finance.read')
      or private.has_tenant_permission(tenant_id,'finance.manage')
    ))
  ))
  or (module_key<>'hr' and (
    private.has_tenant_permission(tenant_id,'records.read')
    or private.has_tenant_permission(tenant_id,'records.manage')
  ))
);

drop policy if exists "permitted members update business records" on public.business_records;
create policy "permitted members update business records"
on public.business_records for update to authenticated
using (
  (module_key='hr' and private.has_tenant_permission(tenant_id,'hr.manage'))
  or (module_key='hr' and entity_type in ('fnf_settlement','payroll') and private.has_tenant_permission(tenant_id,'finance.manage'))
  or (module_key<>'hr' and private.has_tenant_permission(tenant_id,'records.manage'))
)
with check (
  (
    (module_key='hr' and private.has_tenant_permission(tenant_id,'hr.manage'))
    or (module_key='hr' and entity_type in ('fnf_settlement','payroll') and private.has_tenant_permission(tenant_id,'finance.manage'))
    or (module_key<>'hr' and private.has_tenant_permission(tenant_id,'records.manage'))
  )
  and updated_by=(select auth.uid())
);

create or replace function public.enforce_hr_lifecycle_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payload jsonb;
  v_old jsonb := '{}'::jsonb;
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
  v_key text;
  v_clearance_keys text[] := array[
    'department_clearance','it_clearance','admin_clearance',
    'finance_clearance','inventory_clearance','hr_clearance'
  ];
begin
  if tg_op='UPDATE' then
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
    v_old := coalesce(old.payload,'{}'::jsonb);
  end if;

  if new.module_key <> 'hr' then
    if tg_op='UPDATE' and old.module_key='hr' then
      raise exception 'HR records cannot be moved to another module';
    end if;
    return new;
  end if;

  if tg_op='INSERT' then
    if not private.has_tenant_permission(new.tenant_id,'hr.manage') then
      raise exception 'HR management permission is required to create HR records';
    end if;
  elsif not private.has_tenant_permission(new.tenant_id,'hr.manage')
    and not (new.entity_type in ('fnf_settlement','payroll') and private.has_tenant_permission(new.tenant_id,'finance.manage')) then
    raise exception 'HR or Finance permission is required for this HR update';
  end if;
  v_payload := coalesce(new.payload,'{}'::jsonb);

  if new.entity_type='attendance' then
    if nullif(v_payload->>'check_in','') is not null and nullif(v_payload->>'check_out','') is not null then
      if (v_payload->>'check_in') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or (v_payload->>'check_out') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
        raise exception 'Attendance check-in/check-out must use valid HH:MM values';
      end if;
      if (v_payload->>'check_in')::time >= (v_payload->>'check_out')::time then
        raise exception 'Check-out must be later than check-in; overnight shifts need a configured shift rule';
      end if;
      if coalesce(nullif(v_payload->>'break_minutes','')::numeric,0)<0
        or coalesce(nullif(v_payload->>'break_minutes','')::numeric,0)>=
          extract(epoch from ((v_payload->>'check_out')::time-(v_payload->>'check_in')::time))/60 then
        raise exception 'Attendance break duration is invalid';
      end if;
      if round(coalesce(nullif(v_payload->>'total_hours','')::numeric,0),2) <>
        round((extract(epoch from ((v_payload->>'check_out')::time-(v_payload->>'check_in')::time))/60
          -coalesce(nullif(v_payload->>'break_minutes','')::numeric,0))/60,2) then
        raise exception 'Attendance total hours do not match check-in/check-out';
      end if;
    end if;

  elsif new.entity_type='leave' then
    if nullif(v_payload->>'from_date','') is not null and nullif(v_payload->>'to_date','') is not null then
      if (v_payload->>'to_date')::date < (v_payload->>'from_date')::date then
        raise exception 'Leave end date cannot be before start date';
      end if;
      if coalesce(nullif(v_payload->>'days','')::numeric,0) <>
        ((v_payload->>'to_date')::date-(v_payload->>'from_date')::date+1) then
        raise exception 'Leave days do not match inclusive calendar dates';
      end if;
    end if;
    if tg_op='INSERT' and coalesce(v_payload->>'approval_status','Pending')<>'Pending' then
      raise exception 'New leave applications must start in Pending status';
    end if;

  elsif new.entity_type='payroll' then
    v_additions :=
      coalesce(nullif(v_payload->>'basic_salary','')::numeric,0)
      +coalesce(nullif(v_payload->>'hra','')::numeric,0)
      +coalesce(nullif(v_payload->>'allowances','')::numeric,0)
      +coalesce(nullif(v_payload->>'overtime','')::numeric,0);
    v_deductions :=
      coalesce(nullif(v_payload->>'pf','')::numeric,0)
      +coalesce(nullif(v_payload->>'esi','')::numeric,0)
      +coalesce(nullif(v_payload->>'tds','')::numeric,0)
      +coalesce(nullif(v_payload->>'other_deductions','')::numeric,0);
    if v_deductions>v_additions then raise exception 'Payroll deductions cannot exceed gross earnings'; end if;
    if round(coalesce(nullif(v_payload->>'gross_earnings','')::numeric,0),2)<>round(v_additions,2)
      or round(coalesce(nullif(v_payload->>'total_deductions','')::numeric,0),2)<>round(v_deductions,2)
      or round(coalesce(nullif(v_payload->>'net_pay','')::numeric,0),2)<>round(v_additions-v_deductions,2) then
      raise exception 'Payroll totals do not match earnings and deductions';
    end if;

  elsif new.entity_type='resignation' then
    if nullif(v_payload->>'resignation_date','') is not null
      and nullif(v_payload->>'proposed_last_working_day','') is not null then
      if (v_payload->>'proposed_last_working_day')::date<(v_payload->>'resignation_date')::date then
        raise exception 'Proposed last working day cannot be before resignation date';
      end if;
      v_shortfall:=greatest(0,
        coalesce(nullif(v_payload->>'notice_period_days','')::numeric,0)
        -coalesce(nullif(v_payload->>'notice_waived_days','')::numeric,0)
        -((v_payload->>'proposed_last_working_day')::date-(v_payload->>'resignation_date')::date));
      if coalesce(nullif(v_payload->>'notice_shortfall_days','')::numeric,0)<>v_shortfall then
        raise exception 'Notice shortfall does not match notice period, waiver and served days';
      end if;
    end if;
    if v_payload->>'resignation_status' in ('Accepted','Notice Period','Completed')
      and nullif(v_payload->>'approved_last_working_day','') is null then
      raise exception 'Approved last working day is required before accepting resignation';
    end if;
    if v_payload->>'resignation_status'='Completed' then
      v_employee:=v_payload->>'employee';
      if not exists(
        select 1 from public.business_records f
        where f.tenant_id=new.tenant_id and f.company_id=new.company_id
          and f.module_key='hr' and f.entity_type='fnf_settlement'
          and f.payload->>'employee'=v_employee
          and f.payload->>'approval_status'='Paid'
      ) then
        raise exception 'Resignation cannot be completed until Full & Final is Paid';
      end if;
    end if;

  elsif new.entity_type='exit_clearance' then
    if v_payload->>'noc_status'='Issued' then
      foreach v_key in array v_clearance_keys loop
        if coalesce(v_payload->>v_key,'') not in ('Cleared','Not Applicable') then
          raise exception 'NOC requires all exit clearance items to be Cleared or Not Applicable';
        end if;
      end loop;
    end if;

  elsif new.entity_type='fnf_settlement' then
    v_status:=coalesce(v_payload->>'approval_status','Draft');
    v_old_status:=coalesce(v_old->>'approval_status','Draft');

    if v_status in ('Pending Approval','Approved','Paid','Rejected') then
      foreach v_key in array v_clearance_keys loop
        if coalesce(v_payload->>v_key,'') not in ('Cleared','Not Applicable') then
          raise exception 'Full & Final requires all six exit clearances to be Cleared or Not Applicable';
        end if;
      end loop;

      v_payroll_days:=coalesce(nullif(v_payload->>'payroll_days','')::numeric,0);
      v_payable_days:=coalesce(nullif(v_payload->>'payable_days','')::numeric,0);
      v_monthly_gross:=coalesce(nullif(v_payload->>'monthly_gross_salary','')::numeric,0);
      if v_payroll_days<=0 or v_payable_days<=0 or v_payable_days>v_payroll_days or v_monthly_gross<=0 then
        raise exception 'Valid monthly gross salary, payroll days and payable days are required';
      end if;
      v_salary:=v_monthly_gross/v_payroll_days*v_payable_days;
      v_leave:=coalesce(nullif(v_payload->>'leave_balance_days','')::numeric,0)
        *coalesce(nullif(v_payload->>'leave_encashment_rate','')::numeric,0);
      v_additions:=v_salary+v_leave
        +coalesce(nullif(v_payload->>'salary_arrears','')::numeric,0)
        +coalesce(nullif(v_payload->>'incentives_bonus','')::numeric,0)
        +coalesce(nullif(v_payload->>'reimbursements','')::numeric,0)
        +coalesce(nullif(v_payload->>'gratuity_amount','')::numeric,0)
        +coalesce(nullif(v_payload->>'other_additions','')::numeric,0);
      v_deductions:=
        coalesce(nullif(v_payload->>'notice_recovery','')::numeric,0)
        +coalesce(nullif(v_payload->>'salary_advance_recovery','')::numeric,0)
        +coalesce(nullif(v_payload->>'loan_recovery','')::numeric,0)
        +coalesce(nullif(v_payload->>'asset_recovery','')::numeric,0)
        +coalesce(nullif(v_payload->>'pf_deduction','')::numeric,0)
        +coalesce(nullif(v_payload->>'esi_deduction','')::numeric,0)
        +coalesce(nullif(v_payload->>'tds_deduction','')::numeric,0)
        +coalesce(nullif(v_payload->>'other_deductions','')::numeric,0);
      if v_deductions>v_additions then raise exception 'Full & Final deductions cannot exceed gross settlement'; end if;
      if round(coalesce(nullif(v_payload->>'salary_payable','')::numeric,0),2)<>round(v_salary,2)
        or round(coalesce(nullif(v_payload->>'leave_encashment','')::numeric,0),2)<>round(v_leave,2)
        or round(coalesce(nullif(v_payload->>'gross_settlement','')::numeric,0),2)<>round(v_additions,2)
        or round(coalesce(nullif(v_payload->>'total_deductions','')::numeric,0),2)<>round(v_deductions,2)
        or round(coalesce(nullif(v_payload->>'net_settlement','')::numeric,0),2)<>round(v_additions-v_deductions,2) then
        raise exception 'Full & Final totals do not match salary, additions and recoveries';
      end if;
    end if;

    if tg_op='UPDATE' and v_old_status='Pending Approval' and v_status in ('Approved','Rejected') then
      if (v_payload-'approval_status'-'approved_by'-'settlement_notes')
        is distinct from (v_old-'approval_status'-'approved_by'-'settlement_notes') then
        raise exception 'Finance approval cannot change the submitted Full & Final calculation';
      end if;
    end if;

    if v_status='Pending Approval' and v_old_status not in ('Draft','Pending Approval') then
      raise exception 'Only a Draft Full & Final can be submitted for approval';
    elsif v_status='Approved' and v_old_status<>'Approved' then
      if v_old_status<>'Pending Approval' then raise exception 'Full & Final must be submitted before approval'; end if;
      if not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Finance permission is required to approve Full & Final';
      end if;
      if nullif(v_payload->>'approved_by','') is null then raise exception 'Approved By is required'; end if;
    elsif v_status='Paid' and v_old_status<>'Paid' then
      if v_old_status<>'Approved' then raise exception 'Full & Final must be approved before payment'; end if;
      if not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Finance permission is required to mark Full & Final Paid';
      end if;
      if nullif(v_payload->>'approved_by','') is null
        or nullif(v_payload->>'payment_date','') is null
        or nullif(v_payload->>'payment_reference','') is null then
        raise exception 'Approver, payment date and payment reference are required before payment';
      end if;
    elsif v_status='Rejected' and v_old_status<>'Rejected' then
      if v_old_status<>'Pending Approval' or not private.has_tenant_permission(new.tenant_id,'finance.manage') then
        raise exception 'Only Finance can reject a submitted Full & Final settlement';
      end if;
    elsif v_status='Draft' and v_old_status<>'Draft' then
      raise exception 'Submitted Full & Final cannot be reverted to Draft';
    end if;

    if tg_op='UPDATE' and v_old_status='Approved' then
      if (v_payload-'approval_status'-'payment_date'-'payment_reference'-'employee_acknowledgement'-'settlement_notes')
        is distinct from (v_old-'approval_status'-'payment_date'-'payment_reference'-'employee_acknowledgement'-'settlement_notes') then
        raise exception 'Approved Full & Final financial details are locked';
      end if;
    elsif tg_op='UPDATE' and v_old_status='Paid' then
      if (v_payload-'employee_acknowledgement'-'settlement_notes')
        is distinct from (v_old-'employee_acknowledgement'-'settlement_notes') then
        raise exception 'Paid Full & Final financial details are locked';
      end if;
    end if;
  end if;

  new.updated_at:=now();
  return new;
end;
$function$;


revoke all on function public.enforce_hr_lifecycle_record() from public;
