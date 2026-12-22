// SIP Dashboard view state. This is not an authentication authority.
// A caller must authorize only after a successful server-side check.
export const DASHBOARD_SECTIONS=Object.freeze(['attendance','leave','screen','production','delivery','calendar']);
export const OFFLINE_LIMIT_MS=15*60*1000;
const dateFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'});
export function bangkokDate(time=Date.now()){
  const parts=Object.fromEntries(dateFormat.formatToParts(time).map(({type,value})=>[type,value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
}
function validDate(date){
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
  const d=new Date(date+'T00:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===date;
}
export class DashboardState {
  constructor({clock=Date.now,section}={}){
    this.clock=clock;this.section=DASHBOARD_SECTIONS.includes(section)?section:'attendance';
    this.date=bangkokDate(clock());this.followToday=true;this.connection='checking';
    this.snapshot=null;this.asOf=null;this.generation=0;this.inFlight=null;
  }
  invalidate(clear=true){this.generation++;this.inFlight=null;if(clear){this.snapshot=null;this.asOf=null;}}
  select(section){
    if(!DASHBOARD_SECTIONS.includes(section))throw new RangeError('Unknown dashboard section');
    if(section!==this.section){this.section=section;this.invalidate();}
  }
  chooseDate(date){
    if(!validDate(date))throw new RangeError('Invalid dashboard date');
    this.followToday=date===bangkokDate(this.clock());
    if(date!==this.date){this.date=date;this.invalidate();}
  }
  chooseToday(){this.chooseDate(bangkokDate(this.clock()));}
  tick(){
    if(this.followToday){const today=bangkokDate(this.clock());if(today!==this.date){this.date=today;this.invalidate();}}
    if(this.asOf!==null&&(this.clock()<this.asOf||this.clock()-this.asOf>=OFFLINE_LIMIT_MS)){
      if(this.connection==='online')this.connection='offline';
      this.invalidate();
    }
  }
  authorize(){
    // No old snapshot can be restored by a new authorization.
    this.invalidate();this.connection='online';
  }
  offline(){if(this.connection==='online'){this.connection='offline';this.invalidate(false);}this.tick();}
  reconnect(){this.connection='checking';this.invalidate();}
  revoke(){this.connection='revoked';this.invalidate();}
  request(){
    if(this.connection!=='online')throw new Error('Authorization required');
    const key=Object.freeze({generation:++this.generation,section:this.section,date:this.date});
    this.inFlight=key;return key;
  }
  accept(key,data){
    if(this.connection!=='online'||key!==this.inFlight||key.generation!==this.generation||
      key.section!==this.section||key.date!==this.date)return false;
    this.snapshot=data;this.asOf=this.clock();this.inFlight=null;return true;
  }
  visible(){this.tick();return ['online','offline'].includes(this.connection)?this.snapshot:null;}
}
