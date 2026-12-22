import {localStamp,placeZone,legTimes} from './time.mjs';
import {journeyNetwork,loadNetwork} from './india.mjs';
import {bengaluruRoute} from './bengaluru/planner.mjs';
import {transitRoute,roadRoute} from './providers.mjs';
import {predictAllowance} from './personal-model.mjs';
import {modes} from './itinerary.mjs';

const min=60000;
export function connectionWindow(depart,arrive,stop,minimum=0){
 if(![depart,arrive,stop.landing,stop.takeoff,minimum].every(Number.isFinite)||minimum<0||minimum>1440)throw Error('Check the connection times and minimum transfer.');
 if(!(depart<stop.landing&&stop.landing<stop.takeoff&&stop.takeoff<arrive))throw Error('Check the local dates. Your connection must fit between the first takeoff and final landing.');
 const wait=Math.floor((stop.takeoff-stop.landing)/min);
 return {wait,minimum,spare:wait-minimum};
}
export function stressTest({slack,connection,exitWait},delay){
 if(!Number.isInteger(delay)||delay<0||!Number.isFinite(slack))throw Error('Enter a positive delay in minutes.');
 if(!connection&&Number.isFinite(exitWait))return {fits:exitWait>=delay&&slack>=0,remaining:exitWait-delay,arrivalKnown:exitWait>=delay};
 if(!connection)return {fits:slack>=delay,remaining:slack-delay,arrivalKnown:true};
 const remaining=connection.spare-delay;
 return {fits:remaining>=0&&slack>=0,remaining,arrivalKnown:remaining>=0};
}
export function fitTransit(trip,side,boundary,ready){
 if(!trip||!(trip.arrival>trip.departure)||trip.arrival>boundary)throw Error('No timetable fits this airport transfer. Try another mode or enter your own duration.');
 if(side==='to'&&trip.departure<ready)throw Error('The last suitable service leaves before you can exit the airport. Try another mode or a later deadline.');
 // Include waiting at the terminal or after collecting baggage. A scheduled
 // service is an absolute time constraint, not a movable travel duration.
 const base=Math.ceil((trip.arrival-trip.departure)/min);
 const mins=Math.ceil((side==='from'?boundary-trip.departure:trip.arrival-ready)/min);
 const rows=trip.legs.map(l=>[l.mode+(l.line?' · '+l.line:'')+' · '+l.from+' to '+l.to,legTimes(l.departure,l.arrival,trip.timeZone,boundary)]);
 return {base,mins,wait:side==='to'?Math.floor((trip.departure-ready)/min):undefined,path:trip.geometry||[],label:trip.source+' · '+base+' min + '+(mins-base)+' min wait',
  rows,credit:trip.attribution||trip.source,sourceURL:trip.sourceURL||'./world/bengaluru/sources.html'};
}
export async function groundTransfer({side,point,airport,mode,boundary,ready,level,samples,opts}){
 const [a,b]=side==='from'?[point,airport]:[airport,point];
 if(mode==='transit'){
  const area=journeyNetwork(a,b);
  const buffer={typical:0,extra:5,careful:12}[level];
  const cutoff=boundary-buffer*min;
  const trip=area?bengaluruRoute(await loadNetwork(area),a,b,cutoff):await transitRoute(a,b,cutoff,opts);
  return fitTransit(trip,side,boundary,ready);
 }
 const road=await roadRoute(a,b,mode,opts);
 const base=Math.ceil(road.durationMinutes),reserve=predictAllowance(samples,{mode,baseMinutes:base,level}).minutes;
 return {base,mins:base+reserve,label:modes[mode]+' · '+base+' min + '+reserve+' min reserve',path:road.geometry,
  road:true,credit:road.source,sourceURL:road.sourceURL,gap:Math.max(0,...(road.snapMeters||[]).filter(Number.isFinite))};
}
export function connectionRows(stop,window){
 const zone=placeZone(stop.port),code=stop.port.code;
 return [['Landing · '+code,localStamp(stop.landing,zone)],
  ['Change planes · '+window.wait+' min',window.minimum+' min requested · '+Math.abs(window.spare)+' min '+(window.spare<0?'short':'spare')],
  ['Next takeoff · '+code,localStamp(stop.takeoff,zone)]];
}
export function flightScenario(box,flight){
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n};
 const panel=el('details'),range=el('input'),value=el('output'),note=el('p');
 panel.className='scenario';range.type='range';range.min='0';range.max='180';range.step='5';range.value='0';
 range.setAttribute('aria-label','First flight delay in minutes');
 function update(){
  const delay=Number(range.value),trial=stressTest(flight,delay);
  value.textContent=delay+' min later';range.setAttribute('aria-valuetext',value.textContent);
  note.className=trial.fits?'timing-fit':'timing-risk';
  if(flight.connection){
   note.textContent=trial.arrivalKnown?trial.remaining+' min beyond your transfer minimum. '+(flight.slack>=0?'Final deadline still fits if the next flight runs on time.':'Your final arrival still misses the deadline.'):
    'Short by '+(-trial.remaining)+' min for your transfer. Check rebooking options before relying on the arrival time.';
  }else if(Number.isFinite(flight.exitWait)){
   note.textContent=trial.arrivalKnown?trial.remaining+' min before your scheduled transfer. Destination time stays the same.':'You would miss your scheduled transfer. Check a later service.';
  }else note.textContent=localStamp(flight.finish+delay*min,flight.destinationZone)+' · '+Math.abs(trial.remaining)+' min '+(trial.fits?'to spare':'late');
 }
 range.oninput=update;panel.append(el('summary','What if the first flight lands late?'),value,range,note,
  el('small','This scenario keeps other timings fixed. Check boarding cutoffs, security and baggage rules with your airline.'));update();box.append(panel);
}
