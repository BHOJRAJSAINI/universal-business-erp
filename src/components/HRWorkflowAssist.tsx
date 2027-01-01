import { CalendarDays, Clock3, IndianRupee, Calculator } from "lucide-react";

type HRKind = "attendance" | "leave" | "payroll";
type Props = {
  kind: HRKind;
  values: Record<string, string>;
  onApply: (next: Record<string, string>) => void;
};

const amount = (value?: string) => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const inr = (value: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);
const minutes = (value?: string) => {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return null;
  const [h, m] = value.split(":").map(Number);
  return h < 24 && m < 60 ? h * 60 + m : null;
};
const leaveDays = (from?: string, to?: string) => {
  if (!from || !to) return null;
  const start = Date.parse(from + "T00:00:00Z");
  const end = Date.parse(to + "T00:00:00Z");
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.floor((end - start) / 86400000) + 1;
};

export function HRWorkflowAssist({ kind, values, onApply }: Props) {
  if (kind === "payroll") {
    const earnings = amount(values.basic_salary) + amount(values.hra) + amount(values.allowances) + amount(values.overtime);
    const deductions = amount(values.pf) + amount(values.esi) + amount(values.tds) + amount(values.other_deductions);
    const net = earnings - deductions;
    return <section className="hr-assist">
      <div className="hr-assist-heading"><Calculator size={17}/><div><strong>Payroll calculation</strong><span>Review earnings and deductions before saving this payroll record.</span></div></div>
      <div className="hr-payroll-grid">
        <div><span>Gross earnings</span><strong>{inr(earnings)}</strong></div>
        <div><span>Total deductions</span><strong>{inr(deductions)}</strong></div>
        <div className="net"><span>Net payable</span><strong>{inr(net)}</strong></div>
      </div>
      <p className="hr-assist-note">PF, ESI, TDS and other deductions are entered values. Statutory rates, limits and tax rules are not auto-assumed.</p>
      <button type="button" className="button button-primary" disabled={net < 0 || !values.employee || !values.pay_period} onClick={() => onApply({ gross_earnings: earnings.toFixed(2), total_deductions: deductions.toFixed(2), net_pay: net.toFixed(2) })}><IndianRupee size={15}/> Apply net pay</button>
      {net < 0 && <span className="hr-assist-warning">Deductions cannot exceed gross earnings.</span>}
    </section>;
  }
  if (kind === "attendance") {
    const start = minutes(values.check_in);
    const end = minutes(values.check_out);
    const breakMinutes = amount(values.break_minutes);
    const worked = start !== null && end !== null && end > start ? end - start - breakMinutes : null;
    const valid = worked !== null && worked >= 0;
    return <section className="hr-assist">
      <div className="hr-assist-heading"><Clock3 size={17}/><div><strong>Attendance hours</strong><span>Calculated from check-in, check-out and break duration.</span></div></div>
      <div className="hr-attendance-total"><span>Net working time</span><strong>{valid ? (worked / 60).toFixed(2) + " hrs" : "Enter valid times"}</strong></div>
      {start !== null && end !== null && end <= start && <span className="hr-assist-warning">Check-out must be later than check-in. Overnight shifts need separate shift handling.</span>}
      {valid && <button type="button" className="button button-primary" onClick={() => onApply({ total_hours: (worked / 60).toFixed(2) })}>Apply working hours</button>}
    </section>;
  }
  const days = leaveDays(values.from_date, values.to_date);
  return <section className="hr-assist">
    <div className="hr-assist-heading"><CalendarDays size={17}/><div><strong>Leave duration</strong><span>Calendar-day calculation, inclusive of both start and end dates.</span></div></div>
    <div className="hr-attendance-total"><span>Requested leave days</span><strong>{days === null ? "Select valid dates" : days + (days === 1 ? " day" : " days")}</strong></div>
    <p className="hr-assist-note">Weekly offs and public holidays are not excluded because a company holiday calendar has not yet been configured.</p>
    {days !== null && <button type="button" className="button button-primary" onClick={() => onApply({ days: String(days), approval_status: values.approval_status || "Pending" })}>Apply leave days</button>}
  </section>;
}
