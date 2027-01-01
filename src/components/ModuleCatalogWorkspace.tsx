import { useCallback,useEffect,useMemo,useState,type FormEvent } from "react";
import { AlertCircle,ArrowRight,CheckCircle2,ClipboardList,Download,FileText,LoaderCircle,Pencil,Plus,RefreshCw,Search,Trash2,X,PackageCheck } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { supabase } from "../lib/supabase";
import type { ModuleItem } from "../data/modules";
import { fieldsFor,submodulesFor,type FieldSpec } from "../data/moduleCatalog";
import { InventoryLedgerPanel } from "./InventoryLedgerPanel";
import { AccountingFinancePanel } from "./AccountingFinancePanel";
import { ItemDetailsTable, createEmptyOrderItem, type OrderItemLine } from "./ItemDetailsTable";
import { MasterLookupSelect } from "./MasterLookupSelect";
import { OperationalRecordSelect } from "./OperationalRecordSelect";
import { HRWorkflowAssist } from "./HRWorkflowAssist";
import { HRSeparationAssist } from "./HRSeparationAssist";
import { FinanceFnfApprovalPanel } from "./FinanceFnfApprovalPanel";
import { submoduleFields } from "../data/submoduleFields";
import { createOfferLetterPdf } from "../utils/offerLetterPdf";
import { buildHRNextStageDraft,getHRNextStage,hrAutoCodeFields } from "../utils/hrLifecycle";

