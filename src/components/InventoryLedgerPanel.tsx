import { useCallback,useEffect,useMemo,useState } from "react";
import { AlertCircle,Boxes,RefreshCw,Warehouse,ArrowDownToLine,ArrowUpFromLine } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { supabase } from "../lib/supabase";

type WarehouseRow={id:string;warehouse_code:string;warehouse_name:string;is_default:boolean;status:string};
type BalanceRow={id:string;item_record_id:string;warehouse_id:string;quantity_on_hand:number;updated_at:string};
type MovementRow={id:string;item_record_id:string;warehouse_id:string;movement_type:string;quantity_delta:number;unit_cost:number;occurred_at:string;source_record_id:string};
type RecordRow={id:string;record_code:string;payload:Record<string,unknown>};
const s=(v:unknown)=>v==null?"":String(v);
const qty=(v:number)=>Number(v||0).toLocaleString("en-IN",{maximumFractionDigits:3});
export function InventoryLedgerPanel(){
 const {user}=useAuth();
 const [warehouses,setWarehouses]=useState<WarehouseRow[]>([]);
 const [balances,setBalances]=useState<BalanceRow[]>([]);
 const [movements,setMovements]=useState<MovementRow[]>([]);
 const [items,setItems]=useState<Record<string,RecordRow>>({});
 const [sources,setSources]=useState<Record<string,RecordRow>>({});
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [updated,setUpdated]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!user){setLoading(false);return;}
  setLoading(true);setError("");
  try{
   const {data:m,error:me}=await supabase.from("tenant_memberships").select("tenant_id").eq("user_id",user.id).eq("status","active").limit(1).maybeSingle();if(me)throw me;if(!m)throw new Error("Active tenant membership not found.");
   const {data:c,error:ce}=await supabase.from("companies").select("id").eq("tenant_id",m.tenant_id).eq("status","active").limit(1).maybeSingle();if(ce)throw ce;if(!c)throw new Error("Create or activate a company first.");
   const [w,b,mv]=await Promise.all([
    supabase.from("inventory_warehouses").select("id,warehouse_code,warehouse_name,is_default,status").eq("tenant_id",m.tenant_id).eq("company_id",c.id).order("warehouse_name"),
    supabase.from("inventory_stock_balances").select("id,item_record_id,warehouse_id,quantity_on_hand,updated_at").eq("tenant_id",m.tenant_id).eq("company_id",c.id).order("updated_at",{ascending:false}).limit(1000),
    supabase.from("inventory_stock_movements").select("id,item_record_id,warehouse_id,movement_type,quantity_delta,unit_cost,occurred_at,source_record_id").eq("tenant_id",m.tenant_id).eq("company_id",c.id).order("occurred_at",{ascending:false}).limit(100)
   ]);
   if(w.error)throw w.error;if(b.error)throw b.error;if(mv.error)throw mv.error;
   const bs=(b.data??[]) as BalanceRow[];const mvs=(mv.data??[]) as MovementRow[];
   const ids=[...new Set([...bs.map(x=>x.item_record_id),...mvs.map(x=>x.item_record_id)])];
   const sourceIds=[...new Set(mvs.map(x=>x.source_record_id))];
   const [ir,sr]=await Promise.all([
    ids.length?supabase.from("business_records").select("id,record_code,payload").in("id",ids):Promise.resolve({data:[],error:null}),
    sourceIds.length?supabase.from("business_records").select("id,record_code,payload").in("id",sourceIds):Promise.resolve({data:[],error:null})
   ]);
   if(ir.error)throw ir.error;if(sr.error)throw sr.error;
   setWarehouses((w.data??[]) as WarehouseRow[]);setBalances(bs);setMovements(mvs);
   setItems(Object.fromEntries(((ir.data??[]) as RecordRow[]).map(x=>[x.id,x])));
   setSources(Object.fromEntries(((sr.data??[]) as RecordRow[]).map(x=>[x.id,x])));
   setUpdated(new Date().toLocaleTimeString("en-IN"));
  }catch(e){setError(e instanceof Error?e.message:"Unable to load inventory ledger.");}
  finally{setLoading(false);}
 },[user]);
 useEffect(()=>{void load();},[load]);
 const total=useMemo(()=>balances.reduce((a,x)=>a+Number(x.quantity_on_hand||0),0),[balances]);
 const inCount=movements.filter(x=>Number(x.quantity_delta)>0).length;
 const outCount=movements.filter(x=>Number(x.quantity_delta)<0).length;
 const warehouseName=(id:string)=>warehouses.find(x=>x.id===id)?.warehouse_name??"—";
 const itemName=(id:string)=>{const r=items[id];return r?s(r.payload.name)||s(r.payload.item_code)||r.record_code:"Unknown item";};
 return <section className="workspace-card inventory-ledger-panel">
  <div className="workspace-toolbar"><div><span className="workspace-eyebrow">LIVE INVENTORY CONTROL</span><h2>Stock Ledger & Warehouse Summary</h2><p>Live on-hand quantities and posted stock movements · {updated?"Updated "+updated:""}</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Refresh ledger</button></div>
  {error&&<div className="workspace-error"><AlertCircle size={16}/>{error}</div>}
  <div className="inventory-ledger-metrics">
   <div><span><Warehouse size={16}/> Warehouses</span><strong>{warehouses.length}</strong></div>
   <div><span><Boxes size={16}/> Item balances</span><strong>{balances.length}</strong></div>
   <div><span><ArrowDownToLine size={16}/> Recent stock-in</span><strong>{inCount}</strong></div>
   <div><span><ArrowUpFromLine size={16}/> Recent stock-out</span><strong>{outCount}</strong></div>
   <div><span>Net units on hand</span><strong>{qty(total)}</strong></div>
  </div>
  <div className="inventory-ledger-columns">
   <div><div className="inventory-ledger-heading"><strong>Warehouse register</strong><span>{warehouses.length} locations</span></div>
    {loading?<div className="workspace-loading">Loading warehouses…</div>:warehouses.length===0?<div className="workspace-empty">No warehouse configured.</div>:<div className="inventory-warehouse-list">{warehouses.map(w=><div key={w.id}><span className="inventory-warehouse-icon"><Warehouse size={17}/></span><span><strong>{w.warehouse_name}</strong><small>{w.warehouse_code} · {w.status}</small></span>{w.is_default&&<em>Default</em>}</div>)}</div>}
   </div>
   <div><div className="inventory-ledger-heading"><strong>Current stock balances</strong><span>{balances.length} item rows</span></div>
    {loading?<div className="workspace-loading">Loading balances…</div>:balances.length===0?<div className="workspace-empty">No stock movements posted yet. Confirm a Goods Receipt to create opening on-hand stock.</div>:<div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>ITEM</th><th>WAREHOUSE</th><th>ON HAND</th></tr></thead><tbody>{balances.map(b=><tr key={b.id}><td><strong>{itemName(b.item_record_id)}</strong><small>{items[b.item_record_id]?.record_code??""}</small></td><td>{warehouseName(b.warehouse_id)}</td><td className="workspace-code">{qty(Number(b.quantity_on_hand))}</td></tr>)}</tbody></table></div>}
   </div>
  </div>
  <div className="inventory-ledger-heading"><strong>Recent stock movements</strong><span>Latest {movements.length} entries</span></div>
  {loading?<div className="workspace-loading">Loading stock movements…</div>:movements.length===0?<div className="workspace-empty">No stock movement history yet.</div>:<div className="workspace-table-wrap"><table className="workspace-table"><thead><tr><th>DATE</th><th>ITEM</th><th>WAREHOUSE</th><th>MOVEMENT</th><th>QTY CHANGE</th><th>SOURCE DOCUMENT</th></tr></thead><tbody>{movements.map(m=><tr key={m.id}><td>{new Date(m.occurred_at).toLocaleDateString("en-IN")}</td><td><strong>{itemName(m.item_record_id)}</strong></td><td>{warehouseName(m.warehouse_id)}</td><td><span className={"workspace-status "+(Number(m.quantity_delta)>0?"active":"cancelled")}>{m.movement_type.replace(/_/g," ")}</span></td><td className="workspace-code">{Number(m.quantity_delta)>0?"+":""}{qty(Number(m.quantity_delta))}</td><td>{sources[m.source_record_id]?.record_code??"—"}</td></tr>)}</tbody></table></div>}
 </section>;
}
