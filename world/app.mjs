import {setupWorkspace,eventCard} from './workspace.mjs';
import {nearbyRoadNotices} from './conditions.mjs';
import {metroNotices} from './bengaluru/notices.mjs';
import {predictAllowance} from './personal-model.mjs';
import {createAtlas} from './map.mjs';
import {workBack,cityTrips,modes} from './itinerary.mjs';
import {loadBengaluru,bengaluruRoute,inBengaluru,nearbyPlaces} from './bengaluru/planner.mjs';
import {searchPlaces,roadRoute,transitRoute,googleDirections} from './providers.mjs';
import {placeZone,wallTime,resolveTime,localStamp,shortTime} from './time.mjs';
const $=id=>document.getElementById(id),minute=60000;
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const option=(label,value)=>new Option(label,value);
const ends={from:null,to:null},placeJobs={from:0,to:0};
const box=$('answer'),logsKey='lastlight.legs.v1';
let activeJob=0,request=null,fromZone,toZone;
const atlas=createAtlas($('atlas'),{onPick:(side,p)=>choose(side,p)});
const workspace=setupWorkspace(atlas,(side,place)=>choose(side,place));
loadBengaluru().then(data=>atlas.setNetwork(data)).catch(()=>{$('network').disabled=true;$('network').title='Metro overlay unavailable'});
const zoneList=new Set(['UTC','Asia/Kolkata',...(Intl.supportedValuesOf?.('timeZone')||[])]);
function setZone(z){
 if(!zoneList.has(z))zoneList.add(z);
 if(!$('zone').options.length||![...$('zone').options].some(o=>o.value===z))$('zone').replaceChildren(...[...zoneList].sort().map(x=>option(x.replaceAll('_',' '),x)));
 $('zone').value=z;$('zone-label').textContent='Deadline time zone · '+z;
}
function isLocal(){return ends.from&&ends.to&&inBengaluru(ends.from)&&inBengaluru(ends.to)}
function ctrlGoogle(){
 const a=$('maps-link');if(!ends.from||!ends.to){a.removeAttribute('href');return}
 const mode=$('travel-mode').value;
 if(mode==='custom'){const u=new URL('https://www.google.com/maps/search/');u.search=new URLSearchParams({api:'1',query:ends.to.lat+','+ends.to.lon});a.href=u.href;a.textContent='Destination in Google Maps'}
 else {a.href=googleDirections(ends.from,ends.to,mode);a.textContent='Open in Google Maps'}
}
function invalidate(){
 activeJob++;request?.abort();request=null;$('trip-chip').hidden=true;$('board').hidden=true;$('plan').disabled=false;$('form-status').textContent='';
 $('map-note').textContent='Choose a mode and plan to see the route.';ctrlGoogle();atlas.show(ends);
}
function choose(side,p,auto=true){
 placeJobs[side]++;ends[side]=p;$(side+'-query').value=p.name;$(side+'-choices').replaceChildren();
 if(side==='to'){toZone=placeZone(p);setZone(toZone)}else {fromZone=placeZone(p);workspace.setZone(fromZone)}
 if(auto){for(const b of document.querySelectorAll('[data-city]'))b.setAttribute('aria-pressed','false');invalidate()}
 $('city-context').textContent=isLocal()?'Bengaluru, India':(ends.to?.name || ends.from?.name || 'World map');
}
async function find(side){
 const q=$(side+'-query').value.trim(),slot=$(side+'-choices'),version=++placeJobs[side];
 if(q.length<2){slot.textContent='Enter two or more characters, or drop a map pin.';return}
 slot.textContent='Finding places…';
 const local=await loadBengaluru().then(d=>nearbyPlaces(d,q)).catch(()=>[]);
 function display(list,msg=''){
  if(placeJobs[side]!==version)return;
  slot.replaceChildren();for(const p of list.slice(0,10)){
   const b=make('button',p.label||p.name);b.onclick=()=>choose(side,p);slot.append(b);
  }
  if(msg)slot.append(make('p',msg));
 }
 if(local.length)display(local);
 try{const global=await searchPlaces(q);const all=[...local.slice(0,4),...global];display(all,all.length?'':'No match. Try city and country, coordinates, or a map pin.')}
 catch{display(local,local.length?'Showing stops from the Bengaluru timetable.':'Place search is unavailable. Enter coordinates or choose a pin on the map.')}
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
 $('custom').hidden=!custom();ctrlGoogle();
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
$('travel-mode').onchange=()=>{syncMode();invalidate()};$('when').oninput=invalidate;$('margin').onchange=invalidate;
$('delay').onchange=invalidate;
$('zone').onchange=()=>{setZone($('zone').value);invalidate()};
function preset(id){
 $('delay').value='0';const item=cityTrips[id];choose('from',item.from,false);choose('to',item.to,false);$('travel-mode').value=item.mode;
 let deadline=Date.now()+(id==='airport'?210:90)*minute;
 const wall=wallTime(deadline,toZone);$('when').value=wall.slice(11,13)<'06'?wall.slice(0,11)+'08:30':wall;
 for(const b of document.querySelectorAll('[data-city]'))b.setAttribute('aria-pressed',String(b.dataset.city===id));
 syncMode();invalidate();
}
for(const b of document.querySelectorAll('[data-city]'))b.onclick=()=>preset(b.dataset.city);
function logs(){try{const list=JSON.parse(localStorage.getItem(logsKey)||'[]');return Array.isArray(list)?list:[]}catch{return []}}
function writeLogs(list){try{localStorage.setItem(logsKey,JSON.stringify(list));return true}catch{return false}}
function showLogs(){
 const data=logs();$('sample-count').textContent=data.length+' recorded';const list=$('log-list');list.replaceChildren();
 for(const row of data.slice(0,6)){const line=make('div',undefined,'log-entry'),remove=make('button','Remove','quiet');line.append(make('span',modes[row.mode]+' · '+row.baseMinutes+' min expected / '+row.actualMinutes+' min actual'),remove);
  remove.onclick=()=>{if(writeLogs(logs().filter(v=>v.at!==row.at))){showLogs();invalidate()}else $('log-status').textContent='Browser storage unavailable.'};list.append(line)}
}
$('log-mode').append(...Object.entries(modes).filter(([k])=>k!=='transfer').map(([k,v])=>option(v,k)));
$('log-form').onsubmit=e=>{e.preventDefault();const row={mode:$('log-mode').value,baseMinutes:$('log-base').valueAsNumber,actualMinutes:$('log-actual').valueAsNumber,at:Date.now()};
 if(![row.baseMinutes,row.actualMinutes].every(n=>Number.isInteger(n)&&n>0&&n<=4320))return;
 if(!writeLogs([row,...logs()].slice(0,500))){$('log-status').textContent='Browser storage unavailable.';return}
 $('log-status').textContent='Saved on this device.';$('log-base').value='';$('log-actual').value='';showLogs();invalidate();
};
function line(left,right){const div=make('div',undefined,'result-line');div.append(make('span',left),make('span',right));return div}
function link(text,url){const a=make('a',text);a.href=url;a.target='_blank';a.rel='noopener';return a}
function showResult(plan,zone,deadline,source,detail,steps,geometry){
 $('trip-chip').hidden=false;$('chip-time').textContent=shortTime(Math.floor(plan.leave/minute)*minute,fromZone);
 const hero=make('div',undefined,'result-hero'),left=make('div'),right=make('div');left.append(make('p','Leave by','kicker'),make('h3',shortTime(Math.floor(plan.leave/minute)*minute,fromZone),'big-time'),make('p',localStamp(plan.leave,fromZone),'subtle'));
 right.append(make('strong',ends.from.name+' to '+ends.to.name),make('p','Arrival deadline · '+localStamp(deadline,zone),'subtle'));hero.append(left,right);box.append(hero);
 if(plan.leave<Date.now())box.append(make('p','This departure has passed. Choose a later deadline to plan from now.','result-note'));
 box.append(make('p',source+' · '+detail,'result-note'),...steps);atlas.show({...ends,geometry});$('map-note').textContent=geometry.length?source+' · '+(isLocal()&&$('travel-mode').value==='transit'?'transit stops linked in order':'route view'):'Start and destination pins. Legs use your entered durations.';
}
function offerManual(message){
 box.append(make('h3','Plan this connection'),make('p',message,'result-note'));
 const a=link('Check transit on Google Maps',googleDirections(ends.from,ends.to,'transit')),b=make('button','Enter my legs','quiet');b.onclick=()=>{$('travel-mode').value='custom';syncMode();invalidate();workspace.open('journey');$('custom').querySelector('select')?.focus()};
 box.append(a,document.createTextNode('  '),b,make('p','Set the arrival deadline again when opening Google Maps.','result-note'));
}
function offerRoadComparison(job,deadline,level,opts){
 const section=make('section',undefined,'comparison');
 const button=make('button','Compare 2- and 4-wheeler departures','quiet');
 const output=make('div');output.setAttribute('aria-live','polite');section.append(button,output);box.append(section);
 button.onclick=async()=>{
  button.disabled=true;output.textContent='Checking motorcycle and car routes…';
  const samples=logs(),from=ends.from,to=ends.to;
  const values=await Promise.all(['motorcycle','drive'].map(async mode=>{
   try{const road=await roadRoute(from,to,mode,opts);
    const result=workBack([{mode,baseMinutes:road.durationMinutes}],deadline,samples,level);
    return {mode,road,result};
   }catch(error){return {mode,error:error.message}}
  }));
  if(job!==activeJob)return;
  output.replaceChildren(make('p','Departures use the same deadline and allowances. Traffic reports are available in the Traffic tab.','hint'));
  for(const {mode,road,result,error} of values){
   const row=make('div',undefined,'compare-row');
   if(error){row.append(make('strong',modes[mode]),make('span',error));output.append(row);continue}
   const open=make('button','View '+(mode==='drive'?'car':'motorcycle')+' route','quiet');
   open.onclick=()=>{$('travel-mode').value=mode;syncMode();invalidate();plan()};
   row.append(make('strong',modes[mode]+' · '+shortTime(result.leave,fromZone)),make('span',road.distanceKm.toFixed(1)+' km · '+Math.ceil(road.durationMinutes)+' min travel + '+result.margin+' min margin'),open);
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
  if(mode==='transit'){
   let buffer={typical:0,extra:5,careful:12}[level],personal=false;
   const local=isLocal(),cutoff=routingDeadline-buffer*minute;
   const data=local?await loadBengaluru():null;
   if(id!==activeJob)return;
   let trip=local?bengaluruRoute(data,ends.from,ends.to,cutoff):await transitRoute(ends.from,ends.to,cutoff,opts);
   if(local&&logs().length>=6){
    const estimates=trip.legs.filter(l=>l.mode==='Metro'||l.mode==='Bus').map(l=>predictAllowance(logs(),{mode:l.mode.toLowerCase(),baseMinutes:(l.arrival-l.departure)/minute,level}));
    if(estimates.some(e=>e.learned)){
     const suggested=estimates.reduce((sum,e)=>sum+(e.learned?e.minutes:0),0);
     if(suggested>buffer){buffer=suggested;personal=true;trip=bengaluruRoute(data,ends.from,ends.to,routingDeadline-buffer*minute)}
    }
   }
   if(id!==activeJob)return;box.replaceChildren();
   if(!trip){offerManual('Lastlight has no connected public timetable for these two places. Check local services or enter known durations to calculate your leave time.');return}
   const steps=trip.legs.map(l=>line(l.mode+(l.line&&l.mode!=='Walk'?' · '+l.line:'')+' · '+l.from+' to '+l.to,shortTime(l.departure,trip.timeZone)+' – '+shortTime(l.arrival,trip.timeZone)));
   const detail=buffer+(personal?' min deadline reserve informed by your past rides. Planned arrival ':' min deadline reserve. Planned arrival ')+localStamp(trip.arrival,trip.timeZone)+(trip.provider==='blr'?'. Walking and station times are estimated.':'.');
   showResult({leave:trip.departure},z,deadline,trip.source,detail,steps,trip.geometry||[]);
   const paths=trip.legs.filter(l=>['Walk','Bus','Transfer'].includes(l.mode)).map(l=>l.geometry||[]);
   for(const event of nearbyRoadNotices(paths,trip.departure,deadline))box.append(eventCard(event,true));
   const credit=make('p',undefined,'source-credit');credit.append(link(trip.attribution||trip.source,trip.provider==='blr'?'./world/bengaluru/sources.html':trip.sourceURL));box.append(credit);
   if(local&&trip.legs.some(l=>l.mode==='Metro')){
    const action=make('button','Check Metro service notices','quiet'),out=make('div');out.setAttribute('role','status');box.append(action,out);
    action.onclick=async()=>{action.disabled=true;out.textContent='Checking Bengaluru Metro notices…';
     try{const n=await metroNotices(trip.departure);out.replaceChildren(make('p',n.state==='stale'?'The notice feed is stale. Check BMRCL directly.':n.items.length?'Metro-wide notices for this journey time · '+localStamp(n.asOf,'Asia/Kolkata'):'No active notice returned for this journey time.','result-note'));
      for(const v of n.items){const row=make('p');row.append(v.url?link(v.title,v.url):document.createTextNode(v.title));out.append(row)}
     }catch{out.textContent='Could not reach the notice feed. '}finally{out.append(link('BMRCL updates','https://www.bmrc.co.in/'));action.disabled=false}
    };
   }
  }else{
   let legs,road;
   if(custom())legs=[...$('legs').children].map(row=>({mode:row.querySelector('select').value,baseMinutes:row.querySelector('input').valueAsNumber}));
   else {road=await roadRoute(ends.from,ends.to,mode,opts);legs=[{mode,baseMinutes:road.durationMinutes}]}
   if(id!==activeJob)return;const result=workBack(legs,routingDeadline,logs(),level);box.replaceChildren();
   const source=road?modes[mode]+' · '+road.distanceKm.toFixed(1)+' km · road estimate':'Multi-leg estimate · your durations';
   const steps=result.items.map(l=>line(modes[l.mode]+' · '+Math.ceil(l.baseMinutes)+' min + '+l.minutes+' min margin',shortTime(l.leave,z)+' – '+shortTime(l.arrive,z)));
   showResult(result,z,deadline,source,result.margin+' min total allowance. Leg times below in '+z+'.',steps,road?.geometry||[]);
   if(road){
    for(const event of nearbyRoadNotices([road.geometry],result.leave,deadline))box.append(eventCard(event,true));
    box.append(link(road.source,road.sourceURL));
    const traffic=make('button','Check live traffic','quiet');traffic.onclick=()=>workspace.open('traffic');box.append(traffic);
   }
   box.append(make('p',road?'Road duration uses typical speeds. Check current traffic before leaving.':'Check timetables and minimum connection times for booked services.','result-note'));
   for(const item of result.items.filter(i=>i.mode!=='transfer'))box.append(make('p',modes[item.mode]+' · '+item.method+' · '+item.count+' comparable recorded trips.','source-credit'));
  }
  if(!custom())offerRoadComparison(id,routingDeadline,level,opts);
  if(delayMinutes)box.append(make('p',delayMinutes+' min reserved for the known delay you entered.','result-note'));
  if(target.ambiguous)box.append(make('p','This clock time occurs twice. The deadline uses the first occurrence still in the future.','result-note'));
 }catch(e){if(id!==activeJob)return;box.replaceChildren();if(mode==='transit')offerManual(e.message);else box.append(make('h3','Route unavailable'),make('p',e.message,'result-note'),link('Open this journey in Google Maps',$('maps-link').href));}
 finally{if(id===activeJob)$('plan').disabled=false}
}
$('plan').onclick=()=>plan();legRow('walk',8);legRow('bus',25);showLogs();preset('bengaluru');plan(false);workspace.syncHash();
