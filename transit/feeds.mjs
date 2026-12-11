import {STATIONS} from './network.mjs';
export {exampleServices} from './network.mjs';

const AUTHORITY='https://api-v3.mbta.com';
const minute=60000,cache=new Map(),rateLimits=new Map();
const agencyClock=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const stationIds=new Set(STATIONS.map(s=>s.id));
function serviceTime(time){
  const p=Object.fromEntries(agencyClock.formatToParts(time).map(({type,value})=>[type,value]));
  const nextDay=Number(p.hour)<3;
  const date=new Date(Date.UTC(+p.year,+p.month-1,+p.day-(nextDay?1:0))).toISOString().slice(0,10);
  return {date,clock:String(+p.hour+(nextDay?24:0)).padStart(2,'0')+':'+p.minute};
}
export function scheduleWindows(now,deadline){
  const start=Math.floor(Math.max(now-5*minute,deadline-180*minute)/(5*minute))*5*minute;
  const end=Math.ceil((deadline+35*minute)/(5*minute))*5*minute;
  const a=serviceTime(start),b=serviceTime(end);
  if(a.date!==b.date)return [{date:a.date,min:a.clock,max:'27:00'},{date:b.date,min:'03:00',max:b.clock}];
  // Autumn clocks can repeat a wall-clock hour. Fetch the entire repeated hour.
  if(start<end && a.clock>b.clock)return [{date:a.date,min:'24:00',max:'27:00'}];
  return [{date:a.date,min:a.clock,max:b.clock}];
}
const epoch=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?Date.parse(v):null;
function urlFor(resource,filters){
  const url=new URL('/'+resource,AUTHORITY);
  for(const [key,value] of Object.entries(filters))url.searchParams.set(key,String(value));
  return url.href;
}
const state=(value,asOf,extra={})=>({state:value,asOf,...extra});

async function pages(url,fetcher,signal){
  const data=[],included=[];
  let next=url,asOf=null;
  const seen=new Set();
  while(next){
    if(seen.has(next)||seen.size>=8)throw Error('The agency returned too many pages for this search.');
    seen.add(next);
    const res=await fetcher(next,{signal,headers:{Accept:'application/vnd.api+json'}});
    if(!res.ok){
      const error=Error(res.status===429?'MBTA request limit reached. Try again in one minute.':'MBTA responded with HTTP '+res.status+'.');
      error.status=res.status;throw error;
    }
    const item=await res.json();
    if(!Array.isArray(item.data))throw Error('The agency response could not be read.');
    const updated=epoch(res.headers?.get('last-modified'));
    if(updated!==null)asOf=Math.min(asOf??updated,updated);
    data.push(...item.data);included.push(...(item.included||[]));
    next=item.links?.next;
    if(next){const target=new URL(next,AUTHORITY);if(target.origin!==AUTHORITY||target.pathname!==new URL(url).pathname)throw Error('Unexpected feed page.');next=target.href}
  }
  return {data,included,asOf};
}

