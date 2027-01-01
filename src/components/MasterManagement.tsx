import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, ClipboardList, LoaderCircle, Plus, RefreshCw, Search, Pencil, X } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { supabase } from "../lib/supabase";

const MASTER_TYPES = [
  "Unit of Measure", "Item Category", "Brand", "HSN / SAC", "Tax Rate",
  "Payment Terms", "Currency", "Country", "State", "City",
  "Department", "Designation", "Cost Center", "Warehouse Type",
  "Transport Mode", "Document Type", "Industry",
] as const;

type MasterType = typeof MASTER_TYPES[number];
type Workspace = { tenant_id: string; company_id: string; branch_id: string | null; company_name: string };
type MasterRow = {
  id: string; record_code: string; status: string; created_at: string; updated_at: string;
  payload: { master_type?: string; name?: string; short_code?: string; parent_name?: string; description?: string; rate?: number | string | null; is_default?: boolean };
};
type MasterForm = { master_type: MasterType; name: string; short_code: string; parent_name: string; description: string; rate: string; is_default: boolean; status: string };

const initialForm = (): MasterForm => ({ master_type: "Unit of Measure", name: "", short_code: "", parent_name: "", description: "", rate: "", is_default: false, status: "active" });
const text = (value: unknown) => value == null ? "" : String(value);