type Row={id:string;record_code:string;payload:Record<string,unknown>;status:string;updated_at:string};
type Workspace={tenant_id:string;company_id:string;branch_id:string|null;company_name:string};
type RecordAttachment={path:string;name:string;size:number;mime_type:string;uploaded_at:string};
const DOCUMENT_BUCKET="erp-private-documents";
const DOCUMENT_MIME_TYPES=["application/pdf","image/jpeg","image/png","image/webp","image/heic","text/plain","text/csv","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/msword"];
const str=(v:unknown)=>v==null?"":String(v);
const blank=(fields:FieldSpec[])=>Object.fromEntries(fields.map(f=>[f.key,""])) as Record<string,string>;
const hrRegisterKeys:Record<string,string[]>={
 onboarding:["onboarding_code","employee_name","offer_reference","joining_date","onboarding_status","hr_approval_status","employee_activation_status"],employee:["employee_id","employee_name","department","designation","joining_date","employment_status","onboarding_status"],probation:["employee_code","employee","review_cycle","review_due_date","performance_rating","recommendation","approval_status"],confirmation:["employee_code","employee","confirmation_effective_date","probation_outcome","confirmation_status"],attendance:["employee_code","employee","attendance_date","shift","check_in","check_out","attendance_status"],shift:["shift_code","shift_name","effective_from","effective_to","shift_allocation_status"],overtime:["overtime_code","employee","work_date","overtime_hours","approval_status","payment_status"],leave:["leave_code","employee","leave_type","from_date","to_date","days","approval_status"],payroll:["payroll_code","employee","pay_period","gross_earnings","total_deductions","net_pay","approval_status","payment_status"],expense_claim:["claim_code","employee","claim_date","expense_type","claim_amount","approved_amount","approval_status","payment_status"],appraisal:["appraisal_code","employee","review_period","final_score","recommended_increment","approval_status"],training:["training_code","training_name","training_category","start_date","end_date","completion_status"],disciplinary:["case_code","employee","case_date","case_type","severity","case_status"],resignation:["resignation_code","employee","resignation_date","proposed_last_working_day","approved_last_working_day","resignation_status"],exit_clearance:["clearance_code","employee","resignation_reference","last_working_day","clearance_status","noc_status"],fnf_settlement:["settlement_code","employee","last_working_day","gross_settlement","total_deductions","net_settlement","approval_status","payment_date"]
};
const masterLookupKeys:Record<string,string>={
 brand:"brand",unit:"unit_of_measure",purchase_unit:"unit_of_measure",sales_unit:"unit_of_measure",item_group:"item_group",hsn_sac:"hsn_sac",tax_rate:"tax_rate",
 department:"department",designation:"designation",employment_type:"employment_type",leave_type:"leave_type",shift:"shift",
 payment_mode:"payment_mode",currency:"currency",account_group:"account_group",account_type:"account_type",
 cost_center:"cost_center",profit_center:"profit_center",expense_category:"expense_category",
 customer_category:"customer_category",customer_type:"customer_type",customer_group:"customer_group",billing_country:"country",billing_state:"state",billing_city:"city",shipping_country:"country",shipping_state:"state",shipping_city:"city",
 lead_source:"lead_source",lead_stage:"lead_stage",incoterm:"incoterm",transport_mode:"transport_mode",
 warehouse_type:"warehouse_type",stock_adjustment_reason:"stock_adjustment_reason",purchase_category:"purchase_category",
 purchase_reason:"purchase_reason",communication_channel:"communication_channel",document_type:"document_type",
 document_category:"document_category",approval_level:"approval_level",workflow_type:"workflow_type",
 defect_category:"defect_category",inspection_plan:"inspection_plan",asset_category:"asset_category",
 depreciation_method:"depreciation_method",service_category:"service_category",warranty_type:"warranty_type",
 maintenance_type:"maintenance_type",recruitment_source:"recruitment_source",skill:"skill",training_type:"training_type",
 salary_component:"salary_component",payroll_frequency:"payroll_frequency",company_type:"company_type",
 branch_type:"branch_type",country:"country",state:"state",city:"city",business_location:"business_location",
 bank:"bank",bank_account_type:"bank_account_type",payment_terms:"payment_terms",supplier_category:"supplier_category",
 supplier_type:"supplier_type",sales_channel:"sales_channel",price_list:"price_list",discount_type:"discount_type",
 pos_terminal_type:"pos_terminal_type",stock_valuation:"stock_valuation",item_variant:"item_variant",
 place_of_supply:"place_of_supply",port:"port",customs_document_type:"customs_document_type",kpi_category:"kpi_category",
 report_category:"report_category",project_type:"project_type",project_phase:"project_phase"
};
export function ModuleCatalogWorkspace({module}:{module:ModuleItem}){
 const {user}=useAuth();const subs=submodulesFor(module);
 const [subId,setSubId]=useState(subs[0]?.id??"general");const current=subs.find(s=>s.id===subId)??subs[0];
 const [workspace,setWorkspace]=useState<Workspace|null>(null);const [rows,setRows]=useState<Row[]>([]);
 const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);const [generatingPdfId,setGeneratingPdfId]=useState<string|null>(null);const [search,setSearch]=useState("");
 const [error,setError]=useState("");const [notice,setNotice]=useState("");const [open,setOpen]=useState(false);const [editing,setEditing]=useState<Row|null>(null);
 const [attachments,setAttachments]=useState<RecordAttachment[]>([]);const [pendingFiles,setPendingFiles]=useState<File[]>([]);const [removedAttachments,setRemovedAttachments]=useState<string[]>([]);const [workflowSource,setWorkflowSource]=useState<Row|null>(null);const [pendingWorkflowDraft,setPendingWorkflowDraft]=useState<{target:string;draft:Record<string,string>;source:Row}|null>(null);
 const fields=useMemo(()=>{if(module.id==="hr"&&["manpower_requisition","recruitment","candidate","interview","offer"].includes(current.id))return submoduleFields[current.id]??[];return fieldsFor(current.profile,current.id).filter(f=>!(module.id==="sales"&&["sales_order","sales_invoice","sales_return"].includes(current.id)&&["item_summary","line_items","items","quantity","discount","tax_amount","taxable_value","cgst","sgst","igst","grand_total"].includes(f.key))&&!(module.id==="purchase"&&["purchase_order","goods_receipt","purchase_return"].includes(current.id)&&["items","item_lines","quantity"].includes(f.key))).map(f=>f.key==="name"&&["customer","supplier","item","employee"].includes(current.id)?{...f,label:({customer:"Customer Display Name",supplier:"Supplier Display Name",item:"Item / Product Name",employee:"Employee Full Name"} as Record<string,string>)[current.id]}:f)},[current.profile,current.id,module.id]);const [form,setForm]=useState<Record<string,string>>({});
 const itemDetailsEnabled=(module.id==="sales"&&["sales_order","sales_invoice","sales_return"].includes(current.id))||(module.id==="purchase"&&["purchase_order","goods_receipt","purchase_return"].includes(current.id));
 const inventoryPostingDocument=(module.id==="sales"&&current.id==="sales_invoice")||(module.id==="purchase"&&current.id==="goods_receipt");
 const orderWithItems=itemDetailsEnabled;
 const purchaseOrder=module.id==="purchase";
 const hrAssistKind=module.id==="hr"&&["attendance","leave","payroll"].includes(current.id)?current.id as "attendance"|"leave"|"payroll":null;
 const hrSeparationKind=module.id==="hr"&&["resignation","fnf_settlement"].includes(current.id)?(current.id==="resignation"?"resignation":"fnf"):null;
 const [itemLines,setItemLines]=useState<OrderItemLine[]>([createEmptyOrderItem()]);
 const registerFields=useMemo(()=>module.id==="hr"&&current.id==="manpower_requisition"?fields.filter(f=>["requisition_date","requested_by","department","designation","vacancies","employment_type","work_location","priority","required_by","approval_status","recruitment_status"].includes(f.key)):module.id==="hr"&&current.id==="recruitment"?fields.filter(f=>["job_title","department","designation","vacancies","employment_type","location","opening_date","closing_date","hiring_manager","approval_status","recruitment_status"].includes(f.key)):module.id==="hr"&&current.id==="candidate"?fields.filter(f=>["candidate_code","candidate_name","job_title","department","email","mobile","source","total_experience_years","current_employer","expected_ctc","pipeline_stage","candidate_status","recruiter","application_date"].includes(f.key)):module.id==="hr"&&current.id==="interview"?fields.filter(f=>["interview_title","candidate","job_title","recruitment_stage","round_number","scheduled_date","start_time","end_time","interview_mode","interviewer","overall_score","recommendation","decision_status","assessment_status","next_round_date"].includes(f.key)):module.id==="hr"&&current.id==="offer"?fields.filter(f=>["offer_code","offer_title","candidate","job_opening","designation","department","employment_type","work_location","annual_ctc","currency","offer_date","offer_expiry","proposed_joining_date","approval_status","offer_status","candidate_response","joining_status"].includes(f.key)):module.id==="hr"?fields.filter(f=>(hrRegisterKeys[current.id]??[]).includes(f.key)):fields.filter(f=>!["name","reference","description","owner","document_date","due_date","amount","status"].includes(f.key)).slice(0,4),[fields,module.id,current.id]);
 useEffect(()=>{setSubId(subs[0]?.id??"general");setOpen(false);setSearch("");},[module.id]);
 const moduleKey=module.id.replace(/-/g,"_");
 const load=useCallback(async()=>{
  if(!supabase||!user){setLoading(false);return;}setLoading(true);setError("");
  try{
   const {data:m,error:me}=await supabase.from("tenant_memberships").select("tenant_id").eq("user_id",user.id).eq("status","active").limit(1).maybeSingle();if(me)throw me;if(!m)throw new Error("Active tenant membership not found.");
   const {data:c,error:ce}=await supabase.from("companies").select("id,display_name").eq("tenant_id",m.tenant_id).eq("status","active").limit(1).maybeSingle();if(ce)throw ce;if(!c)throw new Error("Create or activate a company first.");
   const {data:b,error:be}=await supabase.from("branches").select("id").eq("company_id",c.id).eq("status","active").limit(1).maybeSingle();if(be)throw be;
   setWorkspace({tenant_id:m.tenant_id,company_id:c.id,branch_id:b?.id??null,company_name:c.display_name});
   const {data:d,error:de}=await supabase.from("business_records").select("id,record_code,payload,status,updated_at").eq("tenant_id",m.tenant_id).eq("company_id",c.id).eq("module_key",moduleKey).eq("entity_type",current.id).order("updated_at",{ascending:false}).limit(1000);if(de)throw de;setRows((d??[]) as Row[]);
  }catch(e){setError(e instanceof Error?e.message:"Unable to load register.");}finally{setLoading(false);}
 },[user,moduleKey,current.id]);
 useEffect(()=>{void load();},[load]);
 const filtered=useMemo(()=>rows.filter(r=>[r.record_code,...Object.values(r.payload).map(str)].join(" ").toLowerCase().includes(search.toLowerCase())),[rows,search]);
 const openNew=()=>{setEditing(null);setWorkflowSource(null);setForm(blank(fields));setItemLines([createEmptyOrderItem()]);setAttachments([]);setPendingFiles([]);setRemovedAttachments([]);setError("");setNotice("");setOpen(true);};
 const openEdit=(r:Row)=>{setEditing(r);setForm(Object.fromEntries(fields.map(f=>[f.key,str(r.payload[f.key])])));const saved=r.payload.item_lines;setItemLines(Array.isArray(saved)&&saved.length?saved as OrderItemLine[]:[createEmptyOrderItem()]);const docs=r.payload.attachments;setAttachments(Array.isArray(docs)?docs as RecordAttachment[]:[]);setPendingFiles([]);setRemovedAttachments([]);setError("");setNotice("");setOpen(true);};
 const openNextStage=async(r:Row)=>{
  if(!supabase||!workspace)return;
  const next=getHRNextStage(current.id,r.payload);if(!next){setError("This record has not met the approval / selection gate for its next HR stage.");return;}
  try{
   const draft=buildHRNextStageDraft(current.id,r);
   const linkedId=String(draft.job_opening||draft.candidate||"");
   if(linkedId&&(next.target==="offer"||next.target==="onboarding")){
    const {data:linked,error:linkedError}=await supabase.from("business_records").select("id,record_code,payload").eq("id",linkedId).eq("tenant_id",workspace.tenant_id).eq("company_id",workspace.company_id).maybeSingle();
    if(linkedError)throw linkedError;
    if(linked&&next.target==="offer"){
     draft.job_summary=String(linked.payload.job_summary||draft.job_summary||"");
     draft.job_responsibilities=String(linked.payload.key_responsibilities||linked.payload.job_description||draft.job_responsibilities||"");
     draft.key_deliverables=String(linked.payload.key_responsibilities||"");
    }
    if(linked&&next.target==="onboarding"){
     draft.first_name=String(linked.payload.first_name||"");draft.middle_name=String(linked.payload.middle_name||"");draft.last_name=String(linked.payload.last_name||"");
     draft.personal_email=String(linked.payload.email||"");draft.mobile=String(linked.payload.mobile||"");
    }
   }
   if(next.target==="onboarding"&&r.payload.candidate){
    const {data:candidate,error:candidateError}=await supabase.from("business_records").select("payload").eq("id",String(r.payload.candidate)).eq("tenant_id",workspace.tenant_id).eq("company_id",workspace.company_id).maybeSingle();
    if(candidateError)throw candidateError;
    if(candidate){draft.first_name=String(candidate.payload.first_name||"");draft.middle_name=String(candidate.payload.middle_name||"");draft.last_name=String(candidate.payload.last_name||"");draft.employee_name=[draft.first_name,draft.middle_name,draft.last_name].filter(Boolean).join(" ");draft.personal_email=String(candidate.payload.email||"");draft.mobile=String(candidate.payload.mobile||"");}
   }
   setWorkflowSource({...r,payload:{...r.payload,__source_entity_type:current.id}});setPendingWorkflowDraft({target:next.target,draft,source:r});setSubId(next.target);setError("");setNotice(next.reason+" — next-stage form opened with linked reference "+r.record_code+".");
  }catch(e){setError(e instanceof Error?e.message:"Unable to prepare the linked HR stage.");}
 };
 useEffect(()=>{
  if(!pendingWorkflowDraft||current.id!==pendingWorkflowDraft.target)return;
  setEditing(null);setForm({...blank(fields),...pendingWorkflowDraft.draft});setItemLines([createEmptyOrderItem()]);setAttachments([]);setPendingFiles([]);setRemovedAttachments([]);setOpen(true);setPendingWorkflowDraft(null);
 },[current.id,fields,pendingWorkflowDraft]);

 const save=async(e:FormEvent)=>{e.preventDefault();if(!supabase||!user||!workspace||!current)return;setSaving(true);setError("");setNotice("");
  try{
   for(const f of fields){if(f.required&&!str(form[f.key]).trim())throw new Error(f.label+" is required.");if(f.kind==="number"&&str(form[f.key]).trim()&&(!Number.isFinite(Number(form[f.key]))||Number(form[f.key])<0))throw new Error(f.label+" must be a valid non-negative number.");}
   const payload:Record<string,unknown>=Object.fromEntries(fields.map(f=>[f.key,str(form[f.key]).trim()||null]));
   if(module.id==="hr"&&workflowSource){payload.workflow_source_id=workflowSource.id;payload.workflow_source_code=workflowSource.record_code;payload.workflow_source_type=workflowSource.payload.__source_entity_type||current.id;payload.workflow_chain_id=workflowSource.payload.workflow_chain_id||workflowSource.id;}
   const supportsDocuments=["customer","supplier","item","employee","candidate","offer","onboarding"].includes(current.id);
   if(supportsDocuments){for(const file of pendingFiles){if(file.size>10*1024*1024)throw new Error(file.name+" exceeds the 10 MB file limit.");if(!DOCUMENT_MIME_TYPES.includes(file.type))throw new Error(file.name+" has an unsupported file type.");}}
   if((current.id==="employee"||current.id==="onboarding")&&!str(payload.name).trim())payload.name=str(payload.employee_name)||[payload.first_name,payload.middle_name,payload.last_name].filter(Boolean).join(" ");
   if(current.id==="employee"){const fullName=[payload.first_name,payload.middle_name,payload.last_name].filter(Boolean).join(" ");if(!str(payload.employee_name).trim())payload.employee_name=fullName;if(!str(payload.display_name).trim())payload.display_name=fullName;}
   if(current.id==="customer"&&!str(payload.name).trim())payload.name=str(payload.legal_name)||str(payload.trade_name);
   if(current.id==="supplier"&&!str(payload.name).trim())payload.name=str(payload.legal_name)||str(payload.trade_name);
   if(current.id==="item"&&!str(payload.name).trim())payload.name=str(payload.item_name)||str(payload.sku);
   if(module.id==="hr"&&current.id==="offer"){
    const offerDate=Date.parse(String(payload.offer_date)+"T00:00:00Z"),expiryDate=Date.parse(String(payload.offer_expiry)+"T00:00:00Z"),joiningDate=Date.parse(String(payload.proposed_joining_date)+"T00:00:00Z");
    if(!Number.isFinite(offerDate)||!Number.isFinite(expiryDate)||!Number.isFinite(joiningDate))throw new Error("Offer date, expiry date and proposed joining date are required.");
    if(expiryDate<offerDate)throw new Error("Offer expiry date must be on or after the offer date.");
    if(joiningDate<offerDate)throw new Error("Proposed joining date cannot be before the offer date.");
    if(!(Number(payload.annual_ctc)>0))throw new Error("Annual CTC must be greater than zero.");
    const ctcParts=["fixed_ctc","variable_ctc","performance_bonus","joining_bonus","retention_bonus","other_allowances"].reduce((sum,key)=>sum+(Number(payload[key])||0),0);
    if(ctcParts>0&&ctcParts>Number(payload.annual_ctc))throw new Error("The compensation breakup cannot exceed Annual CTC.");
    const issueStages=["Ready to Send","Sent","Viewed","Accepted","Accepted with Changes"];
    if(issueStages.includes(str(payload.offer_status))&&payload.approval_status!=="Approved")throw new Error("Offer must receive approval before it can be issued or accepted.");
    if(["Sent","Viewed","Accepted","Accepted with Changes"].includes(str(payload.offer_status))&&!payload.sent_date)throw new Error("Offer sent date is required before marking the offer Sent or beyond.");
    if(["Accepted","Accepted with Changes"].includes(str(payload.offer_status))&&(!payload.acceptance_date||!["Accepted","Accepted with Changes"].includes(str(payload.candidate_response))))throw new Error("Record the candidate's acceptance response and acceptance date.");
    if(payload.offer_status==="Declined"&&!str(payload.decline_reason).trim())throw new Error("Decline reason is required.");
    if(payload.offer_status==="Withdrawn"&&!str(payload.withdrawal_reason).trim())throw new Error("Withdrawal reason is required.");
    if(payload.approval_status==="Approved"&&(!str(payload.approved_by).trim()||!payload.final_approval_date))throw new Error("Approver name and final approval date are required for an approved offer.");
   }
   if(module.id==="hr"&&current.id==="attendance"){
    const toMinutes=(value:unknown)=>{const raw=str(value);if(!/^\d{2}:\d{2}$/.test(raw))return null;const [h,m]=raw.split(":").map(Number);return h<24&&m<60?h*60+m:null;};
    if(payload.check_in&&payload.check_out){const start=toMinutes(payload.check_in),end=toMinutes(payload.check_out);if(start===null||end===null||end<=start)throw new Error("Enter a valid check-in and a later check-out time.");const breakMinutes=Number(payload.break_minutes)||0;if(breakMinutes<0||breakMinutes>=end-start)throw new Error("Break duration must be less than the shift duration.");payload.total_hours=((end-start-breakMinutes)/60).toFixed(2);}
   }
   if(module.id==="hr"&&current.id==="leave"){
    if(payload.from_date&&payload.to_date){const from=Date.parse(String(payload.from_date)+"T00:00:00Z"),to=Date.parse(String(payload.to_date)+"T00:00:00Z");if(!Number.isFinite(from)||!Number.isFinite(to)||to<from)throw new Error("Leave end date must be on or after the start date.");payload.days=Math.floor((to-from)/86400000)+1;}
    if(!editing)payload.approval_status="Pending";
   }
   if(module.id==="hr"&&current.id==="resignation"){
    const submitted=Date.parse(String(payload.resignation_date)+"T00:00:00Z"),last=Date.parse(String(payload.proposed_last_working_day)+"T00:00:00Z");
    if(!Number.isFinite(submitted)||!Number.isFinite(last)||last<submitted)throw new Error("Proposed last working day must be on or after the resignation submission date.");
    const notice=Number(payload.notice_period_days)||0,waived=Number(payload.notice_waived_days)||0;if(notice<0||waived<0||waived>notice)throw new Error("Notice waived days must be between zero and the contractual notice period.");
    const served=Math.floor((last-submitted)/86400000);payload.notice_shortfall_days=Math.max(0,notice-waived-served);
   }
   if(module.id==="hr"&&current.id==="exit_clearance"){
    const keys=["department_clearance","it_clearance","admin_clearance","finance_clearance","inventory_clearance","hr_clearance"];
    const allClear=keys.every(k=>["Cleared","Not Applicable"].includes(str(payload[k])));
    if(payload.noc_status==="Issued"&&!allClear)throw new Error("NOC cannot be issued until all exit clearance items are Cleared or Not Applicable.");
    if(allClear&&!payload.clearance_completed_date)payload.clearance_completed_date=new Date().toISOString().slice(0,10);
   }
   if(module.id==="hr"&&current.id==="fnf_settlement"){
    const clearanceKeys=["department_clearance","it_clearance","admin_clearance","finance_clearance","inventory_clearance","hr_clearance"];
    if(!clearanceKeys.every(k=>["Cleared","Not Applicable"].includes(str(payload[k]))))throw new Error("Full & Final settlement is blocked until all six exit clearances are Cleared or Not Applicable.");
    const payrollDays=Number(payload.payroll_days)||0,payableDays=Number(payload.payable_days)||0,monthlyGross=Number(payload.monthly_gross_salary)||0;
    if(payrollDays<=0||payableDays<=0||payableDays>payrollDays||monthlyGross<=0)throw new Error("Enter valid monthly gross salary, payroll days and payable days.");
    const salary=monthlyGross/payrollDays*payableDays;
    const leave=(Number(payload.leave_balance_days)||0)*(Number(payload.leave_encashment_rate)||0);
    const additions=salary+leave+["salary_arrears","incentives_bonus","reimbursements","gratuity_amount","other_additions"].reduce((s,k)=>s+(Number(payload[k])||0),0);
    const deductions=["notice_recovery","salary_advance_recovery","loan_recovery","asset_recovery","pf_deduction","esi_deduction","tds_deduction","other_deductions"].reduce((s,k)=>s+(Number(payload[k])||0),0);
    if(deductions>additions)throw new Error("Total deductions cannot exceed gross settlement.");
    payload.salary_payable=salary.toFixed(2);payload.leave_encashment=leave.toFixed(2);payload.gross_settlement=additions.toFixed(2);payload.total_deductions=deductions.toFixed(2);payload.net_settlement=(additions-deductions).toFixed(2);payload.clearance_status="Cleared";
    if(!editing)payload.approval_status="Pending Approval";
    if(["Approved","Paid"].includes(str(payload.approval_status))&&!str(payload.approved_by).trim())throw new Error("Approved By is required before approving or paying a settlement.");
    if(payload.approval_status==="Paid"&&(!payload.payment_date||!str(payload.payment_reference).trim()))throw new Error("Payment date and UTR / payment reference are required before marking settlement Paid.");
   }
   if(module.id==="hr"&&current.id==="payroll"){
    const earnings=["basic_salary","hra","allowances","overtime"].reduce((sum,key)=>sum+(Number(payload[key])||0),0);
    const deductions=["pf","esi","tds","other_deductions"].reduce((sum,key)=>sum+(Number(payload[key])||0),0);
    if(deductions>earnings)throw new Error("Payroll deductions cannot exceed gross earnings.");
    payload.gross_earnings=earnings.toFixed(2);payload.total_deductions=deductions.toFixed(2);payload.net_pay=(earnings-deductions).toFixed(2);
   }
   if(orderWithItems){if(!itemLines.length)throw new Error("Add at least one item.");for(const [index,line] of itemLines.entries()){if(!line.item_name.trim())throw new Error("Item name is required on row "+(index+1)+".");if(!(Number(line.quantity)>0))throw new Error("Quantity must be greater than zero on row "+(index+1)+".");if(Number(line.rate)<0)throw new Error("Rate cannot be negative on row "+(index+1)+".");if(Number(line.discount_percent)<0||Number(line.discount_percent)>100||Number(line.tax_percent)<0||Number(line.tax_percent)>100)throw new Error("Discount and tax must be between 0 and 100.");}
    const totals=itemLines.reduce((acc,line)=>{const gross=Number(line.quantity||0)*Number(line.rate||0);const disc=gross*Number(line.discount_percent||0)/100;const tax=(gross-disc)*Number(line.tax_percent||0)/100;return {qty:acc.qty+Number(line.quantity||0),subtotal:acc.subtotal+gross,discount:acc.discount+disc,tax:acc.tax+tax,total:acc.total+gross-disc+tax};},{qty:0,subtotal:0,discount:0,tax:0,total:0});
    if(inventoryPostingDocument&&itemLines.some(line=>!line.item_record_id))throw new Error("Select a saved Item Master entry on every line before saving this stock document.");
    payload.item_lines=itemLines;payload.lines=itemLines.map(line=>({item_id:line.item_record_id??null,item_name:line.item_name,item_code:line.item_code,quantity:Number(line.quantity),received_quantity:Number(line.quantity),rate:Number(line.rate),unit:line.unit,discount_percent:Number(line.discount_percent),tax_percent:Number(line.tax_percent),description:line.description}));payload.total_quantity=totals.qty;payload.subtotal=totals.subtotal;payload.discount_total=totals.discount;payload.tax_amount=totals.tax;payload.grand_total=totals.total;payload.item_summary=itemLines.map(line=>line.item_name+" × "+line.quantity).join(", ");payload.items=payload.item_summary;
   }
   const status=str(form.status)||"Draft";
   const recordId=editing?.id??crypto.randomUUID();const uploaded:RecordAttachment[]=[];let committed=false;
   try{
    if(supportsDocuments&&pendingFiles.length){
     for(const file of pendingFiles){const safeName=file.name.normalize("NFKC").replace(/[^a-zA-Z0-9._-]+/g,"_").slice(-120)||"document";const path=workspace.tenant_id+"/"+workspace.company_id+"/"+moduleKey+"/"+current.id+"/"+recordId+"/"+crypto.randomUUID()+"-"+safeName;
      const {error:uploadError}=await supabase.storage.from(DOCUMENT_BUCKET).upload(path,file,{contentType:file.type,upsert:false});if(uploadError)throw uploadError;
      uploaded.push({path,name:file.name,size:file.size,mime_type:file.type,uploaded_at:new Date().toISOString()});
     }
    }
    const nextAttachments=[...attachments.filter(a=>!removedAttachments.includes(a.path)),...uploaded];if(supportsDocuments)payload.attachments=nextAttachments;
    if(editing){const replacementPayload=module.id==="hr"&&["manpower_requisition","recruitment","candidate","interview","offer"].includes(current.id)?{...payload,...Object.fromEntries(["workflow_source_id","workflow_source_code","workflow_source_type","workflow_chain_id"].filter(k=>editing.payload[k]!==undefined).map(k=>[k,editing.payload[k]]))}:{...editing.payload,...payload};const {error:e1}=await supabase.from("business_records").update({payload:replacementPayload,status:status.toLowerCase().replace(/\s+/g,"_"),updated_by:user.id}).eq("id",editing.id).eq("tenant_id",workspace.tenant_id).eq("company_id",workspace.company_id);if(e1)throw e1;committed=true;}
    else{
     const prefix=(current.id.replace(/[^a-z0-9]/gi,"").slice(0,5)||"DOC").toUpperCase()+"-";
     const {data:code,error:ne}=await supabase.rpc("next_document_number",{p_tenant_id:workspace.tenant_id,p_company_id:workspace.company_id,p_branch_id:workspace.branch_id,p_document_type:(moduleKey+"_"+current.id).toUpperCase(),p_prefix:prefix,p_padding:5});if(ne)throw ne;
     const autoCodeField:Record<string,string>={customer:"customer_code",supplier:"supplier_code",item:"sku",employee:"employee_id",candidate:"candidate_code",interview:"interview_code",offer:"offer_code"};
     const codeField=module.id==="hr"?(hrAutoCodeFields[current.id]||""):autoCodeField[current.id];if(codeField)payload[codeField]=code;
     const {error:ie}=await supabase.from("business_records").insert({id:recordId,tenant_id:workspace.tenant_id,company_id:workspace.company_id,branch_id:workspace.branch_id,module_key:moduleKey,entity_type:current.id,record_code:code,payload,status:status.toLowerCase().replace(/\s+/g,"_"),created_by:user.id,updated_by:user.id});if(ie)throw ie;committed=true;setNotice("Record created with automatic code "+code+".");
    }
   }catch(saveError){if(uploaded.length&&!committed)await supabase.storage.from(DOCUMENT_BUCKET).remove(uploaded.map(a=>a.path));throw saveError;}
   if(removedAttachments.length){const {error:removeError}=await supabase.storage.from(DOCUMENT_BUCKET).remove(removedAttachments);if(removeError)setNotice("Record saved. Some removed files could not be deleted; contact an administrator.");}
   if(editing)setNotice("Record updated successfully.");setWorkflowSource(null);setOpen(false);setPendingFiles([]);setRemovedAttachments([]);await load();
  }catch(e){setError(e instanceof Error?e.message:"Unable to save record.");}finally{setSaving(false);}
 };
 const generateOfferPdf=async(r:Row)=>{
  if(!supabase||!workspace||!user)return;
  const p=r.payload;
  if(str(p.approval_status)!=="Approved"){setError("Approve this offer before generating the official offer letter PDF.");return;}
  if(!str(p.job_responsibilities).trim()||!str(p.job_summary).trim()){setError("Complete the role overview and key job responsibilities before generating the offer letter.");return;}
  setGeneratingPdfId(r.id);setError("");setNotice("");
  let uploadedPath="";
  try{
   const blob=createOfferLetterPdf(p,workspace.company_name,r.record_code);
   const offerCode=str(p.offer_code)||r.record_code;
   const fileName=(offerCode.replace(/[^a-zA-Z0-9_-]/g,"_")||"offer")+"_Offer_Letter.pdf";
   const url=URL.createObjectURL(blob);const anchor=document.createElement("a");anchor.href=url;anchor.download=fileName;document.body.appendChild(anchor);anchor.click();anchor.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1500);
   try{
    const path=workspace.tenant_id+"/"+workspace.company_id+"/hr/offer/"+r.id+"/"+crypto.randomUUID()+"-"+fileName;
    const {error:uploadError}=await supabase.storage.from(DOCUMENT_BUCKET).upload(path,blob,{contentType:"application/pdf",upsert:false});
    if(uploadError)throw uploadError;
    uploadedPath=path;
    const doc:RecordAttachment={path,name:fileName,size:blob.size,mime_type:"application/pdf",uploaded_at:new Date().toISOString()};
    const oldDocs=Array.isArray(p.attachments)?p.attachments as RecordAttachment[]:[];
    const {error:updateError}=await supabase.from("business_records").update({payload:{...p,attachments:[...oldDocs,doc]},updated_by:user.id}).eq("id",r.id).eq("tenant_id",workspace.tenant_id).eq("company_id",workspace.company_id);
    if(updateError)throw updateError;
    setNotice("Professional offer letter PDF generated, saved to private documents and downloaded.");
    await load();
   }catch(archiveError){
    if(uploadedPath)await supabase.storage.from(DOCUMENT_BUCKET).remove([uploadedPath]);
    setNotice("Offer letter PDF downloaded. Private document archiving was not completed: "+(archiveError instanceof Error?archiveError.message:"permission or storage error")+".");
   }
  }catch(e){setError(e instanceof Error?e.message:"Unable to generate the offer letter PDF.");}
  finally{setGeneratingPdfId(null);}
 };
 const postInventory=async(r:Row)=>{if(!supabase||!workspace||!user)return;setError("");setNotice("");try{const {data,error:postError}=await supabase.rpc("post_inventory_document",{p_record_id:r.id});if(postError)throw postError;const result=data as {posted?:boolean;already_posted?:boolean;movement_count?:number};setNotice(result.already_posted?"Inventory was already posted for "+r.record_code+".":`Inventory posted for ${r.record_code}: ${result.movement_count??0} stock movement(s).`);await load();}catch(e){setError(e instanceof Error?e.message:"Unable to post inventory for this document.");}};
 const remove=async(r:Row)=>{if(!supabase||!workspace||!window.confirm("Delete "+r.record_code+" and its attached documents? This cannot be undone."))return;try{const {error:e}=await supabase.from("business_records").delete().eq("id",r.id).eq("tenant_id",workspace.tenant_id).eq("company_id",workspace.company_id);if(e)throw e;const docs=Array.isArray(r.payload.attachments)?r.payload.attachments as RecordAttachment[]:[];let cleanupFailed=false;if(docs.length){const {error:storageError}=await supabase.storage.from(DOCUMENT_BUCKET).remove(docs.map(a=>a.path));cleanupFailed=Boolean(storageError);}setNotice(cleanupFailed?"Record deleted. Some private files could not be removed; ask an administrator to clean them up.":"Record and attached documents deleted.");await load();}catch(e){setError(e instanceof Error?e.message:"Unable to delete record.");}};
 const openAttachment=async(doc:RecordAttachment)=>{if(!supabase)return;const popup=window.open("about:blank","_blank");try{const {data,error:linkError}=await supabase.storage.from(DOCUMENT_BUCKET).createSignedUrl(doc.path,60);if(linkError)throw linkError;if(popup)popup.location.href=data.signedUrl;else window.location.href=data.signedUrl;}catch(e){popup?.close();setError(e instanceof Error?e.message:"Unable to open document.");}};
 const renderField=(f:FieldSpec)=>{
  if(module.id==="hr"&&Object.values(hrAutoCodeFields).includes(f.key))return <label key={f.key}>{f.label}<input value={form[f.key]??""} placeholder="Automatically generated on save" readOnly disabled/></label>;
  const operationalAliases:Record<string,string>={reporting_manager:"employee",account_manager:"employee",purchase_manager:"employee",preferred_supplier:"supplier",default_warehouse:"warehouse",job_opening:"recruitment",candidate:"candidate",interview_reference:"interview",offer_reference:"offer",resignation_reference:"resignation",manpower_requisition_reference:"manpower_requisition",onboarding_reference:"onboarding",candidate_reference:"candidate"};
  const operationalSource=operationalAliases[f.key]??(["customer","supplier","employee","item","product","warehouse","account_code","bank_account","vehicle","project"].includes(f.key)?f.key:undefined);
  if(operationalSource&&workspace)return <OperationalRecordSelect key={f.key} source={operationalSource} tenantId={workspace.tenant_id} companyId={workspace.company_id} label={f.label} required={f.required} value={form[f.key]??""} onChange={next=>setForm(v=>({...v,[f.key]:next}))}/>;
  const definitionKey=f.key==="category"?(module.id==="inventory"?"item_category":module.id==="assets"?"asset_category":module.id==="documents"?"document_category":undefined):masterLookupKeys[f.key];
  if(definitionKey&&workspace)return <MasterLookupSelect key={f.key} definitionKey={definitionKey} tenantId={workspace.tenant_id} companyId={workspace.company_id} label={f.label} required={f.required} value={form[f.key]??""} onChange={next=>setForm(v=>({...v,[f.key]:next}))}/>;
  return <label key={f.key}>{f.label}{f.required?" *":""}{f.kind==="textarea"?<textarea rows={3} required={f.required} value={form[f.key]??""} placeholder={f.placeholder} onChange={e=>setForm(v=>({...v,[f.key]:e.target.value}))}/>:f.kind==="select"?<select required={f.required} value={form[f.key]??""} onChange={e=>setForm(v=>({...v,[f.key]:e.target.value}))}><option value="">Select {f.label}</option>{(f.options??[]).map(o=><option key={o}>{o}</option>)}</select>:<input required={f.required} type={f.kind??"text"} step={f.step} value={form[f.key]??""} placeholder={f.placeholder} onChange={e=>setForm(v=>({...v,[f.key]:e.target.value}))}/>}</label>;
 };
 if(module.id==="finance") return <><AccountingFinancePanel/><FinanceFnfApprovalPanel/></>;
 return <section className="workspace-card module-catalog-workspace">
  <div className="workspace-toolbar"><div><span className="workspace-eyebrow">{module.name.toUpperCase()}</span><h2>{current.name} Register</h2><p>{workspace?.company_name??"Company workspace"} · {rows.length} records · Dedicated submodule register</p></div><button className="button button-primary" onClick={openNew}><Plus size={16}/> Add {current.name.replace(/s$/,"")}</button></div>
  {module.id==="inventory"&&<InventoryLedgerPanel/>}
  <div className="catalog-subnav">{subs.map(s=><button key={s.id} className={s.id===subId?"active":""} onClick={()=>{setSubId(s.id);setSearch("");setOpen(false);}}>{s.name}</button>)}</div>
  {notice&&<div className="workspace-success"><CheckCircle2 size={16}/>{notice}</div>}{error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}
  <div className="workspace-register-tools"><div className="workspace-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={"Search "+current.name.toLowerCase()+" records…"}/></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
  {loading?<div className="workspace-loading"><LoaderCircle className="spin" size={20}/> Loading secure register…</div>:filtered.length===0?<div className="workspace-empty"><ClipboardList size={30}/><strong>No {current.name.toLowerCase()} found</strong><span>Create the first entry. Its document code will be generated automatically.</span><button className="button button-primary" onClick={openNew}><Plus size={15}/> Add first record</button></div>:
   <div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>DOCUMENT CODE</th><th>NAME / TITLE</th>{registerFields.map(f=><th key={f.key}>{f.label.toUpperCase()}</th>)}<th>STATUS</th><th>UPDATED</th><th>ACTIONS</th></tr></thead><tbody>{filtered.map(r=><tr key={r.id}><td className="workspace-code">{r.record_code}</td><td><strong>{str(r.payload.name)||str(r.payload.interview_title)||str(r.payload.offer_title)||str(r.payload.candidate_name)||str(r.payload.job_title)||str(r.payload.legal_name)||str(r.payload.trade_name)||str(r.payload.customer_name)||str(r.payload.supplier_name)||str(r.payload.product_name)||str(r.payload.item_name)||[str(r.payload.first_name),str(r.payload.last_name)].filter(Boolean).join(" ")||str(r.payload.customer)||str(r.payload.party)||str(r.payload.employee)||str(r.payload.product)||str(r.payload.supplier)||str(r.payload.item)||"—"}</strong><small>{str(r.payload.description)||str(r.payload.workflow_source_code)||str(r.payload.reference)||str(r.payload.document_no)}</small></td>{registerFields.map(f=><td key={f.key}>{str(r.payload[f.key])||"—"}</td>)}<td><span className={"workspace-status "+r.status}>{r.status.replace(/_/g," ")}</span></td><td>{new Date(r.updated_at).toLocaleDateString("en-IN")}</td><td><div className="workspace-row-actions">{module.id==="hr"&&getHRNextStage(current.id,r.payload)&&<button aria-label={getHRNextStage(current.id,r.payload)?.label||"Create next HR stage"} title={getHRNextStage(current.id,r.payload)?.label+" · "+getHRNextStage(current.id,r.payload)?.reason} onClick={()=>void openNextStage(r)}><ArrowRight size={15}/></button>}{module.id==="hr"&&current.id==="offer"&&<button aria-label="Generate offer letter PDF" title={generatingPdfId===r.id?"Generating PDF…":"Generate offer letter PDF"} disabled={generatingPdfId===r.id} onClick={()=>void generateOfferPdf(r)}><FileText size={15}/></button>}{((module.id==="sales"&&current.id==="sales_invoice")||(module.id==="purchase"&&current.id==="goods_receipt"))&&r.status==="active"&&!r.payload.inventory_posted_at&&<button aria-label="Post inventory" title="Post inventory" onClick={()=>void postInventory(r)}><PackageCheck size={15}/></button>}<button aria-label="Edit record" onClick={()=>openEdit(r)}><Pencil size={15}/></button><button aria-label="Delete record" onClick={()=>void remove(r)}><Trash2 size={15}/></button></div></td></tr>)}</tbody></table></div>}
  {open&&<div className="workspace-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setOpen(false);}}><form className="workspace-modal catalog-form" onSubmit={save}><div className="workspace-modal-head"><div><span className="workspace-eyebrow">{editing?"EDIT "+current.name.toUpperCase():"NEW "+current.name.toUpperCase()}</span><h3>{editing?"Update "+current.name:"Create "+current.name}</h3></div><button type="button" className="workspace-modal-close" onClick={()=>setOpen(false)}>×</button></div>
   <div className="catalog-form-intro"><strong>{current.name}</strong><span>{current.description}. Fields marked * are required. Code is system-generated.</span></div><div className="catalog-fields">{fields.map(renderField)}</div>{hrAssistKind&&<HRWorkflowAssist kind={hrAssistKind} values={form} onApply={next=>setForm(v=>({...v,...Object.fromEntries(Object.entries(next).map(([key,value])=>[key,String(value)]))}))}/>}{hrSeparationKind&&<HRSeparationAssist kind={hrSeparationKind} values={form} onApply={next=>setForm(v=>({...v,...Object.fromEntries(Object.entries(next).map(([key,value])=>[key,String(value)]))}))}/>}{["customer","supplier","item","employee","candidate","offer","onboarding"].includes(current.id)&&<section className="record-documents"><div className="record-documents-head"><div><strong><FileText size={16}/> Documents & Attachments</strong><span>Private tenant storage · PDF, images, Office documents, CSV · 10 MB per file</span></div><label className="button button-light record-document-add"><Plus size={14}/> Add files<input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.txt,.csv,.xlsx,.xls,.docx,.doc" onChange={e=>{const picked=Array.from(e.target.files??[]);setPendingFiles(v=>[...v,...picked]);e.currentTarget.value="";}}/></label></div>{attachments.filter(a=>!removedAttachments.includes(a.path)).map(doc=><div className="record-document-row" key={doc.path}><FileText size={16}/><div><strong>{doc.name}</strong><small>{(doc.size/1024).toFixed(0)} KB · {new Date(doc.uploaded_at).toLocaleDateString("en-IN")}</small></div><button type="button" aria-label={"Open "+doc.name} onClick={()=>void openAttachment(doc)}><Download size={15}/></button><button type="button" aria-label={"Remove "+doc.name} onClick={()=>setRemovedAttachments(v=>[...v,doc.path])}><X size={15}/></button></div>)}{pendingFiles.map((file,index)=><div className="record-document-row pending" key={file.name+"-"+index}><FileText size={16}/><div><strong>{file.name}</strong><small>{(file.size/1024).toFixed(0)} KB · Ready to upload</small></div><button type="button" aria-label={"Remove "+file.name} onClick={()=>setPendingFiles(v=>v.filter((_,i)=>i!==index))}><X size={15}/></button></div>)}{!attachments.length&&!pendingFiles.length&&<p className="record-documents-empty">No documents attached yet.</p>}</section>}{orderWithItems&&<ItemDetailsTable value={itemLines} onChange={setItemLines} purchase={purchaseOrder} tenantId={workspace?.tenant_id??""} companyId={workspace?.company_id??""}/ >}{editing&&<p className="workspace-code-hint">Document code: {editing.record_code} · Code cannot be changed.</p>}
   {error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}<div className="workspace-modal-actions"><button type="button" className="button button-light" onClick={()=>setOpen(false)}>Cancel</button><button className="button button-primary" disabled={saving}>{saving?<LoaderCircle className="spin" size={16}/>:null}{editing?"Save changes":"Save record"}</button></div>
  </form></div>}
 </section>;
}