async function resource(kind,urls,{now,signal,fetcher}){
  const key=JSON.stringify(urls),stored=cache.get(key);
  const ttl=({predictions:25,schedules:240,alerts:60})[kind]*1000;
  const cached=stored && now>=stored.fetchedAt && now-stored.fetchedAt<ttl;
  const statusFor=(body,fetchedAt)=>{
    const asOf=body.asOf??fetchedAt;
    const stale=kind==='predictions' && (now-asOf>2*minute || asOf-now>5*minute);
    return {data:stale?[]:body.data,included:body.included,status:state(stale?'stale':kind==='schedules'?'schedule':'live',asOf,{
      fetchedAt,clock:body.asOf===null?'retrieved':'agency',message:stale?'MBTA predictions are outside the two-minute freshness window.':''
    })};
  };
  if(cached)return statusFor(stored,stored.fetchedAt);
  try{
    if(rateLimits.get(kind)>now)throw Error('MBTA request limit reached. Try again in one minute.');
    const parts=await Promise.all(urls.map(url=>pages(url,fetcher,signal)));
    const timestamps=parts.map(p=>p.asOf).filter(v=>v!==null);
    const body={data:parts.flatMap(p=>p.data),included:parts.flatMap(p=>p.included),
      asOf:timestamps.length?Math.min(...timestamps):null,fetchedAt:now};
    if(cache.size>=60)cache.delete(cache.keys().next().value);
    cache.set(key,body);
    return statusFor(body,now);
  }catch(error){
    if(signal?.aborted)throw error;
    if(error.status===429)rateLimits.set(kind,now+minute);
    if(kind!=='predictions' && stored && now>=stored.fetchedAt && now-stored.fetchedAt<20*minute)
      return {data:stored.data,included:stored.included,status:state('stale',stored.asOf??stored.fetchedAt,{message:error.message,fetchedAt:stored.fetchedAt})};
    return {data:[],included:[],status:state('unavailable',null,{message:error.message})};
  }
}
const ref=(obj,k)=>obj.relationships?.[k]?.data?.id;
function parentIndex(included){
  return new Map(included.filter(x=>x.type==='stop').map(x=>[x.id,ref(x,'parent_station')||x.id]));
}
export function joinServices(paths,schedules,predictions){
  const parents=parentIndex([...schedules.included,...predictions.included]);
  const trips=new Map(),cancelled=new Set();
  const insert=(record,predicted)=>{
    const tripId=ref(record,'trip'),line=ref(record,'route'),platform=ref(record,'stop');
    const stop=parents.get(platform)||platform,a=record.attributes||{};
    if(!tripId||!line||!stop)return;
    const id=line+'/'+tripId,tag=(a.schedule_relationship||'').toUpperCase();
    if(tag==='CANCELED'||tag==='CANCELLED'){cancelled.add(id);return}
    if(!trips.has(id))trips.set(id,{line,tripId,direction:a.direction_id,events:new Map()});
    const t=trips.get(id),entry=t.events.get(stop)||{};
    if(predicted)entry.pred=tag==='NO_DATA'?null:a;else entry.sched=a;
    t.events.set(stop,entry);
  };
  for(const row of schedules.data)insert(row,false);
  for(const row of predictions.data)insert(row,true);
  const legs=new Map(paths.flatMap(p=>p.legs.map(l=>[[l.line,l.from,l.to].join('/'),l])));
  const result=[];
  for(const [id,t] of trips){
    if(cancelled.has(id))continue;
    for(const l of legs.values()){
      if(t.line!==l.line||t.direction!==l.direction)continue;
      const from=t.events.get(l.from),to=t.events.get(l.to);
      if(!from||!to||from.pred?.schedule_relationship==='SKIPPED'||to.pred?.schedule_relationship==='SKIPPED')continue;
      if(from.sched?.pickup_type===1 || to.sched?.drop_off_type===1)continue;
      const startSequence=from.pred?.stop_sequence??from.sched?.stop_sequence;
      const endSequence=to.pred?.stop_sequence??to.sched?.stop_sequence;
      if(Number.isFinite(startSequence)&&Number.isFinite(endSequence)&&endSequence<=startSequence)continue;
      const sd=epoch(from.sched?.departure_time),sa=epoch(to.sched?.arrival_time);
      const pd=epoch(from.pred?.departure_time),pa=epoch(to.pred?.arrival_time);
      const departure=pd??sd,arrival=pa??(sa===null?null:sa+(pd!==null&&sd!==null?Math.max(0,pd-sd):0));
      if(departure===null||arrival===null||arrival<=departure)continue;
      result.push({id:[id,l.from,l.to].join('/'),tripId:t.tripId,line:t.line,direction:t.direction,from:l.from,to:l.to,
        scheduledDeparture:sd,scheduledArrival:sa,scheduledMinutes:sd!==null&&sa!==null&&sa>sd?(sa-sd)/minute:null,
        departure,arrival,source:pd!==null&&pa!==null?'live':pd!==null||pa!==null?'mixed':'schedule',
        departureSource:pd!==null?'live':'schedule',arrivalSource:pa!==null?'live':sa!==arrival?'projected':'schedule'});
    }
  }
  return result.sort((a,b)=>a.departure-b.departure || a.arrival-b.arrival);
}
function relevantAlerts(records,paths,lo,hi,included){
  const parents=parentIndex(included);
  const stops=new Set(paths.flatMap(p=>p.legs.flatMap(l=>l.stops)));
  const lines=new Set(paths.flatMap(p=>p.legs.map(l=>l.line)));
  const result=[];
  for(const row of records){
    const a=row.attributes||{};
    const periods=(a.active_period||[]).map(p=>({start:epoch(p.start),end:epoch(p.end)}));
    if(periods.length&&!periods.some(p=>(p.start??-Infinity)<=hi&&(p.end??Infinity)>=lo))continue;
    const entities=a.informed_entity||[];
    const entityLines=[...new Set(entities.map(e=>e.route).filter(l=>lines.has(l)))];
    const applicable=entities.filter(e=>!e.route||lines.has(e.route));
    const entityStops=[...new Set(applicable.map(e=>parents.get(e.stop)||e.stop).filter(Boolean))];
    const stationMatches=entityStops.filter(stop=>stops.has(stop));
    const general=applicable.some(e=>!e.stop);
    if(!applicable.length||(!general&&!stationMatches.length&&entityStops.some(s=>stationIds.has(s))))continue;
    let url=AUTHORITY+'/alerts/'+encodeURIComponent(row.id);
    if(a.url){try{const u=new URL(a.url);if(['http:','https:'].includes(u.protocol))url=u.href}catch{}}
    result.push({id:row.id,title:a.header||a.short_header||a.service_effect||'Service alert',effect:a.effect,
      description:a.description||'',lines:entityLines,stations:stationMatches,scope:general?'line':stationMatches.length?'station':'line advisory',
      severity:a.severity||0,updatedAt:epoch(a.updated_at),activePeriods:periods,url});
  }
  return result.sort((a,b)=>b.severity-a.severity);
}
export async function loadTransit({paths,deadline,now=Date.now(),signal,fetcher=globalThis.fetch}){
  const legs=paths.flatMap(p=>p.legs);
  if(!legs.length)return {services:[],alerts:[],status:Object.fromEntries(['schedules','predictions','alerts'].map(k=>[k,state('unavailable',null,{message:'No supported path.'})])),fetchedAt:now};
  const endpoints=[...new Set(legs.flatMap(l=>[l.from,l.to]))].sort().join(',');
  const lineIds=[...new Set(legs.map(l=>l.line))].sort().join(',');
  const filters={'filter[route]':lineIds,'filter[stop]':endpoints,include:'stop','fields[stop]':'parent_station','page[limit]':1000};
  const scheduleURLs=scheduleWindows(now,deadline).map(w=>urlFor('schedules',{...filters,'filter[date]':w.date,'filter[min_time]':w.min,'filter[max_time]':w.max}));
  const controller=new AbortController(),cancel=()=>controller.abort(signal?.reason);
  signal?.throwIfAborted();signal?.addEventListener('abort',cancel,{once:true});
  const timeout=setTimeout(()=>controller.abort(),18000);
  const opts={now,fetcher,signal:controller.signal};
  // On a timeout preserve sources which have already succeeded. An explicit caller abort still rejects the search.
  const guard=promise=>promise.catch(error=>{if(signal?.aborted)throw error;return {data:[],included:[],status:state('unavailable',null,{message:'MBTA request timed out.'})}});
  try{
    const [sch,pred,alt]=await Promise.all([
      guard(resource('schedules',scheduleURLs,opts)),
      deadline-now<=120*minute?guard(resource('predictions',[urlFor('predictions',filters)],opts)):
        Promise.resolve({data:[],included:[],status:state('outside-window',null,{message:'Live predictions are for near-term journeys.'})}),
      guard(resource('alerts',[urlFor('alerts',{'filter[route]':lineIds,'page[limit]':1000})],opts))
    ]);
    signal?.throwIfAborted();
    return {services:joinServices(paths,sch,pred),alerts:relevantAlerts(alt.data,paths,Math.max(now,deadline-180*minute),deadline+35*minute,[...sch.included,...pred.included]),
      status:{schedules:sch.status,predictions:pred.status,alerts:alt.status},fetchedAt:now};
  }finally{clearTimeout(timeout);signal?.removeEventListener('abort',cancel)}
}
