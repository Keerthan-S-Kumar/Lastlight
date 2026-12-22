import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initWorld,airports,byId} from '../world/world.mjs';
import {initIndia} from '../world/india.mjs';
import {parseRequest,requestOptions,resolveRequest} from '../world/request.mjs';
import {clockChoice} from '../world/clock-choice.mjs';
import {wallInstants,legTimes,utcOffset,localStamp} from '../world/time.mjs';
import {createAirForm} from '../world/air.mjs';
import {finish,calendar} from '../world/records.mjs';
import {tripTimes,tripReview} from '../world/trip-review.mjs';

const minute=60000,now=Date.parse('2026-12-12T16:00Z');
const home={name:'Home',lat:12.9,lon:77.5,zone:'Asia/Kolkata'};
const school={...home,name:'PES RR',lon:77.55};
const ny='America/New_York';
const requests=[];
const originalFetch=globalThis.fetch;
globalThis.fetch=async url=>{
 assert.equal(url.protocol,'file:');
 requests.push(url.pathname);
 return {ok:true,json:async()=>JSON.parse(readFileSync(url))};
};
test.after(()=>{globalThis.fetch=originalFetch});
await initWorld();
await initIndia();

test('legacy city links restore even when the world index finished loading first',async()=>{
 assert.equal((await byId('1275339')).name,'Mumbai');
});

test('repeat in New York has two labelled instants, spring gap has none',()=>{
 const times=wallInstants('2027-11-07T01:30',ny);
 assert.deepEqual(times.map(t=>new Date(t).toISOString()),['2027-11-07T05:30:00.000Z','2027-11-07T06:30:00.000Z']);
 assert.deepEqual(times.map(t=>utcOffset(t,ny)),['UTC−04:00','UTC−05:00']);
 assert.deepEqual(wallInstants('2027-03-14T02:30',ny),[]);
 assert.deepEqual(wallInstants('2027-02-29T02:30',ny),[]);
 assert.match(legTimes(...times,ny,times[0]),/01:30 UTC−04:00.*01:30 UTC−05:00/);
});

test('half-hour fall back and quarter-hour offset do not assume whole hours',()=>{
 const times=wallInstants('2027-04-04T01:45','Australia/Lord_Howe');
 assert.equal(times[1]-times[0],30*minute);
 assert.equal(utcOffset(now,'Asia/Kathmandu'),'UTC+05:45');
});

test('midnight and previous-day legs show dates, same-day clocks stay compact',()=>{
 const start=Date.parse('2026-12-31T23:15Z'),end=start+60*minute;
 assert.match(legTimes(start,end,'UTC',end),/31 Dec 23:15.*1 Jan 00:15/);
 assert.match(legTimes(start,start+minute,'UTC',end),/31 Dec/);
 assert.equal(legTimes(start,start+minute,'UTC',start),'23:15 – 23:16');
});

test('reach syntax uses a chosen start and saved place with no directory requests',async()=>{
 const count=requests.length;
 const {request,from,to}=await requestOptions('Reach PES RR by 8:30 tomorrow by metro',[school],home);
 const plan=resolveRequest(request,from[0],to[0],now);
 assert.equal(plan.from,home);assert.equal(plan.to,school);assert.equal(plan.mode,'transit');
 assert.equal(plan.when,'2026-12-13T08:30');
 assert.equal(requests.length,count);
 await assert.rejects(requestOptions('Reach PES RR by 8:30 tomorrow',[school]),/starting place/);
});

test('quick planning uses lazy aliases, local scripts and qualified cities',async()=>{
 const iceland=await requestOptions('Húsavík, Iceland to Reykjavík by 6 pm on Monday by car');
 assert.equal(iceland.from[0].geo,'2629833');
 assert.equal(resolveRequest(iceland.request,iceland.from[0],iceland.to[0],now).when,'2026-12-14T18:00');
 const asia=await requestOptions('東京 to Paris, Texas, US by 10 am on 2027-01-01 by plane');
 assert.equal(asia.from[0].countryCode,'JP');
 assert.equal(asia.to.length,1);assert.equal(asia.to[0].state,'Texas');
 assert.equal(asia.request.mode,'flight');
});

test('city and metro names stay ambiguous until a rider chooses',async()=>{
 const cities=await requestOptions('Paris to London by 7:30 tomorrow');
 assert.ok(cities.from.length>1&&cities.to.length>1);
 const metro=await requestOptions('Mahatma Gandhi Road to Jayanagar by 9 am tomorrow by metro');
 assert.ok(metro.from.some(p=>p.network==='kolkata'));
 assert.ok(metro.from.some(p=>p.label.includes('Namma Metro')));
 assert.equal(metro.to[0].name,'Jayanagar');
 await assert.rejects(requestOptions('BLR to ZzzNoSuchPlaceEver by 8 am tomorrow'),/No exact match/);
});

test('the destination determines the next weekday, midnight and explicit calendar date',async()=>{
 const {from,to}=await requestOptions('BLR to HND by 12 am tomorrow by flight');
 const plan=text=>resolveRequest(parseRequest(text),from[0],to[0],now);
 assert.equal(plan('BLR to HND by 12 am tomorrow by flight').when,'2026-12-14T00:00');
 assert.equal(plan('BLR to HND by 12 pm Sunday').when,'2026-12-13T12:00');
 assert.equal(plan('BLR to HND by 12 am Sunday').when,'2026-12-20T00:00');
 assert.throws(()=>plan('BLR to HND by 00:00 today'),/future/);
 assert.throws(()=>plan('BLR to HND by 09:00 on 2027-02-29'),/date/);
 assert.throws(()=>plan('BLR to HND by 13 pm'),/arrival/);
 assert.throws(()=>plan('BLR to HND by 12:30 by teleport'),/Choose/);
 assert.throws(()=>resolveRequest(parseRequest('Home to NY by 2:15 on 2027-03-14'),home,{zone:ny},now),/skipped/);
});

