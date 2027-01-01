import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, ClipboardList, Copy, Download, FileUp, LoaderCircle, Plus, RefreshCw, Search, Pencil, Archive, RotateCcw, Power, X } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { supabase } from "../lib/supabase";
import { STANDARD_MASTER_SEEDS } from "../data/standardMasterSeeds";

type ModuleDefinition = { module_key:string; module_name:string; sort_order:number };
type Definition = { id:string; group_key:string; module_key:string; definition_key:string; definition_name:string; code_prefix:string; field_schema:FieldSpec[]; supports_hierarchy:boolean; sort_order:number };
type FieldSpec = { key:string; label:string; type?:string; required?:boolean; unique?:boolean; options?:string[]; placeholder?:string };
type MasterRow = { effective_start_date:string|null; effective_end_date:string|null; sort_order:number; id:string; tenant_id:string; company_id:string; branch_id:string|null; definition_id:string; master_code:string; master_name:string; display_name:string|null; description:string|null; parent_master_id:string|null; status:"draft"|"active"|"inactive"|"archived"; custom_values:Record<string,unknown>; approval_status:string; created_at:string; updated_at:string };
type Workspace = { tenant_id:string; company_id:string; branch_id:string|null; company_name:string };
const value=(v:unknown)=>v==null?"":String(v);
const csvCell=(v:unknown)=>'"'+value(v).replace(/"/g,'""')+'"';

export function MasterManagement() {
 const { user } = useAuth();
 const [workspace,setWorkspace]=useState<Workspace|null>(null);
 const [definitions,setDefinitions]=useState<Definition[]>([]);
 const [moduleCatalog,setModuleCatalog]=useState<ModuleDefinition[]>([]);
 const [rows,setRows]=useState<MasterRow[]>([]);
 const [moduleFilter,setModuleFilter]=useState("all");
 const [definitionFilter,setDefinitionFilter]=useState("");
 const [statusFilter,setStatusFilter]=useState("active");
 const [search,setSearch]=useState("");
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [seeding,setSeeding]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [showForm,setShowForm]=useState(false);
 const [editing,setEditing]=useState<MasterRow|null>(null);
 const [form,setForm]=useState<Record<string,string>>({});
 const [page,setPage]=useState(1);
 const pageSize=50;

 const load=useCallback(async()=>{
  if(!supabase||!user){setLoading(false);return;}
  setLoading(true);setError("");
  try{
   const {data:membership,error:me}=await supabase.from("tenant_memberships").select("tenant_id").eq("user_id",user.id).eq("status","active").limit(1).maybeSingle();if(me)throw me;if(!membership)throw new Error("Active tenant membership not found.");
   const {data:company,error:ce}=await supabase.from("companies").select("id,display_name").eq("tenant_id",membership.tenant_id).eq("status","active").order("created_at").limit(1).maybeSingle();if(ce)throw ce;if(!company)throw new Error("Create or activate a company first.");
   const {data:branch,error:be}=await supabase.from("branches").select("id").eq("tenant_id",membership.tenant_id).eq("company_id",company.id).eq("status","active").order("created_at").limit(1).maybeSingle();if(be)throw be;
   setWorkspace({tenant_id:membership.tenant_id,company_id:company.id,branch_id:branch?.id??null,company_name:company.display_name});
   const {data:mods,error:mo}=await supabase.from("erp_module_registry").select("module_key,module_name,sort_order").eq("is_active",true).order("sort_order");if(mo)throw mo;setModuleCatalog((mods??[]) as ModuleDefinition[]);
   const {data:groups,error:ge}=await supabase.from("master_group_registry").select("group_key,module_key");if(ge)throw ge;
   const {data:defs,error:de}=await supabase.from("master_definition_registry").select("id,group_key,definition_key,definition_name,code_prefix,field_schema,supports_hierarchy,sort_order").eq("is_active",true).order("sort_order");if(de)throw de;const enriched=(defs??[]).map((d:any)=>({...d,module_key:groups?.find((g:any)=>g.group_key===d.group_key)?.module_key??"system"})) as Definition[];setDefinitions(enriched);if(enriched[0]?.id)setDefinitionFilter(current=>current||enriched[0].id);
   const {data:records,error:re}=await supabase.from("master_records").select("*").eq("tenant_id",membership.tenant_id).eq("company_id",company.id).order("updated_at",{ascending:false}).limit(5000);if(re)throw re;setRows((records??[]) as MasterRow[]);
  }catch(e){setError(e instanceof Error?e.message:"Unable to load master engine.");}
  finally{setLoading(false);}
 },[user]);
 useEffect(()=>{void load();},[load]);

 const selectedDefinition=definitions.find(d=>d.id===definitionFilter)||null;
 const filtered=useMemo(()=>rows.filter(r=>{
  const def=definitions.find(d=>d.id===r.definition_id);
  const matchModule=moduleFilter==="all"||def?.module_key===moduleFilter;
  const matchDef=!definitionFilter||r.definition_id===definitionFilter;
  const matchStatus=statusFilter==="all"||r.status===statusFilter;
  const haystack=[r.master_code,r.master_name,r.display_name,r.description,...Object.values(r.custom_values??{}).map(value)].join(" ").toLowerCase();
  return matchModule&&matchDef&&matchStatus&&haystack.includes(search.toLowerCase());
 }),[rows,definitions,moduleFilter,definitionFilter,statusFilter,search]);
 const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize));
 const pageRows=filtered.slice((page-1)*pageSize,page*pageSize);
 useEffect(()=>setPage(1),[moduleFilter,definitionFilter,statusFilter,search]);

 const seedStandardMasters=async()=>{
  if(!supabase||!user||!workspace)return;
  setSeeding(true);setError("");setNotice("");
  try{
   const definitionByKey=new Map(definitions.map(d=>[d.definition_key,d]));
   const existingNames=new Set(rows.filter(r=>r.status!=="archived").map(r=>r.definition_id+"|"+r.master_name.trim().toLowerCase()));
   const pending=STANDARD_MASTER_SEEDS.filter(seed=>{
    const def=definitionByKey.get(seed.definitionKey);
    return !!def&&!existingNames.has(def.id+"|"+seed.name.trim().toLowerCase());
   });
   const inserts:Record<string,unknown>[]=[];
   for(const seed of pending){
    const def=definitionByKey.get(seed.definitionKey);
    if(!def)continue;
    const {data:code,error:codeError}=await supabase.rpc("next_document_number",{p_tenant_id:workspace.tenant_id,p_company_id:workspace.company_id,p_branch_id:workspace.branch_id,p_document_type:("MASTER_"+def.definition_key).toUpperCase(),p_prefix:(def.code_prefix||"MST")+"-",p_padding:5});
    if(codeError)throw codeError;
    const customValues:Record<string,unknown>={...(seed.customValues||{}),short_code:seed.shortCode||null};
    inserts.push({tenant_id:workspace.tenant_id,company_id:workspace.company_id,branch_id:workspace.branch_id,definition_id:def.id,master_code:code,master_name:seed.name,display_name:seed.name,description:seed.description||"Standard reference value. Review company-specific applicability before use.",custom_values:customValues,status:"active",approval_status:"not_required",created_by:user.id,updated_by:user.id});
    existingNames.add(def.id+"|"+seed.name.trim().toLowerCase());
   }
   if(!inserts.length){setNotice("Standard master data is already present. No duplicate records were created.");return;}
   const {data:created,error:insertError}=await supabase.from("master_records").insert(inserts).select("id,master_code,master_name,definition_id");
   if(insertError)throw insertError;
   const audits=(created??[]).map((r:any)=>({tenant_id:workspace.tenant_id,company_id:workspace.company_id,master_record_id:r.id,action:"created",new_values:{master_code:r.master_code,master_name:r.master_name,source:"standard_master_seed"},changed_by:user.id}));
   if(audits.length){const {error:auditError}=await supabase.from("master_audit_logs").insert(audits);if(auditError)throw auditError;}
   setNotice((created??[]).length+" standard master records created. Existing records were preserved; duplicates were skipped.");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"Unable to create standard master data. Refresh and retry; existing records are preserved.");}
  finally{setSeeding(false);}
 };
 const startNew=()=>{if(!selectedDefinition){setError("Select a master category first.");return;}setEditing(null);setForm({name:"",display_name:"",short_code:"",description:"",parent_master_id:"",effective_start_date:"",effective_end_date:"",sort_order:"0"});setError("");setNotice("");setShowForm(true);};
 const startEdit=(row:MasterRow)=>{setEditing(row);setDefinitionFilter(row.definition_id);setForm({name:row.master_name,display_name:value(row.display_name),short_code:value(row.custom_values?.short_code),description:value(row.description),parent_master_id:value(row.parent_master_id),effective_start_date:value(row.effective_start_date),effective_end_date:value(row.effective_end_date),sort_order:value(row.sort_order??0),...Object.fromEntries(Object.entries(row.custom_values??{}).map(([k,v])=>[k,value(v)]))});setError("");setNotice("");setShowForm(true);};
 const definitionRows=selectedDefinition?rows.filter(r=>r.definition_id===selectedDefinition.id&&r.status!=="archived"):[];
 const parentOptions=definitionRows.filter(r=>r.id!==editing?.id&&r.status==="active");
 const dynamicFields=(selectedDefinition?.field_schema??[]).filter(f=>!["name","short_code","description","parent_master_id"].includes(f.key));
 const setField=(key:string,v:string)=>setForm(prev=>({...prev,[key]:v}));

 const save=async(e:FormEvent)=>{
  e.preventDefault();if(!supabase||!user||!workspace||!selectedDefinition)return;
  setSaving(true);setError("");setNotice("");
  try{
   const name=value(form.name).trim();if(!name)throw new Error("Master name is required.");
   if(selectedDefinition.field_schema.some(f=>f.required&&!value(form[f.key]).trim()))throw new Error("Please complete all mandatory fields.");
   if(form.parent_master_id===editing?.id)throw new Error("A master cannot be its own parent.");
   const custom:Record<string,unknown>={};
   for(const field of selectedDefinition.field_schema){if(!["name","short_code","description","parent_master_id"].includes(field.key)){const raw=value(form[field.key]).trim();custom[field.key]=raw||null;}}
   custom.short_code=value(form.short_code).trim().toUpperCase()||null;
   const record={master_name:name,display_name:value(form.display_name).trim()||name,description:value(form.description).trim()||null,parent_master_id:value(form.parent_master_id)||null,effective_start_date:value(form.effective_start_date)||null,effective_end_date:value(form.effective_end_date)||null,sort_order:Number(form.sort_order||0),custom_values:custom,updated_by:user.id};
   if(editing){
    const {error:ue}=await supabase.from("master_records").update(record).eq("id",editing.id);if(ue)throw ue;
    const {error:ae}=await supabase.from("master_audit_logs").insert({tenant_id:workspace.tenant_id,company_id:workspace.company_id,master_record_id:editing.id,action:"updated",old_values:editing.custom_values,new_values:{...custom,master_name:name},changed_by:user.id});if(ae)throw ae;
    setNotice("Master record updated successfully.");
   }else{
    const {data:code,error:ne}=await supabase.rpc("next_document_number",{p_tenant_id:workspace.tenant_id,p_company_id:workspace.company_id,p_branch_id:workspace.branch_id,p_document_type:("MASTER_"+selectedDefinition.definition_key).toUpperCase(),p_prefix:(selectedDefinition.code_prefix||"MST")+"-",p_padding:5});if(ne)throw ne;
    const {data:created,error:ie}=await supabase.from("master_records").insert({...record,tenant_id:workspace.tenant_id,company_id:workspace.company_id,branch_id:workspace.branch_id,definition_id:selectedDefinition.id,master_code:code,created_by:user.id,status:"active",approval_status:"not_required"}).select("id").single();if(ie)throw ie;
    const {error:ae}=await supabase.from("master_audit_logs").insert({tenant_id:workspace.tenant_id,company_id:workspace.company_id,master_record_id:created.id,action:"created",new_values:{...custom,master_name:name},changed_by:user.id});if(ae)throw ae;
    setNotice("Master created with auto-generated code "+code+".");
   }
   setShowForm(false);await load();
  }catch(e){setError(e instanceof Error?e.message:"Unable to save master.");}
  finally{setSaving(false);}
 };
 const changeStatus=async(row:MasterRow,status:MasterRow["status"])=>{
  if(!supabase||!user||!workspace)return;
  try{const {error:e}=await supabase.from("master_records").update({status,updated_by:user.id}).eq("id",row.id);if(e)throw e;
   const action=status==="archived"?"archived":status==="active"?"activated":"deactivated";
   const {error:ae}=await supabase.from("master_audit_logs").insert({tenant_id:workspace.tenant_id,company_id:workspace.company_id,master_record_id:row.id,action,old_values:{status:row.status},new_values:{status},changed_by:user.id});if(ae)throw ae;
   setNotice("Master status changed to "+status+".");await load();
  }catch(e){setError(e instanceof Error?e.message:"Unable to update master status.");}
 };
 const duplicate=async(row:MasterRow)=>{
  if(!supabase||!user||!workspace)return;
  try{const {data:code,error:ne}=await supabase.rpc("next_document_number",{p_tenant_id:workspace.tenant_id,p_company_id:workspace.company_id,p_branch_id:workspace.branch_id,p_document_type:("MASTER_"+row.definition_id).toUpperCase(),p_prefix:"COPY-",p_padding:5});if(ne)throw ne;
   const {data:created,error:ie}=await supabase.from("master_records").insert({tenant_id:workspace.tenant_id,company_id:workspace.company_id,branch_id:row.branch_id,definition_id:row.definition_id,master_code:code,master_name:row.master_name+" Copy",display_name:row.master_name+" Copy",description:row.description,custom_values:row.custom_values,status:"draft",approval_status:"not_required",created_by:user.id,updated_by:user.id}).select("id").single();if(ie)throw ie;
   const {error:ae}=await supabase.from("master_audit_logs").insert({tenant_id:workspace.tenant_id,company_id:workspace.company_id,master_record_id:created.id,action:"duplicated",new_values:{source_id:row.id},changed_by:user.id});if(ae)throw ae;
   setNotice("Duplicate created as draft.");await load();
  }catch(e){setError(e instanceof Error?e.message:"Unable to duplicate master.");}
 };
 const exportCsv=()=>{const header=["master_code","master_name","description","status","short_code"];const csv=[header.join(","),...filtered.map(r=>[r.master_code,r.master_name,r.description,r.status,r.custom_values?.short_code].map(csvCell).join(","))].join("\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="master-export.csv";a.click();URL.revokeObjectURL(url);};
 const importCsv=async(file:File)=>{if(!supabase||!user||!workspace||!selectedDefinition)return;setSaving(true);setError("");try{const lines=(await file.text()).split(/\r?\n/).filter(Boolean);if(lines.length<2)throw new Error("CSV must contain a header and at least one data row.");const headers=lines[0].split(",").map(x=>x.trim().replace(/^"|"$/g,"").toLowerCase());const nameIndex=headers.indexOf("name")>=0?headers.indexOf("name"):headers.indexOf("master_name");if(nameIndex<0)throw new Error("CSV needs a name or master_name column.");let count=0;for(const line of lines.slice(1)){const cells=line.match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)?.map(x=>x.replace(/,$/,"").replace(/^"|"$/g,"").replace(/""/g,'"'))??[];const name=cells[nameIndex]?.trim();if(!name)continue;const {data:code,error:ne}=await supabase.rpc("next_document_number",{p_tenant_id:workspace.tenant_id,p_company_id:workspace.company_id,p_branch_id:workspace.branch_id,p_document_type:("MASTER_"+selectedDefinition.definition_key).toUpperCase(),p_prefix:(selectedDefinition.code_prefix||"MST")+"-",p_padding:5});if(ne)throw ne;const {error:ie}=await supabase.from("master_records").insert({tenant_id:workspace.tenant_id,company_id:workspace.company_id,branch_id:workspace.branch_id,definition_id:selectedDefinition.id,master_code:code,master_name:name,display_name:name,description:cells[headers.indexOf("description")]||null,custom_values:{short_code:cells[headers.indexOf("short_code")]||null},status:"active",created_by:user.id,updated_by:user.id});if(ie)throw ie;count++;}setNotice(count+" CSV rows imported.");await load();}catch(e){setError(e instanceof Error?e.message:"CSV import failed.");}finally{setSaving(false);}};

 const countActive=rows.filter(r=>r.status==="active").length;
 return <section className="workspace-card">
  <div className="workspace-toolbar"><div><span className="workspace-eyebrow">CENTRALIZED MASTER DATA PLATFORM</span><h2>Master Management</h2><p>{workspace?.company_name??"Company workspace"} · {definitions.length} master definitions · {rows.length} records</p></div><div className="master-toolbar-actions"><button className="button button-light" onClick={()=>void seedStandardMasters()} disabled={seeding||loading||!workspace}><ClipboardList size={15}/>{seeding?"Creating standard data…":"Create Standard Masters"}</button><button className="button button-light" onClick={exportCsv} disabled={!filtered.length}><Download size={15}/> Export CSV</button><button className="button button-primary" onClick={startNew} disabled={!selectedDefinition}><Plus size={16}/> Add Master</button></div></div>
  <div className="master-kpi-grid"><div><strong>{definitions.length}</strong><span>Master Definitions</span></div><div><strong>{rows.length}</strong><span>Total Records</span></div><div><strong>{countActive}</strong><span>Active Records</span></div><div><strong>{rows.filter(r=>r.status==="inactive").length}</strong><span>Inactive Records</span></div></div>
  {notice&&<div className="workspace-success"><CheckCircle2 size={16}/>{notice}</div>}{error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}
  <div className="master-engine-layout">
   <aside className="master-engine-sidebar"><strong>MASTER CATEGORIES</strong><button className={moduleFilter==="all"?"active":""} onClick={()=>{setModuleFilter("all");setDefinitionFilter("");}}>All master groups</button>{moduleCatalog.map(module=><button key={module.module_key} className={moduleFilter===module.module_key?"active":""} onClick={()=>{setModuleFilter(module.module_key);const first=definitions.find(d=>d.module_key===module.module_key);setDefinitionFilter(first?.id||"");}}>{module.module_name}<small>{definitions.filter(d=>d.module_key===module.module_key).length} master groups</small></button>)}</aside>
   <div className="master-engine-main">
    <div className="master-filter-row"><div className="workspace-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search master code, name or custom values…"/></div><select value={definitionFilter} onChange={e=>setDefinitionFilter(e.target.value)}><option value="">All definitions</option>{definitions.filter(d=>moduleFilter==="all"||d.module_key===moduleFilter).map(d=><option key={d.id} value={d.id}>{d.definition_name}</option>)}</select><select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option><option value="draft">Draft</option><option value="archived">Archived</option><option value="all">All statuses</option></select><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
    <div className="master-selected-context">{selectedDefinition?<><span>{selectedDefinition.definition_name}</span><small>{selectedDefinition.group_key.replace(/_/g," ")} · {selectedDefinition.field_schema.length} configured fields</small></>:<span>All master definitions</span>}</div>
    {loading?<div className="workspace-loading"><LoaderCircle className="spin" size={20}/> Loading master catalogue…</div>:pageRows.length===0?<div className="workspace-empty"><ClipboardList size={30}/><strong>No master records found</strong><span>Select a definition and create your first master record.</span></div>:<div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>MASTER CODE</th><th>MASTER NAME</th><th>DEFINITION</th><th>PARENT</th><th>STATUS</th><th>UPDATED</th><th>ACTIONS</th></tr></thead><tbody>{pageRows.map(row=><tr key={row.id}><td className="workspace-code">{row.master_code}</td><td><strong>{row.master_name}</strong><small>{row.description||row.display_name||""}</small></td><td>{definitions.find(d=>d.id===row.definition_id)?.definition_name||"—"}</td><td>{rows.find(p=>p.id===row.parent_master_id)?.master_name||"—"}</td><td><span className={"workspace-status "+row.status}>{row.status}</span><small>{row.approval_status}</small></td><td>{new Date(row.updated_at).toLocaleDateString("en-IN")}</td><td><div className="workspace-row-actions"><button aria-label="Edit master" onClick={()=>startEdit(row)}><Pencil size={15}/></button><button aria-label="Duplicate master" onClick={()=>void duplicate(row)}><Copy size={15}/></button>{row.status==="archived"?<button aria-label="Restore master" onClick={()=>void changeStatus(row,"active")}><RotateCcw size={15}/></button>:<><button aria-label={row.status==="active"?"Deactivate master":"Activate master"} onClick={()=>void changeStatus(row,row.status==="active"?"inactive":"active")}><Power size={15}/></button><button aria-label="Archive master" onClick={()=>void changeStatus(row,"archived")}><Archive size={15}/></button></>}</div></td></tr>)}</tbody></table></div>}
    <div className="master-pagination"><span>Showing {filtered.length?((page-1)*pageSize+1):0}–{Math.min(page*pageSize,filtered.length)} of {filtered.length}</span><div><button className="button button-light" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page} / {pageCount}</span><button className="button button-light" disabled={page>=pageCount} onClick={()=>setPage(p=>p+1)}>Next</button></div></div>
   </div>
  </div>
  {showForm&&<div className="modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setShowForm(false);}}><section className="modal-card master-engine-modal" role="dialog" aria-modal="true" aria-labelledby="master-form-title"><div className="modal-header"><div><span className="workspace-eyebrow">{editing?"UPDATE MASTER":"NEW MASTER RECORD"}</span><h2 id="master-form-title">{editing?"Edit "+(selectedDefinition?.definition_name||"Master"):"Create "+(selectedDefinition?.definition_name||"Master")}</h2></div><button className="icon-button" aria-label="Close form" onClick={()=>setShowForm(false)}><X size={18}/></button></div>
   <form className="workspace-form" onSubmit={save}><label>Master Definition<select required disabled={!!editing} value={definitionFilter} onChange={e=>{setDefinitionFilter(e.target.value);setForm({name:"",short_code:"",description:"",parent_master_id:""});}}>{definitions.filter(d=>moduleFilter==="all"||d.module_key===moduleFilter).map(d=><option key={d.id} value={d.id}>{d.definition_name}</option>)}</select></label>
    <div className="workspace-form-grid"><label>Master Name *<input required maxLength={160} value={form.name||""} onChange={e=>setField("name",e.target.value)}/></label><label>Display Name<input maxLength={160} value={form.display_name||""} onChange={e=>setField("display_name",e.target.value)} placeholder="Defaults to master name"/></label></div><div className="workspace-form-grid"><label>Short Code<input maxLength={40} value={form.short_code||""} onChange={e=>setField("short_code",e.target.value)} placeholder="Optional unique short code"/></label><label>Sort Order<input type="number" step="1" value={form.sort_order||"0"} onChange={e=>setField("sort_order",e.target.value)}/></label></div>
    {selectedDefinition?.supports_hierarchy&&<label>Parent Master<select value={form.parent_master_id||""} onChange={e=>setField("parent_master_id",e.target.value)}><option value="">No parent / Top level</option>{parentOptions.map(p=><option key={p.id} value={p.id}>{p.master_name}</option>)}</select></label>}
    {dynamicFields.map(field=><label key={field.key}>{field.label}{field.required?" *":""}{field.type==="textarea"?<textarea rows={3} required={field.required} value={form[field.key]||""} onChange={e=>setField(field.key,e.target.value)}/>:field.type==="select"?<select required={field.required} value={form[field.key]||""} onChange={e=>setField(field.key,e.target.value)}><option value="">Select {field.label}</option>{(field.options||[]).map(o=><option key={o}>{o}</option>)}</select>:<input required={field.required} type={(["number","date","email","tel"].includes(field.type||"")?field.type:"text") as "number"|"date"|"email"|"tel"|"text"} value={form[field.key]||""} placeholder={field.placeholder} onChange={e=>setField(field.key,e.target.value)}/>}</label>)}
    <div className="workspace-form-grid"><label>Effective From<input type="date" value={form.effective_start_date||""} onChange={e=>setField("effective_start_date",e.target.value)}/></label><label>Effective To<input type="date" value={form.effective_end_date||""} onChange={e=>setField("effective_end_date",e.target.value)}/></label></div><label>Description<textarea rows={3} value={form.description||""} onChange={e=>setField("description",e.target.value)}/></label>
    {editing&&<p className="workspace-code-hint">Master code: {editing.master_code} · Generated code cannot be changed.</p>}
    <div className="master-import-inline"><label className="button button-light"><FileUp size={15}/> Import CSV<input type="file" accept=".csv,text/csv" hidden onChange={e=>{const f=e.target.files?.[0];if(f)void importCsv(f);e.currentTarget.value="";}}/></label><small>CSV columns: name/master_name, short_code, description</small></div>
    {error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}<div className="modal-actions"><button type="button" className="button button-light" onClick={()=>setShowForm(false)}>Cancel</button><button className="button button-primary" disabled={saving}>{saving?<LoaderCircle className="spin" size={16}/>:null}{editing?"Save changes":"Save master"}</button></div>
   </form></section></div>}
 </section>;
}
