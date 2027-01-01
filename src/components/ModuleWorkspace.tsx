import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, ClipboardList, ExternalLink, FileText, LoaderCircle, Paperclip, Pencil, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { createTenantDocumentUrl, deleteTenantDocument, rollbackTenantDocuments, uploadTenantDocuments, type TenantDocumentScope } from "../lib/storage";
import { supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthProvider";
import type { ModuleItem } from "../data/modules";

type StoredAttachment = { bucket:string; path:string; originalName:string; size:number; mimeType:string; uploadedAt:string };
type RecordRow = { id:string; record_code:string; payload:Record<string,unknown>; status:string; created_at:string; updated_at:string };
type Workspace = { tenant_id:string; company_id:string; branch_id:string|null; company_name:string; branch_name:string };
const slug=(value:string)=>value.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
const asText=(v:unknown)=>typeof v==="string"?v:v==null?"":String(v);
export function ModuleWorkspace({module}:{module:ModuleItem}){
 const {user}=useAuth();
 const [workspace,setWorkspace]=useState<Workspace|null>(null);
 const [records,setRecords]=useState<RecordRow[]>([]);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [search,setSearch]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [showSetup,setShowSetup]=useState(false);
 const [editing,setEditing]=useState<RecordRow|null>(null);
 const [showForm,setShowForm]=useState(false);
 const [form,setForm]=useState({name:"",reference:"",description:"",amount:"",status:"active"});
 const [pendingFiles,setPendingFiles]=useState<File[]>([]);
 const [attachmentBusy,setAttachmentBusy]=useState(false);
 const [setup,setSetup]=useState({tenant:"My Business",company:"My Company",companyCode:"COMP",branch:"Main Branch",branchCode:"MAIN"});
 const entityType=module.id.replace(/-/g,"_");
 const moduleKey=module.id.replace(/-/g,"_");
 const load=useCallback(async()=>{
  if(!supabase||!user){setLoading(false);return;}
  setLoading(true);setError("");
  try{
   const {data:membership,error:memberError}=await supabase.from("tenant_memberships").select("tenant_id").eq("user_id",user.id).eq("status","active").limit(1).maybeSingle();
   if(memberError)throw memberError;
   if(!membership){setWorkspace(null);setShowSetup(true);setRecords([]);return;}
   const {data:company,error:companyError}=await supabase.from("companies").select("id,display_name").eq("tenant_id",membership.tenant_id).eq("status","active").limit(1).maybeSingle();
   if(companyError)throw companyError;
   if(!company){setWorkspace(null);setError("Tenant is active but no company is configured. Contact the tenant owner.");return;}
   const {data:branch,error:branchError}=await supabase.from("branches").select("id,branch_name").eq("company_id",company.id).eq("status","active").limit(1).maybeSingle();
   if(branchError)throw branchError;
   setWorkspace({tenant_id:membership.tenant_id,company_id:company.id,branch_id:branch?.id??null,company_name:company.display_name,branch_name:branch?.branch_name??"All branches"});
   const {data,error:recordsError}=await supabase.from("business_records").select("id,record_code,payload,status,created_at,updated_at").eq("tenant_id",membership.tenant_id).eq("company_id",company.id).eq("module_key",moduleKey).eq("entity_type",entityType).order("updated_at",{ascending:false}).limit(250);
   if(recordsError)throw recordsError;
   setRecords((data??[]) as RecordRow[]);
  }catch(e){setError(e instanceof Error?e.message:"Unable to load module records.");}
  finally{setLoading(false);}
 },[user,moduleKey,entityType]);
 useEffect(()=>{void load();},[load]);
 const filtered=useMemo(()=>records.filter(r=>(r.record_code+" "+asText(r.payload.name)+" "+asText(r.payload.reference)).toLowerCase().includes(search.toLowerCase())),[records,search]);
 const openNew=()=>{setEditing(null);setForm({name:"",reference:"",description:"",amount:"",status:"active"});setPendingFiles([]);setShowForm(true);setError("");setNotice("");};
 const openEdit=(row:RecordRow)=>{setEditing(row);setForm({name:asText(row.payload.name),reference:asText(row.payload.reference),description:asText(row.payload.description),amount:asText(row.payload.amount),status:row.status});setPendingFiles([]);setShowForm(true);setError("");setNotice("");};
 const bootstrap=async(e:FormEvent)=>{e.preventDefault();if(!supabase)return;setSaving(true);setError("");try{
  const {error:rpcError}=await supabase.rpc("bootstrap_tenant",{p_tenant_name:setup.tenant.trim(),p_tenant_slug:slug(setup.tenant),p_company_code:setup.companyCode.trim().toUpperCase(),p_legal_name:setup.company.trim(),p_display_name:setup.company.trim(),p_branch_code:setup.branchCode.trim().toUpperCase(),p_branch_name:setup.branch.trim()});
  if(rpcError)throw rpcError;setNotice("Workspace, company and main branch created successfully.");setShowSetup(false);await load();
 }catch(e){setError(e instanceof Error?e.message:"Workspace setup failed.");}finally{setSaving(false);}};
 const save=async(e:FormEvent)=>{e.preventDefault();if(!supabase||!user||!workspace)return;setSaving(true);setError("");setNotice("");try{
  const payload={name:form.name.trim(),reference:form.reference.trim(),description:form.description.trim(),amount:form.amount.trim()||null};
  if(!payload.name)throw new Error("Name is required.");
  let recordId=editing?.id??"";
  let attachments:StoredAttachment[]=Array.isArray(editing?.payload.attachments)?editing!.payload.attachments as StoredAttachment[]:[];
  if(editing){const {error:e1}=await supabase.from("business_records").update({payload:{...editing.payload,...payload},status:form.status,updated_by:user.id}).eq("id",editing.id);if(e1)throw e1;setNotice("Record updated.");}
  else{
   const {data:number,error:numberError}=await supabase.rpc("next_document_number",{p_tenant_id:workspace.tenant_id,p_company_id:workspace.company_id,p_branch_id:workspace.branch_id,p_document_type:moduleKey.toUpperCase(),p_prefix:moduleKey.slice(0,3).toUpperCase()+"-",p_padding:5});
   if(numberError)throw numberError;
   const {data:created,error:insertError}=await supabase.from("business_records").insert({tenant_id:workspace.tenant_id,company_id:workspace.company_id,branch_id:workspace.branch_id,module_key:moduleKey,entity_type:entityType,record_code:number,payload,status:form.status,created_by:user.id,updated_by:user.id}).select("id,record_code").single();
   if(insertError)throw insertError;recordId=created.id;setNotice("Record created with an automatically generated code.");
  }
  if(pendingFiles.length){
   setAttachmentBusy(true);
   const scope:TenantDocumentScope={tenantId:workspace.tenant_id,companyId:workspace.company_id,branchId:workspace.branch_id,moduleKey,recordId};
   const uploadedItems=await uploadTenantDocuments(pendingFiles,scope);
   const uploaded:StoredAttachment[]=uploadedItems.map(item=>({...item,uploadedAt:new Date().toISOString()}));
   attachments=[...attachments,...uploaded];
   const nextPayload={...(editing?.payload??{}),...payload,attachments};
   const {error:attachmentError}=await supabase.from("business_records").update({payload:nextPayload,updated_by:user.id}).eq("id",recordId);
   if(attachmentError){
    try{await rollbackTenantDocuments(uploaded.map(item=>item.path));}
    catch{throw new Error("Attachment metadata could not be saved and uploaded files could not be rolled back. Contact an administrator.");}
    throw attachmentError;
   }
   setNotice((editing?"Record updated. ":"Record created. ")+uploaded.length+" attachment(s) uploaded securely.");
  }
  setShowForm(false);setPendingFiles([]);await load();
 }catch(e){setError(e instanceof Error?e.message:"Unable to save record.");}finally{setSaving(false);setAttachmentBusy(false);}};
 const openAttachment=async(path:string)=>{try{const url=await createTenantDocumentUrl(path,60);window.open(url,"_blank","noopener,noreferrer");}catch(e){setError(e instanceof Error?e.message:"Unable to open attachment.");}};
 const removeAttachment=async(row:RecordRow,attachment:StoredAttachment)=>{if(!supabase||!workspace||!window.confirm("Delete "+attachment.originalName+"?"))return;setAttachmentBusy(true);setError("");try{await deleteTenantDocument(attachment.path);const next=(Array.isArray(row.payload.attachments)?row.payload.attachments as StoredAttachment[]:[]).filter(a=>a.path!==attachment.path);const {error:e}=await supabase.from("business_records").update({payload:{...row.payload,attachments:next}}).eq("id",row.id);if(e)throw e;setNotice("Attachment deleted.");await load();if(editing?.id===row.id)setEditing({...row,payload:{...row.payload,attachments:next}});}catch(e){setError(e instanceof Error?e.message:"Unable to delete attachment.");}finally{setAttachmentBusy(false);}};
 const remove=async(row:RecordRow)=>{if(!supabase||!window.confirm("Delete "+row.record_code+"? This action is recorded in the audit log."))return;setError("");try{const {error:e}=await supabase.from("business_records").delete().eq("id",row.id);if(e)throw e;setNotice("Record deleted.");await load();}catch(e){setError(e instanceof Error?e.message:"Delete failed.");}};
 if(showSetup)return <section className="workspace-card setup-card"><div className="workspace-title"><div className="workspace-title-icon"><ClipboardList size={20}/></div><div><span className="workspace-eyebrow">FIRST-TIME SETUP</span><h2>Create your business workspace</h2><p>This creates your tenant, owner membership, company and first branch in Supabase.</p></div></div><form className="workspace-form" onSubmit={bootstrap}><label>Workspace / Tenant name<input required value={setup.tenant} onChange={e=>setSetup({...setup,tenant:e.target.value})}/></label><label>Company legal / display name<input required value={setup.company} onChange={e=>setSetup({...setup,company:e.target.value})}/></label><div className="workspace-form-grid"><label>Company code<input required value={setup.companyCode} onChange={e=>setSetup({...setup,companyCode:e.target.value})}/></label><label>Branch code<input required value={setup.branchCode} onChange={e=>setSetup({...setup,branchCode:e.target.value})}/></label></div><label>Main branch name<input required value={setup.branch} onChange={e=>setSetup({...setup,branch:e.target.value})}/></label>{error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}<button className="button button-primary" disabled={saving}>{saving?<LoaderCircle className="spin" size={16}/>:"Create secure workspace"}</button></form></section>;
 return <section className="workspace-card"><div className="workspace-toolbar"><div><span className="workspace-eyebrow">LIVE DATABASE REGISTER</span><h2>{module.name} Register</h2><p>{workspace?workspace.company_name+" · "+workspace.branch_name:"Loading company context"} · {records.length} records</p></div><button className="button button-primary" onClick={openNew}><Plus size={16}/> Add {module.name.split(" ")[0]}</button></div>
  {notice&&<div className="workspace-success"><CheckCircle2 size={16}/>{notice}</div>}{error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}
  <div className="workspace-register-tools"><div className="workspace-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search code, name or reference"/></div><button className="button button-light" onClick={()=>void load()}><RefreshCw size={15}/> Refresh</button></div>
  {loading?<div className="workspace-loading"><LoaderCircle className="spin" size={20}/> Loading secure records…</div>:filtered.length===0?<div className="workspace-empty"><ClipboardList size={30}/><strong>No records found</strong><span>Add your first record. Codes are generated automatically on save.</span><button className="button button-primary" onClick={openNew}><Plus size={15}/> Add first record</button></div>:<div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>RECORD CODE</th><th>NAME</th><th>REFERENCE</th><th>AMOUNT</th><th>STATUS</th><th>UPDATED</th><th>ACTIONS</th></tr></thead><tbody>{filtered.map(row=><tr key={row.id}><td className="workspace-code">{row.record_code}</td><td><strong>{asText(row.payload.name)}</strong><small>{asText(row.payload.description)}</small></td><td>{asText(row.payload.reference)||"—"}</td><td>{row.payload.amount?asText(row.payload.amount):"—"}</td><td><span className={"workspace-status "+row.status}>{row.status}</span></td><td>{new Date(row.updated_at).toLocaleDateString()}</td><td><div className="workspace-row-actions"><button aria-label="Edit record" onClick={()=>openEdit(row)}><Pencil size={15}/></button><button aria-label="Delete record" onClick={()=>void remove(row)}><Trash2 size={15}/></button></div></td></tr>)}</tbody></table></div>}
  {showForm&&<div className="workspace-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setShowForm(false);}}><form className="workspace-modal" onSubmit={save}><div className="workspace-modal-head"><div><span className="workspace-eyebrow">{editing?"EDIT REGISTER ENTRY":"NEW REGISTER ENTRY"}</span><h3>{editing?"Update record":"Create record"}</h3></div><button type="button" className="workspace-modal-close" onClick={()=>setShowForm(false)}>×</button></div><label>Record name *<input required autoFocus value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Enter name"/></label><label>Reference / Contact<input value={form.reference} onChange={e=>setForm({...form,reference:e.target.value})} placeholder="Optional reference"/></label><label>Description<textarea rows={3} value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="Add notes or details"/></label><div className="workspace-form-grid"><label>Amount / Value<input type="number" min="0" step="0.01" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="0.00"/></label><label>Status<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option value="active">Active</option><option value="draft">Draft</option><option value="inactive">Inactive</option><option value="cancelled">Cancelled</option><option value="archived">Archived</option></select></label></div>{editing&&<><p className="workspace-code-hint">Record code: {editing.record_code}</p><div className="workspace-attachments"><strong>Existing attachments</strong>{(Array.isArray(editing.payload.attachments)?editing.payload.attachments as StoredAttachment[]:[]).length===0?<span className="workspace-attachment-empty">No attachments uploaded.</span>:(editing.payload.attachments as StoredAttachment[]).map(file=><div className="workspace-attachment" key={file.path}><FileText size={15}/><span>{file.originalName}<small>{(file.size/1024).toFixed(0)} KB</small></span><button type="button" title="Open secure download" onClick={()=>void openAttachment(file.path)}><ExternalLink size={14}/></button><button type="button" title="Delete attachment" disabled={attachmentBusy} onClick={()=>void removeAttachment(editing,file)}><Trash2 size={14}/></button></div>)}</div></>}
 <label className="workspace-upload-label"><span><Paperclip size={16}/> Add attachments</span><input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.txt,.csv,.xls,.xlsx,.doc,.docx" onChange={e=>setPendingFiles(Array.from(e.target.files??[]))}/><small>Private Supabase Storage · PDF, images, Excel, Word, CSV · Max 10 MB each</small></label>{pendingFiles.length>0&&<div className="workspace-pending-files">{pendingFiles.map((file,i)=><span key={file.name+i}><FileText size={13}/>{file.name}<button type="button" onClick={()=>setPendingFiles(files=>files.filter((_,index)=>index!==i))}><X size={12}/></button></span>)}</div>}{error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}<div className="workspace-modal-actions"><button type="button" className="button button-light" onClick={()=>setShowForm(false)}>Cancel</button><button className="button button-primary" disabled={saving}>{saving?<LoaderCircle className="spin" size={16}/>:editing?"Save changes":"Save record"}</button></div></form></div>}
 </section>;
}
