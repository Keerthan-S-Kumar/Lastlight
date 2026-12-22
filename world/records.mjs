import {stopWatch} from './assist.mjs';
import {requestOptions,resolveRequest} from './request.mjs';
export {intent} from './request.mjs';
import {compareMargins} from './personal-model.mjs';
import {norm} from './india.mjs';
import {tripTimes,reviewPanel} from './trip-review.mjs';
import {placeZone,wallInstants} from './time.mjs';
import {modes} from './itinerary.mjs';
const $=id=>document.getElementById(id), key='lastlight.personal.v2',min=60000;
const el=(tag,value,cls)=>{const n=document.createElement(tag);n.textContent=value||'';if(cls)n.className=cls;return n};
const button=(title,click)=>{const b=el('button',title,'quiet');b.type='button';b.onclick=click;return b};
const label=mode=>modes[mode]||({transit:'Public transport',custom:'Multi-leg'})[mode];
const iso=ms=>new Date(ms).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
export function calendar(plan,now=Date.now()){
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Lastlight//Journey//EN','BEGIN:VEVENT',
  'UID:'+plan.leave+'-'+plan.deadline+'@lastlight.local','DTSTAMP:'+iso(now),'DTSTART:'+iso(plan.leave),'DTEND:'+iso(plan.deadline),
  'SUMMARY:Leave for your trip','BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:Leave in 10 minutes','TRIGGER:-PT10M','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n');
}
function saveFile(content,mime,name){
 const a=el('a');a.href=URL.createObjectURL(new Blob([content],{type:mime}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
export function finish(active,at){
 if(!Number.isFinite(active?.started)||!Number.isFinite(at)||at<=active.started||at-active.started>4320*min)throw Error('Check the trip time. The maximum is 72 hours.');
 return {...active,at,actualMinutes:Math.max(1,Math.round((at-active.started)/min))};
}
export function metrics(rows){
 if(!rows.length)return null;
 const mean=fn=>rows.reduce((a,r)=>a+fn(r),0)/rows.length;
 return {onTime:Math.round(100*mean(r=>Number(r.at<=r.deadline))),error:mean(r=>Math.abs(r.actualMinutes-r.baseMinutes)).toFixed(1),within:Math.round(100*mean(r=>Number(r.actualMinutes<=r.plannedMinutes)))};
}
export function setupRecords({ends,choose,workspace,manualLogs,writeLogs,refresh,preview,showPins}){
 function read(){
  try{const v=JSON.parse(localStorage.getItem(key));if(Array.isArray(v?.trips)&&Array.isArray(v?.pins))return v}catch{}
  return {pins:[],trips:[],active:null};
 }
 let state=read(),control;
 function change(patch){
  const next={...state,...patch};
  try{localStorage.setItem(key,JSON.stringify(next))}catch{alert('Storage unavailable. Your changes could not be saved.');return false}
  if(patch.pins)resetRequest();
  state=next;draw();return true;
 }
 window.addEventListener('storage',e=>{if(e.key===key||!e.key){resetRequest();state=read();draw()}});
 $('saved-open').onclick=()=>{
  $('pin-note').textContent='';$('pin-side').replaceChildren();
  for(const side of ['from','to'])if(ends[side])$('pin-side').add(new Option((side==='from'?'Start':'End')+' · '+ends[side].name,side));
  $('pin-form').hidden=!ends.from&&!ends.to;drawPins();$('saved').showModal();
 };
 $('close-saved').onclick=()=>$('saved').close();
 $('pin-form').onsubmit=e=>{
  e.preventDefault();const name=$('pin-name').value.trim(),p=ends[$('pin-side').value];
  if(!norm(name)||!p)return;
  if(state.pins.some(r=>norm(r.name)===norm(name))){$('pin-note').textContent='Name already saved. Choose another or remove the existing place.';return}
  if(change({pins:[{name,lat:p.lat,lon:p.lon,zone:placeZone(p)},...state.pins]})){$('pin-name').value='';$('pin-note').textContent='Saved on this device.';drawPins()}
 };
 function drawPins(){
  const list=$('pins');list.replaceChildren();
  for(const p of state.pins){
   const row=el('article',null,'info-card'),actions=el('div',null,'record-actions');
   for(const side of ['from','to'])actions.append(button(side==='from'?'Start here':'End here',()=>{choose(side,p);$('saved').close()}));
   actions.append(button('Remove',()=>{change({pins:state.pins.filter(x=>x!==p)});drawPins()}));
   row.append(el('strong',p.name),actions);list.append(row);
  }
 }
 $('locate').onclick=()=>{
  const status=$('form-status');status.textContent='Locating your start…';
  if(!navigator.geolocation){status.textContent='Location is unavailable. Drop a pin instead.';return}
  const value=$('from-query').value;
  navigator.geolocation.getCurrentPosition(({coords})=>{
   if(value!==$('from-query').value)return;
   choose('from',{name:'My location',lat:coords.latitude,lon:coords.longitude});
  },()=>status.textContent='Could not get your location. Search or pin your start.',{timeout:10000,maximumAge:30000});
 };
 const input=$('request'),choices=$('intent-choices'),status=$('intent-result');
 let revision=0,pending=null;
 function resetRequest(){
  revision++;pending=null;choices.replaceChildren();status.textContent='';
 }
 input.oninput=resetRequest;
 function pickerFor(rows,title){
  if(rows.length===1)return ()=>rows[0];
  const field=el('label',title),select=el('select');
  select.required=true;
  select.add(new Option('Choose a place',''));
  rows.forEach((p,i)=>{
   const duplicate=rows.some(other=>other!==p&&other.label===p.label);
   const coordinates=duplicate?' · '+p.lat.toFixed(4)+', '+p.lon.toFixed(4):'';
   select.add(new Option((p.label||p.name)+coordinates,String(i)));
  });
  field.append(select);choices.append(field);
  return ()=>rows[select.value];
 }
 $('intent').onsubmit=async e=>{
  e.preventDefault();
  const job=++revision;
  try{
   if(!pending){
    status.textContent='Looking up places…';
    const {request,from,to}=await requestOptions(input.value,state.pins,ends.from);
    if(job!==revision)return;
    pending={request,start:pickerFor(from,'Which starting point?'),end:pickerFor(to,'Which destination?')};
    if(choices.childElementCount){
     status.textContent='Several places match. Choose the right one, then preview again.';
     choices.querySelector('select').focus();return;
    }
   }
   const {from,to,mode,when}=resolveRequest(pending.request,pending.start(),pending.end());
   const zone=placeZone(to),repeat=wallInstants(when,zone).length>1;
   resetRequest();
   try{preview(from,to,mode,when)}catch(error){status.textContent=error.message;return}
   status.textContent=(from.label||from.name)+' to '+(to.label||to.name)+' · '+label(mode)+' · '+when.replace('T',' ')+' in '+zone.replaceAll('_',' ')+'. '+
    (repeat?'Choose the UTC offset below. ': '')+(mode==='flight'?'Enter your ticket times below.':'Check the pins, then find your departure.');
  }catch(error){if(job===revision)status.textContent=error.message}
 };
 function controls(box,plan){
  const actions=el('div',null,'record-actions');box.append(actions);
  control=()=>{
   actions.replaceChildren();
   if(state.active)actions.append(button('Trip in progress · Open log',()=>workspace.open('history')));
   else{
    const start=button(Date.now()>plan.leave?'Log a late start':'Start trip',()=>{
     const started=Date.now();
     if(started>=plan.deadline){alert('This deadline has passed. Plan again.');return}
     if(change({active:{...plan,started}})){stopWatch();workspace.open('history')}
    });
    start.dataset.start='';actions.append(start);
   }
   if(plan.leave>=Date.now()){
    const add=button('Add to calendar',()=>saveFile(calendar(plan),'text/calendar','Lastlight.ics'));
    add.dataset.calendar='';actions.append(add);
   }
  };control();
 }
 function draw(){
  control?.();showPins(state.pins);
  const host=$('tracker'),active=state.active;
  const tab=document.querySelector('[data-view="history"]');tab.classList.toggle('recording',!!active);
  host.replaceChildren();
  if(active){
   const card=el('article',null,'info-card recording'),actions=el('div',null,'record-actions');
   actions.append(button('Arrived',()=>{
    try{const row=finish(active,Date.now());if(change({active:null,trips:[row,...state.trips].slice(0,500)}))refresh()}catch(e){alert(e.message)}
   }),button('Discard',()=>{if(confirm('Discard this trip?'))change({active:null})}));
   const times=tripTimes(active);
   card.append(el('h3','In progress · '+label(active.mode)),el('p','Planned departure · '+times.planned),el('p','Started · '+times.started),el('p','Deadline · '+times.deadline),actions);host.append(card);
  }
  const rows=state.trips,stats=metrics(rows),card=el('article',null,'info-card');
  card.append(el('h3',stats?stats.onTime+'% on time · '+rows.length+' tracked':'Track a trip'));
  card.append(el('p',stats?stats.error+' min mean absolute duration error · '+stats.within+'% within planned duration including reserves.':'Tap Start trip on a departure, then Arrived here. Timing, time zones and mode stay on this device. Single-mode road trips inform future margins.'));
  if(rows.length){
   card.append(reviewPanel(rows,label));
   const details=el('details');details.append(el('summary','Review or correct trips'));
   for(const r of rows){
    const row=el('div',null,'log-entry'),actions=el('div',null,'record-actions');
    actions.append(button('Edit',()=>{
     const n=Number(prompt('Actual duration in minutes',r.actualMinutes));if(!n)return;
     if(!Number.isInteger(n)||n<1||n>4320||r.started+n*min>Date.now()+min){alert('Enter a completed duration between 1 and 4,320 minutes.');return}
     if(change({trips:rows.map(x=>x===r?finish(r,r.started+n*min):x)}))refresh();
    }),button('Delete',()=>{if(change({trips:rows.filter(x=>x!==r)}))refresh()}));
    const times=tripTimes(r),info=el('div',null,'review-times');
    info.append(el('strong',label(r.mode)+' · '+(r.at<=r.deadline?'On time':'Late')),
     el('span','Leave by · '+times.planned),el('span','Started · '+times.started),
     el('span','Arrived · '+times.arrived),el('span','Deadline · '+times.deadline),
     el('span',Math.ceil(r.baseMinutes)+' min expected / '+r.actualMinutes+' actual'));
    row.append(info,actions);details.append(row);
   }
   card.append(details);
  }
  const review=el('details'),data=compareMargins([...samples(),...manualLogs()]);
  review.append(el('summary','Does my personal margin help?'));
  review.append(el('p',data?'Using only earlier observations, the personal margin covered '+data.learnedCovered+' of '+data.count+' durations. The default covered '+data.defaultCovered+'. Personal margins averaged '+Math.abs(data.extra)+' min '+(data.extra<0?'less':'more')+' than the default.':'Record at least seven comparable trips in one mode to compare your personal margin with the default.'));
  review.append(el('p','This replays the Extra margin setting against actual durations. It excludes whole public transport journeys and separate traffic estimates. It tests the general personal margin before time-of-day adjustments. Small samples can be misleading.'));
  card.append(review);
  card.append(button('Export timing data · unencrypted',()=>saveFile(JSON.stringify({trips:state.trips,manual:manualLogs()},null,2),'application/json','Lastlight-trips.json')));
  host.append(card);
 }
 function samples(){return state.trips.filter(r=>!r.external&&['walk','drive','bike','motorcycle'].includes(r.mode)&&r.actualMinutes>=2)}
 draw();
 const backups={
  get:()=>({trips:state.trips,manual:manualLogs(),pins:state.pins}),
  commit:next=>{
   const old=manualLogs();
   if(!writeLogs(next.manual))throw Error('Storage unavailable. No records were added.');
   if(!change({pins:next.pins,trips:next.trips})){
    writeLogs(old);throw Error('Could not save this backup. Check available browser storage.');
   }
   refresh();drawPins();
  }
 };
 return {controls,samples,draw,resetRequest,backups};
}
