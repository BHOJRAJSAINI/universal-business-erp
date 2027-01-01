import { useCallback, useEffect, useState } from "react";
import { Activity, ArrowUpRight, Boxes, BriefcaseBusiness, Building2, ClipboardList, LoaderCircle, Plus, RefreshCw, ShoppingBag, ShoppingCart, Users, Warehouse } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthProvider";

type RecentRecord={id:string;record_code:string;module_key:string;payload:Record<string,unknown>;status:string;updated_at:string};
type Snapshot={company:string;total:number;active:number;crm:number;sales:number;purchase:number;inventory:number;hr:number;recent:RecentRecord[]};
const label=(v:unknown)=>typeof v==="string"?v:v==null?"":String(v);
const title=(v:string)=>v.replace(/[-_]/g," ").replace(/\b\w/g,c=>c.toUpperCase());
type Props={onNavigate?:(id:string)=>void};
export function DashboardOverview({onNavigate=()=>{}}:Props){
 const {user}=useAuth();const [snapshot,setSnapshot]=useState<Snapshot|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!user){setLoading(false);return;}const client=supabase;setLoading(true);setError("");
  try{
   const {data:m,error:me}=await client.from("tenant_memberships").select("tenant_id").eq("user_id",user.id).eq("status","active").limit(1).maybeSingle();if(me)throw me;if(!m){setSnapshot(null);return;}
   const {data:c,error:ce}=await client.from("companies").select("id,display_name").eq("tenant_id",m.tenant_id).eq("status","active").limit(1).maybeSingle();if(ce)throw ce;if(!c){setSnapshot(null);return;}
   const base=()=>client.from("business_records").select("id",{count:"exact",head:true}).eq("tenant_id",m.tenant_id).eq("company_id",c.id);
   const [all,active,crm,sales,purchase,inventory,hr,recent]=await Promise.all([
    base(),base().eq("status","active"),base().eq("module_key","crm"),base().eq("module_key","sales"),base().eq("module_key","purchase"),base().eq("module_key","inventory"),base().eq("module_key","hr"),
    client.from("business_records").select("id,record_code,module_key,payload,status,updated_at").eq("tenant_id",m.tenant_id).eq("company_id",c.id).order("updated_at",{ascending:false}).limit(8)
   ]);
   for(const r of [all,active,crm,sales,purchase,inventory,hr])if(r.error)throw r.error;if(recent.error)throw recent.error;
   setSnapshot({company:c.display_name,total:all.count??0,active:active.count??0,crm:crm.count??0,sales:sales.count??0,purchase:purchase.count??0,inventory:inventory.count??0,hr:hr.count??0,recent:(recent.data??[]) as RecentRecord[]});
  }catch(e){setError(e instanceof Error?e.message:"Unable to load live dashboard data.");}finally{setLoading(false);}
 },[user]);
 useEffect(()=>{void load();},[load]);
 if(!user)return <section className="panel"><p>Sign in to view your business dashboard.</p></section>;
 if(!loading&&!snapshot&&!error)return <section className="panel setup-card"><div className="panel-heading"><div><h2>Set up your business workspace</h2><p>Create your tenant, company and main branch to begin using the live ERP.</p></div><Building2 size={24}/></div><p>Open any business module to complete secure first-time setup.</p></section>;
 const metrics=[
  {label:"Total records",value:snapshot?.total??0,icon:ClipboardList,tint:"violet",note:"All business modules"},
  {label:"Active records",value:snapshot?.active??0,icon:Activity,tint:"green",note:"Currently active"},
  {label:"CRM records",value:snapshot?.crm??0,icon:Users,tint:"blue",note:"Leads & relationships"},
  {label:"Sales records",value:snapshot?.sales??0,icon:ShoppingCart,tint:"orange",note:"Sales transactions"}
 ];
 const operations=[
  {label:"Purchase",value:snapshot?.purchase??0,icon:ShoppingBag,tint:"blue",id:"purchase",caption:"Procurement & supplier activity"},
  {label:"Inventory",value:snapshot?.inventory??0,icon:Boxes,tint:"violet",id:"inventory",caption:"Items & stock operations"},
  {label:"HR & Payroll",value:snapshot?.hr??0,icon:BriefcaseBusiness,tint:"green",id:"hr",caption:"People & workforce records"}
 ];
 return <div className="dashboard-v2">
  <section className="dashboard-hero">
   <div className="dashboard-hero-copy"><span className="dashboard-kicker"><i/> LIVE WORKSPACE · {snapshot?.company??"BUSINESS OVERVIEW"}</span><h2>Everything in your business,<br/><em>one clear view.</em></h2><p>Track records, follow daily operations and move faster with connected business modules.</p>
    <div className="dashboard-hero-actions"><button className="dashboard-action-primary" onClick={()=>onNavigate("masters")}><Plus size={16}/> Create a record</button><button className="dashboard-action-quiet" onClick={()=>onNavigate("reports")}>View reports <ArrowUpRight size={15}/></button></div>
   </div>
   <div className="dashboard-hero-art" aria-hidden="true"><div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/><div className="hero-glass-card"><div className="hero-glass-top"><span>WORKSPACE STATUS</span><b><i/> LIVE</b></div><div className="hero-glass-icon"><Building2 size={25}/></div><strong>{snapshot?.company??"Your company"}</strong><small>Connected business workspace</small><div className="hero-glass-bottom"><span>Records synced</span><b>{loading?"—":(snapshot?.total??0).toLocaleString("en-IN")}</b></div></div></div>
   <button className="dashboard-refresh" onClick={()=>void load()} disabled={loading}><RefreshCw size={15} className={loading?"spin":""}/> Refresh data</button>
  </section>
  {error&&<div className="workspace-error">{error}</div>}
  <div className="dashboard-section-head"><div><span className="dashboard-overline">YOUR BUSINESS AT A GLANCE</span><h3>Performance overview</h3><p>Live totals from your selected company database.</p></div><span className="dashboard-live-label"><i/> Supabase connected</span></div>
  <section className="dashboard-metrics">{metrics.map(item=>{const Icon=item.icon;return <article className="dashboard-metric" key={item.label}><div className="dashboard-metric-top"><span>{item.label}</span><div className={"dashboard-metric-icon "+item.tint}><Icon size={18}/></div></div><strong>{loading?<LoaderCircle className="spin" size={22}/>:item.value.toLocaleString("en-IN")}</strong><small>{item.note}</small></article>;})}</section>
  <div className="dashboard-lower-grid">
   <section className="dashboard-panel operations-panel"><div className="dashboard-panel-head"><div><span className="dashboard-overline">CONNECTED MODULES</span><h3>Operational snapshot</h3><p>Jump directly into your core workflows.</p></div><button className="dashboard-text-link" onClick={()=>onNavigate("reports")}>All reports <ArrowUpRight size={14}/></button></div>
    <div className="dashboard-operations">{operations.map(item=>{const Icon=item.icon;return <button className="dashboard-operation" key={item.id} onClick={()=>onNavigate(item.id)}><span className={"dashboard-operation-icon "+item.tint}><Icon size={18}/></span><span className="dashboard-operation-copy"><b>{item.label}</b><small>{item.caption}</small></span><strong>{loading?"—":item.value.toLocaleString("en-IN")}</strong><ArrowUpRight size={15}/></button>;})}</div>
   </section>
   <section className="dashboard-panel quick-panel"><div className="dashboard-panel-head"><div><span className="dashboard-overline">GET STARTED</span><h3>Quick actions</h3><p>Common starting points for your team.</p></div></div>
    <button className="dashboard-quick-action" onClick={()=>onNavigate("company")}><span className="quick-action-icon lavender"><Building2 size={17}/></span><span><b>Company profile</b><small>Manage company & branches</small></span><ArrowUpRight size={15}/></button>
    <button className="dashboard-quick-action" onClick={()=>onNavigate("masters")}><span className="quick-action-icon peach"><ClipboardList size={17}/></span><span><b>Master data</b><small>Configure shared dropdowns</small></span><ArrowUpRight size={15}/></button>
    <button className="dashboard-quick-action" onClick={()=>onNavigate("hr")}><span className="quick-action-icon mint"><Users size={17}/></span><span><b>People operations</b><small>Continue HR lifecycle</small></span><ArrowUpRight size={15}/></button>
   </section>
  </div>
  <section className="dashboard-panel dashboard-recent"><div className="dashboard-panel-head"><div><span className="dashboard-overline">LATEST ACTIVITY</span><h3>Recent records</h3><p>Most recently updated records across enabled modules.</p></div><span className="dashboard-record-count">{snapshot?.recent.length??0} shown</span></div>
   {loading?<div className="workspace-loading"><LoaderCircle className="spin" size={20}/> Loading live records…</div>:!snapshot?.recent.length?<div className="dashboard-empty"><div><ClipboardList size={24}/></div><b>No records added yet</b><span>Your latest business activity will appear here as records are created.</span><button onClick={()=>onNavigate("masters")}>Start by creating a record <ArrowUpRight size={14}/></button></div>:<div className="table-wrap dashboard-table-wrap"><table><thead><tr><th>RECORD</th><th>MODULE</th><th>NAME / DESCRIPTION</th><th>STATUS</th><th>LAST UPDATED</th></tr></thead><tbody>{snapshot.recent.map(row=><tr key={row.id}><td className="invoice-id">{row.record_code}</td><td><span className="dashboard-module-pill">{title(row.module_key)}</span></td><td>{label(row.payload.name)||label(row.payload.title)||"—"}</td><td><span className={"status status-"+row.status}>{title(row.status)}</span></td><td>{new Date(row.updated_at).toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"})}</td></tr>)}</tbody></table></div>}
  </section>
 </div>;
}
