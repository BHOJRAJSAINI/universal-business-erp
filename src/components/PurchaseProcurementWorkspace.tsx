import { useCallback,useEffect,useMemo,useState,type FormEvent } from "react";
import { AlertCircle,CheckCircle2,ClipboardList,LoaderCircle,Plus,RefreshCw,Search,Trash2,Pencil,Calculator } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { supabase } from "../lib/supabase";
import type { ModuleItem } from "../data/modules";

type Doc={id:string;name:string;prefix:string;mode:"lines"|"payment"|"return"|"receipt"};
type Line={item_id:string;item_name:string;description:string;hsn_sac:string;unit:string;quantity:string;rate:string;discount_percent:string;tax_percent:string;received_quantity:string};
type Item={id:string;record_code:string;payload:Record<string,unknown>};
type Master={id:string;payload:Record<string,unknown>};
type Row={id:string;record_code:string;payload:Record<string,unknown>;status:string;updated_at:string};
type Workspace={tenant_id:string;company_id:string;branch_id:string|null;company_name:string};
const docs:Doc[]=[
 {id:"purchase_indent",name:"Purchase Indents",prefix:"IND",mode:"lines"},
 {id:"rfq",name:"Request for Quotations",prefix:"RFQ",mode:"lines"},
 {id:"purchase_order",name:"Purchase Orders",prefix:"PO",mode:"lines"},
 {id:"goods_receipt",name:"Goods Receipts",prefix:"GRN",mode:"receipt"},
 {id:"purchase_bill",name:"Purchase Bills",prefix:"PB",mode:"lines"},
 {id:"supplier_payment",name:"Supplier Payments",prefix:"SPAY",mode:"payment"},
 {id:"purchase_return",name:"Purchase Returns",prefix:"PRET",mode:"return"}
];
const s=(v:unknown)=>v==null?"":String(v);
const n=(v:string)=>Number(v)||0;
const blankLine=():Line=>({item_id:"",item_name:"",description:"",hsn_sac:"",unit:"",quantity:"1",rate:"0",discount_percent:"0",tax_percent:"0",received_quantity:"0"});
const money=(v:number)=>v.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
export function PurchaseProcurementWorkspace({module}:{module:ModuleItem}){
 const {user}=useAuth();const [kindId,setKindId]=useState("purchase_indent");const kind=docs.find(d=>d.id===kindId)??docs[0];
 const [ws,setWs]=useState<Workspace|null>(null);const [rows,setRows]=useState<Row[]>([]);const [items,setItems]=useState<Item[]>([]);const [units,setUnits]=useState<Master[]>([]);const [hsn,setHsn]=useState<Master[]>([]);const [taxes,setTaxes]=useState<Master[]>([]);const [terms,setTerms]=useState<Master[]>([]);
 const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);const [search,setSearch]=useState("");const [error,setError]=useState("");const [notice,setNotice]=useState("");const [open,setOpen]=useState(false);const [editing,setEditing]=useState<Row|null>(null);
 const [supplier,setSupplier]=useState("");const [contact,setContact]=useState("");const [email,setEmail]=useState("");const [phone,setPhone]=useState("");const [gstin,setGstin]=useState("");const [reference,setReference]=useState("");const [docDate,setDocDate]=useState(new Date().toISOString().slice(0,10));const [requiredBy,setRequiredBy]=useState("");const [dueDate,setDueDate]=useState("");const [delivery,setDelivery]=useState("");const [warehouse,setWarehouse]=useState("");const [paymentTerms,setPaymentTerms]=useState("");const [notes,setNotes]=useState("");const [status,setStatus]=useState("draft");const [lines,setLines]=useState<Line[]>([blankLine()]);
 const [paymentMode,setPaymentMode]=useState("Bank Transfer");const [bankAccount,setBankAccount]=useState("");const [transactionRef,setTransactionRef]=useState("");const [paymentAmount,setPaymentAmount]=useState("");const [originalDoc,setOriginalDoc]=useState("");const [returnReason,setReturnReason]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!user){setLoading(false);return;}setLoading(true);setError("");
  try{
   const {data:m,error:me}=await supabase.from("tenant_memberships").select("tenant_id").eq("user_id",user.id).eq("status","active").limit(1).maybeSingle();if(me)throw me;if(!m)throw new Error("Active tenant membership not found.");
   const {data:c,error:ce}=await supabase.from("companies").select("id,display_name").eq("tenant_id",m.tenant_id).eq("status","active").limit(1).maybeSingle();if(ce)throw ce;if(!c)throw new Error("Create or activate a company first.");
   const {data:b,error:be}=await supabase.from("branches").select("id").eq("company_id",c.id).eq("status","active").limit(1).maybeSingle();if(be)throw be;
   const w={tenant_id:m.tenant_id,company_id:c.id,branch_id:b?.id??null,company_name:c.display_name};setWs(w);
   const [r,i,master]=await Promise.all([
    supabase.from("business_records").select("id,record_code,payload,status,updated_at").eq("tenant_id",w.tenant_id).eq("company_id",w.company_id).eq("module_key","purchase").eq("entity_type",kind.id).order("updated_at",{ascending:false}).limit(1000),
    supabase.from("business_records").select("id,record_code,payload").eq("tenant_id",w.tenant_id).eq("company_id",w.company_id).eq("module_key","inventory").eq("entity_type","item").eq("status","active").limit(1000),
    supabase.from("business_records").select("id,payload").eq("tenant_id",w.tenant_id).eq("company_id",w.company_id).eq("module_key","masters").eq("entity_type","master").eq("status","active").limit(1000)
   ]);
   if(r.error)throw r.error;if(i.error)throw i.error;if(master.error)throw master.error;
   setRows((r.data??[]) as Row[]);setItems((i.data??[]) as Item[]);
   const ms=(master.data??[]) as Master[];const get=(t:string)=>ms.filter(x=>s(x.payload.master_type)===t);
   setUnits(get("Unit of Measure"));setHsn(get("HSN / SAC"));setTaxes(get("Tax Rate"));setTerms(get("Payment Terms"));
  }catch(e){setError(e instanceof Error?e.message:"Unable to load purchase workspace.");}finally{setLoading(false);}
 },[user,kind.id]);
 useEffect(()=>{void load();},[load]);
 const filtered=useMemo(()=>rows.filter(r=>[r.record_code,r.payload.supplier,r.payload.reference,r.payload.purchase_order].map(s).join(" ").toLowerCase().includes(search.toLowerCase())),[rows,search]);
 const amounts=useMemo(()=>lines.map(l=>{const gross=n(l.quantity)*n(l.rate);const discount=gross*n(l.discount_percent)/100;const taxable=Math.max(0,gross-discount);const tax=taxable*n(l.tax_percent)/100;return {gross,discount,taxable,tax,total:taxable+tax};}),[lines]);
 const totals=useMemo(()=>amounts.reduce((a,x)=>({gross:a.gross+x.gross,discount:a.discount+x.discount,taxable:a.taxable+x.taxable,tax:a.tax+x.tax,total:a.total+x.total}),{gross:0,discount:0,taxable:0,tax:0,total:0}),[amounts]);
 const reset=()=>{setEditing(null);setSupplier("");setContact("");setEmail("");setPhone("");setGstin("");setReference("");setDocDate(new Date().toISOString().slice(0,10));setRequiredBy("");setDueDate("");setDelivery("");setWarehouse("");setPaymentTerms("");setNotes("");setStatus("draft");setLines([blankLine()]);setPaymentMode("Bank Transfer");setBankAccount("");setTransactionRef("");setPaymentAmount("");setOriginalDoc("");setReturnReason("");setError("");setNotice("");};
 const addNew=()=>{reset();setOpen(true);};
 const edit=(r:Row)=>{if(r.payload.inventory_posted_at){setError("This document is locked because its stock movement is already posted. Use a stock adjustment or return document for corrections.");return;}reset();setEditing(r);const p=r.payload;setSupplier(s(p.supplier));setContact(s(p.supplier_contact));setEmail(s(p.supplier_email));setPhone(s(p.supplier_phone));setGstin(s(p.supplier_gstin));setReference(s(p.reference));setDocDate(s(p.document_date)||new Date().toISOString().slice(0,10));setRequiredBy(s(p.required_by));setDueDate(s(p.due_date));setDelivery(s(p.delivery_location));setWarehouse(s(p.warehouse));setPaymentTerms(s(p.payment_terms));setNotes(s(p.notes));setStatus(r.status);setPaymentMode(s(p.payment_mode)||"Bank Transfer");setBankAccount(s(p.bank_account));setTransactionRef(s(p.transaction_ref));setPaymentAmount(s(p.amount_paid));setOriginalDoc(s(p.original_document));setReturnReason(s(p.return_reason));if(Array.isArray(p.lines))setLines(p.lines as Line[]);setOpen(true);};
 const changeLine=(index:number,key:keyof Line,value:string)=>setLines(prev=>prev.map((l,i)=>i===index?{...l,[key]:value}:l));
 const chooseItem=(index:number,id:string)=>{const item=items.find(x=>x.id===id);if(!item){changeLine(index,"item_id","");return;}const p=item.payload;setLines(prev=>prev.map((l,i)=>i===index?{...l,item_id:id,item_name:s(p.name)||s(p.item_code)||item.record_code,description:s(p.description),hsn_sac:s(p.hsn_sac),unit:s(p.unit),rate:s(p.purchase_rate)||"0",tax_percent:s(p.tax_rate)||"0"}:l));};
 const save=async(e:FormEvent)=>{e.preventDefault();if(!supabase||!user||!ws)return;setSaving(true);setError("");
  try{
   if(!supplier.trim())throw new Error("Supplier name is required.");
   if(kind.mode!=="payment"&&lines.some(l=>!l.item_name.trim()||n(l.quantity)<=0||n(l.rate)<0||n(l.discount_percent)<0||n(l.discount_percent)>100||n(l.tax_percent)<0||n(l.tax_percent)>100))throw new Error("Check item, quantity, rate, discount and tax values.");
   if(kind.mode==="payment"&&n(paymentAmount)<=0)throw new Error("Supplier payment must be greater than zero.");
   if(kind.mode==="receipt"&&lines.some(l=>n(l.received_quantity)<0||n(l.received_quantity)>n(l.quantity)))throw new Error("Received quantity must be between zero and ordered quantity.");
   const payload:Record<string,unknown>={supplier:supplier.trim(),supplier_contact:contact.trim()||null,supplier_email:email.trim()||null,supplier_phone:phone.trim()||null,supplier_gstin:gstin.trim()||null,reference:reference.trim()||null,document_date:docDate,required_by:requiredBy||null,due_date:dueDate||null,delivery_location:delivery.trim()||null,warehouse:warehouse.trim()||null,payment_terms:paymentTerms||null,notes:notes.trim()||null,document_kind:kind.id,lines:kind.mode==="payment"?[]:lines,totals:kind.mode==="payment"?null:totals};
   if(kind.mode==="payment")Object.assign(payload,{payment_mode:paymentMode,bank_account:bankAccount.trim()||null,transaction_ref:transactionRef.trim()||null,amount_paid:n(paymentAmount),payment_date:docDate});
   if(kind.mode==="return")Object.assign(payload,{original_document:originalDoc.trim()||null,return_reason:returnReason.trim()||null});
   let savedRecordId=editing?.id;
   if(editing){const {error:ue}=await supabase.from("business_records").update({payload,status,updated_by:user.id}).eq("id",editing.id);if(ue)throw ue;setNotice("Purchase document updated.");}
   else{const {data:code,error:ne}=await supabase.rpc("next_document_number",{p_tenant_id:ws.tenant_id,p_company_id:ws.company_id,p_branch_id:ws.branch_id,p_document_type:("PURCHASE_"+kind.id).toUpperCase(),p_prefix:kind.prefix+"-",p_padding:5});if(ne)throw ne;
    const {data:created,error:ie}=await supabase.from("business_records").insert({tenant_id:ws.tenant_id,company_id:ws.company_id,branch_id:ws.branch_id,module_key:"purchase",entity_type:kind.id,record_code:code,payload,status,created_by:user.id,updated_by:user.id}).select("id").single();if(ie)throw ie;savedRecordId=created.id;setNotice(kind.name+" created: "+code);}
   if(status==="active"&&savedRecordId&&["goods_receipt","purchase_return"].includes(kind.id)){const {data:posting,error:postingError}=await supabase.rpc("post_inventory_document",{p_record_id:savedRecordId});if(postingError)throw postingError;setNotice(kind.name+" saved and stock ledger posted ("+String((posting as Record<string,unknown>)?.movement_count??0)+" movements).");}
   setOpen(false);await load();
  }catch(e){setError(e instanceof Error?e.message:"Unable to save purchase document.");}finally{setSaving(false);}
 };
 const remove=async(r:Row)=>{if(!supabase||!window.confirm("Delete "+r.record_code+"?"))return;try{const {error:e}=await supabase.from("business_records").delete().eq("id",r.id);if(e)throw e;setNotice("Document deleted.");await load();}catch(e){setError(e instanceof Error?e.message:"Unable to delete document.");}};
 const hasLines=kind.mode!=="payment";
 return <section className="workspace-card purchase-procurement-workspace">
  <div className="workspace-toolbar"><div><span className="workspace-eyebrow">{module.name.toUpperCase()} · PROCUREMENT WORKFLOW</span><h2>{kind.name}</h2><p>{ws?.company_name??"Company workspace"} · {rows.length} documents · Item, HSN, unit and tax masters linked</p></div><button className="button button-primary" onClick={addNew}><Plus size={16}/> Create {kind.name.replace(/s$/,"")}</button></div>
  <div className="catalog-subnav">{docs.map(d=><button key={d.id} className={d.id===kindId?"active":""} onClick={()=>{setKindId(d.id);setSearch("");setOpen(false);}}>{d.name}</button>)}</div>
  {notice&&<div className="workspace-success"><CheckCircle2 size={16}/>{notice}</div>}{error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}
  <div className="workspace-register-tools"><div className="workspace-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search document code or supplier…"/></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
  {loading?<div className="workspace-loading"><LoaderCircle className="spin" size={20}/> Loading purchase documents…</div>:filtered.length===0?<div className="workspace-empty"><ClipboardList size={30}/><strong>No {kind.name.toLowerCase()} found</strong><span>Create your first procurement document with linked item and tax masters.</span><button className="button button-primary" onClick={addNew}><Plus size={15}/> Create first document</button></div>:
   <div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>DOCUMENT NO.</th><th>SUPPLIER</th><th>DATE</th><th>LINES</th><th>TAXABLE</th><th>TAX</th><th>TOTAL / PAYMENT</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{filtered.map(r=>{const t=(r.payload.totals??{}) as Record<string,unknown>;return <tr key={r.id}><td className="workspace-code">{r.record_code}</td><td><strong>{s(r.payload.supplier)}</strong><small>{s(r.payload.supplier_gstin)}</small></td><td>{s(r.payload.document_date)||"—"}</td><td>{Array.isArray(r.payload.lines)?r.payload.lines.length:0}</td><td>{money(Number(t.taxable)||0)}</td><td>{money(Number(t.tax)||0)}</td><td>{money(Number(t.total)||Number(r.payload.amount_paid)||0)}</td><td><span className={"workspace-status "+r.status}>{r.status}</span></td><td><div className="workspace-row-actions"><button aria-label="Edit document" onClick={()=>edit(r)}><Pencil size={15}/></button><button aria-label="Delete document" onClick={()=>void remove(r)}><Trash2 size={15}/></button></div></td></tr>;})}</tbody></table></div>}
  {open&&<div className="workspace-modal-backdrop purchase-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setOpen(false);}}><form className="workspace-modal purchase-document-modal" onSubmit={save}>
   <div className="workspace-modal-head"><div><span className="workspace-eyebrow">{editing?"EDIT":"NEW"} {kind.name.toUpperCase()}</span><h3>{editing?"Update":"Create"} {kind.name.replace(/s$/,"")}</h3></div><button type="button" className="workspace-modal-close" onClick={()=>setOpen(false)}>×</button></div>
   <div className="purchase-form-grid">
    <label>Supplier / Vendor *<input required value={supplier} onChange={e=>setSupplier(e.target.value)} placeholder="Supplier legal / trade name"/></label>
    <label>Supplier Contact<input value={contact} onChange={e=>setContact(e.target.value)} placeholder="Contact person"/></label>
    <label>Supplier GSTIN<input value={gstin} onChange={e=>setGstin(e.target.value.toUpperCase())} maxLength={15} placeholder="15-character GSTIN"/></label>
    <label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="accounts@supplier.com"/></label>
    <label>Phone / WhatsApp<input type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Supplier phone"/></label>
    <label>Supplier Quotation / Reference<input value={reference} onChange={e=>setReference(e.target.value)} placeholder="Supplier quote / reference no."/></label>
    <label>Document Date *<input type="date" required value={docDate} onChange={e=>setDocDate(e.target.value)}/></label>
    <label>Required By<input type="date" value={requiredBy} onChange={e=>setRequiredBy(e.target.value)}/></label>
    <label>Payment Due Date<input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label>
    <label>Delivery Location<input value={delivery} onChange={e=>setDelivery(e.target.value)} placeholder="Ship-to address / location"/></label>
    <label>Receiving Warehouse<input value={warehouse} onChange={e=>setWarehouse(e.target.value)} placeholder="Warehouse / location"/></label>
    <label>Payment Terms<select value={paymentTerms} onChange={e=>setPaymentTerms(e.target.value)}><option value="">Select payment terms</option>{terms.map(x=><option key={x.id} value={s(x.payload.name)}>{s(x.payload.name)}</option>)}</select></label>
   </div>
   {kind.mode==="payment"&&<div className="purchase-payment-fields"><label>Payment Amount *<input required type="number" min="0.01" step="0.01" value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)}/></label><label>Payment Mode<select value={paymentMode} onChange={e=>setPaymentMode(e.target.value)}>{["Bank Transfer","UPI","Cash","Cheque","Card","Online","Other"].map(x=><option key={x}>{x}</option>)}</select></label><label>Bank / Cash Account<input value={bankAccount} onChange={e=>setBankAccount(e.target.value)} placeholder="Account / cash ledger"/></label><label>UTR / Transaction Reference<input value={transactionRef} onChange={e=>setTransactionRef(e.target.value)}/></label></div>}
   {kind.mode==="return"&&<div className="purchase-payment-fields"><label>Original Purchase Bill / PO<input value={originalDoc} onChange={e=>setOriginalDoc(e.target.value)} placeholder="Original document number"/></label><label>Return Reason<textarea rows={2} value={returnReason} onChange={e=>setReturnReason(e.target.value)}/></label></div>}
   {hasLines&&<div className="purchase-lines-section"><div className="purchase-lines-heading"><div><strong>Material / Item Details</strong><small>Select inventory items to auto-fill purchase rate, HSN, unit and tax.</small></div><button type="button" className="button button-light" onClick={()=>setLines(v=>[...v,blankLine()])}><Plus size={14}/> Add line</button></div>
    {lines.map((line,index)=><div className="purchase-line-card" key={index}><div className="purchase-line-top"><strong>Line {index+1}</strong><button type="button" disabled={lines.length===1} onClick={()=>setLines(v=>v.filter((_,i)=>i!==index))}><Trash2 size={14}/></button></div>
     <div className="purchase-line-grid"><label>Inventory Item<select value={line.item_id} onChange={e=>chooseItem(index,e.target.value)}><option value="">Select item / manual entry</option>{items.map(x=><option key={x.id} value={x.id}>{s(x.payload.name)||s(x.payload.item_code)||x.record_code}</option>)}</select></label><label>Item / Material Name *<input required value={line.item_name} onChange={e=>changeLine(index,"item_name",e.target.value)} placeholder="Material / service"/></label><label>HSN / SAC<select value={line.hsn_sac} onChange={e=>changeLine(index,"hsn_sac",e.target.value)}><option value="">Select HSN/SAC</option>{hsn.map(x=><option key={x.id} value={s(x.payload.name)}>{s(x.payload.name)} {s(x.payload.short_code)}</option>)}</select></label><label>Unit<select value={line.unit} onChange={e=>changeLine(index,"unit",e.target.value)}><option value="">Select unit</option>{units.map(x=><option key={x.id} value={s(x.payload.name)}>{s(x.payload.name)}</option>)}</select></label><label>Order Qty *<input required type="number" min="0.001" step="0.001" value={line.quantity} onChange={e=>changeLine(index,"quantity",e.target.value)}/></label><label>Purchase Rate (₹) *<input required type="number" min="0" step="0.01" value={line.rate} onChange={e=>changeLine(index,"rate",e.target.value)}/></label><label>Discount %<input type="number" min="0" max="100" step="0.01" value={line.discount_percent} onChange={e=>changeLine(index,"discount_percent",e.target.value)}/></label><label>Tax %<select value={line.tax_percent} onChange={e=>changeLine(index,"tax_percent",e.target.value)}><option value="0">Select tax</option>{taxes.map(x=><option key={x.id} value={s(x.payload.rate)}>{s(x.payload.name)} · {s(x.payload.rate)}%</option>)}</select></label>
      {kind.mode==="receipt"&&<label>Received Qty *<input required type="number" min="0" step="0.001" value={line.received_quantity} onChange={e=>changeLine(index,"received_quantity",e.target.value)}/></label>}
     </div><div className="purchase-line-total"><span>Taxable ₹{money(amounts[index]?.taxable??0)}</span><span>Tax ₹{money(amounts[index]?.tax??0)}</span><strong>Line Total ₹{money(amounts[index]?.total??0)}</strong></div>
    </div>)}
   </div>}
   {hasLines&&<div className="purchase-totals-panel"><div><span>Gross Value</span><strong>₹{money(totals.gross)}</strong></div><div><span>Discount</span><strong>₹{money(totals.discount)}</strong></div><div><span>Taxable Value</span><strong>₹{money(totals.taxable)}</strong></div><div><span>Input Tax</span><strong>₹{money(totals.tax)}</strong></div><div className="purchase-grand-total"><span><Calculator size={16}/> Net Purchase Value</span><strong>₹{money(totals.total)}</strong></div></div>}
   <label className="purchase-notes">Notes / Delivery Instructions<textarea rows={2} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Quality requirements, delivery instructions, terms…"/></label>
   <div className="purchase-form-footer"><label>Document Status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="draft">Draft</option><option value="active">Confirmed / Active</option><option value="cancelled">Cancelled</option></select></label><div className="workspace-modal-actions"><button type="button" className="button button-light" onClick={()=>setOpen(false)}>Cancel</button><button className="button button-primary" disabled={saving}>{saving?<LoaderCircle className="spin" size={16}/>:null}{editing?"Save changes":"Save document"}</button></div></div>
   {error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}
  </form></div>}
 </section>;
}
