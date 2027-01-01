export type HRNextStage = { target: string; label: string; reason: string };

const value=(payload:Record<string,unknown>,key:string)=>String(payload[key]??"").trim();
const oneOf=(candidate:string,values:string[])=>values.includes(candidate.toLowerCase());

export function getHRNextStage(entity:string,payload:Record<string,unknown>):HRNextStage|null {
  const approval=value(payload,"approval_status").toLowerCase();
  const candidateStatus=value(payload,"candidate_status").toLowerCase();
  const pipeline=value(payload,"pipeline_stage").toLowerCase();
  const decision=value(payload,"decision_status").toLowerCase();
  const recommendation=value(payload,"recommendation").toLowerCase();
  const offerStatus=value(payload,"offer_status").toLowerCase();
  const response=value(payload,"candidate_response").toLowerCase();
  const resignation=value(payload,"resignation_status").toLowerCase();
  const noc=value(payload,"noc_status").toLowerCase();
  const onboarding=value(payload,"onboarding_status").toLowerCase();
  const active=value(payload,"employment_status").toLowerCase();

  if(entity==="manpower_requisition"&&approval==="approved")return {target:"recruitment",label:"Create Job Opening",reason:"Manpower requisition approved"};
  if(entity==="recruitment"&&approval==="approved")return {target:"candidate",label:"Add Candidate",reason:"Approved job opening"};
  if(entity==="candidate"&&(oneOf(candidateStatus,["shortlisted","selected","interview"])||oneOf(pipeline,["shortlisted","interview","selected"])))return {target:"interview",label:"Schedule Interview",reason:"Candidate shortlisted / selected"};
  if(entity==="interview"&&(oneOf(decision,["selected","recommended","strong hire","hire"])||oneOf(recommendation,["select","selected","recommended","strong hire","hire","hire with conditions"])))return {target:"offer",label:"Prepare Offer",reason:"Interview decision selected"};
  if(entity==="offer"&&approval==="approved"&&oneOf(offerStatus,["accepted"])&&oneOf(response,["accepted","accepted with changes"]))return {target:"onboarding",label:"Start Onboarding",reason:"Approved offer accepted by candidate"};
  const hrApproval=value(payload,"hr_approval_status").toLowerCase();
  if(entity==="onboarding"&&onboarding==="completed"&&hrApproval==="approved"&&oneOf(value(payload,"documents_verified"),["yes","verified","true"]))return {target:"employee",label:"Create Employee",reason:"Onboarding completed, documents verified and HR approved"};
  if(entity==="employee"&&active==="active")return {target:"payroll",label:"Create Payroll",reason:"Active employee"};
  if(entity==="resignation"&&oneOf(resignation,["accepted","notice period"])&&Boolean(value(payload,"approved_last_working_day")))return {target:"exit_clearance",label:"Start Exit Clearance",reason:"Resignation accepted and last working day approved"};
  const clearance=value(payload,"clearance_status").toLowerCase();
  if(entity==="exit_clearance"&&noc==="issued"&&clearance==="cleared")return {target:"fnf_settlement",label:"Prepare Full & Final",reason:"Exit clearances completed and NOC issued"};
  return null;
}

