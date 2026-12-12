import {airSearch,airports,nearestAirports,preferredAirport,distance} from './world.mjs';
import {placeZone,resolveTime,localStamp,wallTime} from './time.mjs';
import {roadRoute} from './providers.mjs';
import {predictAllowance} from './personal-model.mjs';
const minute=60000,rad=Math.PI/180,$=id=>document.getElementById(id);
export const durationLabel=n=>(n>=60?Math.floor(n/60)+' h ':'')+(Math.round(n)%60)+' min';
export function arc(a,b){
 const cart=p=>[Math.cos(p.lat*rad)*Math.cos(p.lon*rad),Math.cos(p.lat*rad)*Math.sin(p.lon*rad),Math.sin(p.lat*rad)];
 const u=cart(a),v=cart(b),angle=distance(a,b)/6371;
 if(angle<1e-8)return [[a.lon,a.lat],[b.lon,b.lat]];
 if(Math.PI-angle<1e-6)return [];
 return Array.from({length:129},(_,i)=>{
  const s=Math.sin((1-i/128)*angle),t=Math.sin(i/128*angle);
  const [x,y,z]=u.map((c,j)=>c*s+v[j]*t);
  return [Math.atan2(y,x)/rad,Math.atan2(z,Math.hypot(x,y))/rad];
 });
}
export function airTimeline({depart,arrive,deadline,access,exit,checkin,bags,delay=0}){
 if(![depart,arrive,deadline,access,exit,checkin,bags,delay].every(Number.isFinite)||Math.min(access,exit,checkin,bags,delay)<0)throw Error('Check the times and allowances.');
 if(arrive<=depart)throw Error('Landing must follow takeoff in absolute time. Check the dates and local time zones.');
 if(arrive-depart>72*60*minute)throw Error('The flight spans more than 72 hours. Check the dates.');
 const terminal=depart-checkin*minute,leave=terminal-(access+delay)*minute,finish=arrive+(bags+exit)*minute;
 return {leave,terminal,finish,slack:Math.floor((deadline-finish)/minute),duration:Math.ceil((finish-leave)/minute)};
}
function portTime(id,port){
 const stamp=resolveTime($(id).value,placeZone(port));
 if(!stamp)throw Error('Enter valid ticket dates and local times for both airports.');
 if(stamp.ambiguous)throw Error('This clock time occurs twice. Verify the offset on your ticket and use the multi-leg planner instead.');
 return stamp.ms;
}
function allowance(id,max){
 const n=$(id).valueAsNumber;
 if(!Number.isInteger(n)||n<0||n>max)throw Error('Enter a whole number of minutes between 0 and '+max+'.');
 return n;
}
export function createAirForm(ends,invalidate){
 const selected={from:null,to:null};
 let example=false;
 function set(side,port){
  selected[side]=port;
  $('air-'+side).value=port?.code||'';
  $('port-'+side).textContent=port?port.name+' · '+placeZone(port).replaceAll('_',' '):'Search by city or airport code';
  $('air-options-'+side).replaceChildren();
  $('ground-'+side).hidden=!!port&&ends[side]?.code===port.code;
 }
 function suggest(side){
  example=false;const endpoint=ends[side];
  const port=endpoint?.code?airports().find(p=>p.code===endpoint.code):endpoint?preferredAirport(endpoint)?.port:null;
  set(side,port&&distance(port,endpoint)<300?port:null);
  const input=$(side==='from'?'takeoff':'landing');
  input.value='';
  if(port)input.min=wallTime(Date.now()-86400000,placeZone(port));
  $('transfer-'+side).value='';
 }
 for(const side of ['from','to']){
  const q=$('air-'+side),slot=$('air-options-'+side);
  const options=()=>{
   slot.replaceChildren();
   const entries=q.value.trim()?airSearch(q.value,6):ends[side]?nearestAirports(ends[side],5).map(row=>row.port):[];
   for(const port of entries){
    const b=document.createElement('button');b.type='button';b.textContent=port.label;
    b.onclick=()=>{set(side,port);invalidate()};slot.append(b);
   }
   if(!entries.length)slot.textContent='No match. Search by three-letter airport code.';
  };
  q.oninput=()=>{
   selected[side]=null;$('port-'+side).textContent='Select an airport';options();
   const match=airports().find(p=>p.code===q.value.trim().toUpperCase());if(match)set(side,match);
  };
  q.onfocus=()=>{q.select();options()};
  q.onkeydown=e=>{if(e.key==='Escape')slot.replaceChildren();if(e.key==='Enter'){e.preventDefault();slot.querySelector('button')?.click()}};
  document.addEventListener('focusin',e=>{if(e.target!==q&&!slot.contains(e.target))slot.replaceChildren()});
 }
 $('air-form').oninput=e=>{
  if(['takeoff','landing','air-from','air-to'].includes(e.target.id))example=false;
  invalidate();
 };
 async function compute({deadline,delay,level,samples,opts}){
  const a=selected.from,b=selected.to;
  if(!a||!b||a.code===b.code)throw Error('Select two different airports using their codes.');
  const depart=portTime('takeoff',a),arrive=portTime('landing',b),checkin=allowance('airport-buffer',720),bags=allowance('baggage',720);
  if(arrive<=depart)throw Error('Landing must follow departure. Check the local dates on the ticket.');
  const origin=ends.from,destination=ends.to;
  async function ground(side,point,airport){
   if(point.code===airport.code||distance(point,airport)<.1)return {base:0,mins:0,label:'At airport',path:[]};
   const input=$('transfer-'+side);
   if(input.value!==''){
    const base=allowance(input.id,4320);return {base,mins:base,label:'Entered transfer',path:[]};
   }
   if(distance(point,airport)>500)throw Error('The selected airport is over 500 km from your endpoint. Choose a closer airport or enter transfer minutes.');
   try{
    const road=await roadRoute(...(side==='from'?[point,airport]:[airport,point]),'drive',opts);
    const base=Math.ceil(road.durationMinutes),reserve=predictAllowance(samples,{mode:'drive',baseMinutes:base,level}).minutes;
    return {base,mins:base+reserve,label:'Car · '+base+' min + '+reserve+' min reserve',path:road.geometry,gap:Math.max(0,...(road.snapMeters||[]).filter(Number.isFinite))};
   }catch(e){
    if(opts.signal.aborted)throw e;
    throw Error('Car estimate unavailable for '+airport.code+'. Enter your own transfer time in the Flight panel.');
   }
  }
  const access=await ground('from',origin,a),egress=await ground('to',destination,b);
  const result=airTimeline({depart,arrive,deadline,access:access.mins,exit:egress.mins,checkin,bags,delay});
  const rows=[
   [access.label+' · to '+a.code,access.mins+' min'],
   ['At '+a.code+' · '+checkin+' min before flight',localStamp(result.terminal,placeZone(a))],
   ['Takeoff · '+a.code,localStamp(depart,placeZone(a))],
   ['Landing · '+b.code,localStamp(arrive,placeZone(b))],
   ['Airport exit · '+bags+' min',localStamp(arrive+bags*minute,placeZone(b))],
   [egress.label+' · from '+b.code,egress.mins+' min'],
   ['Estimated destination arrival',localStamp(result.finish,placeZone(destination))]
  ];
  return {...result,depart,arrive,rows,example,gap:Math.max(access.gap||0,egress.gap||0),airportPoints:[a,b],groundPaths:[access.path,egress.path],base:access.base+egress.base+(arrive-depart)/minute+bags+checkin,
   geometry:arc(a,b),title:a.code+' to '+b.code+' · '+durationLabel((arrive-depart)/minute)+' in transit',
   routeKm:Math.round(distance(a,b)),usedRoad:!!(access.path.length||egress.path.length)};
 }
 return {suggest,compute,markExample(){example=true}};
}
