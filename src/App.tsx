import { useMemo, useState, type ComponentType } from "react";
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, Boxes, BriefcaseBusiness, Building2,
  ChevronDown, ChevronRight, CircleHelp, Command, Download, Factory,
  FileText, Filter, LayoutDashboard, Menu, MoreHorizontal, Plus, Search, Settings,
  Sparkles, TrendingUp, Users, Wallet, X,
} from "lucide-react";
import { modules, industries } from "./data/modules";
import { useAuth } from "./auth/AuthProvider";

const iconMap: Record<string, ComponentType<{ size?: number }>> = {
  LayoutDashboard, Building2, Boxes, BriefcaseBusiness, Factory, Users, Wallet,
};

const metrics = [
  { label: "Total Revenue", value: "₹ 24,86,500", change: "+12.8%", trend: "up", note: "vs last month", icon: Wallet, tint: "violet" },
  { label: "Total Orders", value: "1,284", change: "+8.2%", trend: "up", note: "vs last month", icon: FileText, tint: "blue" },
  { label: "Active Customers", value: "846", change: "+5.4%", trend: "up", note: "vs last month", icon: Users, tint: "green" },
  { label: "Pending Tasks", value: "28", change: "-3.1%", trend: "down", note: "vs last month", icon: Activity, tint: "orange" },
];

const transactions = [
  { id: "INV-2026-0148", customer: "Aarav Enterprises", date: "31 Dec 2026", amount: "₹ 84,500", status: "Paid", initials: "AE", color: "lavender" },
  { id: "INV-2026-0147", customer: "Shree Balaji Traders", date: "30 Dec 2026", amount: "₹ 62,000", status: "Pending", initials: "SB", color: "peach" },
  { id: "INV-2026-0146", customer: "Krypton Industries", date: "30 Dec 2026", amount: "₹ 1,24,800", status: "Overdue", initials: "KI", color: "mint" },
  { id: "INV-2026-0145", customer: "Mehta & Sons", date: "29 Dec 2026", amount: "₹ 38,250", status: "Paid", initials: "MS", color: "sky" },
];

