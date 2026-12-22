import {airSearch,airports,nearestAirports,preferredAirport,distance} from './world.mjs';
import {placeZone,localStamp,wallTime} from './time.mjs';
import {clockChoice} from './clock-choice.mjs';
import {connectionWindow,connectionRows,groundTransfer} from './connections.mjs';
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
function allowance(id,max){
 const n=$(id).valueAsNumber;
 if(!Number.isInteger(n)||n<0||n>max)throw Error('Enter a whole number of minutes between 0 and '+max+'.');
 return n;
}
export function createAirForm(ends,invalidate){
 const selected={from:null,to:null};
 const clocks={from:clockChoice($('takeoff'),'Takeoff',invalidate),to:clockChoice($('landing'),'Landing',invalidate)};
 const exampleTimes=new Set();
 const landingAtStop=clockChoice($('stop-land'),'First landing',invalidate);
 const leavingStop=clockChoice($('stop-leave'),'Connecting departure',invalidate);
 const stopPort=()=>airports().find(p=>p.code===$('stop-code').value.trim().toUpperCase());
 function clearStop(){
  for(const id of ['stop-code','stop-land','stop-leave'])$(id).value='';
  $('connection-box').open=false;syncClocks();invalidate();
 }
 $('stop-clear').onclick=clearStop;
 const timeInput=side=>$(side==='from'?'takeoff':'landing');
 function syncClocks(){
  const port=stopPort(),zone=port?placeZone(port):null;
  $('stop-name').textContent=zone?port.name+' · '+zone:$('stop-code').value?'Check the airport code.':'';
  landingAtStop.read(zone);leavingStop.read(zone);
  for(const side of ['from','to'])clocks[side].read(selected[side]?placeZone(selected[side]):null);
 }
 function set(side,port){
  if(selected[side]?.code!==port?.code)$('transfer-'+side).value='';
  selected[side]=port;
  $('air-'+side).value=port?.code||'';
  $('port-'+side).textContent=port?port.name+' · '+placeZone(port).replaceAll('_',' '):'Search by city or airport code';
  $('air-options-'+side).replaceChildren();
  $('ground-'+side).hidden=!!port&&ends[side]?.code===port.code;
  syncClocks();
 }
 function suggest(side){
  const endpoint=ends[side];
  const input=timeInput(side);
  exampleTimes.delete(input.id);
  input.value='';
  const port=endpoint?.code?airports().find(p=>p.code===endpoint.code):endpoint?preferredAirport(endpoint)?.port:null;
  set(side,port&&distance(port,endpoint)<300?port:null);
  input.min=port?wallTime(Date.now()-86400000,placeZone(port)):'';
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
   selected[side]=null;$('transfer-'+side).value='';$('port-'+side).textContent='Select an airport';options();
   const match=airports().find(p=>p.code===q.value.trim().toUpperCase());if(match)set(side,match);
  };
  q.onfocus=()=>{q.select();options()};
  q.onkeydown=e=>{if(e.key==='Escape')slot.replaceChildren();if(e.key==='Enter'){e.preventDefault();slot.querySelector('button')?.click()}};
  document.addEventListener('focusin',e=>{if(e.target!==q&&!slot.contains(e.target))slot.replaceChildren()});
 }
 for(const side of ['from','to'])$('transfer-mode-'+side).onchange=()=>{
  $('transfer-'+side).value='';invalidate();
 };
 $('air-form').oninput=e=>{
  exampleTimes.delete(e.target.id);syncClocks();
  invalidate();
 };
 function validate(){
  const a=selected.from,b=selected.to;
  if(!a||!b||a.code===b.code)throw Error('Select two different airports using their codes.');
  const depart=clocks.from.requireTime(placeZone(a)).ms,arrive=clocks.to.requireTime(placeZone(b)).ms;
  if(arrive<=depart)throw Error('Landing must follow departure. Check the local dates on the ticket.');
  if(depart<=Date.now())throw Error('Takeoff has passed. Check the ticket date and departure airport.');
  let stop,connection;
  if($('stop-code').value.trim()||$('stop-land').value||$('stop-leave').value){
   $('connection-box').open=true;
   const port=stopPort();
   if(!port||port.code===a.code||port.code===b.code)throw Error('Choose a connecting airport different from the other two.');
   const zone=placeZone(port);
   stop={port,landing:landingAtStop.requireTime(zone).ms,takeoff:leavingStop.requireTime(zone).ms};
   connection=connectionWindow(depart,arrive,stop,allowance('stop-min',1440));
  }
  return {a,b,depart,arrive,stop,connection};
 }
 async function compute({deadline,delay,level,samples,opts}){
  const {a,b,depart,arrive,stop,connection}=validate(),checkin=allowance('airport-buffer',720),bags=allowance('baggage',720);
  const example=exampleTimes.size>0;
  const origin=ends.from,destination=ends.to;
  const ready=arrive+bags*minute,airportBy=depart-(checkin+delay)*minute;
  const segments=(stop?[[a,stop.port,depart,stop.landing],[stop.port,b,stop.takeoff,arrive]]:[[a,b,depart,arrive]])
   .map(([start,end,d,l])=>({airportPoints:[start,end],geometry:arc(start,end),depart:d,arrive:l,example,routeKm:Math.round(distance(start,end))}));
  const routeKm=segments.reduce((sum,leg)=>sum+leg.routeKm,0);
  airTimeline({depart,arrive,deadline,access:0,exit:0,checkin,bags,delay});
  async function ground(side,point,airport){
   if(point.code===airport.code||distance(point,airport)<.1)return {base:0,mins:0,label:'At airport',path:[]};
   const input=$('transfer-'+side);
   if(input.value!==''){
    const base=allowance(input.id,4320);if(!base)throw Error('Allow time to travel between your endpoint and '+airport.code+'.');return {base,mins:base,label:'Entered transfer',path:[]};
   }
   if(distance(point,airport)>500)throw Error('The selected airport is over 500 km from your endpoint. Choose a closer airport or enter transfer minutes.');
   const mode=$('transfer-mode-'+side).value||'drive';
   try{
    return await groundTransfer({side,point,airport,mode,boundary:side==='from'?airportBy:deadline,ready,level,samples,opts});
   }catch(e){
    if(opts.signal?.aborted)throw e;
    throw Error(airport.code+' transfer · '+e.message+' You can also enter minutes in the Flight panel.');
   }
  }
  const access=await ground('from',origin,a),egress=await ground('to',destination,b);
  const result=airTimeline({depart,arrive,deadline,access:access.mins,exit:egress.mins,checkin,bags,delay});
  const rows=[
   [access.label+' · to '+a.code,access.mins+' min'],...(access.rows||[]),
   ['At '+a.code+' · '+checkin+' min before flight',localStamp(result.terminal,placeZone(a))],
   ['Takeoff · '+a.code,localStamp(depart,placeZone(a))],
   ...(stop?connectionRows(stop,connection):[]),
   ['Landing · '+b.code,localStamp(arrive,placeZone(b))],
   ['Airport exit · '+bags+' min',localStamp(arrive+bags*minute,placeZone(b))],
   [egress.label+' · from '+b.code,egress.mins+' min'],...(egress.rows||[]),
   ['Estimated destination arrival',localStamp(result.finish,placeZone(destination))]
  ];
  return {...result,depart,arrive,rows,example,gap:Math.max(access.gap||0,egress.gap||0),airportPoints:[a,b],groundPaths:[access.path,egress.path],base:access.base+egress.base+(arrive-depart)/minute+bags+checkin,
   segments,connection,stop,routeKm,exitWait:egress.wait,destinationZone:placeZone(destination),transfers:[access,egress].filter(g=>g.credit),
   geometry:segments.flatMap(s=>s.geometry),title:[a.code,stop?.port.code,b.code].filter(Boolean).join(' to ')+' · '+durationLabel((arrive-depart)/minute)+' in transit',
   usedRoad:!!(access.road||egress.road)};
 }
 return {suggest,compute,validate,markExample(){clearStop();exampleTimes.add('takeoff');exampleTimes.add('landing');syncClocks()}};
}