export function MasterManagement() {
  const { user } = useAuth();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [rows, setRows] = useState<MasterRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("All");
  const [editing, setEditing] = useState<MasterRow | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<MasterForm>(initialForm);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!supabase || !user) { setLoading(false); return; }
    setLoading(true); setError("");
    try {
      const { data: membership, error: membershipError } = await supabase.from("tenant_memberships")
        .select("tenant_id").eq("user_id", user.id).eq("status", "active").limit(1).maybeSingle();
      if (membershipError) throw membershipError;
      if (!membership) { setWorkspace(null); setRows([]); return; }
      const { data: company, error: companyError } = await supabase.from("companies")
        .select("id,display_name").eq("tenant_id", membership.tenant_id).eq("status", "active").limit(1).maybeSingle();
      if (companyError) throw companyError;
      if (!company) { setWorkspace(null); setRows([]); return; }
      const { data: branch, error: branchError } = await supabase.from("branches")
        .select("id").eq("company_id", company.id).eq("status", "active").limit(1).maybeSingle();
      if (branchError) throw branchError;
      setWorkspace({ tenant_id: membership.tenant_id, company_id: company.id, branch_id: branch?.id ?? null, company_name: company.display_name });
      const { data, error: recordsError } = await supabase.from("business_records")
        .select("id,record_code,payload,status,created_at,updated_at")
        .eq("tenant_id", membership.tenant_id).eq("company_id", company.id)
        .eq("module_key", "masters").eq("entity_type", "master")
        .order("updated_at", { ascending: false }).limit(1000);
      if (recordsError) throw recordsError;
      setRows((data ?? []) as MasterRow[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load master records.");
    } finally { setLoading(false); }
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => rows.filter(row => {
    const matchesType = typeFilter === "All" || row.payload.master_type === typeFilter;
    const haystack = [row.record_code, row.payload.master_type, row.payload.name, row.payload.short_code, row.payload.parent_name].join(" ").toLowerCase();
    return matchesType && haystack.includes(search.toLowerCase());
  }), [rows, search, typeFilter]);

  const startNew = () => { setEditing(null); setForm(initialForm()); setShowForm(true); setError(""); setNotice(""); };
  const startEdit = (row: MasterRow) => {
    setEditing(row);
    setForm({
      master_type: (MASTER_TYPES.includes(row.payload.master_type as MasterType) ? row.payload.master_type : "Unit of Measure") as MasterType,
      name: text(row.payload.name), short_code: text(row.payload.short_code), parent_name: text(row.payload.parent_name),
      description: text(row.payload.description), rate: text(row.payload.rate), is_default: Boolean(row.payload.is_default), status: row.status,
    });
    setShowForm(true); setError(""); setNotice("");
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !user || !workspace) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const name = form.name.trim();
      if (!name) throw new Error("Master name is required.");
      const duplicate = rows.find(row => row.id !== editing?.id && row.status !== "archived"
        && row.payload.master_type === form.master_type
        && text(row.payload.name).trim().toLowerCase() === name.toLowerCase());
      if (duplicate) throw new Error("This master name already exists in the selected category.");
      const payload = {
        master_type: form.master_type, name, short_code: form.short_code.trim().toUpperCase() || null,
        parent_name: form.parent_name.trim() || null, description: form.description.trim() || null,
        rate: form.rate.trim() ? Number(form.rate) : null, is_default: form.is_default,
      };
      if (payload.rate !== null && (!Number.isFinite(payload.rate) || payload.rate < 0 || payload.rate > 100)) {
        throw new Error("Rate must be between 0 and 100.");
      }
      if (payload.is_default) {
        const previousDefaults = rows.filter(row => row.id !== editing?.id
          && row.payload.master_type === form.master_type && row.payload.is_default);
        for (const previous of previousDefaults) {
          const { error: clearError } = await supabase.from("business_records")
            .update({ payload: { ...previous.payload, is_default: false }, updated_by: user.id })
            .eq("id", previous.id);
          if (clearError) throw clearError;
        }
      }
      if (editing) {
        const { error: updateError } = await supabase.from("business_records")
          .update({ payload, status: form.status, updated_by: user.id }).eq("id", editing.id);
        if (updateError) throw updateError;
        setNotice("Master record updated.");
      } else {
        const { data: code, error: numberError } = await supabase.rpc("next_document_number", {
          p_tenant_id: workspace.tenant_id, p_company_id: workspace.company_id, p_branch_id: workspace.branch_id,
          p_document_type: "MASTER", p_prefix: "MST-", p_padding: 5,
        });
        if (numberError) throw numberError;
        const { error: insertError } = await supabase.from("business_records").insert({
          tenant_id: workspace.tenant_id, company_id: workspace.company_id, branch_id: workspace.branch_id,
          module_key: "masters", entity_type: "master", record_code: code, payload,
          status: form.status, created_by: user.id, updated_by: user.id,
        });
        if (insertError) throw insertError;
        setNotice("Master record saved with an automatically generated code.");
      }
      setShowForm(false); await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save master record.");
    } finally { setSaving(false); }
  };

  return <section className="workspace-card">
    <div className="workspace-toolbar">
      <div><span className="workspace-eyebrow">CENTRAL MASTER CATALOGUE</span><h2>Master Management</h2>
        <p>{workspace ? workspace.company_name : "Company workspace"} · {rows.length} master records · {MASTER_TYPES.length} master categories</p></div>
      <button className="button button-primary" onClick={startNew}><Plus size={16} /> Add Master</button>
    </div>
    {notice && <div className="workspace-success"><CheckCircle2 size={16} />{notice}</div>}
    {error && <div className="workspace-error"><AlertCircle size={16} />{error}</div>}
    <div className="workspace-register-tools">
      <div className="workspace-search"><Search size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search code, master name or category" /></div>
      <select aria-label="Filter master category" value={typeFilter} onChange={event => setTypeFilter(event.target.value)}>
        <option>All</option>{MASTER_TYPES.map(type => <option key={type}>{type}</option>)}
      </select>
      <button className="button button-light" onClick={() => void load()} disabled={loading}><RefreshCw size={15} /> Refresh</button>
    </div>
    {loading ? <div className="workspace-loading"><LoaderCircle className="spin" size={20} /> Loading master catalogue…</div>
      : filtered.length === 0 ? <div className="workspace-empty"><ClipboardList size={30} /><strong>No master records found</strong>
        <span>Create shared masters here; each record receives a unique system code.</span>
        <button className="button button-primary" onClick={startNew}><Plus size={15} /> Add first master</button></div>
      : <div className="workspace-table-wrap"><table className="workspace-table"><thead><tr>
        <th>MASTER CODE</th><th>CATEGORY</th><th>MASTER NAME</th><th>SHORT CODE</th><th>PARENT</th><th>RATE</th><th>STATUS</th><th>ACTION</th>
      </tr></thead><tbody>{filtered.map(row => <tr key={row.id}>
        <td className="workspace-code">{row.record_code}</td><td>{text(row.payload.master_type)}</td>
        <td><strong>{text(row.payload.name)}</strong><small>{text(row.payload.description)}</small></td>
        <td>{text(row.payload.short_code) || "—"}</td><td>{text(row.payload.parent_name) || "—"}</td>
        <td>{row.payload.rate == null ? "—" : text(row.payload.rate) + "%"}</td>
        <td><span className={"status status-" + row.status}>{row.status}</span>{row.payload.is_default && <small>Default</small>}</td>
        <td><button className="icon-button" aria-label={"Edit " + text(row.payload.name)} onClick={() => startEdit(row)}><Pencil size={15} /></button></td>
      </tr>)}</tbody></table></div>}
    {showForm && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setShowForm(false); }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="master-form-title">
        <div className="modal-header"><div><span className="workspace-eyebrow">{editing ? "UPDATE MASTER" : "NEW MASTER"}</span><h2 id="master-form-title">{editing ? "Edit Master" : "Create Master"}</h2></div>
          <button className="icon-button" aria-label="Close form" onClick={() => setShowForm(false)}><X size={18} /></button></div>
        <form className="workspace-form" onSubmit={save}>
          <label>Master Category<select required value={form.master_type} onChange={event => setForm({ ...form, master_type: event.target.value as MasterType })}>
            {MASTER_TYPES.map(type => <option key={type}>{type}</option>)}</select></label>
          <label>Master Name<input required maxLength={120} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
          <div className="workspace-form-grid">
            <label>Short Code<input maxLength={30} value={form.short_code} onChange={event => setForm({ ...form, short_code: event.target.value })} placeholder="Auto-generated record code is separate" /></label>
            <label>Parent / Group<input maxLength={120} value={form.parent_name} onChange={event => setForm({ ...form, parent_name: event.target.value })} /></label>
          </div>
          <div className="workspace-form-grid">
            <label>Rate (%)<input type="number" min="0" max="100" step="0.01" value={form.rate} onChange={event => setForm({ ...form, rate: event.target.value })} placeholder="For tax / discount masters" /></label>
            <label>Status<select value={form.status} onChange={event => setForm({ ...form, status: event.target.value })}><option value="active">Active</option><option value="inactive">Inactive</option><option value="archived">Archived</option></select></label>
          </div>
          <label>Description<textarea rows={3} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} /></label>
          <label className="workspace-checkbox"><input type="checkbox" checked={form.is_default} onChange={event => setForm({ ...form, is_default: event.target.checked })} /> Set as default for this category</label>
          {error && <div className="workspace-error"><AlertCircle size={16} />{error}</div>}
          <div className="modal-actions"><button type="button" className="button button-light" onClick={() => setShowForm(false)}>Cancel</button>
            <button className="button button-primary" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : null}{editing ? "Save changes" : "Save master"}</button></div>
        </form>
      </section>
    </div>}
  </section>;
}
