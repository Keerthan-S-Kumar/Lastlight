import {airports,cityTargets,countryName,globalSearch} from './world.mjs';
import {matches,norm,stations} from './india.mjs';
import {loadBengaluru,nearbyPlaces} from './bengaluru/planner.mjs';
import {placeZone,wallTime,wallInstants} from './time.mjs';

const travelModes={
 car:'drive',drive:'drive',motorcycle:'motorcycle',scooter:'motorcycle',
 metro:'transit',transit:'transit',train:'transit',bus:'transit',
 foot:'walk',walk:'walk',walking:'walk',cycle:'bike',cycling:'bike',bicycle:'bike',
 flight:'flight',plane:'flight'
};
const week=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];

export function parseRequest(text){
 const phrase=text.trim().replace(/\s+/g,' ').replace(/[.?!]$/,'');
 const parts=phrase.match(/^(.+?) by (\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?: (?:on )?(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2}))?(?: (?:by|via|on) ([a-z]+))?$/i);
 if(!parts)throw Error('Try “Home to School by 8:30 am tomorrow by metro” or “Reach School by 8:30”.');
 const [,route,hours,mins='00',suffix='',day='',mode='car']=parts;
 const pair=route.match(/^(?:from )?(.+?) to (.+)$/i);
 const target=route.match(/^(?:reach|arrive at|get to) (.+)$/i);
 if(!target&&!pair)throw Error('Include a start and destination, or use “Reach” with the current start.');
 const method=mode.toLowerCase();
 if(!Object.hasOwn(travelModes,method))throw Error('Choose car, motorcycle, walk, cycle, metro, bus, train or flight.');
 let h=Number(hours);
 if(h>23||Number(mins)>59||(suffix&&(h<1||h>12)))throw Error('Check the arrival time.');
 if(suffix)h=h%12+(suffix.toLowerCase()==='pm'?12:0);
 return {start:target?null:pair[1],end:target?target[1]:pair[2],mode:travelModes[method],
   day:day.toLowerCase(),clock:'T'+String(h).padStart(2,'0')+':'+mins};
}

export function resolveRequest(request,from,to,now=Date.now()){
 if(!from||!to)throw Error('Choose both places first.');
 const {clock,day,mode}=request,zone=placeZone(to);
 const today=wallTime(now,zone).slice(0,10),midnight=Date.parse(today+'T00:00Z');
 const plus=days=>new Date(midnight+days*86400000).toISOString().slice(0,10);
 const weekday=week.indexOf(day);
 let date=today;
 if(day==='tomorrow')date=plus(1);
 else if(weekday>=0)date=plus((weekday-new Date(midnight).getUTCDay()+7)%7);
 else if(day&&day!=='today')date=day;
 // A named weekday means its next future occurrence in the destination zone.
 if(date===today&&(!day||weekday>=0)){
  const times=wallInstants(date+clock,zone);
  if(times.length&&times.every(t=>t<=now))date=plus(day?7:1);
 }
 const when=date+clock,instants=wallInstants(when,zone);
 if(!instants.length)throw Error('Check the date and time. This minute may be skipped by a clock change at the destination.');
 if(instants.every(t=>t<=now))throw Error('Choose a future arrival time.');
 return {from,to,mode,when};
}

function namedPlace(name,pins){
 const needle=norm(name);
 if(!needle)throw Error('Enter a place name or airport code.');
 return pins.find(p=>norm(p.name)===needle)||(!name.includes(',')&&airports().find(p=>norm(p.code)===needle));
}
function missing(name){
 return Error('No exact match for “'+name+'”. Try adding a country, saving a pin in My places, or using the address search below.');
}

// Synchronous entry point for saved pins and names already loaded in memory.
export function intent(text,pins=[],now=Date.now(),start=null){
 const request=parseRequest(text);
 function resolve(name){
  if(!name)return start;
  const named=namedPlace(name,pins);if(named)return named;
  const [label,country]=name.split(',').map(norm);
  const local=matches(name,'',100).filter(p=>p.keys.includes(norm(name)));
  const world=cityTargets().filter(p=>p.keys.includes(label)&&(!country||[norm(countryName(p.countryCode)),norm(p.countryCode),norm(p.state)].includes(country)));
  const rows=local.length?local:world;
  const options=rows.length?rows:stations.filter(s=>s.key===norm(name));
  if(!options.length)throw missing(name);
  if(options.length!==1)throw Error('Choose a unique city, station or saved name for “'+name+'”.');
  return options[0];
 }
 return resolveRequest(request,resolve(request.start),resolve(request.end),now);
}

async function choices(name,pins){
 const exact=namedPlace(name,pins);if(exact)return [exact];
 const key=norm(name.split(',')[0]);
 const matchesCity=p=>!p.code&&(p.keys.includes(key)||(p.alias&&norm(p.alias)===key));
 const [cities,local]=await Promise.all([
  globalSearch(name,{air:false,limit:100}).then(rows=>rows.filter(matchesCity)).catch(()=>null),
  loadBengaluru().then(data=>nearbyPlaces(data,name).filter(p=>norm(p.name)===norm(name))).catch(()=>[])
 ]);
 const stops=stations.filter(p=>p.key===norm(name));
 const options=[...(cities||[]),...stops,...local];
 if(!options.length&&cities===null)throw Error('Could not load the place index. Try again or use saved places.');
 if(!options.length)throw missing(name);
 return options.filter((p,i)=>options.findIndex(v=>p.lat===v.lat&&p.lon===v.lon)===i);
}

export async function requestOptions(text,pins=[],start=null){
 const request=parseRequest(text);
 if(!request.start&&!start)throw Error('Choose a starting place before using “Reach”, or type “Home to School by 8:30”.');
 const [from,to]=await Promise.all([request.start?choices(request.start,pins):[start],choices(request.end,pins)]);
 return {request,from,to};
}
