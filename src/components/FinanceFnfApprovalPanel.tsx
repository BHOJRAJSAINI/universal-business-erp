import { useCallback,useEffect,useState } from "react";
import { AlertCircle,CheckCircle2,LoaderCircle,RefreshCw,WalletCards,Check, X } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { supabase } from "../lib/supabase";

type Scope={tenant_id:string;company_id:string;company_name:string};
type FnfRow={id:string;record_code:string;payload:Record<string,unknown>;status:string;updated_at:string};
const money=(value:unknown)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(value)||0);
const str=(value:unknown)=>value==null?"":String(value);

export function FinanceFnfApprovalPanel(){
 const {user}=useAuth();
 const [scope,setScope]=useState<Scope|null>(null);
 const [rows,setRows]=useState<FnfRow[]>([]);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [payingId,setPayingId]=useState("");
 const [paymentDate,setPaymentDate]=useState(new Date().toISOString().slice(0,10));
 const [paymentReference,setPaymentReference]=useState("");

 const load=useCallback(async()=>{
  if(!supabase||!user){setLoading(false);return;}
  setLoading(true);setError("");
  try{
   const {data:m,error:me}=await supabase.from("tenant_memberships").select("tenant_id").eq("user_id",user.id).eq("status","active").limit(1).maybeSingle();
   if(me)throw me;if(!m)throw new Error("Active tenant membership not found.");
   const {data:c,error:ce}=await supabase.from("companies").select("id,display_name").eq("tenant_id",m.tenant_id).eq("status","active").limit(1).maybeSingle();
   if(ce)throw ce;if(!c)throw new Error("Create or activate a company first.");
   setScope({tenant_id:m.tenant_id,company_id:c.id,company_name:c.display_name});
   const {data,error:queryError}=await supabase.from("business_records")
    .select("id,record_code,payload,status,updated_at")
    .eq("tenant_id",m.tenant_id).eq("company_id",c.id)
    .eq("module_key","hr").eq("entity_type","fnf_settlement")
    .order("updated_at",{ascending:false}).limit(500);
   if(queryError)throw queryError;
   setRows((data??[]) as FnfRow[]);
  }catch(e){setError(e instanceof Error?e.message:"Unable to load Full & Final approvals.");}
  finally{setLoading(false);}
 },[user]);
 useEffect(()=>{void load();},[load]);

 const update=async(row:FnfRow,next:Record<string,unknown>)=>{
  if(!supabase||!user||!scope)return;
  setSaving(true);setError("");setNotice("");
  try{
   const {data,error:updateError}=await supabase.from("business_records")
    .update({payload:next,updated_by:user.id})
    .eq("id",row.id).eq("tenant_id",scope.tenant_id).eq("company_id",scope.company_id)
    .select("id,record_code,payload,status,updated_at").single();
   if(updateError)throw updateError;
   setRows(current=>current.map(item=>item.id===row.id?data as FnfRow:item));
   setNotice(row.record_code+" updated successfully.");
   setPayingId("");setPaymentReference("");
  }catch(e){setError(e instanceof Error?e.message:"Unable to update settlement. Check Finance permissions and workflow requirements.");}
  finally{setSaving(false);}
 };
 const approve=(row:FnfRow)=>void update(row,{...row.payload,approval_status:"Approved",approved_by:user?.email||user?.id||"Finance"});
 const reject=(row:FnfRow)=>void update(row,{...row.payload,approval_status:"Rejected",settlement_notes:[str(row.payload.settlement_notes),"Rejected by Finance"].filter(Boolean).join(" · ")});
 const pay=(row:FnfRow)=>{
  if(!paymentDate||!paymentReference.trim()){setError("Payment date and UTR / reference are required.");return;}
  void update(row,{...row.payload,approval_status:"Paid",payment_date:paymentDate,payment_reference:paymentReference.trim()});
 };
 const pending=rows.filter(r=>str(r.payload.approval_status)==="Pending Approval");
 const approved=rows.filter(r=>str(r.payload.approval_status)==="Approved");
 const paid=rows.filter(r=>str(r.payload.approval_status)==="Paid");

 return <section className="workspace-card finance-panel finance-fnf-panel">
  <div className="workspace-toolbar"><div><span className="workspace-eyebrow">HR EXIT · FINANCE CONTROL</span><h2>Full & Final Approval Queue</h2><p>{scope?.company_name??"Company workspace"} · Finance review and settlement payment</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
  {notice&&<div className="workspace-success"><CheckCircle2 size={16}/>{notice}</div>}
  {error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}
  {loading?<div className="workspace-loading"><LoaderCircle className="spin" size={20}/> Loading settlement queue…</div>:<>
   <div className="finance-kpis"><article><span>Awaiting Approval</span><strong>{pending.length}</strong></article><article><span>Approved · Awaiting Payment</span><strong>{approved.length}</strong></article><article><span>Paid Settlements</span><strong>{paid.length}</strong></article></div>
   <div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>SETTLEMENT</th><th>EMPLOYEE</th><th>LAST WORKING DAY</th><th>NET PAYABLE</th><th>STATUS</th><th>FINANCE ACTION</th></tr></thead><tbody>
    {rows.filter(r=>["Pending Approval","Approved","Paid"].includes(str(r.payload.approval_status))).map(row=>{
     const status=str(row.payload.approval_status);
     return <tr key={row.id}>
      <td><strong className="workspace-code">{row.record_code}</strong><div className="finance-note">{str(row.payload.resignation_reference)}</div></td>
      <td>{str(row.payload.employee)||"—"}</td>
      <td>{str(row.payload.last_working_day)||"—"}</td>
      <td><strong>{money(row.payload.net_settlement)}</strong></td>
      <td><span className={"workspace-status "+status.toLowerCase().replace(/\s+/g,"_")}>{status}</span></td>
      <td><div className="finance-fnf-actions">
       {status==="Pending Approval"&&<><button className="button button-primary" disabled={saving} onClick={()=>approve(row)}><Check size={14}/> Approve</button><button className="button button-light" disabled={saving} onClick={()=>reject(row)}><X size={14}/> Reject</button></>}
       {status==="Approved"&&<button className="button button-primary" disabled={saving} onClick={()=>{setPayingId(row.id);setPaymentDate(new Date().toISOString().slice(0,10));setPaymentReference("");setError("");}}>Record Payment</button>}
       {status==="Paid"&&<span className="finance-note">Paid · {str(row.payload.payment_date)}<br/>{str(row.payload.payment_reference)}</span>}
      </div>
      {payingId===row.id&&status==="Approved"&&<div className="finance-fnf-payment"><label>Payment Date<input type="date" value={paymentDate} onChange={e=>setPaymentDate(e.target.value)}/></label><label>UTR / Payment Reference<input value={paymentReference} onChange={e=>setPaymentReference(e.target.value)} placeholder="Enter bank UTR / reference"/></label><div><button className="button button-light" onClick={()=>setPayingId("")}>Cancel</button><button className="button button-primary" disabled={saving} onClick={()=>pay(row)}>{saving?"Saving…":"Confirm Paid"}</button></div></div>}
      </td>
     </tr>;
    })}
   </tbody></table>
   {!rows.some(r=>["Pending Approval","Approved","Paid"].includes(str(r.payload.approval_status)))&&<div className="workspace-empty"><WalletCards size={28}/><strong>No Full & Final settlements</strong><span>HR-submitted settlements will appear here for Finance review.</span></div>}
   </div>
   <p className="finance-note">Finance approval and payment are validated again by PostgreSQL. Paid settlement financial values are locked; only employee acknowledgement and settlement notes remain editable.</p>
  </>}
 </section>;
}
