import { Plus, Trash2 } from "lucide-react";

export type OrderItemLine = {
  item_name: string;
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
const money = (value: number) => value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function ItemDetailsTable({
  value, onChange, purchase,
}: {
  value: OrderItemLine[];
  onChange: (next: OrderItemLine[]) => void;
  purchase: boolean;
}) {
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
  return <section className="order-item-details">
    <div className="order-item-heading">
      <div><span className="workspace-eyebrow">ORDER LINES</span><h4>Item Details</h4><p>Add products or services and enter quantity, rate, discount and tax.</p></div>
      <button type="button" className="button button-primary" onClick={() => onChange([...value, emptyLine()])}><Plus size={15}/> Add Item</button>
    </div>
    <div className="order-item-table-wrap">
      <table className="workspace-table order-item-table">
        <thead><tr><th>#</th><th>Item / Product *</th><th>Item Code</th><th>Description</th><th>Qty *</th><th>Unit</th><th>Rate ({purchase ? "Purchase" : "Sales"})</th><th>Discount %</th><th>Tax %</th><th>Amount</th><th></th></tr></thead>
        <tbody>{value.map((line, index) => <tr key={index}>
          <td>{index + 1}</td>
          <td><input aria-label={`Item name ${index + 1}`} required value={line.item_name} placeholder="Select / enter item" onChange={e => update(index, "item_name", e.target.value)}/></td>
          <td><input aria-label={`Item code ${index + 1}`} value={line.item_code} placeholder="SKU" onChange={e => update(index, "item_code", e.target.value)}/></td>
          <td><input aria-label={`Description ${index + 1}`} value={line.description} placeholder="Description" onChange={e => update(index, "description", e.target.value)}/></td>
          <td><input aria-label={`Quantity ${index + 1}`} required type="number" min="0.001" step="0.001" value={line.quantity} onChange={e => update(index, "quantity", e.target.value)}/></td>
          <td><input aria-label={`Unit ${index + 1}`} value={line.unit} placeholder="Nos" onChange={e => update(index, "unit", e.target.value)}/></td>
          <td><input aria-label={`Rate ${index + 1}`} type="number" min="0" step="0.01" value={line.rate} onChange={e => update(index, "rate", e.target.value)}/></td>
          <td><input aria-label={`Discount percent ${index + 1}`} type="number" min="0" max="100" step="0.01" value={line.discount_percent} onChange={e => update(index, "discount_percent", e.target.value)}/></td>
          <td><input aria-label={`Tax percent ${index + 1}`} type="number" min="0" max="100" step="0.01" value={line.tax_percent} onChange={e => update(index, "tax_percent", e.target.value)}/></td>
          <td className="order-item-amount">₹{money(lineTotals[index].total)}</td>
          <td><button type="button" className="order-item-remove" aria-label={`Remove item ${index + 1}`} disabled={value.length === 1} onClick={() => onChange(value.filter((_, i) => i !== index))}><Trash2 size={15}/></button></td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="order-item-summary">
      <span>{value.length} item row(s)</span>
      <div><span>Subtotal <b>₹{money(subtotal)}</b></span><span>Discount <b>₹{money(discount)}</b></span><span>Tax <b>₹{money(tax)}</b></span><strong>Grand Total <b>₹{money(total)}</b></strong></div>
    </div>
  </section>;
}

export const createEmptyOrderItem = emptyLine;
