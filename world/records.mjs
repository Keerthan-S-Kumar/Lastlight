import {cityTargets,airports,countryName} from './world.mjs';
import {compareMargins} from './personal-model.mjs';
import {matches,norm,stations} from './india.mjs';
import {placeZone,wallTime,localStamp,resolveTime} from './time.mjs';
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
export function intent(text,pins=[],now=Date.now()){
 const pattern=/^(?:from\s+)?(.+?)\s+to\s+(.+?)\s+by\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?:\s+(today|tomorrow))?(?:\s+(?:by|via|on)\s+(car|motorcycle|scooter|metro|transit|foot|cycle|bicycle|walk|flight|plane|train))?$/i;
 const m=text.trim().toLowerCase().match(pattern);
 if(!m)throw Error('Use “Home to School by 8:30 am tomorrow by metro” or enter cities.');
 function resolve(name){
  const pin=pins.find(p=>norm(p.name)===norm(name));if(pin)return pin;
  const [label,country]=name.split(',').map(norm);
  const port=airports().find(p=>norm(p.code)===label);
  if(port&&!country)return port;
  const local=matches(name,'',100).filter(p=>p.keys.includes(norm(name)));
  const world=cityTargets().filter(p=>p.keys.includes(label)&&(!country||[norm(countryName(p.countryCode)),norm(p.countryCode),norm(p.state)].includes(country)));
  const rows=local.length?local:world;
  const options=rows.length?rows:stations.filter(s=>s.key===norm(name));
  if(options.length!==1)throw Error('Choose a unique city, station or saved name for “'+name+'”. You can also use map pins.');
  return options[0];
 }
 const from=resolve(m[1]),to=resolve(m[2]),zone=placeZone(to);
 let h=Number(m[3]),minutes=Number(m[4]||0);
 if(h>23||minutes>59||(m[5]&&(h<1||h>12)))throw Error('Check the arrival time.');
 if(m[5])h=h%12+(m[5]==='pm'?12:0);
 const day=wallTime(now,zone).slice(0,10),next=new Date(Date.parse(day+'T00:00Z')+86400000).toISOString().slice(0,10);
 const clock='T'+String(h).padStart(2,'0')+':'+String(minutes).padStart(2,'0');
 const today=resolveTime(day+clock,zone,now);
 const date=m[6]==='tomorrow'||(!m[6]&&today?.ms<=now)?next:day;
 const when=date+clock;
 if(!(resolveTime(when,zone,now)?.ms>now))throw Error('Choose a future time.');
 const mode=({flight:'flight',plane:'flight',train:'transit',metro:'transit',transit:'transit',motorcycle:'motorcycle',scooter:'motorcycle',foot:'walk',walk:'walk',cycle:'bike',bicycle:'bike'})[m[7]]||'drive';
 return {from,to,mode,when};
}
export function finish(active,at){
 if(!active||at<=active.started||at-active.started>4320*min)throw Error('Check the trip time. The maximum is 72 hours.');
 return {...active,at,actualMinutes:Math.max(1,Math.round((at-active.started)/min))};
}
export function metrics(rows){
 if(!rows.length)return null;
 const mean=fn=>rows.reduce((a,r)=>a+fn(r),0)/rows.length;
 return {onTime:Math.round(100*mean(r=>Number(r.at<=r.deadline))),error:mean(r=>Math.abs(r.actualMinutes-r.baseMinutes)).toFixed(1),within:Math.round(100*mean(r=>Number(r.actualMinutes<=r.plannedMinutes)))};
}
export function setupRecords({ends,choose,workspace,manualLogs,refresh,preview,showPins}){
 function read(){
  try{const v=JSON.parse(localStorage.getItem(key));if(Array.isArray(v?.trips)&&Array.isArray(v?.pins))return v}catch{}
  return {pins:[],trips:[],active:null};
 }
 let state=read(),control;
 function change(patch){
  const next={...state,...patch};
  try{localStorage.setItem(key,JSON.stringify(next))}catch{alert('Storage unavailable. Your changes could not be saved.');return false}
  state=next;draw();return true;
 }
 window.addEventListener('storage',e=>{if(e.key===key||!e.key){state=read();draw()}});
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
  if(change({pins:[{name,lat:p.lat,lon:p.lon},...state.pins]})){$('pin-name').value='';$('pin-note').textContent='Saved on this device.';drawPins()}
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
 $('intent').onsubmit=e=>{
  e.preventDefault();
  try{
   const {from,to,mode,when}=intent($('request').value,state.pins);preview(from,to,mode,when);
   $('intent-result').textContent=from.name+' to '+to.name+' · '+label(mode)+' · '+when.replace('T',' ')+'. Check the pins and plan below.';
  }catch(e){$('intent-result').textContent=e.message}
 };
 function controls(box,plan){
  const actions=el('div',null,'record-actions');box.append(actions);
  control=()=>{
   actions.replaceChildren();
   if(state.active)actions.append(button('Trip in progress · Open log',()=>workspace.open('history')));
   else actions.append(button('Start trip',()=>{
    if(Date.now()>=plan.deadline){alert('This deadline has passed. Plan again.');return}
    if(change({active:{...plan,started:Date.now()}}))workspace.open('history');
   }));
   actions.append(button('Add to calendar',()=>saveFile(calendar(plan),'text/calendar','Lastlight.ics')));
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
   card.append(el('h3','In progress · '+label(active.mode)),el('p','Started '+localStamp(active.started,active.zone)+' · Deadline '+localStamp(active.deadline,active.zone)),actions);host.append(card);
  }
  const rows=state.trips,stats=metrics(rows),card=el('article',null,'info-card');
  card.append(el('h3',stats?stats.onTime+'% on time · '+rows.length+' tracked':'Track a trip'));
  card.append(el('p',stats?stats.error+' min mean absolute duration error · '+stats.within+'% within planned duration including reserves.':'Tap Start trip on a departure, then Arrived here. Only timing and mode are recorded. Single-mode road trips inform future margins.'));
  if(rows.length){
   const details=el('details');details.append(el('summary','Review or correct trips'));
   for(const r of rows){
    const row=el('div',null,'log-entry'),actions=el('div',null,'record-actions');
    actions.append(button('Edit',()=>{
     const n=Number(prompt('Actual duration in minutes',r.actualMinutes));if(!n)return;
     if(!Number.isInteger(n)||n<1||n>4320||r.started+n*min>Date.now()+min){alert('Enter a completed duration between 1 and 4,320 minutes.');return}
     if(change({trips:rows.map(x=>x===r?finish(r,r.started+n*min):x)}))refresh();
    }),button('Delete',()=>{if(change({trips:rows.filter(x=>x!==r)}))refresh()}));
    row.append(el('span',label(r.mode)+' · '+localStamp(r.started,r.zone)+' · '+Math.ceil(r.baseMinutes)+' min expected / '+r.actualMinutes+' actual · '+(r.at<=r.deadline?'On time':'Late')),actions);details.append(row);
   }
   card.append(details);
  }
  const review=el('details'),data=compareMargins([...samples(),...manualLogs()]);
  review.append(el('summary','Does my personal margin help?'));
  review.append(el('p',data?'Using only earlier observations, the personal margin covered '+data.learnedCovered+' of '+data.count+' durations. The default covered '+data.defaultCovered+'. Personal margins averaged '+Math.abs(data.extra)+' min '+(data.extra<0?'less':'more')+' than the default.':'Record at least seven comparable trips in one mode to compare your personal margin with the default.'));
  review.append(el('p','This replays the Extra margin setting against actual durations. It excludes manual delay reserves and whole public transport journeys. Small samples can be misleading.'));
  card.append(review);
  card.append(button('Export timing data',()=>saveFile(JSON.stringify({trips:state.trips,manual:manualLogs()},null,2),'application/json','Lastlight-trips.json')));
  host.append(card);
 }
 function samples(){return state.trips.filter(r=>['walk','drive','bike','motorcycle'].includes(r.mode)&&r.actualMinutes>=2)}
 draw();
 return {controls,samples,draw};
}
