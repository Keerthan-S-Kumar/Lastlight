import {localStamp,wallTime} from './time.mjs';

const minute=60000;
const round=n=>Math.round(n*10)/10;
function median(values){
 if(!values.length)return null;
 const sorted=[...values].sort((a,b)=>a-b),i=Math.floor(sorted.length/2);
 return round((sorted[i]+sorted[sorted.length-1-i])/2);
}

export function tripTimes(row){
 // Earlier logs stored only the deadline zone. Keep their original clock.
 const start=row.fromZone||row.zone;
 return {
  planned:localStamp(row.leave,start),
  started:localStamp(row.started,start),
  arrived:Number.isFinite(row.at)?localStamp(row.at,row.toZone||row.zone):null,
  deadline:localStamp(row.deadline,row.zone)
 };
}

function departurePeriod(row){
 if(!row.fromZone)return 'Origin zone unknown';
 const hour=Number(wallTime(row.started,row.fromZone).slice(11,13));
 return hour<6?'00–06':hour<12?'06–12':hour<18?'12–18':'18–24';
}

export function tripReview(trips,mode='all'){
 const rows=trips.filter(r=>r&&(mode==='all'||mode===r.mode)&&
   [r.at,r.started,r.deadline,r.leave].every(Number.isFinite)&&r.at>r.started);
 if(!rows.length)return null;
 const late=rows.filter(r=>r.at>r.deadline);
 const onTime=rows.filter(r=>r.at<=r.deadline);
 const afterLeave=rows.filter(r=>r.started>r.leave);
 const periods=new Map();
 for(const row of rows){
  const key=departurePeriod(row);
  const group=periods.get(key)||{name:key,count:0,onTime:0};
  group.count++;group.onTime+=Number(row.at<=row.deadline);periods.set(key,group);
 }
 // Use actual departure to isolate duration error from the user's start time.
 // A fixed timetable or a ticket can't be shifted by the same amount.
 const road=rows.filter(r=>['drive','walk','bike','motorcycle'].includes(r.mode)&&Number.isFinite(r.baseMinutes)&&r.baseMinutes>0);
 return {
  count:rows.length,late:late.length,onTime:onTime.length,
  afterLeave:afterLeave.length,lateAfterLeave:afterLeave.filter(r=>r.at>r.deadline).length,
  medianEarly:median(onTime.map(r=>(r.deadline-r.at)/minute)),
  medianLate:median(late.map(r=>(r.at-r.deadline)/minute)),
  medianError:median(road.map(r=>Math.abs((r.at-r.started)/minute-r.baseMinutes))),
  roadCount:road.length,periods:[...periods.values()].sort((a,b)=>a.name.localeCompare(b.name))
 };
}

export function reviewPanel(rows,modeLabel){
 const el=(tag,text,cls)=>{
  const n=document.createElement(tag);
  if(text!==undefined)n.textContent=text;
  if(cls)n.className=cls;
  return n;
 };
 const root=el('section',undefined,'trip-review');
 const filter=el('select'),content=el('div'),head=el('div',undefined,'review-head');
 filter.setAttribute('aria-label','Filter tracked trips by mode');
 filter.add(new Option('All modes','all'));
 for(const mode of new Set(rows.map(r=>r.mode)))filter.add(new Option(modeLabel(mode),mode));
 head.append(el('h3','Arrival history'),filter);
 content.setAttribute('aria-live','polite');
 root.append(head,content);
 const draw=()=>{
  const data=tripReview(rows,filter.value);
  content.replaceChildren();
  if(!data){content.textContent='No complete timing records.';return}
  const stats=el('dl',undefined,'arrival-stats');
  const metric=(name,value)=>{
   const cell=el('div');
   cell.append(el('dt',name),el('dd',value));stats.append(cell);
  };
  const mins=n=>n===null?'—':n+' min';
  metric('On time',data.onTime+' / '+data.count);
  metric('Late',data.late+' / '+data.count);
  metric('Median early',mins(data.medianEarly));
  metric('Median late',mins(data.medianLate));
  content.append(stats);
  const started=data.afterLeave;
  content.append(el('p',started?started+' of '+data.count+' started after the suggested time. Of those, '+data.lateAfterLeave+' arrived late.':'You left by the suggested time on every tracked trip in this view.'));
  if(data.roadCount)content.append(el('p','Median absolute duration error of '+mins(data.medianError)+' across '+data.roadCount+' road, cycling or walking '+(data.roadCount===1?'trip.':'trips.')));
  const groups=el('details');
  groups.append(el('summary','On time by departure hour'));
  for(const group of data.periods){
   const line=el('div',undefined,'review-period'),bar=el('progress');
   bar.max=group.count;bar.value=group.onTime;
   bar.setAttribute('aria-label','On time · '+group.name);
   line.append(el('span',group.name),bar,el('span',group.onTime+' / '+group.count));
   groups.append(line);
  }
  groups.append(el('p','Hours use the origin clock. Early minutes include arrivals exactly on time. Manual legs have no deadline and are excluded.'));
  content.append(groups);
 };
 filter.onchange=draw;draw();return root;
}
