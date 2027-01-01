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
