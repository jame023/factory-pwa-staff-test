// Pure transformations for the read-only dashboard. No synthetic records or cross-unit sums.
export const WORK_GROUPS=Object.freeze(['ออฟฟิศ','สกรีน','ผลิต','ขนส่ง']);
const statuses=new Set(['เต็มวัน','ครึ่งวัน','หยุด']);
const canonicalGroup=g=>g==='ออฟฟิต'?'ออฟฟิศ':g;
function parseDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw new RangeError('Invalid date');
 const d=new Date(value+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value)throw new RangeError('Invalid date');
 return d;
}
export function createWorkCalendar(month,entries,group=null){
 if(typeof month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!Array.isArray(entries))throw new RangeError('Invalid calendar');
 const filter=group===null?null:canonicalGroup(group);if(filter&&!WORK_GROUPS.includes(filter))throw new RangeError('Invalid group');
 const groups=filter?[filter]:WORK_GROUPS;const map=new Map();
 const start=parseDate(month+'-01');const next=new Date(start);next.setUTCMonth(next.getUTCMonth()+1);
 for(const row of entries){
  parseDate(row?.date);const g=canonicalGroup(row.group);if(!row.date.startsWith(month+'-')||!WORK_GROUPS.includes(g)||!statuses.has(row.status))throw new RangeError('Invalid calendar record');
  const key=row.date+'|'+g;if(map.has(key)&&map.get(key)!==row.status)throw new Error('Conflicting calendar records');
  map.set(key,row.status);
 }
 const days=[];
 for(const d=new Date(start);d<next;d.setUTCDate(d.getUTCDate()+1)){
  const date=d.toISOString().slice(0,10);
  days.push({date,groups:groups.map(g=>({group:g,status:map.get(date+'|'+g)??null}))});
 }
 return days;
}
export function summarizeOutput(rows,{from,to}={}){
 const start=parseDate(from),end=parseDate(to);
 if(end<start||!Array.isArray(rows))throw new RangeError('Invalid output range');
 const seen=new Set(),totals=new Map(),byDate=new Map(),byLabel=new Map();
 let missing=0;
 function add(map,key,seed,value){
  const entry=map.get(key)||{...seed,total:null};
  if(value!==null)entry.total=(entry.total??0)+value;
  if(entry.total!==null&&!Number.isFinite(entry.total))throw new RangeError('Quantity overflow');
  map.set(key,entry);
 }
 for(const row of rows){
  if(!row||typeof row.id!=='string'||!row.id||seen.has(row.id)||typeof row.label!=='string'||!row.label.trim()||typeof row.unit!=='string'||!row.unit.trim())throw new RangeError('Invalid output row');
  seen.add(row.id);const d=parseDate(row.date);if(d<start||d>end)throw new RangeError('Out of range');
  if(row.quantity!==null&&(typeof row.quantity!=='number'||!Number.isFinite(row.quantity)||row.quantity<0))throw new RangeError('Invalid quantity');
  if(row.quantity===null)missing++;
  add(totals,row.unit,{unit:row.unit},row.quantity);
  add(byDate,JSON.stringify([row.date,row.unit]),{date:row.date,unit:row.unit},row.quantity);
  add(byLabel,JSON.stringify([row.label,row.unit]),{label:row.label,unit:row.unit},row.quantity);
 }
 return {totals:[...totals.values()],byDate:[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date)),byLabel:[...byLabel.values()],missing};
}