test('log separates departure, arrival and deadline zones, preserving old logs',()=>{
 const row=finish({mode:'flight',started:now,leave:now,deadline:now+500*minute,fromZone:'Asia/Kolkata',zone:'UTC',toZone:ny},now+400*minute);
 const stamps=tripTimes(row);
 assert.equal(stamps.started,localStamp(now,'Asia/Kolkata'));
 assert.equal(stamps.arrived,localStamp(row.at,ny));
 assert.equal(stamps.deadline,localStamp(row.deadline,'UTC'));
 assert.equal(tripTimes({...row,fromZone:undefined}).started,localStamp(now,'UTC'));
 assert.throws(()=>finish(row,NaN));
 assert.doesNotMatch(calendar(row,now),/Kolkata|New_York/);
});

test('history distinguishes actual lateness, delayed starts and absolute duration error',()=>{
 const trip=(mode,start,duration)=>finish({mode,started:now+start*minute,leave:now,baseMinutes:20,deadline:now+30*minute,fromZone:'Asia/Kolkata'},now+(start+duration)*minute);
 const rows=[trip('drive',0,25),trip('drive',12,21),trip('transit',0,30),{mode:'walk',actualMinutes:2}];
 const all=tripReview(rows);
 assert.equal(all.count,3);assert.equal(all.medianEarly,2.5);assert.equal(all.medianLate,3);
 assert.equal(all.medianError,3);assert.equal(all.lateAfterLeave,1);
 assert.deepEqual(all.periods,[{name:'18–24',count:3,onTime:2}]);
 assert.equal(tripReview(rows,'transit').medianError,null);
 assert.equal(tripReview(rows,'drive').medianEarly,5);
 assert.equal(tripReview(rows,'walk'),null);
 assert.equal(tripReview([{...rows[0],fromZone:undefined}]).periods[0].name,'Origin zone unknown');
});

// Test the same controls used by the planner without a browser or remote services.
function fields(t){
 const nodes=new Map();
 function element(id){
  return {id,value:'',children:[],setAttribute(key,val){this[key]=val},
   focus(){this.focused=true},append(...args){this.children.push(...args)},
   after(node){this.panel=node},replaceChildren(){this.children=[];this.value=''},
   add(option){this.children.push(option)}};
 }
 const doc={createElement:element,addEventListener(){},getElementById(id){
  if(!nodes.has(id))nodes.set(id,element(id));return nodes.get(id);
 }};
 globalThis.document=doc;globalThis.Option=class{constructor(text,value){this.text=text;this.value=value}};
 t.after(()=>{delete globalThis.document;delete globalThis.Option});
 return id=>doc.getElementById(id);
}

test('clock selection is mandatory on a repeat and resets when its time zone changes',t=>{
 const input=fields(t)('when'),choice=clockChoice(input,'Arrival deadline',()=>{});
 input.value='2027-11-07T01:30';
 assert.throws(()=>choice.requireTime(ny),/UTC offset/);
 const select=input.panel.children[1];
 assert.equal(select.children.length,3);assert.ok(select.focused);
 select.value=select.children[2].value;
 assert.equal(choice.requireTime(ny).ms,Date.parse('2027-11-07T06:30Z'));
 assert.throws(()=>choice.requireTime('America/Toronto'),/UTC offset/);
 input.value='2027-03-14T02:00';
 assert.throws(()=>choice.requireTime(ny),/valid local time/);
 assert.equal(select.hidden,true);assert.equal(input.panel.hidden,false);
 input.value='2027-03-14T03:00';choice.read(ny);assert.equal(input.panel.hidden,true);
});

test('ticket form preserves partial samples and computes the chosen repeated time',async t=>{
 const $=fields(t),port=code=>airports().find(p=>p.code===code);
 t.mock.method(Date,'now',()=>now);
 const form=createAirForm({from:port('JFK'),to:port('LHR')},()=>{});
 form.suggest('from');form.suggest('to');
 $('takeoff').value='2027-11-07T01:30';$('landing').value='2027-11-07T14:00';
 $('airport-buffer').valueAsNumber=120;$('baggage').valueAsNumber=30;
 form.markExample();
 const target={deadline:Date.parse('2027-11-07T15:00Z'),delay:10,samples:[],opts:{}};
 assert.throws(()=>form.validate(),/UTC offset/);
 const select=$('takeoff').panel.children[1];
 select.value=select.children[2].value;
 $('air-form').oninput({target:$('landing')});
 const result=await form.compute(target);
 assert.equal(result.example,true);
 assert.equal(result.depart,Date.parse('2027-11-07T06:30Z'));
 assert.equal(result.leave,Date.parse('2027-11-07T04:20Z'));
 assert.equal(result.slack,30);
 $('air-form').oninput({target:$('takeoff')});
 assert.equal((await form.compute(target)).example,false);
 $('takeoff').value='2026-12-01T10:00';assert.throws(()=>form.validate(),/passed/);
});
