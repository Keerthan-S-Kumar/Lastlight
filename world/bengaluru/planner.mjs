// Timetable scan backwards from the last stop, allowing one connection.
const MIN=60000,DAY=86400000,IST=19800000;
export const inBengaluru=(p)=>p.lat>=12.72&&p.lat<=13.27&&p.lon>=77.36&&p.lon<=77.86;
const distance=(a,b)=>Math.hypot((a.lat-b.lat)*111.2,(a.lon-b.lon)*111.2*Math.cos(a.lat*Math.PI/180));
const walkTime=km=>Math.max(1,Math.ceil(km*1.3/0.075));
let loaded;
export async function loadBengaluru(){
 if(!loaded)loaded=fetch(new URL('./timetable.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Bengaluru timetable could not be loaded.');return r.json()}).catch(e=>{loaded=null;throw e});
 return loaded;
}
export function nearbyPlaces(data,text){
 const needle=text.toLocaleLowerCase().trim();
 if(needle.length<2)return [];
 return Object.entries(data.stops).filter(([,s])=>s[0].toLowerCase().includes(needle)).sort((a,b)=>a[1][0].length-b[1][0].length).slice(0,8).map(([id,[name,lat,lon]])=>({name,lat,lon,label:name+' · '+(id.startsWith('Metro')?'Namma Metro':'BMTC')+', Bengaluru'}));
}
function onDate(rule,base){
 const iso=new Date(base+IST).toISOString(),day=iso.slice(0,10).replaceAll('-','');
 if(rule[3][day])return rule[3][day]===1;
 return day>=rule[0]&&day<=rule[1]&&rule[2][new Date(base+IST).getUTCDay()]==='1';
}
function floorRun(starts,upper){
 let lo=0,hi=starts.length;
 while(lo<hi){const mid=(lo+hi)>>>1;if(starts[mid]<=upper)lo=mid+1;else hi=mid}
 return lo?starts[lo-1]:null;
}
const geo=p=>[p.lon,p.lat];
const walk=(a,b,departure,arrival,mode='Walk')=>({from:a.name,to:b.name,departure,arrival,mode,line:'Estimated walk',geometry:[geo(a),geo(b)]});
export function bengaluruRoute(data,from,to,deadline){
 const city=data.city||'Bengaluru';
 const base=Math.floor((deadline+IST)/DAY)*DAY-IST,stops=new Map(Object.entries(data.stops).map(([id,[name,lat,lon]])=>[id,{name,lat,lon}]));
 const near=(point,limit)=>[...stops].map(([id,s])=>({id,s,km:distance(s,point)})).filter(x=>x.km<=limit).sort((a,b)=>a.km-b.km);
 const starts=near(from,1.3),ends=near(to,1.3);
 if(!starts.length||!ends.length)throw Error('One endpoint is outside walking range of the included '+city+' stops. Select a nearby station.');
 const days=new Map(Object.entries(data.services).map(([key,rule])=>[key,[base-DAY,base].filter(day=>onDate(rule,day))]));
 if(![...days.values()].some(d=>d.length))throw Error('This date is outside the '+city+' timetable snapshot.');
 let targets=new Map(ends.map(({id,s,km})=>{const time=deadline-walkTime(km)*MIN;return [id,{time,steps:[walk(s,to,time,deadline)]}]})),best=null;
 for(let round=0;round<2;round++){
  const board=new Map();
  for(const [mode,line,service,sequence,runs] of data.patterns){
   for(let j=1;j<sequence.length;j++){
    const [end,arrivalOffset]=sequence[j],target=targets.get(end);if(!target)continue;
    for(const day of days.get(service)){
     const first=floorRun(runs,(target.time-day)/1000-arrivalOffset);
     if(first===null)continue;
     const epoch=day+first*1000,arr=epoch+arrivalOffset*1000;
     for(let i=0;i<j;i++){
      const [begin,,off]=sequence[i],dep=epoch+off*1000;
      if(dep>=arr||begin===end||(board.get(begin)?.time??-Infinity)>=dep)continue;
      const entry={from:stops.get(begin).name,to:stops.get(end).name,mode,line,departure:dep,arrival:arr,
       geometry:sequence.slice(i,j+1).map(([id])=>geo(stops.get(id)))};
      // Egress starts immediately on arrival, so real slack remains visible.
      let tail=target.steps;
      if(tail.length===1&&tail[0].mode==='Walk'){const last=tail[0];tail=[{...last,departure:arr,arrival:arr+last.arrival-last.departure}]}
      board.set(begin,{time:dep,steps:[entry,...tail]});
     }
    }
   }
  }
  for(const {id,s,km} of starts){
   const b=board.get(id);if(!b)continue;
   const dep=b.time-walkTime(km)*MIN;
   if(!best||best.departure<dep)best={departure:dep,legs:[walk(from,s,dep,b.time),...b.steps]};
  }
  if(round===0){
   targets=new Map();
   for(const [id,b] of board)for(const {id:other,s,km} of near(stops.get(id),.22)){
    const mins=other===id?4:walkTime(km)+3,time=b.time-mins*MIN;
    if((targets.get(other)?.time??-Infinity)>=time)continue;
    targets.set(other,{time,steps:[walk(s,stops.get(id),time,b.time,'Transfer'),...b.steps]});
   }
  }
 }
 if(!best)throw Error('No direct or one-transfer '+city+' service fits these stops and this deadline in the included timetable.');
 best.arrival=best.legs.at(-1).arrival;
 return {...best,geometry:best.legs.flatMap(l=>l.geometry),source:city+' timetable · estimated stop times',sourceURL:data.slug?'./world/india/'+data.slug+'.json':undefined,provider:data.slug||'blr',attribution:data.attribution||'Vonter · BMTC / BMRCL · © OpenStreetMap contributors',timeZone:'Asia/Kolkata',durationMinutes:(best.arrival-best.departure)/MIN};
}
