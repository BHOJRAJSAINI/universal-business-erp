import { useEffect, useState } from "react";
import { AlertCircle, LoaderCircle } from "lucide-react";
import { supabase } from "../lib/supabase";

type Option = { id:string; code:string; name:string };
type Props = { source:string; tenantId:string; companyId:string; label:string; value:string; required?:boolean; onChange:(value:string)=>void };

type RecordSource={module:string;entity:string;nameKeys:string[];eligible?:(payload:Record<string,any>)=>boolean};
const recordSources:Record<string,RecordSource> = {
 customer:{module:"support",entity:"customer",nameKeys:["name","customer_name","company_name"]},
 supplier:{module:"purchase",entity:"supplier",nameKeys:["name","supplier_name","company_name"]},
 employee:{module:"hr",entity:"employee",nameKeys:["name","employee_name","first_name"]},
 item:{module:"inventory",entity:"item",nameKeys:["name","item_name","product_name"]},
 product:{module:"inventory",entity:"item",nameKeys:["name","item_name","product_name"]},
 vehicle:{module:"logistics",entity:"vehicle",nameKeys:["name","registration_no","vehicle_number"]},
 project:{module:"projects",entity:"project",nameKeys:["name","project_name"]},
 recruitment:{module:"hr",entity:"recruitment",nameKeys:["job_title","name"],eligible:p=>String(p.approval_status).toLowerCase()==="approved"},
 candidate:{module:"hr",entity:"candidate",nameKeys:["candidate_name","name"],eligible:p=>["shortlisted","selected","interview"].some(s=>[String(p.candidate_status||"").toLowerCase(),String(p.pipeline_stage||"").toLowerCase(),String(p.screening_status||"").toLowerCase()].includes(s))},
 interview:{module:"hr",entity:"interview",nameKeys:["interview_title","name"],eligible:p=>["selected","recommended","strong hire","hire","hire with conditions"].some(s=>[String(p.decision_status||"").toLowerCase(),String(p.recommendation||"").toLowerCase()].includes(s))},
 offer:{module:"hr",entity:"offer",nameKeys:["offer_title","name"],eligible:p=>String(p.approval_status).toLowerCase()==="approved"&&String(p.offer_status).toLowerCase()==="accepted"},
 onboarding:{module:"hr",entity:"onboarding",nameKeys:["employee_name","name"],eligible:p=>String(p.onboarding_status).toLowerCase()==="completed"&&String(p.documents_verified).toLowerCase()==="yes"},
 resignation:{module:"hr",entity:"resignation",nameKeys:["employee","name"],eligible:p=>["accepted","notice period"].includes(String(p.resignation_status).toLowerCase())&&Boolean(p.approved_last_working_day)},
 manpower_requisition:{module:"hr",entity:"manpower_requisition",nameKeys:["designation","name"],eligible:p=>String(p.approval_status).toLowerCase()==="approved"},
};

export function OperationalRecordSelect({source,tenantId,companyId,label,value,required,onChange}:Props){
 const [options,setOptions]=useState<Option[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 useEffect(()=>{
  let alive=true;
  const load=async()=>{
   if(!supabase||!tenantId||!companyId){setLoading(false);return;}
   setLoading(true);setError("");
   try{
    let result:Option[]=[];
    if(source==="warehouse"){
     const {data,error:e}=await supabase.from("inventory_warehouses").select("id,warehouse_code,warehouse_name").eq("tenant_id",tenantId).eq("company_id",companyId).eq("status","active").order("warehouse_name").limit(500);
     if(e)throw e;result=(data??[]).map((r:any)=>({id:r.id,code:r.warehouse_code,name:r.warehouse_name}));
    }else if(source==="account_code"||source==="bank_account"){
     const {data,error:e}=await supabase.from("finance_accounts").select("id,account_code,account_name").eq("tenant_id",tenantId).eq("company_id",companyId).eq("is_active",true).order("account_name").limit(500);
     if(e)throw e;result=(data??[]).map((r:any)=>({id:r.id,code:r.account_code,name:r.account_name}));
    }else{
     const config=recordSources[source];
     if(!config){setOptions([]);return;}
     const {data,error:e}=await supabase.from("business_records").select("id,record_code,payload").eq("tenant_id",tenantId).eq("company_id",companyId).eq("module_key",config.module).eq("entity_type",config.entity).order("updated_at",{ascending:false}).limit(500);
     if(e)throw e;
     result=(data??[]).filter((r:any)=>!config.eligible||config.eligible(r.payload??{})).map((r:any)=>({id:r.id,code:r.record_code,name:String(config.nameKeys.map(k=>r.payload?.[k]).find(Boolean)??r.record_code)}));
    }
    if(alive)setOptions(result);
   }catch(e){if(alive)setError(e instanceof Error?e.message:"Unable to load operational records.");}
   finally{if(alive)setLoading(false);}
  };
  void load();return()=>{alive=false;};
 },[source,tenantId,companyId]);
 return <label>{label}{required?" *":""}<select required={required} value={value} disabled={loading||!!error} onChange={e=>onChange(e.target.value)}><option value="">{loading?"Loading "+label.toLowerCase()+"…":"Select "+label}</option>{options.map(o=><option key={o.id} value={o.id}>{o.name} · {o.code}</option>)}</select>{loading&&<small className="field-help"><LoaderCircle size={12}/> Loading operational records</small>}{error&&<small className="field-error"><AlertCircle size={12}/> {error}</small>}{!loading&&!error&&!options.length&&<small className="field-help">No active records found. Create the record in its source module first.</small>}</label>;
}
