import lookup from './zone-data/tz-lookup.mjs';
const formats=new Map();
function wallFormatter(zone){
 if(!formats.has(zone))formats.set(zone,new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}));
 return formats.get(zone);
}
export function placeZone(point){
 if(point.zone){
  try{wallFormatter(point.zone);return point.zone}catch{}
 }
 try{const z=lookup(point.lat,point.lon);wallFormatter(z);return z}catch{return 'UTC'}
}
export function wallTime(ms,zone){
 const p=Object.fromEntries(wallFormatter(zone).formatToParts(ms).map(v=>[v.type,v.value]));
 return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
}
export function resolveTime(value,zone,now=Date.now()){
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value))return null;
 const base=Date.parse(value+':00Z');if(!Number.isFinite(base))return null;
 // Sample offsets either side of a possible daylight-saving transition.
 const offsets=new Set([-36,0,36].map(h=>{const probe=base+h*3600000;return Date.parse(wallTime(probe,zone)+':00Z')-probe}));
 const matches=[...offsets].map(offset=>base-offset).filter(t=>wallTime(t,zone)===value).sort((a,b)=>a-b);
 if(!matches.length)return null;
 return {ms:matches.find(t=>t>=now)??matches[0],ambiguous:matches.length>1};
}
export function localStamp(ms,zone){
 return new Intl.DateTimeFormat('en-GB',{timeZone:zone,weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZoneName:'short'}).format(ms);
}
export function shortTime(ms,zone){
 return new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ms);
}