export default function App() {\n  const { user, logOut } = useAuth();
  const [active, setActive] = useState("dashboard");
  const [query, setQuery] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [companyOpen, setCompanyOpen] = useState(false);
  const [period, setPeriod] = useState("Last 30 days");
  const selected = modules.find((m) => m.id === active) ?? modules[0];
  const filtered = useMemo(() => modules.filter((m) => m.name.toLowerCase().includes(query.toLowerCase())), [query]);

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
          <div className="company-avatar">UB</div><div className="company-meta"><strong>Universal Business</strong><small>Jaipur · Main Branch</small></div><ChevronDown size={16}/>
        </button>
        {companyOpen && <div className="company-menu"><button onClick={() => setCompanyOpen(false)}>Universal Business · Main</button><button onClick={() => setCompanyOpen(false)}>+ Add company (setup required)</button></div>}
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
          <button className="nav-item"><Settings size={17}/><span>Preferences</span></button>
          <div className="profile-row"><div className="profile-avatar">{(user?.displayName || user?.email || "U").slice(0,2).toUpperCase()}</div><div className="profile-meta"><strong>{user?.displayName || user?.email || "Signed in user"}</strong><small>Authenticated account</small></div><button className="profile-logout" onClick={() => void logOut()} title="Sign out">Sign out</button></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left"><button className="icon-button mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={20}/></button><div className="breadcrumb">Workspace <ChevronRight size={14}/><strong>{selected.name}</strong></div></div>
          <div className="topbar-actions"><div className="search-global"><Search size={16}/><input placeholder="Search anything..." aria-label="Search anything"/><kbd>⌘ K</kbd></div><button className="icon-button notification-button" aria-label="Notifications"><Bell size={18}/><i/></button><div className="top-avatar">{(user?.displayName || user?.email || "U").slice(0,2).toUpperCase()}</div></div>
        </header>

        <div className="page-content">
          <div className="welcome-row"><div><div className="eyebrow"><span className="live-dot"/> BUSINESS OVERVIEW</div><h1>{active === "dashboard" ? "Good afternoon, Admin" : selected.name}</h1><p>{active === "dashboard" ? "Here's what's happening with your business today." : selected.description + ". This module will be enabled as its implementation phase is delivered."}</p></div>
            <div className="welcome-actions"><button className="button button-light"><Download size={16}/> Export</button><button className="button button-primary" onClick={() => setActive("masters")}><Plus size={17}/> Quick create</button></div>
          </div>

          {active !== "dashboard" && <div className="module-notice"><Sparkles size={18}/><div><strong>Module workspace foundation</strong><p>Navigation and module directory are ready. Transaction registers, validated forms, permissions and live database connections will be delivered in their respective phases. No sample transaction below is stored in a live database.</p></div></div>}

          <div className="toolbar-row"><div className="section-title">Performance overview <span className="soft-tag">SAMPLE UI DATA</span></div><button className="button button-light period-button"><Filter size={15}/><select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Reporting period"><option>Last 30 days</option><option>This month</option><option>This quarter</option></select><ChevronDown size={14}/></button></div>
          <section className="metric-grid">
            {metrics.map((metric) => {const Icon = metric.icon;return <article className="metric-card" key={metric.label}><div className="metric-top"><span>{metric.label}</span><div className={`metric-icon ${metric.tint}`}><Icon size={18}/></div></div><div className="metric-value">{metric.value}</div><div className="metric-foot"><span className={metric.trend === "up" ? "positive" : "negative"}>{metric.trend === "up" ? <ArrowUpRight size={14}/> : <ArrowDownRight size={14}/>} {metric.change}</span><span>{metric.note}</span></div></article>})}
          </section>

          <section className="content-grid">
            <article className="panel revenue-panel"><div className="panel-heading"><div><h2>Revenue analytics</h2><p>Revenue performance across the year</p></div><button className="icon-button"><MoreHorizontal size={19}/></button></div><div className="revenue-summary"><strong>₹ 24.86L</strong><span className="positive"><TrendingUp size={15}/> 12.8%</span></div><div className="chart"><div className="chart-y"><span>₹ 30L</span><span>₹ 20L</span><span>₹ 10L</span><span>₹ 0</span></div><div className="chart-main"><div className="chart-gridlines"><i/><i/><i/><i/></div><svg viewBox="0 0 700 210" preserveAspectRatio="none" role="img" aria-label="Illustrative revenue trend chart"><defs><linearGradient id="area" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#7467ed" stopOpacity=".22"/><stop offset="100%" stopColor="#7467ed" stopOpacity="0"/></linearGradient></defs><path d="M0 166 C35 150 40 157 70 142 S120 155 150 123 S200 130 230 113 S270 132 300 96 S350 110 380 88 S420 105 455 69 S500 85 530 57 S575 72 605 38 S660 47 700 16 L700 210 L0 210Z" fill="url(#area)"/><path d="M0 166 C35 150 40 157 70 142 S120 155 150 123 S200 130 230 113 S270 132 300 96 S350 110 380 88 S420 105 455 69 S500 85 530 57 S575 72 605 38 S660 47 700 16" fill="none" stroke="#7669ee" strokeWidth="3" vectorEffect="non-scaling-stroke" strokeLinecap="round"/></svg><div className="chart-x"><span>Jan</span><span>Feb</span><span>Mar</span><span>Apr</span><span>May</span><span>Jun</span><span>Jul</span><span>Aug</span><span>Sep</span><span>Oct</span><span>Nov</span><span>Dec</span></div></div></div><div className="chart-footnote">Illustrative chart only · Connect the ERP database to show actual figures</div></article>

            <article className="panel activity-panel"><div className="panel-heading"><div><h2>Business snapshot</h2><p>Quick operational summary</p></div><button className="icon-button"><MoreHorizontal size={19}/></button></div><div className="snapshot-list"><div className="snapshot-item"><div className="snapshot-icon purple"><Users size={17}/></div><div><strong>Customer pipeline</strong><small>CRM & Leads</small></div><b>--</b></div><div className="snapshot-item"><div className="snapshot-icon blue"><FileText size={17}/></div><div><strong>Open sales orders</strong><small>Sales Management</small></div><b>--</b></div><div className="snapshot-item"><div className="snapshot-icon green"><Boxes size={17}/></div><div><strong>Low stock items</strong><small>Inventory Management</small></div><b>--</b></div><div className="snapshot-item"><div className="snapshot-icon orange"><BriefcaseBusiness size={17}/></div><div><strong>Pending approvals</strong><small>FMS & Workflow</small></div><b>--</b></div></div><div className="snapshot-footer">Live metrics appear after secure data integration.</div></article>
          </section>

          <section className="panel transactions-panel"><div className="panel-heading"><div><h2>Recent transactions</h2><p>Latest invoice activity across your business</p></div><button className="text-button" onClick={() => setActive("sales")}>View sales module <ChevronRight size={15}/></button></div><div className="table-wrap"><table><thead><tr><th>INVOICE</th><th>CUSTOMER</th><th>DATE</th><th>AMOUNT</th><th>STATUS</th><th/></tr></thead><tbody>{transactions.map((row) => <tr key={row.id}><td className="invoice-id">{row.id}</td><td><div className="customer-cell"><span className={`customer-avatar ${row.color}`}>{row.initials}</span>{row.customer}</div></td><td>{row.date}</td><td className="amount-cell">{row.amount}</td><td><span className={`status status-${row.status.toLowerCase()}`}>{row.status}</span></td><td><button className="icon-button row-more" aria-label={`More actions for ${row.id}`}><MoreHorizontal size={17}/></button></td></tr>)}</tbody></table></div><div className="table-disclaimer">Sample preview records only — not connected to a live company ledger.</div></section>

          <section className="industry-strip"><div><div className="eyebrow">BUILT FOR YOUR BUSINESS</div><h2>One platform. 15 industry solutions.</h2><p>Activate the workflows that match your business model.</p></div><div className="industry-tags">{industries.slice(0, 8).map((name) => <span key={name}>{name}</span>)}<span className="more-industries">+7 more</span></div></section>
          <footer className="footer"><span>© 2026 Universal Business ERP</span><span>Secure workspace foundation <span className="footer-dot">•</span> v0.1.0</span></footer>
        </div>
      </main>
    </div>
  );
}