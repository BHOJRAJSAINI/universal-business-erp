import { Calculator, ClipboardCheck, CalendarClock } from "lucide-react";

type Kind = "resignation" | "fnf";
type Props = { kind: Kind; values: Record<string,string>; onApply: (next:Record<string,string>)=>void };
const num=(v?:string)=>{const n=Number(v??0);return Number.isFinite(n)&&n>0?n:0;};
const money=(v:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(v);
const dayDiff=(from?:string,to?:string)=>{if(!from||!to)return null;const a=Date.parse(from+"T00:00:00Z"),b=Date.parse(to+"T00:00:00Z");return Number.isFinite(a)&&Number.isFinite(b)?Math.round((b-a)/86400000):null;};

export function HRSeparationAssist({kind,values,onApply}:Props){
 if(kind==="resignation"){
  const notice=num(values.notice_period_days),waived=num(values.notice_waived_days);
  const served=dayDiff(values.resignation_date,values.proposed_last_working_day);
  const shortfall=served===null?null:Math.max(0,notice-waived-served);
  return <section className="hr-assist">
   <div className="hr-assist-heading"><CalendarClock size={17}/><div><strong>Resignation & notice-period review</strong><span>Check the proposed last working day against the configured notice period.</span></div></div>
   <div className="hr-payroll-grid">
    <div><span>Notice period</span><strong>{notice} days</strong></div>
    <div><span>Days from submission to proposed LWD</span><strong>{served===null?"—":served+" days"}</strong></div>
    <div className="net"><span>Notice shortfall</span><strong>{shortfall===null?"—":shortfall+" days"}</strong></div>
   </div>
   <p className="hr-assist-note">This is a calendar-day check only. HR must verify contract terms, notice counting rules, waiver approval and the approved last working day.</p>
   {served!==null&&served<0&&<span className="hr-assist-warning">Last working day cannot be before resignation submission date.</span>}
   {shortfall!==null&&served!==null&&served>=0&&<button type="button" className="button button-primary" onClick={()=>onApply({notice_shortfall_days:String(shortfall)})}>Apply notice shortfall</button>}
  </section>;
 }
 const payrollDays=num(values.payroll_days),payableDays=num(values.payable_days);
 const monthlyGross=num(values.monthly_gross_salary);
 const salary=payrollDays>0&&payableDays<=payrollDays?monthlyGross/payrollDays*payableDays:0;
 const leave=num(values.leave_balance_days)*num(values.leave_encashment_rate);
 const additions=salary+leave+["salary_arrears","incentives_bonus","reimbursements","gratuity_amount","other_additions"].reduce((s,k)=>s+num(values[k]),0);
 const deductions=["notice_recovery","salary_advance_recovery","loan_recovery","asset_recovery","pf_deduction","esi_deduction","tds_deduction","other_deductions"].reduce((s,k)=>s+num(values[k]),0);
 const net=additions-deductions;
 const clearanceKeys=["department_clearance","it_clearance","admin_clearance","finance_clearance","inventory_clearance","hr_clearance"];
 const cleared=clearanceKeys.every(k=>["Cleared","Not Applicable"].includes(values[k]??""));
 const configured=clearanceKeys.every(k=>Boolean(values[k]));
 const ready=payrollDays>0&&payableDays>0&&payableDays<=payrollDays&&monthlyGross>0&&configured&&cleared&&net>=0;
 return <section className="hr-assist">
  <div className="hr-assist-heading"><Calculator size={17}/><div><strong>Full & Final settlement calculator</strong><span>Estimate final salary, approved additions, recoveries and net payable.</span></div></div>
  <div className="hr-payroll-grid">
   <div><span>Final-period salary</span><strong>{money(salary)}</strong></div>
   <div><span>Leave encashment</span><strong>{money(leave)}</strong></div>
   <div><span>Other approved additions</span><strong>{money(additions-salary-leave)}</strong></div>
   <div><span>Gross settlement</span><strong>{money(additions)}</strong></div>
   <div><span>Total deductions</span><strong>{money(deductions)}</strong></div>
   <div className="net"><span>Net settlement payable</span><strong>{money(net)}</strong></div>
  </div>
  {!configured&&<span className="hr-assist-warning">Complete all six exit-clearance fields before applying the settlement.</span>}
  {configured&&!cleared&&<span className="hr-assist-warning">Settlement is blocked: one or more clearance items are Pending or Hold.</span>}
  {(payrollDays<=0||payableDays<=0||payableDays>payrollDays||monthlyGross<=0)&&<span className="hr-assist-warning">Enter monthly gross salary, payroll days and payable days. Payable days cannot exceed payroll days.</span>}
  {net<0&&<span className="hr-assist-warning">Deductions exceed additions. Review the recovery values.</span>}
  <p className="hr-assist-note">Gratuity, PF, ESI, TDS, notice recovery and other statutory/contractual amounts must be verified and entered by authorised HR/Finance staff. This calculator does not determine legal eligibility or statutory rates.</p>
  <button type="button" className="button button-primary" disabled={!ready} onClick={()=>onApply({salary_payable:salary.toFixed(2),leave_encashment:leave.toFixed(2),gross_settlement:additions.toFixed(2),total_deductions:deductions.toFixed(2),net_settlement:net.toFixed(2),clearance_status:"Cleared",approval_status:"Pending Approval"})}><ClipboardCheck size={15}/> Apply settlement calculation</button>
 </section>;
}
