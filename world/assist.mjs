import {wallTime,localStamp,shortTime} from './time.mjs';
import {workBack} from './itinerary.mjs';
import {predictAllowance} from './personal-model.mjs';
const minute=60000;
const make=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text||'';if(cls)n.className=cls;return n};
const period=(ms,z)=>{
 const stamp=wallTime(ms,z),day=new Date(stamp.slice(0,10)+'T00:00Z').getUTCDay();
 return {weekend:!day||day===6,mins:+stamp.slice(11,13)*60+Number(stamp.slice(-2))};
};
function windowOf(history,departure,zone){
 const target=period(departure,zone);
 return history.filter(r=>{
  if(!Number.isFinite(r.started)||r.fromZone!==zone)return false;
  const sample=period(r.started,zone),gap=Math.abs(target.mins-sample.mins);
  return target.weekend===sample.weekend&&Math.min(gap,1440-gap)<=90;
 });
}
function loss(row,prediction,q){
 const delta=row.actualMinutes-Math.ceil(row.baseMinutes+prediction.minutes);
 return delta>=0?delta*q:-delta*(1-q);
}
// Rolling-origin validation uses only trips already completed when the earlier
// predictions were made. Only change the policy if recent held-out loss improves.
export function roadPlan({mode,baseMinutes,deadline,samples=[],level='extra',zone,now=Date.now(),external=false}){
 const legs=[{mode,baseMinutes}];
 if(external)return {...workBack(legs,deadline,[],level),samplePool:[],external:true};
 const history=samples.filter(r=>r&&r.mode===mode&&r.at<now&&r.actualMinutes>0&&r.baseMinutes>0&&!r.external);
 const baseline=workBack(legs,deadline,history,level);
 const fallback={...baseline,samplePool:history};
 if(!zone||history.length<12)return fallback;
 const pool=windowOf(history,baseline.leave,zone);
 const focused=workBack(legs,deadline,pool,level);
 if(!focused.items[0].learned)return fallback;
 const q={typical:.5,extra:.75,careful:.9}[level];
 let fullLoss=0,focusedLoss=0,count=0;
 const checks=pool.filter(r=>r.baseMinutes>=baseMinutes/2&&r.baseMinutes<=2*baseMinutes).sort((a,b)=>b.at-a.at).slice(0,24);
 for(const r of checks){
  const cutoff=Math.min(r.predictedAt??r.started,r.started);
  const prior=history.filter(p=>p.at<cutoff);
  const query={mode,baseMinutes:r.baseMinutes,level};
  const prediction=predictAllowance(windowOf(prior,r.leave??r.started,zone),query);
  if(!prediction.learned)continue;
  fullLoss+=loss(r,predictAllowance(prior,query),q);
  focusedLoss+=loss(r,prediction,q);count++;
 }
 const evidence={count,fullLoss,focusedLoss};
 if(count<6||focusedLoss>=fullLoss*.95)return {...fallback,evidence};
 const item=focused.items[0];
 item.method='Personal estimate for similar departure hours and day type · validated on '+count+' earlier trips';
 return {...focused,samplePool:pool,evidence};
}
export function reminderPhase(leave,lead,now){
 if(now>=leave+minute)return 'passed';
 if(now>=leave)return 'due';
 if(now>=leave-lead*minute)return 'soon';
 return 'waiting';
}
let cleanup;
export function stopWatch(){
 cleanup?.();cleanup=null;
}
export function offerWatch(host,{leave,zone,open,recheck}){
 if(leave<=Date.now())return;
 const panel=make('details','','scenario reminder'),summary=make('summary','Watch this departure');
 const control=make('div','','alert-controls'),lead=make('select'),toggle=make('button','Start reminder','quiet');
 lead.setAttribute('aria-label','Minutes before departure');
 for(const m of [5,10,15,30,60])lead.add(new Option(m+' min before',String(m)));
 lead.value='10';
 const status=make('p');status.setAttribute('role','status');
 const note=make('small','Keep this tab open. Editing or starting a trip stops the reminder. Browser sleep may delay alerts.'+(recheck?' Service updates are checked every two minutes while watching.':''));
 control.append(lead,toggle);panel.append(summary,control,status,note);host.append(panel);
 let timer,phase,previous='',busy=false,lastCheck=0,started=false,stopped=false,notification;
 const banner=document.getElementById('watch-banner');
 function announce(message){
  banner.hidden=false;banner.textContent=message;banner.onclick=()=>{banner.hidden=true;open('departure')};
  status.textContent=message;
  if(globalThis.Notification?.permission==='granted')try{
   notification?.close();notification=new Notification('Lastlight',{body:message,tag:'lastlight-watch'});
   notification.onclick=()=>{window.focus();open('departure')};
  }catch{}
 }
 async function tick(){
  if(!started||stopped)return;
  const now=Date.now(),next=reminderPhase(leave,+lead.value,now);
  if(next!==phase){
   phase=next;
   if(next==='soon')announce('Leave by '+shortTime(leave,zone)+' · '+Math.ceil((leave-now)/minute)+' min left');
   if(next==='due')announce('Time to leave · '+shortTime(leave,zone));
   if(next==='passed'){announce('Departure has passed. Check your trip.');clearInterval(timer);return}
  }
  if(!recheck||busy||now-lastCheck<120000||next==='passed')return;
  lastCheck=now;busy=true;
  try{
   const message=await recheck();
   if(!started||stopped)return;
   if(message&&message!==previous&&phase!=='due'&&phase!=='passed')announce(message);
   if(!message&&previous){banner.hidden=true;status.textContent='Service rechecked. No change reported.'}
   previous=message;
  }catch{if(started&&!stopped)status.textContent='Reminder active. Service updates unavailable. Check the operator.'}
  finally{busy=false}
 }
 function cancel(){
  started=false;clearInterval(timer);banner.hidden=true;notification?.close();lead.disabled=false;
  toggle.textContent='Start reminder';status.textContent='Reminder off.';summary.textContent='Watch this departure';
  document.removeEventListener('visibilitychange',tick);
 }
 toggle.onclick=async()=>{
  if(started){cancel();return}
  started=true;lead.disabled=true;toggle.textContent='Stop';summary.textContent='Reminder active · '+shortTime(leave,zone);
  phase=null;lastCheck=0;previous='';
  if(globalThis.Notification?.permission==='default')try{await Notification.requestPermission()}catch{}
  if(stopped||!started)return;
  status.textContent=(globalThis.Notification?.permission==='granted'?'Browser and in-app':'In-app')+' reminder · '+localStamp(leave,zone);
  timer=setInterval(tick,5000);document.addEventListener('visibilitychange',tick);tick();
 };
 cleanup=()=>{stopped=true;if(started)cancel()};
}
export function timingPanel(host,{deadline,mode,level,zone,reference,apply,hasOverride}){
 const panel=make('details','','scenario'),summary=make('summary',hasOverride?'Update travel time':'Use a current travel time');
 const field=make('input'),label=make('label','Travel time including traffic (min)'),out=make('p');
 const action=make('button','Use this duration','quiet');
 field.type='number';field.min=1;field.max=4320;field.step=1;field.placeholder='Minutes from your map or operator';
 label.append(field);
 function update(){
  const baseMinutes=field.valueAsNumber;action.disabled=!Number.isInteger(baseMinutes)||baseMinutes<1||baseMinutes>4320;
  if(action.disabled){out.textContent='';return}
  const result=roadPlan({deadline,mode,baseMinutes,level,external:true});
  const delta=Math.round((result.leave-reference)/minute);
  out.textContent='Leave by '+localStamp(result.leave,zone)+(Number.isFinite(delta)?' · '+(delta===0?'same departure':Math.abs(delta)+' min '+(delta<0?'earlier':'later')):'');
 }
 field.oninput=update;action.onclick=()=>{update();if(!action.disabled)apply(field.valueAsNumber)};
 panel.append(summary,label,make('small','Includes your selected planning margin. Keep any delay already in this estimate out of Known delay.'),out,action);
 if(hasOverride){const reset=make('button','Use routing again','quiet');reset.onclick=()=>apply(null);panel.append(reset)}
 update();host.append(panel);
}
