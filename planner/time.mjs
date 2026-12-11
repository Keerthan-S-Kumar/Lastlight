export const MINUTE=60000;
const zone='America/New_York';
const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const short=new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit'});
const full=new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
export const clock=ms=>Number.isFinite(ms)?short.format(ms):'—';
export const fullClock=ms=>full.format(ms);
export function localDateTime(ms){
 const p=Object.fromEntries(parts.formatToParts(ms).map(v=>[v.type,v.value]));
 return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
}
export function parseBostonDate(value,now=Date.now()){
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value))return NaN;
 const utc=Date.parse(value+':00Z');
 if(!Number.isFinite(utc))return NaN;
 const options=[4,5].map(h=>utc+h*3600000).filter(ms=>localDateTime(ms)===value);
 return options.find(ms=>ms>=now)??options[0]??NaN;
}
