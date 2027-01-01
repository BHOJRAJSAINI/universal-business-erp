import { useCallback,useEffect,useMemo,useState,type FormEvent } from "react";
import { AlertCircle,CheckCircle2,ClipboardList,LoaderCircle,Plus,RefreshCw,Search,Trash2,Pencil,Calculator } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { supabase } from "../lib/supabase";
import type { ModuleItem } from "../data/modules";

type DocKind={id:string;name:string;prefix:string;kind:"lines"|"payment"|"return"};
type Line={item_id:string;item_name:string;description:string;hsn_sac:string;unit:string;quantity:string;rate:string;discount_percent:string;tax_percent:string};
type ItemMaster={id:string;record_code:string;payload:Record<string,unknown>};
type Master={id:string;payload:Record<string,unknown>};
type Row={id:string;record_code:string;payload:Record<string,unknown>;status:string;updated_at:string};
type Workspace={tenant_id:string;company_id:string;branch_id:string|null;company_name:string};
const docs:DocKind[]=[{id:"quotation",name:"Quotations",prefix:"QUO",kind:"lines"},{id:"sales_order",name:"Sales Orders",prefix:"SO",kind:"lines"},{id:"sales_invoice",name:"Sales Invoices",prefix:"INV",kind:"lines"},{id:"payment_receipt",name:"Payment Receipts",prefix:"REC",kind:"payment"},{id:"sales_return",name:"Sales Returns",prefix:"SRET",kind:"return"},{id:"credit_note",name:"Credit Notes",prefix:"CN",kind:"return"}];
const s=(v:unknown)=>v==null?"":String(v);
const emptyLine=():Line=>({item_id:"",item_name:"",description:"",hsn_sac:"",unit:"",quantity:"1",rate:"0",discount_percent:"0",tax_percent:"0"});
const num=(v:string)=>Number(v)||0;
const money=(v:number)=>v.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
export function SalesTransactionWorkspace({module}:{module:ModuleItem}){
 const {user}=useAuth();const [kindId,setKindId]=useState("quotation");const kind=docs.find(d=>d.id===kindId)??docs[0];
 const [workspace,setWorkspace]=useState<Workspace|null>(null);const [rows,setRows]=useState<Row[]>([]);const [items,setItems]=useState<ItemMaster[]>([]);const [units,setUnits]=useState<Master[]>([]);const [hsn,setHsn]=useState<Master[]>([]);const [taxes,setTaxes]=useState<Master[]>([]);const [terms,setTerms]=useState<Master[]>([]);
 const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);const [search,setSearch]=useState("");const [error,setError]=useState("");const [notice,setNotice]=useState("");const [open,setOpen]=useState(false);const [editing,setEditing]=useState<Row|null>(null);
 const [customer,setCustomer]=useState("");const [customerGstin,setCustomerGstin]=useState("");const [place,setPlace]=useState("");const [docDate,setDocDate]=useState(new Date().toISOString().slice(0,10));const [dueDate,setDueDate]=useState("");const [paymentTerms,setPaymentTerms]=useState("");const [notes,setNotes]=useState("");const [status,setStatus]=useState("draft");const [lines,setLines]=useState<Line[]>([emptyLine()]);const [paymentMode,setPaymentMode]=useState("UPI");const [transactionRef,setTransactionRef]=useState("");const [paymentAmount,setPaymentAmount]=useState("");const [originalDoc,setOriginalDoc]=useState("");const [returnReason,setReturnReason]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!user){setLoading(false);return;}setLoading(true);setError("");
  try{
   const {data:m,error:me}=await supabase.from("tenant_memberships").select("tenant_id").eq("user_id",user.id).eq("status","active").limit(1).maybeSingle();if(me)throw me;if(!m)throw new Error("Active tenant membership not found.");
   const {data:c,error:ce}=await supabase.from("companies").select("id,display_name").eq("tenant_id",m.tenant_id).eq("status","active").limit(1).maybeSingle();if(ce)throw ce;if(!c)throw new Error("Create or activate a company first.");
   const {data:b,error:be}=await supabase.from("branches").select("id").eq("company_id",c.id).eq("status","active").limit(1).maybeSingle();if(be)throw be;
   const ws={tenant_id:m.tenant_id,company_id:c.id,branch_id:b?.id??null,company_name:c.display_name};setWorkspace(ws);
   const [r,i,master]=await Promise.all([
    supabase.from("business_records").select("id,record_code,payload,status,updated_at").eq("tenant_id",ws.tenant_id).eq("company_id",ws.company_id).eq("module_key","sales").eq("entity_type",kind.id).order("updated_at",{ascending:false}).limit(1000),
    supabase.from("business_records").select("id,record_code,payload").eq("tenant_id",ws.tenant_id).eq("company_id",ws.company_id).eq("module_key","inventory").eq("entity_type","item").eq("status","active").limit(1000),
    supabase.from("business_records").select("id,payload").eq("tenant_id",ws.tenant_id).eq("company_id",ws.company_id).eq("module_key","masters").eq("entity_type","master").eq("status","active").limit(1000)
   ]);
   if(r.error)throw r.error;if(i.error)throw i.error;if(master.error)throw master.error;
   setRows((r.data??[]) as Row[]);setItems((i.data??[]) as ItemMaster[]);
   const ms=(master.data??[]) as Master[];const get=(type:string)=>ms.filter(x=>s(x.payload.master_type)===type);
   setUnits(get("Unit of Measure"));setHsn(get("HSN / SAC"));setTaxes(get("Tax Rate"));setTerms(get("Payment Terms"));
  }catch(e){setError(e instanceof Error?e.message:"Unable to load sales workspace.");}finally{setLoading(false);}
 },[user,kind.id]);
 useEffect(()=>{void load();},[load]);
 const filtered=useMemo(()=>rows.filter(r=>[r.record_code,r.payload.customer,r.payload.reference].map(s).join(" ").toLowerCase().includes(search.toLowerCase())),[rows,search]);
 const lineAmounts=useMemo(()=>lines.map(l=>{const qty=num(l.quantity),rate=num(l.rate),discount=qty*rate*num(l.discount_percent)/100;const taxable=Math.max(0,qty*rate-discount);const tax=taxable*num(l.tax_percent)/100;return {taxable,tax,total:taxable+tax,discount};}),[lines]);
 const totals=useMemo(()=>lineAmounts.reduce((a,x)=>({taxable:a.taxable+x.taxable,discount:a.discount+x.discount,tax:a.tax+x.tax,total:a.total+x.total}),{taxable:0,discount:0,tax:0,total:0}),[lineAmounts]);
 const reset=()=>{setEditing(null);setCustomer("");setCustomerGstin("");setPlace("");setDocDate(new Date().toISOString().slice(0,10));setDueDate("");setPaymentTerms("");setNotes("");setStatus("draft");setLines([emptyLine()]);setPaymentMode("UPI");setTransactionRef("");setPaymentAmount("");setOriginalDoc("");setReturnReason("");setError("");setNotice("");};
 const addNew=()=>{reset();setOpen(true);};
 const edit=(r:Row)=>{reset();setEditing(r);const p=r.payload;setCustomer(s(p.customer));setCustomerGstin(s(p.customer_gstin));setPlace(s(p.place_of_supply));setDocDate(s(p.document_date)||new Date().toISOString().slice(0,10));setDueDate(s(p.due_date));setPaymentTerms(s(p.payment_terms));setNotes(s(p.notes));setStatus(r.status);setPaymentMode(s(p.payment_mode)||"UPI");setTransactionRef(s(p.transaction_ref));setPaymentAmount(s(p.amount_paid));setOriginalDoc(s(p.original_document));setReturnReason(s(p.return_reason));if(Array.isArray(p.lines))setLines(p.lines as Line[]);setOpen(true);};
 const changeLine=(index:number,key:keyof Line,value:string)=>setLines(prev=>prev.map((line,i)=>i===index?{...line,[key]:value}:line));
 const selectItem=(index:number,id:string)=>{const item=items.find(x=>x.id===id);if(!item){changeLine(index,"item_id","");return;}const p=item.payload;setLines(prev=>prev.map((l,i)=>i===index?{...l,item_id:id,item_name:s(p.name)||s(p.item_code)||item.record_code,description:s(p.description),hsn_sac:s(p.hsn_sac),unit:s(p.unit),rate:s(p.sales_rate)||"0",tax_percent:s(p.tax_rate)||"0"}:l));};
 const save=async(e:FormEvent)=>{e.preventDefault();if(!supabase||!user||!workspace)return;setSaving(true);setError("");
  try{
   if(!customer.trim())throw new Error("Customer name is required.");
   if(kind.kind!=="payment"&&lines.length===0)throw new Error("Add at least one document line.");
   if(kind.kind!=="payment"&&lines.some(l=>!l.item_name.trim()||num(l.quantity)<=0||num(l.rate)<0||num(l.discount_percent)<0||num(l.discount_percent)>100||num(l.tax_percent)<0||num(l.tax_percent)>100))throw new Error("Check item, quantity, rate, discount and tax values.");
   if(kind.kind==="payment"&&num(paymentAmount)<=0)throw new Error("Receipt amount must be greater than zero.");
   const payload:Record<string,unknown>={customer:customer.trim(),customer_gstin:customerGstin.trim()||null,place_of_supply:place.trim()||null,document_date:docDate,due_date:dueDate||null,payment_terms:paymentTerms||null,notes:notes.trim()||null,lines:kind.kind==="payment"?[]:lines,totals:kind.kind==="payment"?null:totals,document_kind:kind.id};
   if(kind.kind==="payment")Object.assign(payload,{payment_mode:paymentMode,transaction_ref:transactionRef.trim()||null,amount_paid:num(paymentAmount)});
   if(kind.kind==="return")Object.assign(payload,{original_document:originalDoc.trim()||null,return_reason:returnReason.trim()||null});
   let savedRecordId=editing?.id;
   if(editing){const {error:ue}=await supabase.from("business_records").update({payload,status,updated_by:user.id}).eq("id",editing.id);if(ue)throw ue;setNotice("Sales document updated.");}
   else{const {data:code,error:ne}=await supabase.rpc("next_document_number",{p_tenant_id:workspace.tenant_id,p_company_id:workspace.company_id,p_branch_id:workspace.branch_id,p_document_type:("SALES_"+kind.id).toUpperCase(),p_prefix:kind.prefix+"-",p_padding:5});if(ne)throw ne;
    const {data:created,error:ie}=await supabase.from("business_records").insert({tenant_id:workspace.tenant_id,company_id:workspace.company_id,branch_id:workspace.branch_id,module_key:"sales",entity_type:kind.id,record_code:code,payload,status,created_by:user.id,updated_by:user.id}).select("id").single();if(ie)throw ie;savedRecordId=created.id;setNotice(kind.name+" created: "+code);}
   if(status==="active"&&savedRecordId&&["sales_invoice","sales_return"].includes(kind.id)){const {data:posting,error:postingError}=await supabase.rpc("post_inventory_document",{p_record_id:savedRecordId});if(postingError)throw postingError;setNotice(kind.name+" saved and stock ledger posted ("+String((posting as Record<string,unknown>)?.movement_count??0)+" movements).");}
   setOpen(false);await load();
  }catch(e){setError(e instanceof Error?e.message:"Unable to save sales document.");}finally{setSaving(false);}
 };
 const remove=async(r:Row)=>{if(!supabase||!window.confirm("Delete "+r.record_code+"?"))return;try{const {error:e}=await supabase.from("business_records").delete().eq("id",r.id);if(e)throw e;setNotice("Document deleted.");await load();}catch(e){setError(e instanceof Error?e.message:"Unable to delete document.");}};
 const renderLines=kind.kind!=="payment";
 return <section className="workspace-card sales-transaction-workspace">
  <div className="workspace-toolbar"><div><span className="workspace-eyebrow">{module.name.toUpperCase()} · DOCUMENT WORKFLOW</span><h2>{kind.name}</h2><p>{workspace?.company_name??"Company workspace"} · {rows.length} documents · Item, HSN, unit and tax masters linked</p></div><button className="button button-primary" onClick={addNew}><Plus size={16}/> Create {kind.name.replace(/s$/,"")}</button></div>
  <div className="catalog-subnav">{docs.map(d=><button key={d.id} className={d.id===kindId?"active":""} onClick={()=>{setKindId(d.id);setSearch("");setOpen(false);}}>{d.name}</button>)}</div>
  {notice&&<div className="workspace-success"><CheckCircle2 size={16}/>{notice}</div>}{error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}
  <div className="workspace-register-tools"><div className="workspace-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search document code or customer…"/></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
  {loading?<div className="workspace-loading"><LoaderCircle className="spin" size={20}/> Loading sales documents…</div>:filtered.length===0?<div className="workspace-empty"><ClipboardList size={30}/><strong>No {kind.name.toLowerCase()} found</strong><span>Create your first document with linked item and tax masters.</span><button className="button button-primary" onClick={addNew}><Plus size={15}/> Create first document</button></div>:
  <div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>DOCUMENT NO.</th><th>CUSTOMER</th><th>DATE</th><th>LINES</th><th>TAXABLE</th><th>TAX</th><th>TOTAL / RECEIPT</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{filtered.map(r=>{const t=(r.payload.totals??{}) as Record<string,unknown>;return <tr key={r.id}><td className="workspace-code">{r.record_code}</td><td><strong>{s(r.payload.customer)}</strong><small>{s(r.payload.customer_gstin)}</small></td><td>{s(r.payload.document_date)||"—"}</td><td>{Array.isArray(r.payload.lines)?r.payload.lines.length:0}</td><td>{money(Number(t.taxable)||0)}</td><td>{money(Number(t.tax)||0)}</td><td>{money(Number(t.total)||Number(r.payload.amount_paid)||0)}</td><td><span className={"workspace-status "+r.status}>{r.status}</span></td><td><div className="workspace-row-actions"><button aria-label="Edit document" onClick={()=>edit(r)}><Pencil size={15}/></button><button aria-label="Delete document" onClick={()=>void remove(r)}><Trash2 size={15}/></button></div></td></tr>;})}</tbody></table></div>}
  {open&&<div className="workspace-modal-backdrop sales-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setOpen(false);}}><form className="workspace-modal sales-document-modal" onSubmit={save}>
   <div className="workspace-modal-head"><div><span className="workspace-eyebrow">{editing?"EDIT":"NEW"} {kind.name.toUpperCase()}</span><h3>{editing?"Update":"Create"} {kind.name.replace(/s$/,"")}</h3></div><button type="button" className="workspace-modal-close" onClick={()=>setOpen(false)}>×</button></div>
   <div className="sales-form-grid">
    <label>Customer / Bill To *<input required value={customer} onChange={e=>setCustomer(e.target.value)} placeholder="Customer legal / trade name"/></label>
    <label>Customer GSTIN<input value={customerGstin} onChange={e=>setCustomerGstin(e.target.value.toUpperCase())} maxLength={15} placeholder="15-character GSTIN"/></label>
    <label>Document Date *<input type="date" required value={docDate} onChange={e=>setDocDate(e.target.value)}/></label>
    <label>Due Date<input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label>
    <label>Place of Supply / State<input value={place} onChange={e=>setPlace(e.target.value)} placeholder="State / place of supply"/></label>
    <label>Payment Terms<select value={paymentTerms} onChange={e=>setPaymentTerms(e.target.value)}><option value="">Select payment terms</option>{terms.map(x=><option key={x.id} value={s(x.payload.name)}>{s(x.payload.name)}</option>)}</select></label>
   </div>
   {kind.kind==="payment"?<div className="sales-payment-fields"><label>Receipt Amount *<input required type="number" min="0.01" step="0.01" value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)}/></label><label>Payment Mode<select value={paymentMode} onChange={e=>setPaymentMode(e.target.value)}>{["Cash","Bank Transfer","UPI","Card","Cheque","Online","Other"].map(x=><option key={x}>{x}</option>)}</select></label><label>UTR / Transaction Reference<input value={transactionRef} onChange={e=>setTransactionRef(e.target.value)}/></label></div>:kind.kind==="return"?<div className="sales-payment-fields"><label>Original Invoice / Order<input value={originalDoc} onChange={e=>setOriginalDoc(e.target.value)} placeholder="Original document number"/></label><label>Return Reason<textarea rows={2} value={returnReason} onChange={e=>setReturnReason(e.target.value)}/></label></div>:null}
   {renderLines&&<div className="sales-lines-section"><div className="sales-lines-heading"><div><strong>Item / Service Details</strong><small>Select inventory items to fill rates, HSN, unit and tax automatically.</small></div><button type="button" className="button button-light" onClick={()=>setLines(v=>[...v,emptyLine()])}><Plus size={14}/> Add line</button></div>
    {lines.map((line,index)=><div className="sales-line-card" key={index}><div className="sales-line-top"><strong>Line {index+1}</strong><button type="button" aria-label="Remove line" disabled={lines.length===1} onClick={()=>setLines(v=>v.filter((_,i)=>i!==index))}><Trash2 size={14}/></button></div>
     <div className="sales-line-grid"><label>Inventory Item<select value={line.item_id} onChange={e=>selectItem(index,e.target.value)}><option value="">Select item / enter manual below</option>{items.map(x=><option key={x.id} value={x.id}>{s(x.payload.name)||s(x.payload.item_code)||x.record_code}</option>)}</select></label><label>Item / Service Name *<input required value={line.item_name} onChange={e=>changeLine(index,"item_name",e.target.value)} placeholder="Description"/></label><label>HSN / SAC<select value={line.hsn_sac} onChange={e=>changeLine(index,"hsn_sac",e.target.value)}><option value="">Select HSN/SAC</option>{hsn.map(x=><option key={x.id} value={s(x.payload.name)}>{s(x.payload.name)} {s(x.payload.short_code)}</option>)}</select></label><label>Unit<select value={line.unit} onChange={e=>changeLine(index,"unit",e.target.value)}><option value="">Select unit</option>{units.map(x=><option key={x.id} value={s(x.payload.name)}>{s(x.payload.name)}</option>)}</select></label><label>Qty *<input required type="number" min="0.001" step="0.001" value={line.quantity} onChange={e=>changeLine(index,"quantity",e.target.value)}/></label><label>Rate (₹) *<input required type="number" min="0" step="0.01" value={line.rate} onChange={e=>changeLine(index,"rate",e.target.value)}/></label><label>Discount %<input type="number" min="0" max="100" step="0.01" value={line.discount_percent} onChange={e=>changeLine(index,"discount_percent",e.target.value)}/></label><label>Tax %<select value={line.tax_percent} onChange={e=>changeLine(index,"tax_percent",e.target.value)}><option value="0">Select tax</option>{taxes.map(x=><option key={x.id} value={s(x.payload.rate)}>{s(x.payload.name)} · {s(x.payload.rate)}%</option>)}</select></label></div>
     <div className="sales-line-total"><span>Taxable: ₹{money(lineAmounts[index]?.taxable??0)}</span><span>Tax: ₹{money(lineAmounts[index]?.tax??0)}</span><strong>Line Total: ₹{money(lineAmounts[index]?.total??0)}</strong></div>
    </div>)}
   </div>}
   {renderLines&&<div className="sales-totals-panel"><div><span>Subtotal (Taxable)</span><strong>₹{money(totals.taxable)}</strong></div><div><span>Line Discounts</span><strong>₹{money(totals.discount)}</strong></div><div><span>Tax Total</span><strong>₹{money(totals.tax)}</strong></div><div className="sales-grand-total"><span><Calculator size={16}/> Grand Total</span><strong>₹{money(totals.total)}</strong></div></div>}
   <label className="sales-notes">Notes / Terms<textarea rows={2} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Additional instructions, delivery terms, remarks…"/></label>
   <div className="sales-form-footer"><label>Document Status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="draft">Draft</option><option value="active">Confirmed / Active</option><option value="cancelled">Cancelled</option></select></label><div className="workspace-modal-actions"><button type="button" className="button button-light" onClick={()=>setOpen(false)}>Cancel</button><button className="button button-primary" disabled={saving}>{saving?<LoaderCircle className="spin" size={16}/>:null}{editing?"Save changes":"Save document"}</button></div></div>
   {error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}
  </form></div>}
 </section>;
}
