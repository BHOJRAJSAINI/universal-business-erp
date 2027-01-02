import { useEffect, useMemo, useState } from "react";
import {
  Bell, Boxes, Building2, ChevronDown, ChevronRight, CircleHelp, Command,
  LayoutDashboard, Menu, Plus, Search, Settings, X, type LucideIcon,
} from "lucide-react";
import { modules } from "./data/modules";
import { CompanyManagement } from "./components/CompanyManagement";
import { MasterManagement } from "./components/MasterManagement";
import { CrmWorkspace } from "./components/CrmWorkspace";
import { ModuleCatalogWorkspace } from "./components/ModuleCatalogWorkspace";
import { SalesTransactionWorkspace } from "./components/SalesTransactionWorkspace";
import { PurchaseProcurementWorkspace } from "./components/PurchaseProcurementWorkspace";
import { DashboardOverview } from "./components/DashboardOverview";
import { useAuth } from "./auth/AuthProvider";
import { supabase } from "./lib/supabase";
import { WhatsAppIntegrationSettings } from "./components/WhatsAppIntegrationSettings";
import { GmailIntegrationSettings } from "./components/GmailIntegrationSettings";

const iconMap: Record<string, LucideIcon> = { LayoutDashboard, Building2, Boxes };
type WorkspaceLabel={company:string;branch:string};
export default function App() {
  const { user, logOut } = useAuth();
  const [active, setActive] = useState("dashboard");
  const [query, setQuery] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [companyOpen, setCompanyOpen] = useState(false);
  const [workspaceLabel,setWorkspaceLabel]=useState<WorkspaceLabel>({company:"No company configured",branch:"Complete first-time setup"});
  const selected = modules.find((m) => m.id === active) ?? modules[0];
  const filtered = useMemo(() => modules.filter((m) => m.name.toLowerCase().includes(query.toLowerCase())), [query]);
  useEffect(()=>{
    let cancelled=false;
    const load=async()=>{
      const client=supabase;if(!client||!user)return;
      const {data:membership}=await client.from("tenant_memberships").select("tenant_id").eq("user_id",user.id).eq("status","active").limit(1).maybeSingle();
      if(!membership||cancelled)return;
      const {data:company}=await client.from("companies").select("id,display_name").eq("tenant_id",membership.tenant_id).eq("status","active").order("created_at").limit(1).maybeSingle();
      if(!company||cancelled)return;
      const {data:branch}=await client.from("branches").select("branch_name").eq("tenant_id",membership.tenant_id).eq("company_id",company.id).eq("status","active").order("created_at").limit(1).maybeSingle();
      if(!cancelled)setWorkspaceLabel({company:company.display_name,branch:branch?.branch_name??"All branches"});
    };
    void load();return()=>{cancelled=true;};
  },[user]);
  const displayName=user?.displayName||user?.email||"Admin";
  return (
    <div className="app-shell">
      {sidebarOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand-row">
          <div className="brand-mark"><Command size={21} strokeWidth={2.5} /></div>
          <div><div className="brand-name">universal<span>.</span></div><div className="brand-caption">BUSINESS ERP</div></div>
          <button className="icon-button sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu"><X size={18}/></button>
        </div>
        <button className="company-switch" onClick={() => setCompanyOpen(!companyOpen)}>
          <div className="company-avatar">UB</div><div className="company-meta"><strong>{workspaceLabel.company}</strong><small>{workspaceLabel.branch}</small></div><ChevronDown size={16}/>
        </button>
        {companyOpen && <div className="company-menu"><button onClick={() => {setActive("company");setCompanyOpen(false);}}>Manage companies & branches</button><button onClick={() => {setActive("company");setCompanyOpen(false);}}>+ Add company / branch</button></div>}
        <div className="nav-label">WORKSPACE</div>
        <button className={`nav-item ${active === "dashboard" ? "active" : ""}`} onClick={() => {setActive("dashboard");setSidebarOpen(false)}}><LayoutDashboard size={18}/><span>Dashboard</span><span className="nav-shortcut">⌘ 1</span></button>
        <div className="nav-heading"><span>BUSINESS MODULES</span><span className="module-count">{modules.length - 1}</span></div>
        <div className="module-search"><Search size={15}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a module..." aria-label="Find a module"/><kbd>/</kbd></div>
        <nav className="module-nav">
          {filtered.filter((m) => m.id !== "dashboard").map((item) => {
            const Icon = iconMap[item.icon] ?? Boxes;
            return <button key={item.id} className={`nav-item ${active === item.id ? "active" : ""}`} onClick={() => {setActive(item.id);setSidebarOpen(false)}}>
              <Icon size={17}/><span>{item.name}</span>{item.id === "ai" && <span className="new-pill">AI</span>}
            </button>;
          })}
          {filtered.length === 0 && <div className="empty-search">No modules found</div>}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item"><CircleHelp size={17}/><span>Help & Support</span></button>
          <button className={`nav-item ${active === "admin" ? "active" : ""}`} onClick={() => {setActive("admin");setSidebarOpen(false)}}><Settings size={17}/><span>Settings</span></button>
          <div className="profile-row"><div className="profile-avatar">{displayName.slice(0,2).toUpperCase()}</div><div className="profile-meta"><strong>{displayName}</strong><small>Authenticated account</small></div><button className="profile-logout" onClick={() => void logOut()} title="Sign out">Sign out</button></div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left"><button className="icon-button mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={20}/></button><div className="breadcrumb">Workspace <ChevronRight size={14}/><strong>{selected.name}</strong></div></div>
          <div className="topbar-actions"><div className="search-global"><Search size={16}/><input placeholder="Search anything..." aria-label="Search anything"/><kbd>⌘ K</kbd></div><button className="icon-button notification-button" aria-label="Notifications"><Bell size={18}/></button><div className="top-avatar">{displayName.slice(0,2).toUpperCase()}</div></div>
        </header>
        <div className="page-content">
          <div className="welcome-row"><div><div className="eyebrow"><span className="live-dot"/> BUSINESS OVERVIEW</div><h1>{active === "dashboard" ? `Welcome, ${displayName.split("@")[0]}` : selected.name}</h1><p>{active === "dashboard" ? "Live operational data from your selected business workspace." : selected.description}</p></div>
            <div className="welcome-actions"><button className="button button-primary" onClick={() => setActive("masters")}><Plus size={17}/> Quick create</button></div>
          </div>
          {active==="dashboard"?<DashboardOverview onNavigate={setActive}/>:active==="company"?<CompanyManagement/>:active==="masters"?<MasterManagement/>:active==="crm"?<CrmWorkspace/>:active==="sales"?<SalesTransactionWorkspace module={selected}/>:active==="purchase"?<PurchaseProcurementWorkspace module={selected}/>:active==="admin"?<><GmailIntegrationSettings/><WhatsAppIntegrationSettings/></>:<ModuleCatalogWorkspace module={selected}/>}
          <footer className="footer"><span>© 2027 Universal Business ERP</span><span>Supabase-connected workspace <span className="footer-dot">•</span> v0.2.0</span></footer>
        </div>
      </main>
    </div>
  );
}
