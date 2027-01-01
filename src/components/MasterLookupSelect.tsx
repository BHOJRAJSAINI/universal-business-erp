import { useEffect, useState } from "react";
import { AlertCircle, LoaderCircle } from "lucide-react";
import { supabase } from "../lib/supabase";

type LookupRow = { id: string; master_code: string; master_name: string; display_name: string | null };
type Props = {
  definitionKey: string;
  tenantId: string;
  companyId: string;
  label: string;
  value: string;
  required?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
};

/** Tenant/company-scoped selector backed by active Master Management records. */
export function MasterLookupSelect({ definitionKey, tenantId, companyId, label, value, required, disabled, onChange }: Props) {
  const [rows, setRows] = useState<LookupRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    const load = async () => {
      if (!supabase || !tenantId || !companyId) { setLoading(false); return; }
      setLoading(true); setError("");
      try {
        const { data: definition, error: definitionError } = await supabase
          .from("master_definition_registry")
          .select("id")
          .eq("definition_key", definitionKey)
          .eq("is_active", true)
          .maybeSingle();
        if (definitionError) throw definitionError;
        if (!definition) {
          if (alive) setRows([]);
          return;
        }
        const { data, error: recordsError } = await supabase
          .from("master_records")
          .select("id,master_code,master_name,display_name")
          .eq("tenant_id", tenantId)
          .eq("company_id", companyId)
          .eq("definition_id", definition.id)
          .eq("status", "active")
          .order("master_name", { ascending: true })
          .limit(500);
        if (recordsError) throw recordsError;
        if (alive) setRows((data ?? []) as LookupRow[]);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Unable to load master options.");
      } finally {
        if (alive) setLoading(false);
      }
    };
    void load();
    return () => { alive = false; };
  }, [definitionKey, tenantId, companyId]);

  return (
    <label>
      {label}{required ? " *" : ""}
      <select required={required} disabled={disabled || loading || !!error} value={value} onChange={e => onChange(e.target.value)}>
        <option value="">{loading ? "Loading " + label.toLowerCase() + "…" : "Select " + label}</option>
        {rows.map(row => <option key={row.id} value={row.id}>{row.display_name || row.master_name} · {row.master_code}</option>)}
      </select>
      {loading && <small className="field-help"><LoaderCircle size={12} /> Loading active master records</small>}
      {error && <small className="field-error"><AlertCircle size={12} /> {error}</small>}
      {!loading && !error && rows.length === 0 && <small className="field-help">No active records in this master. Add one in Master Management.</small>}
    </label>
  );
}
