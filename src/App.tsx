import { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import {
  Activity, ArrowDownToLine, BarChart3, Bell, BriefcaseBusiness, Building2,
  ChevronDown, ChevronLeft, ChevronRight, CircleHelp, CloudUpload, Command,
  FileSpreadsheet, FileText, Filter, LayoutDashboard, Plus, Search, Settings2,
  ShieldCheck, SlidersHorizontal, Sparkles, Table2, X
} from "lucide-react";

type ScreenSchema = { module: string; screen: string; fields: string[]; commonFields: string[] };
type View = "register" | "add" | "fields";

const demoModules = [
  "Dashboard & Business Overview", "Company & Branch Management", "Master Management",
  "CRM & Lead Management", "Sales Management", "Purchase Management", "Inventory Management",
  "Warehouse Management", "Manufacturing & Production", "Accounting & Finance", "GST & Taxation",
  "HR & Payroll", "Logistics & Transportation", "Export & Import", "Project Management",
  "FMS & Automation", "Quality Management", "Asset Management", "Customer Support",
  "Document Management", "MIS & Analytics", "Communication", "POS & Retail", "E-Commerce",
  "Legal & Compliance", "Industry-Specific Modules", "AI Business Assistant", "Reports & Analytics",
  "Admin & Settings"
];

function splitFields(value: unknown): string[] {
  return String(value ?? "").split(",").map(x => x.trim()).filter(Boolean);
}

function parseWorkbook(file: File): Promise<ScreenSchema[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected workbook."));
    reader.onload = () => {
      try {
        const workbook = XLSX.read(reader.result, { type: "array" });
        const sheet = workbook.Sheets["All Module Fields"] ?? workbook.Sheets[workbook.SheetNames[0]];
        if (!sheet) throw new Error("Workbook does not contain a readable worksheet.");
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
        const first = rows[0] ?? {};
        const keys = Object.keys(first);
        const moduleKey = keys.find(k => /^(module)$/i.test(k.trim()));
        const screenKey = keys.find(k => /screen\s*\/\s*submodule/i.test(k));
        const fieldsKey = keys.find(k => /field names.*screen/i.test(k));
        const commonKey = keys.find(k => /common system fields/i.test(k));
        if (!moduleKey || !screenKey || !fieldsKey) {
          throw new Error("Expected columns: Module, Screen / Submodule, Field Names (screen-specific).");
        }
        const parsed = rows.map(row => ({
          module: String(row[moduleKey] ?? "").trim(),
          screen: String(row[screenKey] ?? "").trim(),
          fields: splitFields(row[fieldsKey]),
          commonFields: splitFields(commonKey ? row[commonKey] : "")
        })).filter(row => row.module && row.screen);
        if (!parsed.length) throw new Error("No module and submodule rows were found.");
        resolve(parsed);
      } catch (error) {
        reject(error instanceof Error ? error : new Error("Invalid workbook."));
      }
    };
    reader.readAsArrayBuffer(file);
  });
}

