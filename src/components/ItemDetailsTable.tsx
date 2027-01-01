import { useEffect, useState } from "react";
import { Plus, Trash2, Package2, Calculator } from "lucide-react";
import { supabase } from "../lib/supabase";
import "./ItemDetailsTable.css";

export type OrderItemLine = {
  item_name: string;
  item_record_id?: string;
  item_code: string;
  description: string;
  quantity: string;
  unit: string;
  rate: string;
  discount_percent: string;
  tax_percent: string;
};

const emptyLine = (): OrderItemLine => ({
  item_name: "", item_code: "", description: "", quantity: "1", unit: "Nos",
  rate: "0", discount_percent: "0", tax_percent: "0",
});
const num = (value: string) => Number(value) || 0;
const money = (value: number) => value.toLocaleString("en-IN", {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});

type ItemMasterOption = { id:string; name:string; code:string; unit:string; salesRate:string; purchaseRate:string; taxRate:string };

export function ItemDetailsTable({
  value, onChange, purchase, tenantId, companyId,
}: {
  value: OrderItemLine[];
  onChange: (next: OrderItemLine[]) => void;
  purchase: boolean;
  tenantId: string;
  companyId: string;
}) {
  const [catalog,setCatalog] = useState<ItemMasterOption[]>([]);
  const [catalogLoading,setCatalogLoading] = useState(false);
  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!supabase || !tenantId || !companyId) { setCatalog([]); return; }
      setCatalogLoading(true);
      try {
        const { data, error } = await supabase.from("business_records").select("id,record_code,payload").eq("tenant_id",tenantId).eq("company_id",companyId).eq("module_key","inventory").eq("entity_type","item").eq("status","active").order("updated_at",{ascending:false}).limit(500);
        if (error) throw error;
        const options = (data ?? []).map((row:any) => {
          const p = (row.payload ?? {}) as Record<string,unknown>;
          return { id:String(row.id), name:String(p.name || p.item_name || p.product_name || p.sku || row.record_code), code:String(p.sku || row.record_code), unit:String(p.unit || p.sales_unit || p.purchase_unit || "Nos"), salesRate:String(p.sales_rate ?? p.mrp ?? "0"), purchaseRate:String(p.purchase_rate ?? "0"), taxRate:String(p.tax_rate ?? "0") };
        });
        if (active) setCatalog(options);
      } catch { if (active) setCatalog([]); }
      finally { if (active) setCatalogLoading(false); }
    };
    void load();
    return () => { active = false; };
  },[tenantId,companyId]);
  const chooseCatalogItem = (index:number, name:string) => {
    const match = catalog.find(item => item.name.toLowerCase() === name.trim().toLowerCase() || item.code.toLowerCase() === name.trim().toLowerCase());
    onChange(value.map((line,i) => i === index ? { ...line, item_name:name, item_record_id:match?.id, ...(match ? { item_code:match.code, unit:match.unit, rate:purchase ? match.purchaseRate : match.salesRate, tax_percent:match.taxRate } : {}) } : line));
  };
  const update = (index: number, key: keyof OrderItemLine, next: string) =>
    onChange(value.map((line, i) => i === index ? { ...line, [key]: next } : line));
  const lineTotals = value.map(line => {
    const gross = num(line.quantity) * num(line.rate);
    const discount = gross * num(line.discount_percent) / 100;
    const taxable = Math.max(0, gross - discount);
    const tax = taxable * num(line.tax_percent) / 100;
    return { gross, discount, tax, total: taxable + tax };
  });
  const subtotal = lineTotals.reduce((sum, line) => sum + line.gross, 0);
  const discount = lineTotals.reduce((sum, line) => sum + line.discount, 0);
  const tax = lineTotals.reduce((sum, line) => sum + line.tax, 0);
  const total = lineTotals.reduce((sum, line) => sum + line.total, 0);
  const addLine = () => onChange([...value, emptyLine()]);

  return (
    <section className="order-items-card" aria-labelledby="order-items-title">
      <header className="order-items-header">
        <div className="order-items-title-wrap">
          <span className="order-items-icon"><Package2 size={18}/></span>
          <div>
            <span className="order-items-kicker">{purchase ? "PURCHASE" : "SALES"} · LINE ITEMS</span>
            <h4 id="order-items-title">Item Details</h4>
            <p>Add products or services, set pricing and review line-wise tax calculations.</p>
          </div>
        </div>
        <button type="button" className="order-items-add" onClick={addLine}>
          <Plus size={16}/> Add Item
        </button>
      </header>

      <datalist id="erp-item-master-options">{catalog.map(item=><option key={item.code} value={item.name} label={`${item.code} · ${item.unit}`}/>)}</datalist>

      <div className="order-items-toolbar">
        <span><strong>{value.length}</strong> {value.length === 1 ? "item row" : "item rows"}{catalogLoading ? " · Loading item master…" : catalog.length ? ` · ${catalog.length} active master items available` : " · No active item masters found"}</span>
        <span className="order-items-currency">All amounts in INR (₹)</span>
      </div>

      <div className="order-items-scroll">
        <table className="order-items-grid">
          <thead>
            <tr>
              <th className="oi-sno">#</th>
              <th className="oi-product">ITEM / PRODUCT <em>*</em></th>
              <th className="oi-code">ITEM CODE</th>
              <th className="oi-qty">QUANTITY <em>*</em></th>
              <th className="oi-unit">UNIT</th>
              <th className="oi-rate">RATE (₹)</th>
              <th className="oi-discount">DISC. %</th>
              <th className="oi-tax">TAX %</th>
              <th className="oi-amount">LINE AMOUNT (₹)</th>
              <th className="oi-action"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {value.map((line, index) => (
              <tr key={index}>
                <td className="oi-sno"><span className="oi-row-number">{String(index + 1).padStart(2, "0")}</span></td>
                <td className="oi-product">
                  <input className="oi-input oi-item-name" aria-label={`Item name ${index + 1}`} required value={line.item_name} list="erp-item-master-options" placeholder="Select or enter item / product" onChange={e => chooseCatalogItem(index, e.target.value)}/>
                  <small className="oi-master-hint">Choose a saved item to auto-fill code, unit, rate and GST.</small><input className="oi-input oi-description" aria-label={`Description ${index + 1}`} value={line.description} placeholder="Add item description (optional)" onChange={e => update(index, "description", e.target.value)}/>
                </td>
                <td className="oi-code"><input className="oi-input" aria-label={`Item code ${index + 1}`} value={line.item_code} placeholder="SKU / Code" onChange={e => update(index, "item_code", e.target.value)}/></td>
                <td className="oi-qty"><input className="oi-input oi-number" aria-label={`Quantity ${index + 1}`} required type="number" min="0.001" step="0.001" value={line.quantity} onChange={e => update(index, "quantity", e.target.value)}/></td>
                <td className="oi-unit"><input className="oi-input oi-unit-input" aria-label={`Unit ${index + 1}`} value={line.unit} placeholder="Nos" onChange={e => update(index, "unit", e.target.value)}/></td>
                <td className="oi-rate"><input className="oi-input oi-number" aria-label={`Rate ${index + 1}`} type="number" min="0" step="0.01" value={line.rate} onChange={e => update(index, "rate", e.target.value)}/></td>
                <td className="oi-discount"><input className="oi-input oi-number" aria-label={`Discount percent ${index + 1}`} type="number" min="0" max="100" step="0.01" value={line.discount_percent} onChange={e => update(index, "discount_percent", e.target.value)}/></td>
                <td className="oi-tax"><input className="oi-input oi-number" aria-label={`Tax percent ${index + 1}`} type="number" min="0" max="100" step="0.01" value={line.tax_percent} onChange={e => update(index, "tax_percent", e.target.value)}/></td>
                <td className="oi-amount"><strong>₹{money(lineTotals[index].total)}</strong><small>Incl. tax</small></td>
                <td className="oi-action"><button type="button" className="oi-remove" aria-label={`Remove item ${index + 1}`} title="Remove item" disabled={value.length === 1} onClick={() => onChange(value.filter((_, i) => i !== index))}><Trash2 size={15}/></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="order-items-bottom">
        <button type="button" className="order-items-add order-items-add-secondary" onClick={addLine}><Plus size={15}/> Add another item</button>
        <div className="order-items-totals">
          <div><span>Sub Total</span><strong>₹{money(subtotal)}</strong></div>
          <div><span>Discount</span><strong className="oi-discount-value">− ₹{money(discount)}</strong></div>
          <div><span>Tax Amount</span><strong>₹{money(tax)}</strong></div>
          <div className="oi-grand-total"><span><Calculator size={15}/> Grand Total</span><strong>₹{money(total)}</strong></div>
        </div>
      </div>
      <footer className="order-items-footnote">Amounts are calculated automatically from quantity, rate, discount and tax for each item.</footer>
    </section>
  );
}

export const createEmptyOrderItem = emptyLine;