export function buildHRNextStageDraft(entity:string,source:{id:string;record_code:string;payload:Record<string,unknown>},chainId?:string):Record<string,string> {
  const p=source.payload;
  const common:Record<string,string>={
    workflow_source_id:source.id,
    workflow_source_code:source.record_code,
    workflow_source_type:entity,
    workflow_chain_id:chainId||String(p.workflow_chain_id||source.id)
  };
  const copy=(...keys:string[])=>Object.fromEntries(keys.map(k=>[k,value(p,k)]).filter(([,v])=>Boolean(v)));
  if(entity==="manpower_requisition")return {...common,...copy("department","sub_department","cost_center","designation","job_grade","reporting_manager","vacancies","employment_type","work_mode","work_location","branch","country","state","city","travel_required","required_by","target_joining_date","recruitment_source","recruiter","hiring_manager","interview_panel","confidentiality","required_qualification","preferred_qualification","required_experience_years","preferred_experience_years","required_skills","preferred_skills","certifications","language_requirements","budgeted_salary_min","budgeted_salary_max","salary_currency","salary_frequency","variable_pay","benefits","budget_approved","budget_reference"),job_title:value(p,"designation"),opening_date:new Date().toISOString().slice(0,10),closing_date:value(p,"required_by"),job_summary:value(p,"reason"),job_description:value(p,"job_description")||value(p,"reason"),key_responsibilities:value(p,"key_responsibilities"),salary_min:value(p,"budgeted_salary_min"),salary_max:value(p,"budgeted_salary_max"),location:value(p,"work_location"),approval_status:"Draft",recruitment_status:"Draft",requisition_reference:source.record_code};
  if(entity==="recruitment")return {...common,...copy("job_title","job_category","job_level","job_type","department","sub_department","designation","job_grade","reporting_to","hiring_manager","recruiter","vacancies","employment_type","work_mode","location","branch","country","state","city","travel_required","opening_date","application_start_date","closing_date","target_joining_date","working_days","working_hours","job_summary","job_description","key_responsibilities","minimum_qualification","preferred_qualification","minimum_experience_years","maximum_experience_years","required_skills","preferred_skills","certifications","language_requirements","salary_min","salary_max","salary_currency","salary_frequency","variable_pay","benefits"),job_opening:source.id,job_code:source.record_code,application_date:new Date().toISOString().slice(0,10),candidate_status:"Active",pipeline_stage:"Applied",screening_status:"Pending",requisition_reference:source.id,requisition_code:source.record_code};
  if(entity==="candidate")return {...common,...copy("candidate_name","first_name","middle_name","last_name","email","mobile","job_opening","job_code","job_title","department","designation","employment_type","work_location","recruiter","hiring_manager","current_ctc","expected_ctc","notice_period_days","available_from"),candidate:source.id,candidate_code:value(p,"candidate_code"),interview_type:"Screening",interview_title:"Candidate Screening",round_number:"1",total_rounds:"1",assessment_status:"Scheduled"};
  if(entity==="interview"){const today=new Date();const offerDate=today.toISOString().slice(0,10);const expiry=new Date(today.getTime()+7*86400000).toISOString().slice(0,10);const joining=new Date(today.getTime()+30*86400000).toISOString().slice(0,10);return {...common,...copy("candidate","candidate_code","candidate_email","candidate_mobile","job_opening","job_code","job_title","department","designation","employment_type","recruiter","hiring_manager","current_ctc","expected_ctc","notice_period_days","available_from","interviewer","interview_panel"),offer_title:"Employment Offer",offer_type:"Initial Offer",candidate:value(p,"candidate"),candidate_code:value(p,"candidate_code"),candidate_email:value(p,"candidate_email"),candidate_mobile:value(p,"candidate_mobile"),job_opening:value(p,"job_opening"),job_code:value(p,"job_code"),job_title:value(p,"job_title"),designation:value(p,"designation"),department:value(p,"department"),employment_type:value(p,"employment_type"),job_summary:value(p,"job_summary"),job_responsibilities:value(p,"key_responsibilities"),offer_date:offerDate,offer_expiry:expiry,proposed_joining_date:value(p,"available_from")||joining,annual_ctc:value(p,"expected_ctc"),currency:value(p,"salary_currency")||"INR",salary_frequency:value(p,"salary_frequency")||"Annual",approval_status:"Draft",offer_status:"Draft",candidate_response:"No Response",joining_status:"Pending"};}
  if(entity==="offer")return {...common,...copy("candidate","candidate_code","candidate_email","candidate_mobile","job_opening","job_code","job_title","designation","department","sub_department","grade_band","job_level","reporting_manager","work_location","branch","work_mode","employment_type","work_schedule","weekly_working_days","shift","travel_requirement","job_summary","job_responsibilities","key_deliverables","performance_expectations","currency","salary_frequency","annual_ctc","monthly_gross","fixed_ctc","variable_ctc","basic_salary","hra","special_allowance","other_earnings","pf_applicable","esi_applicable","gratuity_applicable","leave_entitlement","probation_period_months","notice_period_days","benefits","offer_conditions"),offer_reference:source.id,offer_code:source.record_code,candidate_reference:value(p,"candidate_code"),employee_name:value(p,"candidate_name"),joining_date:value(p,"proposed_joining_date"),joining_status:"Pending",onboarding_status:"Not Started",documents_verified:"No"};
  if(entity==="onboarding")return {...common,...copy("first_name","middle_name","last_name","gender","date_of_birth","personal_email","work_email","mobile","alternate_mobile","current_address","permanent_address","city","state","country","pincode","pan","uan","esic_number","department","designation","branch","joining_date","employment_type","reporting_manager","work_location","shift","salary_structure","basic_salary","bank_name","bank_account_name","bank_account_number","ifsc"),employee_name:[value(p,"first_name"),value(p,"middle_name"),value(p,"last_name")].filter(Boolean).join(" "),offer_reference:source.id,offer_code:source.record_code,candidate_reference:value(p,"candidate"),onboarding_reference:source.id,employment_status:"Active",document_verification_status:"Verified",user_access_status:"Pending"};
  if(entity==="employee")return {...common,employee:source.id,employee_id:source.record_code,employee_name:[value(p,"first_name"),value(p,"middle_name"),value(p,"last_name")].filter(Boolean).join(" "),onboarding_reference:source.id,joining_date:value(p,"joining_date"),basic_salary:value(p,"basic_salary"),pay_period:new Date().toISOString().slice(0,7),approval_status:"Draft",payment_status:"Unpaid"};
  if(entity==="resignation")return {...common,...copy("employee","approved_last_working_day"),resignation_reference:source.id,resignation_code:source.record_code,last_working_day:value(p,"approved_last_working_day"),department_clearance:"Pending",it_clearance:"Pending",admin_clearance:"Pending",finance_clearance:"Pending",inventory_clearance:"Pending",hr_clearance:"Pending",noc_status:"Pending"};
  if(entity==="exit_clearance")return {...common,...copy("employee","resignation_reference","last_working_day","department_clearance","it_clearance","admin_clearance","finance_clearance","inventory_clearance","hr_clearance"),settlement_date:new Date().toISOString().slice(0,10),approval_status:"Draft"};
  return common;
}

export const hrAutoCodeFields:Record<string,string>={
 manpower_requisition:"requisition_no",recruitment:"job_code",candidate:"candidate_code",interview:"interview_code",offer:"offer_code",
 onboarding:"onboarding_code",employee:"employee_id",probation:"probation_code",confirmation:"confirmation_code",attendance:"attendance_code",
 shift:"shift_code",overtime:"overtime_code",leave:"leave_code",payroll:"payroll_code",expense_claim:"claim_code",appraisal:"appraisal_code",
 training:"training_code",disciplinary:"case_code",resignation:"resignation_code",exit_clearance:"clearance_code",fnf_settlement:"settlement_code"
};
