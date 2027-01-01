import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, ClipboardList, Filter, LoaderCircle, Pencil, Plus, RefreshCw, Search, Trash2, TrendingUp, Users } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { supabase } from "../lib/supabase";

type Lead = {
  id: string; record_code: string; status: string; created_at: string; updated_at: string;
  payload: { lead_name?: string; company_name?: string; contact_person?: string; email?: string; phone?: string; source?: string; stage?: string; estimated_value?: number | string | null; expected_close_date?: string; notes?: string };
};
type Workspace = { tenant_id: string; company_id: string; branch_id: string | null; company_name: string };
type LeadForm = { lead_name: string; company_name: string; contact_person: string; email: string; phone: string; source: string; stage: string; estimated_value: string; expected_close_date: string; notes: string; status: string };
const blank = (): LeadForm => ({ lead_name:"",company_name:"",contact_person:"",email:"",phone:"",source:"Website",stage:"New",estimated_value:"",expected_close_date:"",notes:"",status:"active" });
const stages = ["New","Contacted","Qualified","Proposal","Negotiation","Won","Lost"];
const money = (value: unknown) => Number(value || 0).toLocaleString("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0});
const value = (v: unknown) => v == null ? "" : String(v);

export function CrmWorkspace() {
  const { user } = useAuth();
  const [workspace,setWorkspace]=useState<Workspace|null>(null);
  const [leads,setLeads]=useState<Lead[]>([]);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [search,setSearch]=useState("");
  const [stageFilter,setStageFilter]=useState("All");
  const [formOpen,setFormOpen]=useState(false);
  const [editing,setEditing]=useState<Lead|null>(null);
  const [form,setForm]=useState<LeadForm>(blank);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  const load=useCallback(async()=>{
    if(!supabase||!user){setLoading(false);return;}
    setLoading(true);setError("");
    try{
      const {data:membership,error:memberError}=await supabase.from("tenant_memberships").select("tenant_id").eq("user_id",user.id).eq("status","active").limit(1).maybeSingle();
      if(memberError)throw memberError;
      if(!membership){setWorkspace(null);setLeads([]);return;}
      const {data:company,error:companyError}=await supabase.from("companies").select("id,display_name").eq("tenant_id",membership.tenant_id).eq("status","active").limit(1).maybeSingle();
      if(companyError)throw companyError;
      if(!company){setWorkspace(null);setLeads([]);return;}
      const {data:branch,error:branchError}=await supabase.from("branches").select("id").eq("company_id",company.id).eq("status","active").limit(1).maybeSingle();
      if(branchError)throw branchError;
      setWorkspace({tenant_id:membership.tenant_id,company_id:company.id,branch_id:branch?.id??null,company_name:company.display_name});
      const {data,error:recordsError}=await supabase.from("business_records").select("id,record_code,payload,status,created_at,updated_at")
        .eq("tenant_id",membership.tenant_id).eq("company_id",company.id).eq("module_key","crm").eq("entity_type","lead")
        .order("updated_at",{ascending:false}).limit(1000);
      if(recordsError)throw recordsError;
      setLeads((data??[]) as Lead[]);
    }catch(e){setError(e instanceof Error?e.message:"Unable to load CRM leads.");}
    finally{setLoading(false);}
  },[user]);
  useEffect(()=>{void load();},[load]);

  const filtered=useMemo(()=>leads.filter(lead=>{
    const p=lead.payload;
    const matchesStage=stageFilter==="All"||p.stage===stageFilter;
    const haystack=[lead.record_code,p.lead_name,p.company_name,p.contact_person,p.email,p.phone].join(" ").toLowerCase();
    return matchesStage&&haystack.includes(search.toLowerCase());
  }),[leads,stageFilter,search]);
  const activeLeads=leads.filter(x=>x.status==="active"&&x.payload.stage!=="Won"&&x.payload.stage!=="Lost").length;
  const pipeline=leads.filter(x=>x.status==="active"&&!["Won","Lost"].includes(x.payload.stage??"")).reduce((sum,x)=>sum+Number(x.payload.estimated_value||0),0);
  const won=leads.filter(x=>x.payload.stage==="Won").length;

  const openNew=()=>{setEditing(null);setForm(blank());setError("");setNotice("");setFormOpen(true);};
  const openEdit=(lead:Lead)=>{const p=lead.payload;setEditing(lead);setForm({
    lead_name:value(p.lead_name),company_name:value(p.company_name),contact_person:value(p.contact_person),email:value(p.email),
    phone:value(p.phone),source:value(p.source)||"Website",stage:value(p.stage)||"New",estimated_value:value(p.estimated_value),
    expected_close_date:value(p.expected_close_date),notes:value(p.notes),status:lead.status
  });setError("");setNotice("");setFormOpen(true);};

  const save=async(e:FormEvent)=>{
    e.preventDefault();if(!supabase||!user||!workspace)return;
    setSaving(true);setError("");setNotice("");
    try{
      if(!form.lead_name.trim())throw new Error("Lead name is required.");
      if(form.email.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))throw new Error("Enter a valid email address.");
      if(form.estimated_value.trim()&&(!Number.isFinite(Number(form.estimated_value))||Number(form.estimated_value)<0))throw new Error("Estimated value must be zero or more.");
      const payload={lead_name:form.lead_name.trim(),company_name:form.company_name.trim()||null,contact_person:form.contact_person.trim()||null,
        email:form.email.trim().toLowerCase()||null,phone:form.phone.trim()||null,source:form.source,stage:form.stage,
        estimated_value:form.estimated_value.trim()?Number(form.estimated_value):null,
        expected_close_date:form.expected_close_date||null,notes:form.notes.trim()||null};
      if(editing){
        const {error:updateError}=await supabase.from("business_records").update({payload,status:form.status,updated_by:user.id}).eq("id",editing.id);
        if(updateError)throw updateError;
        setNotice("Lead updated successfully.");
      }else{
        const {data:code,error:numberError}=await supabase.rpc("next_document_number",{p_tenant_id:workspace.tenant_id,p_company_id:workspace.company_id,p_branch_id:workspace.branch_id,p_document_type:"LEAD",p_prefix:"LEAD-",p_padding:5});
        if(numberError)throw numberError;
        const {error:insertError}=await supabase.from("business_records").insert({tenant_id:workspace.tenant_id,company_id:workspace.company_id,branch_id:workspace.branch_id,
          module_key:"crm",entity_type:"lead",record_code:code,payload,status:form.status,created_by:user.id,updated_by:user.id});
        if(insertError)throw insertError;
        setNotice("Lead created successfully with an automatic lead code.");
      }
      setFormOpen(false);await load();
    }catch(e){setError(e instanceof Error?e.message:"Unable to save lead.");}
    finally{setSaving(false);}
  };

  const remove=async(lead:Lead)=>{
    if(!supabase||!window.confirm("Delete lead "+lead.record_code+"?"))return;
    try{const {error:e}=await supabase.from("business_records").delete().eq("id",lead.id);if(e)throw e;setNotice("Lead deleted.");await load();}
    catch(e){setError(e instanceof Error?e.message:"Unable to delete lead.");}
  };

  if(!workspace&&!loading)return <section className="workspace-card"><div className="workspace-empty"><Users size={32}/><strong>Company workspace required</strong><span>Create your tenant, company and main branch in Company Management before adding CRM leads.</span></div></section>;

  return <section className="workspace-card crm-workspace">
    <div className="workspace-toolbar"><div><span className="workspace-eyebrow">CUSTOMER RELATIONSHIP MANAGEMENT</span><h2>Leads & Opportunities</h2><p>{workspace?.company_name??"Loading company"} · Lead register</p></div>
      <button className="button button-primary" onClick={openNew}><Plus size={16}/> Add Lead</button></div>
    {notice&&<div className="workspace-success"><CheckCircle2 size={16}/>{notice}</div>}
    {error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}
    <div className="crm-metrics">
      <article><span><Users size={17}/> Active Leads</span><strong>{activeLeads}</strong><small>Open prospects</small></article>
      <article><span><TrendingUp size={17}/> Open Pipeline</span><strong>{money(pipeline)}</strong><small>Estimated opportunity value</small></article>
      <article><span><CheckCircle2 size={17}/> Won Deals</span><strong>{won}</strong><small>Converted opportunities</small></article>
    </div>
    <div className="workspace-register-tools"><div className="workspace-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search lead, company, contact, email or phone"/></div>
      <label className="crm-filter"><Filter size={15}/><select value={stageFilter} onChange={e=>setStageFilter(e.target.value)}><option>All</option>{stages.map(s=><option key={s}>{s}</option>)}</select></label>
      <button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
    {loading?<div className="workspace-loading"><LoaderCircle className="spin" size={20}/> Loading CRM register…</div>
      :filtered.length===0?<div className="workspace-empty"><ClipboardList size={30}/><strong>No leads found</strong><span>Add a prospect to start tracking your sales pipeline.</span><button className="button button-primary" onClick={openNew}><Plus size={15}/> Add first lead</button></div>
      :<div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>LEAD CODE</th><th>LEAD / COMPANY</th><th>CONTACT</th><th>SOURCE</th><th>STAGE</th><th>EST. VALUE</th><th>EXPECTED CLOSE</th><th>ACTIONS</th></tr></thead><tbody>
        {filtered.map(lead=><tr key={lead.id}><td className="workspace-code">{lead.record_code}</td><td><strong>{value(lead.payload.lead_name)}</strong><small>{value(lead.payload.company_name)||"Individual"}</small></td>
          <td>{value(lead.payload.contact_person)||"—"}<small>{value(lead.payload.email)||value(lead.payload.phone)}</small></td><td>{value(lead.payload.source)}</td>
          <td><span className={"crm-stage stage-"+(lead.payload.stage??"new").toLowerCase()}>{value(lead.payload.stage)||"New"}</span></td>
          <td>{lead.payload.estimated_value==null?"—":money(lead.payload.estimated_value)}</td><td>{lead.payload.expected_close_date?new Date(lead.payload.expected_close_date+"T00:00:00").toLocaleDateString("en-IN"):"—"}</td>
          <td><div className="workspace-row-actions"><button aria-label="Edit lead" onClick={()=>openEdit(lead)}><Pencil size={15}/></button><button aria-label="Delete lead" onClick={()=>void remove(lead)}><Trash2 size={15}/></button></div></td></tr>)}
      </tbody></table></div>}
    {formOpen&&<div className="workspace-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setFormOpen(false);}}>
      <form className="workspace-modal crm-modal" onSubmit={save}><div className="workspace-modal-head"><div><span className="workspace-eyebrow">{editing?"UPDATE CRM LEAD":"NEW CRM LEAD"}</span><h3>{editing?"Edit Lead":"Create Lead"}</h3></div><button type="button" className="workspace-modal-close" onClick={()=>setFormOpen(false)}>×</button></div>
        <div className="crm-form-grid"><label>Lead Name *<input required maxLength={150} autoFocus value={form.lead_name} onChange={e=>setForm({...form,lead_name:e.target.value})}/></label>
          <label>Company / Business<input maxLength={150} value={form.company_name} onChange={e=>setForm({...form,company_name:e.target.value})}/></label>
          <label>Contact Person<input maxLength={120} value={form.contact_person} onChange={e=>setForm({...form,contact_person:e.target.value})}/></label>
          <label>Email<input type="email" maxLength={254} value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label>
          <label>Phone / WhatsApp<input type="tel" maxLength={20} value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></label>
          <label>Lead Source<select value={form.source} onChange={e=>setForm({...form,source:e.target.value})}>{["Website","Referral","Social Media","Advertisement","Walk-in","Cold Call","Email Campaign","Trade Show","Partner","Other"].map(s=><option key={s}>{s}</option>)}</select></label>
          <label>Pipeline Stage<select value={form.stage} onChange={e=>setForm({...form,stage:e.target.value})}>{stages.map(s=><option key={s}>{s}</option>)}</select></label>
          <label>Estimated Deal Value (INR)<input type="number" min="0" step="0.01" value={form.estimated_value} onChange={e=>setForm({...form,estimated_value:e.target.value})}/></label>
          <label>Expected Close Date<input type="date" value={form.expected_close_date} onChange={e=>setForm({...form,expected_close_date:e.target.value})}/></label>
          <label>Status<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option value="active">Active</option><option value="inactive">Inactive</option><option value="archived">Archived</option></select></label>
        </div>
        <label>Notes / Next Action<textarea rows={3} maxLength={3000} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></label>
        {error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}
        <div className="workspace-modal-actions"><button type="button" className="button button-light" onClick={()=>setFormOpen(false)}>Cancel</button><button className="button button-primary" disabled={saving}>{saving?<LoaderCircle className="spin" size={16}/>:null}{editing?"Save changes":"Save Lead"}</button></div>
      </form>
    </div>}
  </section>;
}
