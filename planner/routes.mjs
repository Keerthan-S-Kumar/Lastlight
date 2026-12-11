import {MINUTE} from './time.mjs';

export const margins={
 typical:{title:'Typical',field:'p50Minutes'},
 extra:{title:'Extra margin',field:'p80Minutes'},
 careful:{title:'Most cautious',field:'p90Minutes'}
};

// The model estimates in-train time. Walking and transfer feasibility are handled separately.
function evaluateRide(service,field,predict){
 const feedMinutes=(service.arrival-service.departure)/MINUTE;
 const scheduled=service.scheduledMinutes>0?service.scheduledMinutes:feedMinutes;
 const estimate=predict({route:service.line,direction:service.direction,from:service.from,to:service.to,departure:service.departure,scheduledMinutes:scheduled});
 const anchor=service.arrivalSource==='live'||service.arrivalSource==='prediction'||service.source==='live';
 const band=estimate[field],median=estimate.p50Minutes;
 const conservative=anchor?Math.max(feedMinutes,feedMinutes+band-median):Math.max(feedMinutes,band);
 return {service,estimate,end:service.departure+conservative*MINUTE};
}

export function planJourneys({paths,services,deadline,now,walkIn=4,walkOut=3,margin='extra',predict}){
 const target=margins[margin]||margins.extra,groups=new Map();
 const key=(line,from,to)=>[line,from,to].join('|');
 for(const s of services){
  if(!Number.isFinite(s.arrival)||!Number.isFinite(s.departure)||s.arrival<=s.departure||s.departure<now)continue;
  const k=key(s.line,s.from,s.to);
  if(!groups.has(k))groups.set(k,[]);
  groups.get(k).push(evaluateRide(s,target.field,predict));
 }
 for(const rows of groups.values())rows.sort((a,b)=>a.service.departure-b.service.departure);
 let nominal=null;const viable=[],seen=new Set();
 function consider(path,rides){
  const first=rides[0],last=rides.at(-1),leave=first.service.departure-walkIn*MINUTE;
  if(leave<now)return;
  const final=last.end+walkOut*MINUTE,feedArrival=last.service.arrival+walkOut*MINUTE;
  if(feedArrival<=deadline&&(!nominal||nominal.leave<leave))nominal={leave,feedArrival};
  if(final>deadline)return;
  if(rides.length===2&&first.end+path.transfer.minutes*MINUTE>last.service.departure)return;
  const id=rides.map(r=>r.service.tripId+'@'+r.service.from+'>'+r.service.to).join('|');
  if(seen.has(id))return;seen.add(id);
  viable.push({id,path,rides,leave,final,feedArrival,slack:(deadline-final)/MINUTE});
 }
 for(const path of paths){
  const legs=path.legs;if(!legs.length||legs.length>2)continue;
  const options=legs.map(l=>groups.get(key(l.line,l.from,l.to))||[]);
  for(const first of options[0]){
   if(legs.length===1){consider(path,[first]);continue}
   for(const second of options[1]){
    if(first.service.tripId===second.service.tripId||second.service.departure<first.service.arrival+path.transfer.minutes*MINUTE)continue;
    consider(path,[first,second]);
   }
  }
 }
 viable.sort((a,b)=>b.leave-a.leave||a.rides.length-b.rides.length||a.final-b.final);
 // Different second trains with the same first train provide the same leave decision.
 const departures=new Set();
 const choices=viable.filter(v=>{const k=v.rides[0].service.tripId+'@'+v.leave;if(departures.has(k))return false;departures.add(k);return true});
 return {choices,nominal,count:choices.length};
}
