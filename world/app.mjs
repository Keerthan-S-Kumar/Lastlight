import {exportCard} from './trip-card.mjs';
import {openFlightView} from './flight-view.mjs';
import {initWorld,picker,highlights,globalSearch,airports,where,localClock,distance,preferredAirport} from './world.mjs';
import {createAirForm,durationLabel} from './air.mjs';
import {demoStops,cityJumps} from './examples.mjs';
import {offerWeather} from './forecast.mjs';
import {initIndia,homeCity,closestNetwork,networks,journeyNetwork,searchIndia,liveCities,loadNetwork} from './india.mjs';
import {setupRecords} from './records.mjs';
import {setupWorkspace,eventCard} from './workspace.mjs';
import {nearbyRoadNotices} from './conditions.mjs';
import {metroNotices} from './bengaluru/notices.mjs';
import {predictAllowance,departureScenario} from './personal-model.mjs';
import {createAtlas} from './map.mjs';
import {workBack,cityTrips,modes} from './itinerary.mjs';
import {loadBengaluru,bengaluruRoute,inBengaluru,nearbyPlaces} from './bengaluru/planner.mjs';
import {searchPlaces,roadRoute,transitRoute,transitProvider,googleDirections} from './providers.mjs';
import {placeZone,wallTime,resolveTime,localStamp,shortTime} from './time.mjs';
const $=id=>document.getElementById(id),minute=60000;
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const option=(label,value)=>new Option(label,value);
const ends={from:null,to:null},placeJobs={from:0,to:0};
const box=$('answer'),logsKey='lastlight.legs.v1';
let deadlineEdited=false,activeJob=0,request=null,fromZone,toZone;
const atlas=createAtlas($('atlas'),{onPick:(side,p)=>choose(side,p)});
const workspace=setupWorkspace(atlas,(side,place)=>choose(side,place));
const air=createAirForm(ends,invalidate);
const flying=()=>$('travel-mode').value==='flight';
let displayLeave,currentCity=homeCity,networkKey,networkJob=0;
function syncNetwork(){
 const key=journeyNetwork(ends.from,ends.to)||closestNetwork(ends.from||ends.to||currentCity);
 if(networkKey===key)return;
 networkKey=key;workspace.setNetwork(key);const token=++networkJob;
 $('network').hidden=!key;atlas.setNetwork({patterns:[],stops:{}});
 if(key)loadNetwork(key).then(data=>{if(networkJob===token)atlas.setNetwork(data)}).catch(()=>{if(networkJob===token)$('network').hidden=true});
}
function setCity(place){
 deadlineEdited=false;$('intent-result').textContent='';
 const key=closestNetwork(place);currentCity={...place,network:key};
 const url=new URL(location.href);url.searchParams.set('city',place.id);history.replaceState(null,'',url);
 for(const h of document.querySelectorAll('.city-intro h1,.city-bar h1')){
  h.firstChild.nodeValue=place.code||place.name;
  h.classList.toggle('huge-title',!place.code&&place.name.length>19);h.title=place.name;h.classList.toggle('long-title',place.name.length>11);
 }
 const localName={Bengaluru:'ಬೆಂಗಳೂರು',Mumbai:'मुंबई',Delhi:'दिल्ली',Kolkata:'কলকাতা',Chennai:'சென்னை',Hyderabad:'హైదరాబాద్',Kochi:'കൊച്ചി',Ahmedabad:'અમદાવાદ',Pune:'पुणे',Jaipur:'जयपुर'}[place.name];
 document.querySelector('.local-name').textContent=(place.code?place.name+' · ':localName&&place.countryCode==='IN'?localName+' / ':'')+where(place);
 document.querySelector('.city-status').lastChild.nodeValue=place.code?' World atlas · Airport':' World atlas';
 $('change-town').textContent=place.code||place.name;
 workspace.focusCity(currentCity);
 $('blr-presets').hidden=key!=='bengaluru';$('rail-sample').hidden=true;
 ends.to=null;placeJobs.to++;$('to-query').value='';$('to-choices').replaceChildren();
 choose('from',place,false);setZone(placeZone(place));$('delay').value='0';
 $('travel-mode').value=place.code?'flight':'drive';$('when').value=wallTime(Date.now()+120*minute,placeZone(place));
 if(place.code){air.suggest('from');air.suggest('to')}
 worldSample(place,key);
 syncMode();invalidate();
 if(place.id===homeCity.id||place.geo===homeCity.id){preset('bengaluru');plan(false);return}
 if(!networks[key])return;
 const rail=$('rail-sample'),button=make('button','Try a Metro trip');
 rail.hidden=false;rail.replaceChildren(make('small',networks[key].name+' timetable'),button);
 button.onclick=async()=>{
  const here=currentCity;
  try{
   const data=await loadNetwork(key);if(here!==currentCity)return;
   const row=data.patterns.filter(r=>r[0]==='Metro').sort((a,b)=>b[4].length-a[4].length)[0]||data.patterns[0];
   const point=i=>{const [name,lat,lon]=data.stops[row[3][i][0]];return {name,lat,lon,countryCode:'IN'}};
   choose('from',point(0),false);choose('to',point(Math.min(6,row[3].length-1)),false);
   $('travel-mode').value='transit';$('delay').value='0';
   const now=Date.now(),zone='Asia/Kolkata';
   const times=[wallTime(now+90*minute,zone),...[0,1].map(d=>wallTime(now+d*86400000,zone).slice(0,11)+'14:30')];
   $('when').value=times.find(value=>{
    const cutoff=resolveTime(value,zone)?.ms;
    try{return cutoff>now&&bengaluruRoute(data,ends.from,ends.to,cutoff-12*minute).departure>now}catch{return false}
   })||times[0];
   syncMode();invalidate();plan();
  }catch{$('form-status').textContent='This timetable could not load. Try again.'}
 };
}
function worldSample(place,network){
 const group=$('world-sample');group.hidden=true;group.replaceChildren();
 if(network)return;
 if(place.geo==='4930956'){
  group.hidden=false;const link=make('a','Open Boston live rail');link.href='./boston.html';group.append(link);return;
 }
 const provider=transitProvider(place,place),pair=demoStops(provider);
 const point=place.code||place.countryCode==='AQ'?null:preferredAirport(place);
 if(!pair&&(!point||point.km>100))return;
 const route=pair||[place,point.port],button=make('button',pair?'Try transit':'Try airport drive');
 group.hidden=false;group.append(make('small',route[0].name+' to '+(route[1].code||route[1].name)),button);
 button.onclick=()=>{
  choose('from',route[0],false);choose('to',route[1],false);
  $('when').value=wallTime(Date.now()+(pair?180:120)*minute,toZone);
  $('travel-mode').value=pair?'transit':'drive';$('delay').value='0';syncMode();invalidate();plan();
 };
}
$('flight-example').onclick=()=>{
 const port=code=>airports().find(p=>p.code===code);
 const a=port('BLR'),b=port('LHR');
 if(!a||!b){$('form-status').textContent='The airport directory is still loading.';return}
 choose('from',a,false);choose('to',b,false);
 $('travel-mode').value='flight';syncMode();air.suggest('from');air.suggest('to');
 const takeoff=Date.now()+24*60*minute,landing=takeoff+635*minute;
 $('takeoff').value=wallTime(takeoff,fromZone);$('landing').value=wallTime(landing,toZone);
 $('when').value=wallTime(landing+120*minute,toZone);$('delay').value='0';$('airport-buffer').value=180;$('baggage').value=45;
 air.markExample();invalidate();$('form-status').textContent='Sample ticket only. Replace the times with your own before travelling.';
};
function zonePreview(){
 const zone=$('zone').value;if(!zone)return;
 const time=resolveTime($('when').value,zone)?.ms;
 const preview=$('zone-preview');preview.replaceChildren();
 const name=z=>z.split('/').at(-1).replaceAll('_',' ');
 preview.append(make('span','Deadline · '+name(zone)));
 if(time&&fromZone&&zone!==fromZone)preview.append(make('span',localStamp(time,fromZone)+' at origin'));
}
const zoneList=new Set(['UTC','Asia/Kolkata',...(Intl.supportedValuesOf?.('timeZone')||[])]);
function setZone(z){
 if(!zoneList.has(z))zoneList.add(z);
 if(!$('zone').options.length||![...$('zone').options].some(o=>o.value===z))$('zone').replaceChildren(...[...zoneList].sort().map(x=>option(x.replaceAll('_',' '),x)));
 $('zone').value=z;$('zone-label').textContent='Deadline time zone · '+z;
}
function isLocal(){return ends.from&&ends.to&&inBengaluru(ends.from)&&inBengaluru(ends.to)}
function ctrlGoogle(){
 const a=$('maps-link');if(!ends.from||!ends.to||Math.abs(ends.from.lat-ends.to.lat)+Math.abs(ends.from.lon-ends.to.lon)<.00001){a.removeAttribute('href');return}
 const mode=$('travel-mode').value;
 if(mode==='custom'||mode==='flight'){const u=new URL('https://www.google.com/maps/search/');u.search=new URLSearchParams({api:'1',query:ends.to.lat+','+ends.to.lon});a.href=u.href;a.textContent='Destination in Google Maps'}
 else {a.href=googleDirections(ends.from,ends.to,mode);a.textContent='Open in Google Maps'}
}
function invalidate(){
 activeJob++;request?.abort();request=null;$('trip-chip').hidden=true;$('board').hidden=true;$('plan').disabled=false;$('form-status').textContent='';
 $('map-note').textContent='Choose a mode and plan to see the route.';ctrlGoogle();syncNetwork();zonePreview();atlas.show(ends);
}
function choose(side,p,auto=true){
 placeJobs[side]++;ends[side]=p;if(flying())air.suggest(side);$(side+'-query').value=p.name;$(side+'-choices').replaceChildren();
 if(side==='to'){
  const previousZone=$('zone').value;
  toZone=placeZone(p);setZone(toZone);
  if(auto&&previousZone!==toZone&&!deadlineEdited)$('when').value=wallTime(Date.now()+(flying()?1440:120)*minute,toZone)
 }else {fromZone=placeZone(p);workspace.setZone(fromZone)}
 if(auto){for(const b of document.querySelectorAll('[data-city]'))b.setAttribute('aria-pressed','false');invalidate()}
 $('city-context').textContent=isLocal()?'Bengaluru, India':(ends.to?.name || ends.from?.name || 'World map');
}
async function find(side){
 const q=$(side+'-query').value.trim(),slot=$(side+'-choices'),version=++placeJobs[side];
 if(q.length<2){slot.textContent='Enter two or more characters, or drop a map pin.';return}
 slot.textContent='Finding places…';
 const blr=await loadBengaluru().then(d=>nearbyPlaces(d,q)).catch(()=>[]);
 const india=searchIndia(q,networkKey),world=await globalSearch(q,{limit:7}).catch(()=>[]);
 const stations=networkKey==='bengaluru'?[...blr.slice(0,3),...india,...blr.slice(3)]:[...india,...blr];
 if(placeJobs[side]!==version)return;
 const sorted=[...world.slice(0,1),...stations.filter(p=>p.network===networkKey||networkKey==='bengaluru'&&!p.keys).slice(0,3),...world,...stations];
 const local=sorted.filter((p,i)=>sorted.findIndex(v=>v.lat===p.lat&&v.lon===p.lon&&v.name===p.name)===i);
 function display(list,msg=''){
  if(placeJobs[side]!==version)return;
  slot.replaceChildren();for(const p of list.slice(0,10)){
   const b=make('button',p.label||p.name);b.onclick=()=>choose(side,p);slot.append(b);
  }
  if(msg)slot.append(make('p',msg));
 }
 if(local.length)display(local);
 try{const global=await searchPlaces(q,{bias:currentCity});const all=[...local.slice(0,7),...global];display(all,all.length?'':'No match. Try city and country, coordinates, or a map pin.')}
 catch{display(local,local.length?'Showing local search results.':'Place search is unavailable. Enter coordinates or choose a pin on the map.')}
}
for(const side of ['from','to']){
 $(side+'-query').oninput=()=>{placeJobs[side]++;ends[side]=null;$(side+'-choices').replaceChildren();for(const b of document.querySelectorAll('[data-city]'))b.setAttribute('aria-pressed','false');invalidate()};
 $(side+'-query').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();find(side)}};
 $(side+'-search').onclick=()=>find(side);$('pick-'+side).onclick=()=>atlas.pick(side);
}
$('swap').onclick=()=>{if(!ends.from||!ends.to)return;const a=ends.from;choose('from',ends.to);choose('to',a)};
function legRow(mode='bus',time=25){
 const row=make('div',undefined,'leg'),sel=make('select'),duration=make('input'),del=make('button','Remove');
 sel.setAttribute('aria-label','Leg mode');sel.append(...Object.entries(modes).map(([k,v])=>option(v,k)));sel.value=mode;
 duration.type='number';duration.min=1;duration.max=4320;duration.value=time;duration.setAttribute('aria-label','Duration in minutes');
 del.onclick=()=>{row.remove();invalidate()};row.append(sel,duration,del);$('legs').append(row);
}
$('add-leg').onclick=()=>{legRow();invalidate()};$('legs').oninput=invalidate;
const custom=()=>$('travel-mode').value==='custom';
function syncMode(){
 if(flying()&&$('air-form').hidden){air.suggest('from');air.suggest('to')}
 $('air-form').hidden=!flying();$('custom').hidden=!custom();ctrlGoogle();
 for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===$('travel-mode').value));
}
const modeButtons=[...document.querySelectorAll('.modes [data-mode]')];
let modeHintTimer;
function hideModeHints(){
 clearTimeout(modeHintTimer);
 for(const button of modeButtons)delete button.dataset.hint;
}
for(const [index,button] of modeButtons.entries()){
 button.onclick=()=>{
  if($('travel-mode').value===button.dataset.mode)return;
  $('travel-mode').value=button.dataset.mode;syncMode();invalidate();
  for(const preset of document.querySelectorAll('[data-city]'))preset.setAttribute('aria-pressed','false');
 };
 button.onpointerenter=()=>{delete button.dataset.dismissed};
 button.onfocus=()=>{delete button.dataset.dismissed};
 button.onpointerup=event=>{
  if(event.pointerType!=='touch')return;
  hideModeHints();button.dataset.hint='';modeHintTimer=setTimeout(hideModeHints,1400);
 };
 button.onkeydown=event=>{
  if(event.key==='Escape'){hideModeHints();button.dataset.dismissed='';return}
  const next={ArrowRight:index+1,ArrowLeft:index-1,Home:0,End:modeButtons.length-1}[event.key];
  if(next===undefined)return;
  event.preventDefault();const target=modeButtons[(next+modeButtons.length)%modeButtons.length];target.focus();target.click();
 };
}
$('travel-mode').onchange=()=>{syncMode();invalidate()};$('when').oninput=()=>{deadlineEdited=true;invalidate()};$('margin').onchange=invalidate;
$('delay').onchange=invalidate;
$('zone').onchange=()=>{setZone($('zone').value);invalidate()};
function preset(id){
 deadlineEdited=false;
 $('delay').value='0';const item=cityTrips[id];choose('from',item.from,false);choose('to',item.to,false);$('travel-mode').value=item.mode;
 let deadline=Date.now()+(id==='airport'?210:90)*minute;
 const wall=wallTime(deadline,toZone);$('when').value=wall.slice(11,13)<'06'?wall.slice(0,11)+'08:30':wall;
 for(const b of document.querySelectorAll('[data-city]'))b.setAttribute('aria-pressed',String(b.dataset.city===id));
 syncMode();invalidate();
}
for(const b of document.querySelectorAll('[data-city]'))b.onclick=()=>preset(b.dataset.city);
function logs(){return [...manualLogs(),...records.samples()]}
function manualLogs(){try{const list=JSON.parse(localStorage.getItem(logsKey)||'[]');return Array.isArray(list)?list:[]}catch{return []}}
function writeLogs(list){try{localStorage.setItem(logsKey,JSON.stringify(list));return true}catch{return false}}
function showLogs(){
 records.draw();const data=manualLogs();$('sample-count').textContent=data.length+' recorded';const list=$('log-list');list.replaceChildren();
 for(const row of data){const line=make('div',undefined,'log-entry'),remove=make('button','Remove','quiet');line.append(make('span',modes[row.mode]+' · '+row.baseMinutes+' min expected / '+row.actualMinutes+' min actual'),remove);
  remove.onclick=()=>{if(writeLogs(manualLogs().filter(v=>v.at!==row.at))){showLogs();invalidate()}else $('log-status').textContent='Browser storage unavailable.'};list.append(line)}
}
$('log-mode').append(...Object.entries(modes).filter(([k])=>k!=='transfer').map(([k,v])=>option(v,k)));
$('log-form').onsubmit=e=>{e.preventDefault();const row={mode:$('log-mode').value,baseMinutes:$('log-base').valueAsNumber,actualMinutes:$('log-actual').valueAsNumber,at:Date.now()};
 if(![row.baseMinutes,row.actualMinutes].every(n=>Number.isInteger(n)&&n>0&&n<=4320))return;
 if(!writeLogs([row,...manualLogs()].slice(0,500))){$('log-status').textContent='Browser storage unavailable.';return}
 $('log-status').textContent='Saved on this device.';$('log-base').value='';$('log-actual').value='';showLogs();invalidate();
};
function line(left,right){const div=make('div',undefined,'result-line');div.append(make('span',left),make('span',right));return div}
function link(text,url){const a=make('a',text);a.href=url;a.target='_blank';a.rel='noopener';return a}
function showResult(plan,zone,deadline,source,detail,steps,geometry){
 displayLeave=plan.leave;$('trip-chip').hidden=false;$('chip-time').textContent=shortTime(Math.floor(plan.leave/minute)*minute,fromZone);
 const hero=make('div',undefined,'result-hero'),left=make('div'),right=make('div');left.append(make('p','Leave by','kicker'),make('h3',shortTime(Math.floor(plan.leave/minute)*minute,fromZone),'big-time'),make('p',localStamp(plan.leave,fromZone),'subtle'));
 right.append(make('strong',ends.from.name+' to '+ends.to.name),make('p','Arrival deadline · '+localStamp(deadline,zone),'subtle'));hero.append(left,right);box.append(hero);
 if(!plan.example&&(!plan.finish||plan.finish<=deadline))records.controls(box,{predictedAt:Date.now(),level:$('margin').value,delayMinutes:Number($('delay').value),mode:$('travel-mode').value,baseMinutes:plan.base,leave:plan.leave,deadline,zone,plannedMinutes:((plan.finish||deadline)-plan.leave)/minute});
 const snapshot={origin:ends.from.name,destination:ends.to.name,fromZone,zone,leave:plan.leave,deadline,source,detail,
  steps:steps.map(row=>[...row.children].map(v=>v.textContent)),geometry,
  extra:[plan.example?'Sample only.':'',plan.finish?'Estimated arrival '+localStamp(plan.finish,toZone)+'. '+(plan.slack<0?'Misses the deadline.':''):'',
   $('delay').value!=='0'?$('delay').value+' minutes of known delay reserved.':''].filter(Boolean).join(' '),
  credit:plan.credit||'© OpenStreetMap contributors · FOSSGIS'};
 const download=make('button','Save offline trip card','quiet');
 download.title='Downloads a file with your trip details on this device';download.onclick=()=>exportCard(snapshot);
 const status=make('p',null,'countdown');
 const update=()=>{
  const left=Math.floor((plan.leave-Date.now())/minute);
  status.textContent=left<0?'Departure has passed · Replan for a later time':left===0?'Leave now':'Leave in '+durationLabel(left);
  status.classList.toggle('late',left<0);
 };
 update();box.append(status,download);clearInterval(showResult.timer);showResult.timer=setInterval(update,15000);
 if(fromZone!==zone)box.append(make('p','Departure in '+fromZone.replaceAll('_',' ')+' · Deadline in '+zone.replaceAll('_',' '),'result-note'));
 box.append(make('p',source+' · '+detail,'result-note'),...steps);atlas.show({...ends,geometry,airports:plan.airportPoints,ground:plan.groundPaths});$('map-note').textContent=geometry.length?source+' · '+(journeyNetwork(ends.from,ends.to)&&$('travel-mode').value==='transit'?'transit stops linked in order':'route view'):'Start and destination pins. Legs use your entered durations.';
}
function offerManual(message){
 box.append(make('h3','Plan this connection'),make('p',message,'result-note'));
 const a=link('Check transit on Google Maps',googleDirections(ends.from,ends.to,'transit')),b=make('button','Enter my legs','quiet');b.onclick=()=>{$('travel-mode').value='custom';syncMode();invalidate();workspace.open('journey');$('custom').querySelector('select')?.focus()};
 box.append(a,document.createTextNode('  '),b,make('p','Set the arrival deadline again when opening Google Maps.','result-note'));
}
function scenario(result,mode,delayMinutes,deadline,zone){
 const panel=make('details',null,'scenario'),title=make('summary','What if I leave earlier or later?');
 const range=make('input'),value=make('output'),body=make('div'),samples=logs(),originZone=fromZone;
 range.type='range';range.min=-30;range.max=30;range.step=1;range.value=0;
 range.setAttribute('aria-label','Change departure by minutes');
 function update(){
  const offset=Number(range.value);
  const trial=departureScenario(samples,{mode,baseMinutes:result.base,leave:result.leave,deadline,delayMinutes,offset});
  value.textContent=offset===0?'Recommended departure':Math.abs(offset)+' min '+(offset<0?'earlier':'later');
  range.setAttribute('aria-valuetext',value.textContent);
  const note=trial.covered===null?'Based on typical speeds and your entered delay. No live congestion adjustment.':
    trial.covered+' of '+trial.count+' comparable trip durations would fit, scaled to this route. This is a historical comparison.';
  const balance=trial.slack===0?'Exactly at deadline':durationLabel(Math.abs(trial.slack))+(trial.slack<0?' late':' to spare');
  body.replaceChildren(line('Leave',localStamp(trial.departure,originZone)),line('Estimated arrival',localStamp(trial.arrival,zone)),line('Time remaining',balance),make('small',note));
  if(trial.departure<Date.now())body.append(make('small','This departure has passed.'));
 }
 range.oninput=update;panel.append(title,value,range,body);update();box.append(panel);
}
function offerRoadComparison(job,deadline,level,opts){
 const section=make('section',undefined,'comparison');
 const button=make('button','Compare travel modes','quiet');
 const output=make('div');output.setAttribute('aria-live','polite');section.append(button,output);box.append(section);
 button.onclick=async()=>{
  button.disabled=true;output.textContent='Checking departures for each mode…';
  const samples=logs(),from=ends.from,to=ends.to;
  const km=distance(from,to),modesToCompare=['motorcycle','drive'];
  if(km<=45)modesToCompare.push('bike');
  if(km<=12)modesToCompare.push('walk');
  const values=await Promise.all(modesToCompare.map(async mode=>{
   try{const road=await roadRoute(from,to,mode,opts);
    const result=workBack([{mode,baseMinutes:road.durationMinutes}],deadline,samples,level);
    return {mode,road,result};
   }catch(error){return {mode,error:error.message}}
  }));
  if(job!==activeJob)return;
  output.replaceChildren(make('p','Departures use the same deadline and allowances. Traffic reports are available in the Traffic tab.','hint'));
  values.sort((a,b)=>(b.result?.leave||0)-(a.result?.leave||0));
  for(const {mode,road,result,error} of values){
   const row=make('div',undefined,'compare-row');
   if(error){row.append(make('strong',modes[mode]),make('span',error));output.append(row);continue}
   const open=make('button','View '+modes[mode].toLowerCase()+' route','quiet');
   open.onclick=()=>{$('travel-mode').value=mode;syncMode();invalidate();plan()};
   row.append(make('strong',modes[mode]+' · '+localStamp(result.leave,fromZone)),make('span',road.distanceKm.toFixed(1)+' km · '+Math.ceil(road.durationMinutes)+' min travel + '+result.margin+' min margin'),open);
   output.append(row);
  }
  button.disabled=false;button.textContent='Refresh comparison';
 };
}
async function plan(focus=true){
 if(!ends.from||!ends.to){$('form-status').textContent='Choose both places from search results or drop two map pins.';return}
 if(Math.abs(ends.from.lat-ends.to.lat)+Math.abs(ends.from.lon-ends.to.lon)<.00001){$('form-status').textContent='Choose two different places.';return}
 const z=$('zone').value,target=resolveTime($('when').value,z);
 if(!target||target.ms<=Date.now()){ $('form-status').textContent=target?'Choose a future arrival deadline.':'Enter a valid local time. This minute may be skipped by a clock change.';return}
 const mode=$('travel-mode').value,level=$('margin').value,deadline=target.ms,id=++activeJob;request?.abort();request=new AbortController();
 const delayMinutes=Number($('delay').value),routingDeadline=deadline-delayMinutes*minute;
 const opts={signal:request.signal};$('plan').disabled=true;$('trip-chip').hidden=true;$('board').hidden=false;box.replaceChildren(make('p','Finding your departure…'));$('form-status').textContent='';
 if(focus)workspace.open('departure');
 try{
  if([ends.from,ends.to].some(p=>p.countryCode==='AQ')&&mode!=='custom'){
   box.replaceChildren(make('h3','Map reference only'),make('p','Antarctic stations have no supported routes. Enter verified travel durations in Multi-leg.','result-note'));return;
  }
  if(mode==='flight'){
   const flight=await air.compute({deadline,delay:delayMinutes,level,samples:logs(),opts});
   if(id!==activeJob)return;
   box.replaceChildren();
   const result=(flight.example?'Sample only · ':'')+(flight.slack<0?'Misses the deadline by '+durationLabel(-flight.slack):durationLabel(flight.slack)+' before the deadline');
   const rows=flight.rows.map(([a,b])=>line(a,b));
   showResult({...flight,credit:'OurAirports · Illustrative arc'+(flight.usedRoad?' · FOSSGIS / © OpenStreetMap contributors':'')},z,deadline,flight.title,(flight.example?'Illustrative ticket. ':'Your ticket times. ')+'Times below use each location’s clock.',rows,flight.geometry);
   const slack=make('p',result,flight.slack<0?'timing-risk':'timing-fit');
   box.querySelector('.result-hero').after(slack);
   if(flight.geometry.length===129){
    const view=make('button','Explore flight in 3D','globe-trip');
    view.onclick=()=>openFlightView(flight);slack.after(view);
   }
   $('map-note').textContent=flight.routeKm.toLocaleString()+' km · airport arc, illustrative only';
   box.append(make('p','Check airline cutoffs, boarding and any schedule changes. The arc shows the shortest path between airports.','result-note'));
   if(flight.gap>80)box.append(make('p','The road route stops up to '+Math.round(flight.gap)+' m from a pin. Check your terminal and adjust transfer time.','timing-risk'));
   if(flight.usedRoad)box.append(link('Ground transport · FOSSGIS / OpenStreetMap','https://routing.openstreetmap.de/about.html'));
  }else if(mode==='transit'){
   let buffer={typical:0,extra:5,careful:12}[level],personal=false;
   const area=journeyNetwork(ends.from,ends.to),local=Boolean(area),cutoff=routingDeadline-buffer*minute;
   const data=local?await loadNetwork(area):null;
   if(!local&&networkKey&&ends.from.countryCode==='IN'&&ends.to.countryCode==='IN'){
    box.replaceChildren();offerManual('For a local timetable, choose two stops on the same supported network, or points within 1.3 km of a station. Use multi-leg for an intercity trip.');return
   }
   if(id!==activeJob)return;
   let trip=local?bengaluruRoute(data,ends.from,ends.to,cutoff):await transitRoute(ends.from,ends.to,cutoff,opts);
   if(local&&trip&&logs().length>=6){
    const estimates=trip.legs.filter(l=>l.mode==='Metro'||l.mode==='Bus').map(l=>predictAllowance(logs(),{mode:l.mode.toLowerCase(),baseMinutes:(l.arrival-l.departure)/minute,level}));
    if(estimates.some(e=>e.learned)){
     const suggested=estimates.reduce((sum,e)=>sum+(e.learned?e.minutes:0),0);
     if(suggested>buffer){buffer=suggested;personal=true;trip=bengaluruRoute(data,ends.from,ends.to,routingDeadline-buffer*minute)}
    }
   }
   if(id!==activeJob)return;box.replaceChildren();
   if(!trip){offerManual('Lastlight has no connected public timetable for these two places. Check local services or enter known durations to calculate your leave time.');return}
   const steps=trip.legs.map(l=>line(l.from===l.to&&['Walk','Transfer'].includes(l.mode)?(l.mode==='Walk'?'Station access':'Transfer')+' · '+l.from:l.mode+(l.line&&l.mode!=='Walk'?' · '+l.line:'')+' · '+l.from+' to '+l.to,shortTime(l.departure,trip.timeZone)+' – '+shortTime(l.arrival,trip.timeZone)));
   const detail=buffer+(personal?' min deadline reserve informed by your past rides. Planned arrival ':' min deadline reserve. Planned arrival ')+localStamp(trip.arrival,trip.timeZone)+(local?'. Walking and station times are estimated.':'.');
   showResult({leave:trip.departure,credit:trip.attribution+(trip.provider==='entur'?' · https://data.norge.no/nlod/en/2.0':''),base:(trip.arrival-trip.departure)/minute},z,deadline,trip.source,detail,steps,trip.geometry||[]);
   const paths=trip.legs.filter(l=>['Walk','Bus','Transfer'].includes(l.mode)).map(l=>l.geometry||[]);
   for(const event of nearbyRoadNotices(paths,trip.departure,deadline))box.append(eventCard(event,true));
   const credit=make('p',undefined,'source-credit');credit.append(link(trip.attribution||trip.source,trip.provider==='blr'?'./world/bengaluru/sources.html':trip.sourceURL));box.append(credit);
   if(!local){
    const updates=trip.legs.some(l=>l.predicted);
    box.append(make('p',(updates?'Provider supplied predicted times on some legs':'Journey based on provider timetable')+' · Checked '+shortTime(Date.now(),trip.timeZone),'result-note'));
    if(trip.legs.some(l=>l.disrupted))box.append(make('p','The provider flagged a disruption on this journey. Check the operator before leaving.','timing-risk'));
   }
   if(liveCities.has(area)&&trip.legs.some(l=>l.mode==='Metro')){
    const action=make('button','Check Metro service notices','quiet'),out=make('div');out.setAttribute('role','status');box.append(action,out);
    action.onclick=async()=>{action.disabled=true;out.textContent='Checking Metro notices…';
     try{const n=await metroNotices(trip.departure,area);out.replaceChildren(make('p',n.state==='stale'?'The notice feed is stale. Check the operator directly.':n.items.length?'Metro-wide notices for this journey time · '+localStamp(n.asOf,'Asia/Kolkata'):'No active notice returned for this journey time.','result-note'));
      for(const v of n.items){const row=make('p');row.append(v.url?link(v.title,v.url):document.createTextNode(v.title));out.append(row)}
     }catch{out.textContent='Could not reach the notice feed. '}finally{if(area==='bengaluru')out.append(link('BMRCL updates','https://www.bmrc.co.in/'));action.disabled=false}
    };
   }
  }else{
   let legs,road;
   if(custom())legs=[...$('legs').children].map(row=>({mode:row.querySelector('select').value,baseMinutes:row.querySelector('input').valueAsNumber}));
   else {road=await roadRoute(ends.from,ends.to,mode,opts);legs=[{mode,baseMinutes:road.durationMinutes}]}
   if(id!==activeJob)return;const result=workBack(legs,routingDeadline,logs(),level);box.replaceChildren();
   const source=road?modes[mode]+' · '+road.distanceKm.toFixed(1)+' km · road estimate':'Multi-leg estimate · your durations';
   const steps=result.items.map(l=>line(modes[l.mode]+' · '+Math.ceil(l.baseMinutes)+' min + '+l.minutes+' min margin',shortTime(l.leave,z)+' – '+shortTime(l.arrive,z)));
   showResult({...result,credit:road?'FOSSGIS · © OpenStreetMap contributors':'Personal journey estimate'},z,deadline,source,result.margin+' min total allowance. Leg times below in '+z+'.',steps,road?.geometry||[]);
   if(road){
    scenario(result,mode,delayMinutes,deadline,z);
    const gap=Math.max(0,...(road.snapMeters||[]).filter(Number.isFinite));
    if(gap>80)box.append(make('p','A route endpoint is '+Math.round(gap)+' m from your pin. Allow extra time or move the pin to an accessible entrance.','timing-risk'));
    for(const event of nearbyRoadNotices([road.geometry],result.leave,deadline))box.append(eventCard(event,true));
    box.append(link(road.source,road.sourceURL));
    const traffic=make('button','Check live traffic','quiet');traffic.onclick=()=>workspace.open('traffic');box.append(traffic);
   }
   box.append(make('p',road?'Road duration uses typical speeds. Check current traffic before leaving.':'Check timetables and minimum connection times for booked services.','result-note'));
   for(const item of result.items.filter(i=>i.mode!=='transfer'))box.append(make('p',modes[item.mode]+' · '+item.method+' · '+item.count+' comparable recorded trips.','source-credit'));
  }
  if(!custom()&&!flying())offerRoadComparison(id,routingDeadline,level,opts);
  if(id===activeJob&&!$('trip-chip').hidden)offerWeather(box,ends.from,ends.to,displayLeave,deadline);
  if(delayMinutes)box.append(make('p',delayMinutes+' min reserved for the known delay you entered.','result-note'));
  if(target.ambiguous)box.append(make('p','This clock time occurs twice. The deadline uses the first occurrence still in the future.','result-note'));
 }catch(e){if(id!==activeJob)return;box.replaceChildren();if(mode==='transit')offerManual(e.message);
 else if(mode==='flight')box.append(make('h3','Check your flight'),make('p',e.message,'result-note'));
 else box.append(make('h3','Route unavailable'),make('p',e.message,'result-note'),link('Open this journey in Google Maps',$('maps-link').href));}
 finally{if(id===activeJob)$('plan').disabled=false}
}
const records=setupRecords({ends,choose,workspace,showPins:atlas.showPins,manualLogs,refresh:()=>{invalidate();showLogs()},preview:(from,to,mode,when)=>{
 deadlineEdited=true;
 choose('from',from,false);choose('to',to,false);$('travel-mode').value=mode;$('when').value=when;$('delay').value='0';syncMode();invalidate();
}});
Promise.allSettled([initIndia(),initWorld()]).then(()=>{
 for(const [key,row] of Object.entries(networks)){
  const a=make('a',row.name+' · '+row.stops.length+' stations');a.href='./world/india/'+key+'.json';a.download=key+'.json';$('network-list').append(a);
 }
 for(const b of document.querySelectorAll('[data-india]'))b.disabled=false;
 const select=picker(setCity),targets=highlights();
 workspace.setTargets(targets,select);cityJumps(targets,select,localClock);syncNetwork();
 if(flying()){air.suggest('from');air.suggest('to')}
}).catch(()=>{$('india-caption').textContent='India index unavailable. Reload to try again.'});
$('plan').onclick=()=>plan();legRow('walk',8);legRow('bus',25);showLogs();preset('bengaluru');plan(false);workspace.syncHash();
