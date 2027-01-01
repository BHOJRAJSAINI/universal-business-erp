import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Building2, CheckCircle2, GitBranch, LoaderCircle, Pencil, Plus, RefreshCw } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthProvider";

type Company = { id:string; tenant_id:string; company_code:string; legal_name:string; display_name:string; gstin:string|null; pan:string|null; currency_code:string; status:string; created_at:string };
type Branch = { id:string; tenant_id:string; company_id:string; branch_code:string; branch_name:string; address:Record<string,unknown>; status:string; created_at:string };
type CompanyForm = { legal_name:string; display_name:string; gstin:string; pan:string; currency_code:string; status:string };
type BranchForm = { branch_name:string; address_line:string; city:string; state:string; pincode:string; country:string; status:string };
const emptyCompany:CompanyForm={legal_name:"",display_name:"",gstin:"",pan:"",currency_code:"INR",status:"active"};
const emptyBranch:BranchForm={branch_name:"",address_line:"",city:"",state:"",pincode:"",country:"India",status:"active"};
const code=(prefix:string)=>prefix+"-"+crypto.randomUUID().replace(/-/g,"").slice(0,8).toUpperCase();
const text=(v:unknown)=>typeof v==="string"?v:"";
export function CompanyManagement(){
 const {user}=useAuth();
 const [tenantId,setTenantId]=useState("");
 const [companies,setCompanies]=useState<Company[]>([]);
 const [branches,setBranches]=useState<Branch[]>([]);
 const [selectedCompany,setSelectedCompany]=useState("");
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [tab,setTab]=useState<"companies"|"branches">("companies");
 const [companyEditing,setCompanyEditing]=useState<Company|null>(null);
 const [branchEditing,setBranchEditing]=useState<Branch|null>(null);
 const [companyForm,setCompanyForm]=useState<CompanyForm>(emptyCompany);
 const [branchForm,setBranchForm]=useState<BranchForm>(emptyBranch);
 const [showCompanyForm,setShowCompanyForm]=useState(false);
 const [showBranchForm,setShowBranchForm]=useState(false);
 const load=useCallback(async()=>{
  const client=supabase;if(!client||!user){setLoading(false);return;}
  setLoading(true);setError("");
  try{
   const {data:membership,error:membershipError}=await client.from("tenant_memberships").select("tenant_id").eq("user_id",user.id).eq("status","active").limit(1).maybeSingle();
   if(membershipError)throw membershipError;
   if(!membership){setTenantId("");setCompanies([]);setBranches([]);return;}
   setTenantId(membership.tenant_id);
   const {data:companyRows,error:companyError}=await client.from("companies").select("id,tenant_id,company_code,legal_name,display_name,gstin,pan,currency_code,status,created_at").eq("tenant_id",membership.tenant_id).order("created_at",{ascending:true});
   if(companyError)throw companyError;
   const list=(companyRows??[]) as Company[];setCompanies(list);
   const activeCompany=list.find(c=>c.id===selectedCompany)??list[0];
   if(activeCompany){setSelectedCompany(activeCompany.id);const {data:branchRows,error:branchError}=await client.from("branches").select("id,tenant_id,company_id,branch_code,branch_name,address,status,created_at").eq("tenant_id",membership.tenant_id).eq("company_id",activeCompany.id).order("created_at",{ascending:true});if(branchError)throw branchError;setBranches((branchRows??[]) as Branch[]);}
   else{setSelectedCompany("");setBranches([]);}
  }catch(e){setError(e instanceof Error?e.message:"Unable to load company data.");}
  finally{setLoading(false);}
 },[user,selectedCompany]);
 useEffect(()=>{void load();},[load]);
 const openCompany=(row?:Company)=>{setCompanyEditing(row??null);setCompanyForm(row?{legal_name:row.legal_name,display_name:row.display_name,gstin:row.gstin??"",pan:row.pan??"",currency_code:row.currency_code,status:row.status}:emptyCompany);setShowCompanyForm(true);setError("");};
 const openBranch=(row?:Branch)=>{setBranchEditing(row??null);const a=row?.address??{};setBranchForm(row?{branch_name:row.branch_name,address_line:text(a.line1),city:text(a.city),state:text(a.state),pincode:text(a.pincode),country:text(a.country)||"India",status:row.status}:emptyBranch);setShowBranchForm(true);setError("");};
 const saveCompany=async(e:FormEvent)=>{e.preventDefault();const client=supabase;if(!client||!tenantId)return;setSaving(true);setError("");setNotice("");try{
  const values={legal_name:companyForm.legal_name.trim(),display_name:companyForm.display_name.trim(),gstin:companyForm.gstin.trim().toUpperCase()||null,pan:companyForm.pan.trim().toUpperCase()||null,currency_code:companyForm.currency_code.trim().toUpperCase(),status:companyForm.status};
  if(!values.legal_name||!values.display_name)throw new Error("Legal name and display name are required.");
  if(values.gstin&&!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(values.gstin))throw new Error("Enter a valid 15-character GSTIN.");
  if(values.pan&&!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(values.pan))throw new Error("Enter a valid 10-character PAN.");
  if(companyEditing){const {error:e1}=await client.from("companies").update(values).eq("id",companyEditing.id).eq("tenant_id",tenantId);if(e1)throw e1;setNotice("Company updated successfully.");}
  else{const {data,error:e1}=await client.from("companies").insert({tenant_id:tenantId,company_code:code("COM"),...values}).select("id").single();if(e1)throw e1;if(data)setSelectedCompany(data.id);setNotice("Company created. Company code was generated automatically.");}
  setShowCompanyForm(false);await load();
 }catch(e){setError(e instanceof Error?e.message:"Unable to save company.");}finally{setSaving(false);}};
 const saveBranch=async(e:FormEvent)=>{e.preventDefault();const client=supabase;if(!client||!tenantId||!selectedCompany)return;setSaving(true);setError("");setNotice("");try{
  const values={branch_name:branchForm.branch_name.trim(),address:{line1:branchForm.address_line.trim(),city:branchForm.city.trim(),state:branchForm.state.trim(),pincode:branchForm.pincode.trim(),country:branchForm.country.trim()},status:branchForm.status};
  if(!values.branch_name)throw new Error("Branch name is required.");
  if(branchEditing){const {error:e1}=await client.from("branches").update(values).eq("id",branchEditing.id).eq("tenant_id",tenantId).eq("company_id",selectedCompany);if(e1)throw e1;setNotice("Branch updated successfully.");}
  else{const {error:e1}=await client.from("branches").insert({tenant_id:tenantId,company_id:selectedCompany,branch_code:code("BR"),...values});if(e1)throw e1;setNotice("Branch created. Branch code was generated automatically.");}
  setShowBranchForm(false);await load();
 }catch(e){setError(e instanceof Error?e.message:"Unable to save branch.");}finally{setSaving(false);}};
 const activeCompany=companies.find(c=>c.id===selectedCompany);
 if(!user)return <section className="workspace-card">Sign in to manage companies.</section>;
 if(!tenantId&&!loading)return <section className="workspace-card setup-card"><div className="workspace-title"><div className="workspace-title-icon"><Building2 size={20}/></div><div><span className="workspace-eyebrow">WORKSPACE SETUP REQUIRED</span><h2>Create your business workspace first</h2><p>Open Master Management to create the tenant, first company and main branch.</p></div></div></section>;
 return <section className="workspace-card company-management">
  <div className="workspace-toolbar"><div><span className="workspace-eyebrow">ORGANIZATION DIRECTORY · LIVE SUPABASE DATA</span><h2>Companies, branches & locations</h2><p>Manage legal entities and their operating locations. Codes are generated automatically.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
  {notice&&<div className="workspace-success"><CheckCircle2 size={16}/>{notice}</div>}{error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}
  <div className="company-tabs"><button className={tab==="companies"?"selected":""} onClick={()=>setTab("companies")}><Building2 size={15}/> Companies <span>{companies.length}</span></button><button className={tab==="branches"?"selected":""} onClick={()=>setTab("branches")}><GitBranch size={15}/> Branches <span>{branches.length}</span></button></div>
  {tab==="companies"?<><div className="company-section-head"><div><h3>Company register</h3><p>Legal and display information for each company.</p></div><button className="button button-primary" onClick={()=>openCompany()}><Plus size={15}/> Add company</button></div>{loading?<div className="workspace-loading"><LoaderCircle className="spin" size={20}/> Loading companies…</div>:companies.length===0?<div className="workspace-empty"><Building2 size={28}/><strong>No companies found</strong><span>Create a company to start organizing branches.</span></div>:<div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>COMPANY CODE</th><th>DISPLAY NAME</th><th>LEGAL NAME</th><th>GSTIN</th><th>CURRENCY</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{companies.map(c=><tr key={c.id}><td className="workspace-code">{c.company_code}</td><td><strong>{c.display_name}</strong></td><td>{c.legal_name}</td><td>{c.gstin||"—"}</td><td>{c.currency_code}</td><td><span className={"workspace-status "+c.status}>{c.status}</span></td><td><button className="company-edit" aria-label={"Edit "+c.display_name} onClick={()=>openCompany(c)}><Pencil size={15}/></button></td></tr>)}</tbody></table></div>}</>:<><div className="company-section-head"><div><h3>Branch register</h3><p>Branches and operating locations for the selected company.</p></div><button className="button button-primary" onClick={()=>openBranch()} disabled={!activeCompany}><Plus size={15}/> Add branch</button></div><div className="company-filter"><label>Company<select value={selectedCompany} onChange={e=>setSelectedCompany(e.target.value)}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.display_name} ({c.company_code})</option>)}</select></label></div>{loading?<div className="workspace-loading"><LoaderCircle className="spin" size={20}/> Loading branches…</div>:branches.length===0?<div className="workspace-empty"><GitBranch size={28}/><strong>No branches found</strong><span>Add the first branch for this company.</span></div>:<div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>BRANCH CODE</th><th>BRANCH NAME</th><th>LOCATION</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{branches.map(b=><tr key={b.id}><td className="workspace-code">{b.branch_code}</td><td><strong>{b.branch_name}</strong></td><td>{[text(b.address?.city),text(b.address?.state),text(b.address?.country)].filter(Boolean).join(", ")||"—"}</td><td><span className={"workspace-status "+b.status}>{b.status}</span></td><td><button className="company-edit" aria-label={"Edit "+b.branch_name} onClick={()=>openBranch(b)}><Pencil size={15}/></button></td></tr>)}</tbody></table></div>}</>}
  {showCompanyForm&&<div className="workspace-modal-backdrop"><form className="workspace-modal" onSubmit={saveCompany}><div className="workspace-modal-head"><div><span className="workspace-eyebrow">{companyEditing?"EDIT COMPANY":"NEW COMPANY"}</span><h3>{companyEditing?"Update company":"Create company"}</h3></div><button type="button" className="workspace-modal-close" onClick={()=>setShowCompanyForm(false)}>×</button></div><label>Legal name *<input required value={companyForm.legal_name} onChange={e=>setCompanyForm({...companyForm,legal_name:e.target.value})}/></label><label>Display name *<input required value={companyForm.display_name} onChange={e=>setCompanyForm({...companyForm,display_name:e.target.value})}/></label><div className="workspace-form-grid"><label>GSTIN<input maxLength={15} value={companyForm.gstin} onChange={e=>setCompanyForm({...companyForm,gstin:e.target.value.toUpperCase()})}/></label><label>PAN<input maxLength={10} value={companyForm.pan} onChange={e=>setCompanyForm({...companyForm,pan:e.target.value.toUpperCase()})}/></label></div><div className="workspace-form-grid"><label>Currency code<select value={companyForm.currency_code} onChange={e=>setCompanyForm({...companyForm,currency_code:e.target.value})}><option>INR</option><option>USD</option><option>EUR</option><option>GBP</option><option>AED</option></select></label><label>Status<select value={companyForm.status} onChange={e=>setCompanyForm({...companyForm,status:e.target.value})}><option value="active">Active</option><option value="inactive">Inactive</option><option value="archived">Archived</option></select></label></div>{companyEditing&&<p className="workspace-code-hint">Company code: {companyEditing.company_code}</p>}<div className="workspace-modal-actions"><button type="button" className="button button-light" onClick={()=>setShowCompanyForm(false)}>Cancel</button><button className="button button-primary" disabled={saving}>{saving?<LoaderCircle className="spin" size={16}/>:companyEditing?"Save changes":"Save company"}</button></div></form></div>}
  {showBranchForm&&<div className="workspace-modal-backdrop"><form className="workspace-modal" onSubmit={saveBranch}><div className="workspace-modal-head"><div><span className="workspace-eyebrow">{branchEditing?"EDIT BRANCH":"NEW BRANCH"}</span><h3>{branchEditing?"Update branch":"Create branch"}</h3></div><button type="button" className="workspace-modal-close" onClick={()=>setShowBranchForm(false)}>×</button></div><label>Branch name *<input required value={branchForm.branch_name} onChange={e=>setBranchForm({...branchForm,branch_name:e.target.value})}/></label><label>Address<input value={branchForm.address_line} onChange={e=>setBranchForm({...branchForm,address_line:e.target.value})}/></label><div className="workspace-form-grid"><label>City<input value={branchForm.city} onChange={e=>setBranchForm({...branchForm,city:e.target.value})}/></label><label>State<input value={branchForm.state} onChange={e=>setBranchForm({...branchForm,state:e.target.value})}/></label></div><div className="workspace-form-grid"><label>PIN code<input maxLength={10} value={branchForm.pincode} onChange={e=>setBranchForm({...branchForm,pincode:e.target.value})}/></label><label>Country<input value={branchForm.country} onChange={e=>setBranchForm({...branchForm,country:e.target.value})}/></label></div><label>Status<select value={branchForm.status} onChange={e=>setBranchForm({...branchForm,status:e.target.value})}><option value="active">Active</option><option value="inactive">Inactive</option><option value="archived">Archived</option></select></label>{branchEditing&&<p className="workspace-code-hint">Branch code: {branchEditing.branch_code}</p>}<div className="workspace-modal-actions"><button type="button" className="button button-light" onClick={()=>setShowBranchForm(false)}>Cancel</button><button className="button button-primary" disabled={saving}>{saving?<LoaderCircle className="spin" size={16}/>:branchEditing?"Save changes":"Save branch"}</button></div></form></div>}
 </section>;
}
