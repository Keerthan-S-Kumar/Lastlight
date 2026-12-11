import {STATIONS,pathsBetween,exampleServices} from '../transit/network.mjs';
import {loadTransit} from '../transit/feeds.mjs';
import {predictRide} from '../model/reliability.mjs';
import {renderMap} from './map.mjs';
import {MINUTE,clock,fullClock,localDateTime,parseBostonDate} from '../planner/time.mjs';
import {margins,planJourneys} from '../planner/routes.mjs';

const $=id=>document.getElementById(id);
const station=new Map(STATIONS.map(s=>[s.id,s]));
const name=id=>station.get(id)?.name||id;
const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const presentTime=ms=>'<time datetime="'+new Date(ms).toISOString()+'">'+safe(clock(ms))+'</time>';
const kind={live:'Live prediction',mixed:'Live + timetable',schedule:'Timetable',example:'Illustrative'};
const feedNames={predictions:'Train predictions',schedules:'Published timetable',alerts:'Service alerts'};
const niceState=s=>String(s||'unavailable').replaceAll('-',' ');
const dateLimit=24*60*MINUTE;
const selectOptions=STATIONS.map(s=>'<option value="'+safe(s.id)+'">'+safe(s.name)+' · '+safe(s.lines.join(' / '))+'</option>').join('');
for(const id of ['origin','destination'])$(id).innerHTML=selectOptions;
$('origin').value='place-harsq';$('destination').value='place-pktrm';
const ahead=mins=>localDateTime(Math.ceil((Date.now()+mins*MINUTE)/MINUTE)*MINUTE);
$('deadline').value=ahead(90);
let requestId=0,active=null,index=0,controller=null,pending=false;
function read(){
 const now=Date.now(),deadline=parseBostonDate($('deadline').value,now);
 return {from:$('origin').value,to:$('destination').value,deadline,now,walkIn:$('walk-in').valueAsNumber,walkOut:$('walk-out').valueAsNumber,margin:document.querySelector('[name=margin]:checked').value};
}
function validate(c){
 if(c.from===c.to)return 'Choose two different stations.';
 if(!Number.isFinite(c.deadline))return 'Enter a valid Boston date and time. The spring clock change skips one local hour.';
 if(c.deadline<=c.now)return 'Choose an arrival deadline in the future.';
 if(c.deadline-c.now>dateLimit+MINUTE)return 'Choose a deadline within the next 24 hours.';
 if(![c.walkIn,c.walkOut].every(n=>Number.isInteger(n)&&n>=0&&n<=60))return 'Each walk can be between 0 and 60 whole minutes.';
 return '';
}
function map(path){
 const c=read(),legs=path?.legs||pathsBetween(c.from,c.to)[0]?.legs||[];
 renderMap($('route-map'),legs.map(l=>l.stops));
 $('map-caption').textContent=name(c.from)+' to '+name(c.to);
}
function progress(text){
 $('feed-badge').textContent=text;$('feed-badge').dataset.state='idle';
}
function reset(){
 requestId++;controller?.abort();controller=null;pending=false;active=null;index=0;
 $('watch').checked=false;$('result-actions').hidden=true;$('form-error').textContent='';
 $('answer').innerHTML='<div class="empty-state">Find a departure for these journey settings.</div>';
 $('status-detail').innerHTML='<p>No feed request for these settings.</p>';progress('Settings changed');
 $('plan-button').textContent='Find my departure';$('walk-summary').textContent=$('walk-in').value+' min before · '+$('walk-out').value+' min after';map();
}
$('plan-form').addEventListener('input',reset);
$('swap').onclick=()=>{const a=$('origin').value;$('origin').value=$('destination').value;$('destination').value=a;reset()};
for(const b of document.querySelectorAll('[data-offset]'))b.onclick=()=>{$('deadline').value=ahead(+b.dataset.offset);reset()};
function feedBadge(data,mode){
 if(mode==='example')return ['Example timetable','example'];
 if(data.services.some(s=>s.source==='live'||s.source==='mixed'))return ['Live predictions + timetable','live'];
 if(data.services.length)return ['Timetable only','schedule'];
 if(data.status?.schedules?.state==='unavailable'&&data.status?.predictions?.state==='unavailable')return ['Feeds unavailable','offline'];
 return ['No matching trains','schedule'];
}
function feedDetails(data,mode){
 if(mode==='example'){
  $('status-detail').innerHTML='<p>Example trains are generated from illustrative headways. Use Find my departure to request the MBTA feeds.</p>';return;
 }
 const lines=Object.entries(feedNames).map(([key,title])=>{
  const s=data.status?.[key];const stamp=Number.isFinite(s?.asOf)?' · '+fullClock(s.asOf):'';
  return '<li><strong>'+safe(title)+'</strong><span>'+safe(niceState(s?.state)+stamp+(s?.clock==='retrieved'?' (retrieval time)':'')+(s?.message?' · '+s.message:''))+'</span></li>';
 }).join('');
 const alerts=data.alerts||[];
 const details=alerts.length?alerts.map(a=>'<li>'+safe(a.title||a.effect||'Service alert')+'</li>').join(''):'<li>'+(data.status?.alerts?.state==='unavailable'?'Alert status unavailable. Check MBTA before travel.':'No matching alert returned for this journey.')+'</li>';
 $('status-detail').innerHTML='<ul class="data-rows">'+lines+'</ul><h3>Alerts affecting this search</h3><ul>'+details+'</ul><a href="https://www.mbta.com/alerts/subway" rel="noreferrer">Official MBTA service alerts</a>';
}
function actionButtons(mode){
 $('result-actions').hidden=false;$('refresh').hidden=mode==='example';$('watch').closest('label').hidden=mode==='example';
 $('save-trip').textContent='Save this commute';
}
function show(){
 const {plan,c,data,mode}=active,chosen=plan.choices[index],[badge,state]=feedBadge(data,mode);
 $('feed-badge').textContent=badge;$('feed-badge').dataset.state=state;feedDetails(data,mode);actionButtons(mode);
 if(!chosen){
  const none=data.services.length===0;
  const title=none?'No usable trains returned':'No departure meets this deadline';
  const msg=none?(state==='offline'?'The live and schedule sources could not be reached. Retry the feed or explore an example trip.':'The feed returned no usable trains for these stations and times. Try a later deadline, refresh, or explore an example trip.'):'The available trains leave too little time for your walks, connections and selected delay allowance.';
  const cutoff=plan.nominal?' The latest timetable-only option leaves at '+clock(plan.nominal.leave)+'.':'';
  $('answer').innerHTML='<div class="empty-state"><h3>'+title+'</h3><p>'+safe(msg+cutoff)+'</p></div>';map();return;
 }
 const r=chosen,transfer=r.path.transfer,modelled=r.rides.every(t=>t.estimate.trained),some=r.rides.some(t=>t.estimate.trained);
 const title=mode==='example'?'Example departure':index?'Alternative departure':'Leave by';
 const difference=plan.nominal?Math.round((plan.nominal.leave-r.leave)/MINUTE):0;
 const timing=difference>0?difference+' min earlier than the latest timetable or feed option.':'Also the latest feasible option by feed times.';
 const legs=r.rides.map((ride,i)=>{
  const s=ride.service;
  const change=i&&transfer?'<li class="walk-step"><strong>'+safe(transfer.minutes+' min '+(transfer.kind==='street'?'outdoor walk':'station transfer'))+'</strong><span>'+safe(transfer.from===transfer.to?name(transfer.from):name(transfer.from)+' to '+name(transfer.to))+'</span></li>':'';
  const est=ride.estimate,round=v=>Number(v.toFixed(1));
  const modelNote=est.trained?'Historical ride estimate: typical '+round(est.p50Minutes)+' min · 90th percentile '+round(est.p90Minutes)+' min.':'Timetable allowance · '+(est.reason||'No matching historical observations.');
  const dest=s.arrivalSource==='projected'?' · arrival projected from timetable':'';
  return change+'<li class="train-step"><i class="rail '+safe(s.line.toLowerCase())+'"></i><div><strong>'+safe(name(s.from)+' to '+name(s.to))+'</strong><span>'+safe(s.line+' Line · '+(kind[s.source]||s.source)+dest)+'</span><span class="ride-model">'+safe(modelNote)+'</span></div><div class="time-stack">'+presentTime(s.departure)+'<small>to '+safe(clock(s.arrival))+'</small></div></li>';
 }).join('');
 const choices=plan.choices.slice(0,4).map((v,i)=>'<button type="button" data-choice="'+i+'" aria-pressed="'+(i===index)+'">'+safe(clock(v.leave))+'</button>').join('');
 const urgent=data.alerts?.length?'<p class="alert-strip"><a href="#sources" id="alerts-link">'+data.alerts.length+' matching service alert'+(data.alerts.length===1?'':'s')+' · Review before travel</a></p>':'';
 const modelLabel=modelled?'Historical model on every leg':some?'Historical model + timetable allowance':'Timetable allowance on this route';
 const deadlineText=fullClock(c.deadline);
 $('answer').innerHTML='<article class="result-card"><div class="result-top"><div><div class="eyebrow">'+title+'</div><div class="result-time">'+presentTime(r.leave)+'</div><p id="countdown"></p></div><div class="result-context"><strong>'+safe(name(c.from)+' to '+name(c.to))+'</strong><span>Deadline '+safe(deadlineText)+'</span><span>'+safe(timing)+'</span></div></div>'+
 '<div class="metric-grid"><div class="metric"><span>Planned door arrival</span><strong>'+presentTime(Math.ceil(r.final/MINUTE)*MINUTE)+'</strong></div><div class="metric"><span>Time before deadline</span><strong>'+Math.floor(r.slack)+' min</strong></div><div class="metric"><span>Connections</span><strong>'+(transfer?'1 transfer':'Direct')+'</strong></div></div>'+
 '<div class="itinerary"><h3>Journey steps</h3><ol><li class="walk-step"><strong>'+c.walkIn+' min walk</strong><span>To '+safe(name(c.from))+' platform</span></li>'+legs+'<li class="walk-step"><strong>'+c.walkOut+' min walk</strong><span>From '+safe(name(c.to))+' to your destination</span></li></ol></div>'+
 '<p class="estimate-note">'+safe(margins[c.margin].title+' · '+modelLabel)+'. Train times above are from the selected data source. Planned door arrival includes your delay allowance.</p>'+urgent+
 (plan.choices.length>1?'<div class="alternatives"><strong>Other leave times</strong><div>'+choices+'</div></div>':'')+'</article>';
 for(const btn of $('answer').querySelectorAll('[data-choice]'))btn.onclick=()=>{index=+btn.dataset.choice;show()};
 const link=$('alerts-link');if(link)link.onclick=()=>{$('sources').open=true};
 map(r.path);tick();
}
async function search(mode,focus=false){
 const c=read(),error=validate(c);$('form-error').textContent=error;
 if(error){if(focus)$('form-error').scrollIntoView({block:'nearest'});return}
 const paths=pathsBetween(c.from,c.to),id=++requestId;controller?.abort();controller=new AbortController();pending=true;
 progress(mode==='example'?'Building example':'Checking MBTA…');
 $('plan-button').textContent='Find my departure';$('refresh').disabled=true;
 if(focus){$('results').focus({preventScroll:true});$('results').scrollIntoView({behavior:'smooth',block:'start'})}
 if(mode==='example')$('watch').checked=false;
 if(!active||active.mode!==mode){
  $('result-actions').hidden=true;$('answer').innerHTML='<div class="empty-state" role="status">'+(mode==='example'?'Building example…':'Checking trains, schedules and alerts…')+'</div>';
 }
 try{
  const data=mode==='example'?{services:exampleServices(paths,c),alerts:[],status:{}}:await loadTransit({paths,deadline:c.deadline,now:c.now,signal:controller.signal});
  if(id!==requestId)return;
  const plan=planJourneys({...c,now:Date.now(),paths,services:data.services,predict:predictRide});
  active={plan,c,data,mode};index=0;show();
 }catch(e){
  if(id!==requestId)return;
  active=null;progress('Unable to load');$('result-actions').hidden=true;$('watch').checked=false;
  $('answer').innerHTML='<div class="empty-state"><h3>Could not prepare this journey</h3><p>Retry Find my departure, or choose Try example to explore the planner.</p></div>';
  $('status-detail').textContent=e.message||'Request failed.';
 }finally{if(id===requestId){pending=false;$('refresh').disabled=false}}
}
$('plan-form').onsubmit=e=>{e.preventDefault();search('live',true)};
$('example').onclick=()=>search('example',true);$('refresh').onclick=()=>search('live');
function tick(){
 const now=Date.now();$('zone-clock').textContent='Boston · '+clock(now)+' ET';
 if(!active)return;
 const ms=active.plan.choices[index]?.leave-now,here=$('countdown');
 if(here&&Number.isFinite(ms))here.textContent=ms>0?'Leave in '+Math.ceil(ms/MINUTE)+' min':'Departure time has passed';
}
setInterval(tick,10000);setInterval(()=>{if(!document.hidden&&$('watch').checked&&!pending&&active?.mode==='live'){if(active.c.deadline>Date.now())search('live');else{$('watch').checked=false;progress('Deadline passed')}}},60000);
const storageKey='lastlight.saved.v1';
function saved(){try{return JSON.parse(localStorage.getItem(storageKey)||'[]').filter(v=>station.has(v.from)&&station.has(v.to)&&/^\d\d:\d\d$/.test(v.time))}catch{return []}}
function writeSaved(items){try{localStorage.setItem(storageKey,JSON.stringify(items));return true}catch{return false}}
function savedList(){
 const entries=saved(),box=$('saved-list');box.replaceChildren();$('saved-section').hidden=!entries.length;
 for(const item of entries){
  const row=document.createElement('div'),load=document.createElement('button'),remove=document.createElement('button');row.className='saved-row';load.className='secondary';remove.className='text-button';
  load.textContent=name(item.from)+' to '+name(item.to)+' · '+item.time+' ET';remove.textContent='Remove';remove.setAttribute('aria-label','Remove '+load.textContent);
  load.onclick=()=>{
   $('origin').value=item.from;$('destination').value=item.to;$('walk-in').value=item.walkIn;$('walk-out').value=item.walkOut;
   for(const b of document.querySelectorAll('[name=margin]'))b.checked=b.value===item.margin;
   const now=Date.now(),today=localDateTime(now).slice(0,10),candidate=today+'T'+item.time;
   const tomorrow=new Date(Date.parse(today+'T12:00Z')+86400000).toISOString().slice(0,10);
   $('deadline').value=parseBostonDate(candidate,now)>now?candidate:tomorrow+'T'+item.time;reset();search('live',true);
  };
  remove.onclick=()=>{writeSaved(saved().filter(v=>v.key!==item.key));savedList()};row.append(load,remove);box.append(row);
 }
}
$('save-trip').onclick=()=>{
 if(!active)return;const {c}=active,time=localDateTime(c.deadline).slice(11);
 const entry={from:c.from,to:c.to,time,walkIn:c.walkIn,walkOut:c.walkOut,margin:c.margin},key=JSON.stringify(entry);
 const success=writeSaved([{...entry,key},...saved().filter(v=>v.key!==key)].slice(0,8));
 $('save-trip').textContent=success?'Commute saved':'Browser storage unavailable';savedList();
};
map();tick();savedList();search('live');

async function loadEvidence(){
 try{
  const response=await fetch('./model/model-card.json');
  if(!response.ok)return;
  const card=await response.json(),holdout=card.holdout;
  $('model-copy').textContent='Validation selects a boosted model or a time-of-day baseline for weekday rides on '+card.corridors+' directional station pairs. It uses Boston departure time and learns its uncertainty from later observations.';
  const evidence=document.createElement('div');evidence.className='model-report';
  const heading=document.createElement('strong');heading.textContent='Held-out performance';
  const detail=document.createElement('p');detail.textContent=holdout.observations.toLocaleString()+' test rides · Median prediction mean absolute error '+holdout.medianMAESeconds+' s · Time-of-day baseline '+holdout.timeOfDayBaselineMAESeconds+' s.';
  const cover=document.createElement('p');cover.textContent='The model’s 90th-percentile estimate covered '+(holdout.coverage['90']*100).toFixed(1)+'% of held-out rides. Sample period '+card.windowStart+' to '+card.windowEnd+'.';
  evidence.append(heading,detail,cover);$('evidence').append(evidence);
 }catch{/* Planning also works when the optional model report cannot be fetched. */}
}
loadEvidence();
