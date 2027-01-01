import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, ClipboardList, Filter, LoaderCircle, Pencil, Plus, RefreshCw, Search, Trash2, TrendingUp, Users, Clock } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { supabase } from "../lib/supabase";

type Lead = {
  id: string; record_code: string; status: string; created_at: string; updated_at: string;
  payload: { lead_name?: string; company_name?: string; contact_person?: string; email?: string; phone?: string; alternate_phone?: string; designation?: string; website?: string; industry?: string; lead_type?: string; source?: string; source_detail?: string; campaign_name?: string; referred_by?: string; stage?: string; priority?: string; qualification_status?: string; product_service_interest?: string; estimated_value?: number | string | null; budget_range?: string; decision_authority?: string; business_need?: string; purchase_timeline?: string; expected_close_date?: string; assigned_to?: string; next_followup_date?: string; next_followup_time?: string; last_contacted_date?: string; competitor?: string; lost_reason?: string; address_line?: string; city?: string; state?: string; country?: string; postal_code?: string; consent_to_contact?: string; tags?: string; notes?: string };
};
type FollowUp = { id:string; record_code:string; created_at:string; payload:{lead_id?:string;lead_code?:string;activity_type?:string;subject?:string;due_date?:string;due_time?:string;owner?:string;outcome?:string;next_action?:string;next_followup_date?:string;status?:string;notes?:string} };
type Workspace = { tenant_id: string; company_id: string; branch_id: string | null; company_name: string };
type LeadForm = { lead_name: string; company_name: string; contact_person: string; email: string; phone: string; alternate_phone: string; designation: string; website: string; industry: string; lead_type: string; source: string; source_detail: string; campaign_name: string; referred_by: string; stage: string; priority: string; qualification_status: string; product_service_interest: string; estimated_value: string; budget_range: string; decision_authority: string; business_need: string; purchase_timeline: string; expected_close_date: string; assigned_to: string; next_followup_date: string; next_followup_time: string; last_contacted_date: string; competitor: string; lost_reason: string; address_line: string; city: string; state: string; country: string; postal_code: string; consent_to_contact: string; tags: string; notes: string; status: string };
const blank = (): LeadForm => ({ lead_name:"",company_name:"",contact_person:"",email:"",phone:"",alternate_phone:"",designation:"",website:"",industry:"",lead_type:"Business",source:"Website",source_detail:"",campaign_name:"",referred_by:"",stage:"New",priority:"Normal",qualification_status:"Pending",product_service_interest:"",estimated_value:"",budget_range:"",decision_authority:"Unknown",business_need:"",purchase_timeline:"",expected_close_date:"",assigned_to:"",next_followup_date:"",next_followup_time:"",last_contacted_date:"",competitor:"",lost_reason:"",address_line:"",city:"",state:"",country:"India",postal_code:"",consent_to_contact:"Not captured",tags:"",notes:"",status:"active" });
const stages = ["New","Contacted","Qualified","Proposal","Negotiation","Won","Lost"];
const money = (value: unknown) => Number(value || 0).toLocaleString("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0});
const value = (v: unknown) => v == null ? "" : String(v);
const localDateKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;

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
  const [followLead,setFollowLead]=useState<Lead|null>(null);
  const [followups,setFollowups]=useState<FollowUp[]>([]);
  const [followLoading,setFollowLoading]=useState(false);
  const [followSaving,setFollowSaving]=useState(false);\n  const [whatsAppSending,setWhatsAppSending]=useState(false);\n  const [whatsAppNotice,setWhatsAppNotice]=useState("");
  const [followError,setFollowError]=useState("");
  const [followForm,setFollowForm]=useState({activity_type:"Call",subject:"",due_date:new Date().toISOString().slice(0,10),due_time:"",owner:"",outcome:"Pending",next_action:"",next_followup_date:"",status:"Scheduled",notes:""});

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
  const todayKey=localDateKey();
  const reminderLeads=useMemo(()=>leads
    .filter(lead=>lead.status==="active"&&lead.payload.next_followup_date&&!["Won","Lost"].includes(lead.payload.stage??""))
    .sort((a,b)=>(a.payload.next_followup_date??"").localeCompare(b.payload.next_followup_date??"")), [leads]);
  const overdueCount=reminderLeads.filter(lead=>(lead.payload.next_followup_date??"")<todayKey).length;
  const dueTodayCount=reminderLeads.filter(lead=>lead.payload.next_followup_date===todayKey).length;

  const openNew=()=>{setEditing(null);setForm(blank());setError("");setNotice("");setFormOpen(true);};
  const openEdit=(lead:Lead)=>{const p=lead.payload;setEditing(lead);setForm({
    lead_name:value(p.lead_name),company_name:value(p.company_name),contact_person:value(p.contact_person),email:value(p.email),
    phone:value(p.phone),alternate_phone:value(p.alternate_phone),designation:value(p.designation),website:value(p.website),industry:value(p.industry),lead_type:value(p.lead_type)||"Business",source:value(p.source)||"Website",source_detail:value(p.source_detail),campaign_name:value(p.campaign_name),referred_by:value(p.referred_by),stage:value(p.stage)||"New",priority:value(p.priority)||"Normal",qualification_status:value(p.qualification_status)||"Pending",product_service_interest:value(p.product_service_interest),estimated_value:value(p.estimated_value),budget_range:value(p.budget_range),decision_authority:value(p.decision_authority)||"Unknown",business_need:value(p.business_need),purchase_timeline:value(p.purchase_timeline),
    expected_close_date:value(p.expected_close_date),assigned_to:value(p.assigned_to),next_followup_date:value(p.next_followup_date),next_followup_time:value(p.next_followup_time),last_contacted_date:value(p.last_contacted_date),competitor:value(p.competitor),lost_reason:value(p.lost_reason),address_line:value(p.address_line),city:value(p.city),state:value(p.state),country:value(p.country)||"India",postal_code:value(p.postal_code),consent_to_contact:value(p.consent_to_contact)||"Not captured",tags:value(p.tags),notes:value(p.notes),status:lead.status
  });setError("");setNotice("");setFormOpen(true);};

  const save=async(e:FormEvent)=>{
    e.preventDefault();if(!supabase||!user||!workspace)return;
    setSaving(true);setError("");setNotice("");
    try{
      if(!form.lead_name.trim())throw new Error("Lead name is required.");
      if(form.email.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))throw new Error("Enter a valid email address.");
      if(form.estimated_value.trim()&&(!Number.isFinite(Number(form.estimated_value))||Number(form.estimated_value)<0))throw new Error("Estimated value must be zero or more.");
      const payload={lead_name:form.lead_name.trim(),company_name:form.company_name.trim()||null,contact_person:form.contact_person.trim()||null,
        email:form.email.trim().toLowerCase()||null,phone:form.phone.trim()||null,alternate_phone:form.alternate_phone.trim()||null,designation:form.designation.trim()||null,website:form.website.trim()||null,industry:form.industry||null,lead_type:form.lead_type,
        source:form.source,source_detail:form.source_detail.trim()||null,campaign_name:form.campaign_name.trim()||null,referred_by:form.referred_by.trim()||null,stage:form.stage,priority:form.priority,qualification_status:form.qualification_status,product_service_interest:form.product_service_interest.trim()||null,
        estimated_value:form.estimated_value.trim()?Number(form.estimated_value):null,budget_range:form.budget_range||null,decision_authority:form.decision_authority,business_need:form.business_need.trim()||null,purchase_timeline:form.purchase_timeline||null,
        expected_close_date:form.expected_close_date||null,assigned_to:form.assigned_to.trim()||null,next_followup_date:form.next_followup_date||null,next_followup_time:form.next_followup_time||null,last_contacted_date:form.last_contacted_date||null,competitor:form.competitor.trim()||null,lost_reason:form.lost_reason.trim()||null,
        address_line:form.address_line.trim()||null,city:form.city.trim()||null,state:form.state.trim()||null,country:form.country.trim()||null,postal_code:form.postal_code.trim()||null,consent_to_contact:form.consent_to_contact,tags:form.tags.trim()||null,notes:form.notes.trim()||null};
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

  const openFollowups=async(lead:Lead)=>{setFollowLead(lead);setFollowError("");setFollowForm({activity_type:"Call",subject:"",due_date:new Date().toISOString().slice(0,10),due_time:"",owner:lead.payload.assigned_to??"",outcome:"Pending",next_action:"",next_followup_date:"",status:"Scheduled",notes:""});setFollowLoading(true);try{const {data,error:e}=await supabase!.from("business_records").select("id,record_code,created_at,payload").eq("tenant_id",workspace!.tenant_id).eq("company_id",workspace!.company_id).eq("module_key","crm").eq("entity_type","lead_followup").contains("payload",{lead_id:lead.id}).order("created_at",{ascending:false}).limit(500);if(e)throw e;setFollowups((data??[]) as FollowUp[]);}catch(e){setFollowError(e instanceof Error?e.message:"Unable to load follow-ups.");}finally{setFollowLoading(false);}};

  const saveFollowup=async(e:FormEvent)=>{e.preventDefault();if(!supabase||!user||!workspace||!followLead)return;setFollowSaving(true);setFollowError("");try{if(!followForm.subject.trim())throw new Error("Activity subject is required.");const {data:code,error:numberError}=await supabase.rpc("next_document_number",{p_tenant_id:workspace.tenant_id,p_company_id:workspace.company_id,p_branch_id:workspace.branch_id,p_document_type:"LEADFOLLOWUP",p_prefix:"LFU-",p_padding:5});if(numberError)throw numberError;const payload={lead_id:followLead.id,lead_code:followLead.record_code,lead_name:followLead.payload.lead_name,company_name:followLead.payload.company_name??null,...followForm,subject:followForm.subject.trim(),owner:followForm.owner.trim()||null,notes:followForm.notes.trim()||null};const {error:insertError}=await supabase.from("business_records").insert({tenant_id:workspace.tenant_id,company_id:workspace.company_id,branch_id:workspace.branch_id,module_key:"crm",entity_type:"lead_followup",record_code:code,payload,status:"active",created_by:user.id,updated_by:user.id});if(insertError)throw insertError;const merged={...followLead.payload,next_followup_date:followForm.next_followup_date||followLead.payload.next_followup_date,assigned_to:followForm.owner||followLead.payload.assigned_to,last_contacted_date:followForm.due_date};const {error:updateError}=await supabase.from("business_records").update({payload:merged,updated_by:user.id}).eq("id",followLead.id);if(updateError)throw updateError;setFollowForm({...followForm,subject:"",notes:""});await openFollowups({...followLead,payload:merged});await load();}catch(e){setFollowError(e instanceof Error?e.message:"Unable to save follow-up.");}finally{setFollowSaving(false);}};

  const sendWhatsAppReminder=async()=>{
    if(!supabase||!user||!workspace||!followLead)return;
    if(String(followLead.payload.consent_to_contact??"").toLowerCase()!=="yes"){setFollowError("WhatsApp consent is not enabled for this lead.");return;}
    setWhatsAppSending(true);setFollowError("");setWhatsAppNotice("");
    try{
      const {data:{session},error:sessionError}=await supabase.auth.getSession();
      if(sessionError)throw sessionError;
      if(!session?.access_token)throw new Error("Please sign in again to send a WhatsApp message.");
      const apiBase=(import.meta.env as Record<string,string|undefined>).VITE_ERP_API_BASE_URL;
      if(!apiBase)throw new Error("ERP API URL is not configured.");
      const date=followLead.payload.next_followup_date??"";
      const time=followLead.payload.next_followup_time??"";
      const contact=followLead.payload.contact_person||followLead.payload.lead_name||"there";
      const company=workspace.company_name;
      const message=`Namaste ${contact}, this is ${company}. We are following up regarding ${followLead.payload.lead_name} (${followLead.record_code}). Our next follow-up is scheduled for ${date||"to be confirmed"} ${time}. Please reply to this message if you would like to discuss or reschedule. Thank you.`;
      const response=await fetch(`${apiBase.endsWith("/")?apiBase.slice(0,-1):apiBase}/v1/integrations/maytapi/send`,{method:"POST",headers:{Authorization:`Bearer ${session.access_token}`,"Content-Type":"application/json"},body:JSON.stringify({tenant_id:workspace.tenant_id,company_id:workspace.company_id,lead_id:followLead.id,message})});
      const result=await response.json() as {success?:boolean;error?:{message?:string};messageId?:string};
      if(!response.ok||!result.success)throw new Error(result.error?.message??"WhatsApp message could not be sent.");
      setWhatsAppNotice("WhatsApp message accepted by Maytapi. Message ID: "+(result.messageId??"queued"));
    }catch(e){setFollowError(e instanceof Error?e.message:"Unable to send WhatsApp message.");}
    finally{setWhatsAppSending(false);}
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
      <article><span><Clock size={17}/> Follow-ups Due</span><strong>{overdueCount+dueTodayCount}</strong><small>{overdueCount} overdue · {dueTodayCount} due today</small></article>
    </div>
    <section className="crm-reminder-panel">
      <div className="crm-reminder-heading"><div><span className="workspace-eyebrow">SALES ACTION CENTER</span><h3>Follow-up Reminders</h3><p>Track overdue and upcoming lead follow-ups in one place.</p></div><span className="crm-reminder-count">{reminderLeads.length} scheduled</span></div>
      {reminderLeads.length===0?<div className="crm-reminder-empty">No follow-up dates scheduled. Add a next follow-up date to a lead or record a new activity.</div>
      :<div className="crm-reminder-list">{reminderLeads.slice(0,8).map(lead=>{
        const date=lead.payload.next_followup_date??"";
        const state=date<todayKey?"Overdue":date===todayKey?"Due today":"Upcoming";
        return <div className="crm-reminder-row" key={lead.id}><div className="crm-reminder-date"><strong>{new Date(date+"T00:00:00").toLocaleDateString("en-IN",{day:"2-digit"})}</strong><small>{new Date(date+"T00:00:00").toLocaleDateString("en-IN",{month:"short",year:"numeric"})}</small></div><div className="crm-reminder-copy"><strong>{value(lead.payload.lead_name)}</strong><small>{lead.record_code} · {value(lead.payload.assigned_to)||"Unassigned"}{lead.payload.next_followup_time?" · "+lead.payload.next_followup_time:""}</small></div><span className={"crm-reminder-state "+(state==="Overdue"?"is-overdue":state==="Due today"?"is-today":"is-upcoming")}>{state}</span><button type="button" className="button button-light" onClick={()=>void openFollowups(lead)}>Open follow-up</button></div>;
      })}</div>}
    </section>
    <div className="workspace-register-tools"><div className="workspace-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search lead, company, contact, email or phone"/></div>
      <label className="crm-filter"><Filter size={15}/><select value={stageFilter} onChange={e=>setStageFilter(e.target.value)}><option>All</option>{stages.map(s=><option key={s}>{s}</option>)}</select></label>
      <button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
    {loading?<div className="workspace-loading"><LoaderCircle className="spin" size={20}/> Loading CRM register…</div>
      :filtered.length===0?<div className="workspace-empty"><ClipboardList size={30}/><strong>No leads found</strong><span>Add a prospect to start tracking your sales pipeline.</span><button className="button button-primary" onClick={openNew}><Plus size={15}/> Add first lead</button></div>
      :<div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>LEAD CODE</th><th>LEAD / COMPANY</th><th>CONTACT</th><th>SOURCE</th><th>STAGE</th><th>EST. VALUE</th><th>EXPECTED CLOSE</th><th>NEXT FOLLOW-UP</th><th>ACTIONS</th></tr></thead><tbody>
        {filtered.map(lead=><tr key={lead.id}><td className="workspace-code">{lead.record_code}</td><td><strong>{value(lead.payload.lead_name)}</strong><small>{value(lead.payload.company_name)||"Individual"}</small></td>
          <td>{value(lead.payload.contact_person)||"—"}<small>{value(lead.payload.email)||value(lead.payload.phone)}</small></td><td>{value(lead.payload.source)}</td>
          <td><span className={"crm-stage stage-"+(lead.payload.stage??"new").toLowerCase()}>{value(lead.payload.stage)||"New"}</span></td>
          <td>{lead.payload.estimated_value==null?"—":money(lead.payload.estimated_value)}</td><td>{lead.payload.expected_close_date?new Date(lead.payload.expected_close_date+"T00:00:00").toLocaleDateString("en-IN"):"—"}</td><td>{lead.payload.next_followup_date?new Date(lead.payload.next_followup_date+"T00:00:00").toLocaleDateString("en-IN"):"—"}</td>
          <td><div className="workspace-row-actions"><button aria-label="Lead follow-up history" title="Follow-up" onClick={()=>void openFollowups(lead)}><Clock size={15}/></button><button aria-label="Edit lead" onClick={()=>openEdit(lead)}><Pencil size={15}/></button><button aria-label="Delete lead" onClick={()=>void remove(lead)}><Trash2 size={15}/></button></div></td></tr>)}
      </tbody></table></div>}
    {followLead&&<div className="workspace-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setFollowLead(null);}}><section className="workspace-modal crm-modal"><div className="workspace-modal-head"><div><span className="workspace-eyebrow">CRM ACTIVITY & REMINDERS</span><h3>Follow-up · {followLead.record_code}</h3><p>{followLead.payload.lead_name}</p></div><button type="button" className="workspace-modal-close" onClick={()=>setFollowLead(null)}>×</button></div>{followError&&<div className="workspace-error"><AlertCircle size={16}/>{followError}</div>}<form onSubmit={saveFollowup}><div className="crm-form-grid"><label>Activity Type<select value={followForm.activity_type} onChange={e=>setFollowForm({...followForm,activity_type:e.target.value})}>{["Call","WhatsApp","Email","Meeting","Site Visit","Demo","Task","Other"].map(x=><option key={x}>{x}</option>)}</select></label><label>Subject *<input required maxLength={180} value={followForm.subject} onChange={e=>setFollowForm({...followForm,subject:e.target.value})}/></label><label>Activity Date<input type="date" required value={followForm.due_date} onChange={e=>setFollowForm({...followForm,due_date:e.target.value})}/></label><label>Activity Time<input type="time" value={followForm.due_time} onChange={e=>setFollowForm({...followForm,due_time:e.target.value})}/></label><label>Assigned Owner<input value={followForm.owner} maxLength={120} onChange={e=>setFollowForm({...followForm,owner:e.target.value})}/></label><label>Outcome<select value={followForm.outcome} onChange={e=>setFollowForm({...followForm,outcome:e.target.value})}>{["Pending","Connected","No Answer","Busy","Callback Requested","Interested","Not Interested","Meeting Fixed","Proposal Shared","Negotiation","Won","Lost"].map(x=><option key={x}>{x}</option>)}</select></label><label>Activity Status<select value={followForm.status} onChange={e=>setFollowForm({...followForm,status:e.target.value})}>{["Scheduled","Completed","Overdue","Cancelled"].map(x=><option key={x}>{x}</option>)}</select></label><label>Next Follow-up Date<input type="date" value={followForm.next_followup_date} onChange={e=>setFollowForm({...followForm,next_followup_date:e.target.value})}/></label><label>Next Action<input maxLength={250} value={followForm.next_action} onChange={e=>setFollowForm({...followForm,next_action:e.target.value})}/></label><label className="crm-form-full">Notes / Discussion Summary<textarea rows={3} maxLength={3000} value={followForm.notes} onChange={e=>setFollowForm({...followForm,notes:e.target.value})}/></label></div><div className="workspace-modal-actions"><button className="button button-primary" disabled={followSaving}>{followSaving?"Saving…":"Save Follow-up"}</button><button type="button" className="button button-light" onClick={()=>void sendWhatsAppReminder()} disabled={whatsAppSending||String(followLead.payload.consent_to_contact??"").toLowerCase()!=="yes"||!followLead.payload.phone}>{whatsAppSending?"Sending…":"Send WhatsApp Reminder"}</button></div>{whatsAppNotice&&<div className="workspace-success"><CheckCircle2 size={16}/>{whatsAppNotice}</div>}</form><div className="workspace-register-tools"><strong>Follow-up History</strong><span>{followups.length} activities</span></div>{followLoading?<div className="workspace-loading"><LoaderCircle className="spin" size={18}/> Loading history…</div>:followups.length===0?<div className="workspace-empty">No follow-up activity recorded yet.</div>:<div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>ACTIVITY</th><th>DATE</th><th>OWNER</th><th>OUTCOME</th><th>NEXT ACTION</th><th>STATUS</th></tr></thead><tbody>{followups.map(x=><tr key={x.id}><td><strong>{x.payload.activity_type}</strong><small>{x.payload.subject}</small></td><td>{x.payload.due_date??"—"} {x.payload.due_time??""}</td><td>{x.payload.owner??"—"}</td><td>{x.payload.outcome??"—"}</td><td>{x.payload.next_action??"—"}<small>{x.payload.next_followup_date??""}</small></td><td>{x.payload.status??"—"}</td></tr>)}</tbody></table></div>}</section></div>}
    {formOpen&&<div className="workspace-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setFormOpen(false);}}>
      <form className="workspace-modal crm-modal" onSubmit={save}><div className="workspace-modal-head"><div><span className="workspace-eyebrow">{editing?"UPDATE CRM LEAD":"NEW CRM LEAD"}</span><h3>{editing?"Edit Lead":"Create Lead"}</h3></div><button type="button" className="workspace-modal-close" onClick={()=>setFormOpen(false)}>×</button></div>
        <div className="crm-form-grid"><label>Lead Name *<input required maxLength={150} autoFocus value={form.lead_name} onChange={e=>setForm({...form,lead_name:e.target.value})}/></label>
          <label>Company / Business<input maxLength={150} value={form.company_name} onChange={e=>setForm({...form,company_name:e.target.value})}/></label>
          <label>Contact Person<input maxLength={120} value={form.contact_person} onChange={e=>setForm({...form,contact_person:e.target.value})}/></label>
          <label>Email<input type="email" maxLength={254} value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label>
          <label>Phone / WhatsApp<input type="tel" maxLength={20} value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></label>
          <label>Alternate Phone<input type="tel" maxLength={20} value={form.alternate_phone} onChange={e=>setForm({...form,alternate_phone:e.target.value})}/></label>
          <label>Contact Designation<input maxLength={100} value={form.designation} onChange={e=>setForm({...form,designation:e.target.value})}/></label>
          <label>Website<input type="url" maxLength={255} placeholder="https://example.com" value={form.website} onChange={e=>setForm({...form,website:e.target.value})}/></label>
          <label>Industry<select value={form.industry} onChange={e=>setForm({...form,industry:e.target.value})}><option value="">Select industry</option>{["Manufacturing","Trading","Retail","Wholesale","E-commerce","IT / Software","Healthcare","Education","Real Estate","Hospitality","Logistics","Professional Services","Other"].map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Lead Type<select value={form.lead_type} onChange={e=>setForm({...form,lead_type:e.target.value})}>{["Business","Individual","Partner","Reseller","Distributor"].map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Lead Source<select value={form.source} onChange={e=>setForm({...form,source:e.target.value})}>{["Website","Referral","Social Media","Advertisement","Walk-in","Cold Call","Email Campaign","Trade Show","Partner","Other"].map(s=><option key={s}>{s}</option>)}</select></label>
          <label>Source Details<input maxLength={200} value={form.source_detail} onChange={e=>setForm({...form,source_detail:e.target.value})}/></label>
          <label>Campaign Name<input maxLength={150} value={form.campaign_name} onChange={e=>setForm({...form,campaign_name:e.target.value})}/></label>
          <label>Referred By<input maxLength={150} value={form.referred_by} onChange={e=>setForm({...form,referred_by:e.target.value})}/></label>
          <label>Pipeline Stage<select value={form.stage} onChange={e=>setForm({...form,stage:e.target.value})}>{stages.map(s=><option key={s}>{s}</option>)}</select></label>
          <label>Lead Priority<select value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}>{["Low","Normal","High","Urgent"].map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Qualification Status<select value={form.qualification_status} onChange={e=>setForm({...form,qualification_status:e.target.value})}>{["Pending","In Progress","Qualified","Disqualified","Nurture"].map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Product / Service Interest<input maxLength={200} value={form.product_service_interest} onChange={e=>setForm({...form,product_service_interest:e.target.value})}/></label>
          <label>Estimated Deal Value (INR)<input type="number" min="0" step="0.01" value={form.estimated_value} onChange={e=>setForm({...form,estimated_value:e.target.value})}/></label>
          <label>Budget Range<select value={form.budget_range} onChange={e=>setForm({...form,budget_range:e.target.value})}><option value="">Not specified</option>{["Below ₹25,000","₹25,000–₹1 lakh","₹1–5 lakh","₹5–25 lakh","₹25 lakh–₹1 crore","Above ₹1 crore","To be confirmed"].map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Decision Authority<select value={form.decision_authority} onChange={e=>setForm({...form,decision_authority:e.target.value})}>{["Unknown","Decision Maker","Influencer","Recommender","End User","Procurement"].map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Purchase Timeline<select value={form.purchase_timeline} onChange={e=>setForm({...form,purchase_timeline:e.target.value})}><option value="">Not specified</option>{["Immediate","Within 30 Days","1–3 Months","3–6 Months","6–12 Months","Above 12 Months","Undecided"].map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Expected Close Date<input type="date" value={form.expected_close_date} onChange={e=>setForm({...form,expected_close_date:e.target.value})}/></label>
          <label>Assigned To<input maxLength={120} placeholder="Employee / sales owner" value={form.assigned_to} onChange={e=>setForm({...form,assigned_to:e.target.value})}/></label>
          <label>Next Follow-up Date<input type="date" value={form.next_followup_date} onChange={e=>setForm({...form,next_followup_date:e.target.value})}/></label>
          <label>Next Follow-up Time<input type="time" value={form.next_followup_time} onChange={e=>setForm({...form,next_followup_time:e.target.value})}/></label>
          <label>Last Contacted Date<input type="date" value={form.last_contacted_date} onChange={e=>setForm({...form,last_contacted_date:e.target.value})}/></label>
          <label>Competitor<input maxLength={150} value={form.competitor} onChange={e=>setForm({...form,competitor:e.target.value})}/></label>
          <label>Lost Reason<input maxLength={250} value={form.lost_reason} onChange={e=>setForm({...form,lost_reason:e.target.value})}/></label>
          <label>Address<input maxLength={250} value={form.address_line} onChange={e=>setForm({...form,address_line:e.target.value})}/></label>
          <label>City<input maxLength={100} value={form.city} onChange={e=>setForm({...form,city:e.target.value})}/></label>
          <label>State<input maxLength={100} value={form.state} onChange={e=>setForm({...form,state:e.target.value})}/></label>
          <label>Country<input maxLength={100} value={form.country} onChange={e=>setForm({...form,country:e.target.value})}/></label>
          <label>Postal Code<input maxLength={20} value={form.postal_code} onChange={e=>setForm({...form,postal_code:e.target.value})}/></label>
          <label>Contact Consent<select value={form.consent_to_contact} onChange={e=>setForm({...form,consent_to_contact:e.target.value})}>{["Not captured","Yes","No"].map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Tags<input maxLength={300} placeholder="Comma separated tags" value={form.tags} onChange={e=>setForm({...form,tags:e.target.value})}/></label>
          <label>Status<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option value="active">Active</option><option value="inactive">Inactive</option><option value="archived">Archived</option></select></label>
        </div>
        <label>Business Need / Requirement<textarea rows={2} maxLength={2000} value={form.business_need} onChange={e=>setForm({...form,business_need:e.target.value})}/></label>
        <label>Notes / Next Action<textarea rows={3} maxLength={3000} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></label>
        {error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}
        <div className="workspace-modal-actions"><button type="button" className="button button-light" onClick={()=>setFormOpen(false)}>Cancel</button><button className="button button-primary" disabled={saving}>{saving?<LoaderCircle className="spin" size={16}/>:null}{editing?"Save changes":"Save Lead"}</button></div>
      </form>
    </div>}
  </section>;
}