export default function App() {
  const [schemas, setSchemas] = useState<ScreenSchema[]>([]);
  const [activeModule, setActiveModule] = useState("");
  const [activeScreen, setActiveScreen] = useState("");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>("register");
  const [showCommon, setShowCommon] = useState(false);
  const [notice, setNotice] = useState("Connect the backend to enable live record operations.");
  const [error, setError] = useState("");
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [fileName, setFileName] = useState("");

  const moduleNames = useMemo(() => {
    const source = schemas.length ? schemas.map(s => s.module) : demoModules;
    return [...new Set(source)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [schemas]);

  const moduleScreens = useMemo(
    () => schemas.filter(s => s.module === activeModule),
    [schemas, activeModule]
  );
  const current = moduleScreens.find(s => s.screen === activeScreen) ?? moduleScreens[0];
  const visibleModules = moduleNames.filter(name => name.toLowerCase().includes(query.toLowerCase()));
  const totalFields = schemas.reduce((sum, item) => sum + item.fields.length + item.commonFields.length, 0);

  async function handleImport(file?: File) {
    if (!file) return;
    setError("");
    try {
      const parsed = await parseWorkbook(file);
      setSchemas(parsed);
      setFileName(file.name);
      const firstModule = [...new Set(parsed.map(x => x.module))].sort()[0];
      setActiveModule(firstModule);
      setActiveScreen(parsed.find(x => x.module === firstModule)?.screen ?? "");
      setView("register");
      setNotice(`Imported ${new Set(parsed.map(x => x.module)).size} modules and ${parsed.length} screens from Excel. Record storage is not connected yet.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Workbook import failed.");
    }
  }

  function selectModule(name: string) {
    setActiveModule(name);
    const first = schemas.find(s => s.module === name);
    setActiveScreen(first?.screen ?? "");
    setView("register");
  }

  const fields = current?.fields ?? [];
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><Command size={21} /></div>
          <div><strong>PARTH</strong><span>UNIVERSAL ERP</span></div>
          <button className="icon-button sidebar-collapse" aria-label="Collapse sidebar"><ChevronLeft size={17}/></button>
        </div>
        <div className="workspace"><div className="workspace-icon"><Building2 size={18}/></div><div><b>Workspace</b><small>Universal Business ERP</small></div><ChevronDown size={15}/></div>
        <div className="nav-label">WORKSPACE</div>
        <button className="nav-item active"><LayoutDashboard size={17}/> Overview</button>
        <button className="nav-item"><BarChart3 size={17}/> Analytics</button>
        <div className="nav-label module-label">MODULES <span>{moduleNames.length}</span></div>
        <div className="module-search"><Search size={15}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a module..." /></div>
        <nav className="module-nav">
          {visibleModules.map(name => <button key={name} className={activeModule === name ? "module-item selected" : "module-item"} onClick={() => selectModule(name)} title={name}><span className="module-dot"/><span>{name.replace(/^\d+\s*/, "")}</span><ChevronRight size={14}/></button>)}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item"><ShieldCheck size={17}/> Access & Security</button>
          <button className="nav-item"><Settings2 size={17}/> Settings</button>
          <div className="user-chip"><div className="avatar">BS</div><div><b>Workspace Admin</b><small>Administrator</small></div><ChevronDown size={15}/></div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="crumb"><span>Workspace</span><ChevronRight size={14}/><b>{activeModule || "Overview"}</b>{current && <><ChevronRight size={14}/><b>{current.screen}</b></>}</div>
          <div className="top-actions"><span className="connection"><i/> Schema workspace</span><button className="icon-button" aria-label="Notifications"><Bell size={18}/></button><div className="avatar small">BS</div></div>
        </header>

        <section className="page">
          <div className="page-heading">
            <div><div className="eyebrow"><Sparkles size={13}/> BUSINESS OPERATIONS</div><h1>{activeModule ? activeModule.replace(/^\d+\s*/, "") : "Business overview"}</h1><p>Manage module registers, submodules, and their Excel-defined field structures.</p></div>
            <div className="heading-actions">
              <label className="secondary-button upload-button"><CloudUpload size={16}/> Import Excel schema<input type="file" accept=".xlsx,.xls,.csv" onChange={e => handleImport(e.target.files?.[0])}/></label>
              <button className="primary-button" onClick={() => setView("add")} disabled={!current}><Plus size={16}/> Add record</button>
            </div>
          </div>

          <div className="status-banner"><div className="status-icon"><Activity size={17}/></div><div><b>{schemas.length ? "Excel schema loaded" : "Waiting for Excel schema"}</b><span>{fileName ? fileName : notice}</span></div><span className="status-pill">Schema only</span></div>
          {error && <div className="error-banner"><X size={16}/>{error}</div>}

          <div className="stats-grid">
            <div className="stat-card"><div className="stat-top"><span>Modules</span><Building2 size={17}/></div><strong>{schemas.length ? moduleNames.length : "—"}</strong><small>Excel-defined modules</small></div>
            <div className="stat-card"><div className="stat-top"><span>Submodules / screens</span><Table2 size={17}/></div><strong>{schemas.length || "—"}</strong><small>Separate register views</small></div>
            <div className="stat-card"><div className="stat-top"><span>Field definitions</span><FileText size={17}/></div><strong>{schemas.length ? totalFields.toLocaleString() : "—"}</strong><small>Specific + common fields</small></div>
            <div className="stat-card"><div className="stat-top"><span>Database</span><ShieldCheck size={17}/></div><strong className="not-ready">Not connected</strong><small>Live CRUD is not enabled</small></div>
          </div>

          <div className="content-card">
            <div className="content-header">
              <div><h2>{current?.screen ?? "Module register"}</h2><p>{current ? `${fields.length} screen-specific fields · ${current.commonFields.length} common system fields` : "Import the Excel workbook to load the complete module and submodule directory."}</p></div>
              <div className="tabs">
                <button className={view === "register" ? "tab active-tab" : "tab"} onClick={() => setView("register")}><Table2 size={15}/> Register</button>
                <button className={view === "add" ? "tab active-tab" : "tab"} onClick={() => setView("add")}><Plus size={15}/> Add form</button>
                <button className={view === "fields" ? "tab active-tab" : "tab"} onClick={() => setView("fields")}><SlidersHorizontal size={15}/> Field setup</button>
              </div>
            </div>

            <div className="submodule-row">
              <label>SUBMODULE / SCREEN</label>
              <select value={current?.screen ?? ""} onChange={e => setActiveScreen(e.target.value)} disabled={!moduleScreens.length}>
                {moduleScreens.map(s => <option key={s.screen} value={s.screen}>{s.screen}</option>)}
              </select>
              <div className="submodule-count">{moduleScreens.length || 0} screens in module</div>
            </div>

            {!schemas.length ? <div className="empty-state"><div className="empty-icon"><FileSpreadsheet size={25}/></div><h3>Import the approved Excel field directory</h3><p>Choose the workbook containing the “All Module Fields” sheet. The app will build the module navigation, each submodule register, and its field list from the workbook headers.</p><label className="primary-button"><CloudUpload size={16}/> Select Excel workbook<input type="file" accept=".xlsx,.xls,.csv" onChange={e => handleImport(e.target.files?.[0])}/></label></div> :
              view === "fields" ? <div className="fields-view"><div className="fields-heading"><div><h3>Screen-specific fields</h3><p>Field names are imported exactly as provided in the workbook.</p></div><span>{fields.length} fields</span></div><div className="field-grid">{fields.map((field, i) => <div className="field-chip" key={field + i}><span>{String(i + 1).padStart(2,"0")}</span>{field}</div>)}</div><button className="common-toggle" onClick={() => setShowCommon(v => !v)}><ChevronDown size={16}/> Common system fields ({current?.commonFields.length ?? 0})</button>{showCommon && <div className="field-grid common-grid">{current?.commonFields.map((field,i)=><div className="field-chip" key={field+i}><span>SYS</span>{field}</div>)}</div>}</div> :
              view === "add" ? <div className="form-view"><div className="form-note"><CircleHelp size={16}/> Form layout is generated from the Excel field list. Field types, mandatory rules, dropdown options and validation rules must be configured before production use.</div><div className="dynamic-form">{fields.map(field => <label className="form-field" key={field}><span>{field}</span><input value={formValues[field] ?? ""} onChange={e => setFormValues(v => ({...v,[field]:e.target.value}))} placeholder={`Enter ${field.toLowerCase()}`}/></label>)}</div><div className="form-footer"><span>Draft form only — no record will be written.</span><button className="primary-button" disabled title="Connect and secure the backend before enabling save"><Plus size={16}/> Save record</button></div></div> :
              <div className="register-view"><div className="register-toolbar"><div className="register-search"><Search size={15}/><input placeholder="Search records (backend required)" disabled/></div><button className="secondary-button" disabled><Filter size={15}/> Filters</button><button className="secondary-button" disabled><ArrowDownToLine size={15}/> Export</button></div><div className="register-empty"><Table2 size={24}/><b>Register is ready for this submodule</b><span>Connect the authenticated database API to load, create, edit, approve and archive records.</span></div><div className="register-foot"><span>0 records loaded</span><span>Pagination becomes available after database connection</span></div></div>
            }
          </div>
          <footer>Universal Business ERP <span>•</span> Schema-first workspace <span>•</span> Production data is not simulated</footer>
        </section>
      </main>
    </div>
  );
}