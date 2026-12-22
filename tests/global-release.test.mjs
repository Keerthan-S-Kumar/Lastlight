import test from 'node:test';
import assert from 'node:assert/strict';
import {connectionWindow,fitTransit,stressTest,groundTransfer} from '../world/connections.mjs';
import {roadPlan,reminderPhase} from '../world/assist.mjs';
import {decryptBackup,encryptBackup,mergeRecords,cleanBackup} from '../world/backup.mjs';
import {handle,flightStatus,hereRoute} from '../server/index.mjs';
import {requestRoute} from '../world/services.mjs';
import {suggestion} from '../world/language.mjs';
const min=60000,now=Date.parse('2026-12-12T11:00Z'),add=m=>now+m*min,format=m=>new Date(add(m)).toISOString();
const testJourney={mode:'drive',baseMinutes:30,level:'extra',zone:'UTC',deadline:add(60),now};
const transfer={departure:add(50),arrival:add(85),legs:[],source:'Fixture'};

test('connection window and delayed landing separate a missed change from a missed destination',()=>{
 const connection=connectionWindow(now,add(450),{landing:add(100),takeoff:add(185)},75);
 assert.deepEqual(connection,{wait:85,minimum:75,spare:10});
 assert.ok(stressTest({connection,slack:20},10).fits);
 assert.equal(stressTest({connection,slack:20},11).arrivalKnown,false);
 assert.equal(stressTest({slack:20},25).remaining,-5);
 assert.equal(stressTest({connection,slack:-5},0).fits,false);
});
test('reject impossible or reversed flight connections',()=>{
 for(const [land,leave] of [[90,89],[-1,30],[70,190],[90,90]])assert.throws(()=>connectionWindow(now,add(120),{landing:add(land),takeoff:add(leave)},30));
});
test('flight transfers count waiting once and reject connections before baggage is ready',()=>{
 assert.equal(fitTransit(transfer,'from',add(100),0).mins,50);
 assert.equal(fitTransit(transfer,'to',add(100),add(40)).mins,45);
 assert.throws(()=>fitTransit(transfer,'to',add(100),add(51)),/exit/);
 assert.throws(()=>fitTransit(transfer,'from',add(80),0),/timetable/);
});
test('walking to the airport routes in the correct direction with a single margin',async()=>{
 const args={point:{lat:10,lon:1},airport:{lat:11,lon:2},mode:'walk',level:'extra',samples:[]};
 for(const side of ['from','to']){
  const opts={fetcher:async url=>{
   assert.ok(url.includes('/routed-foot/'));
   assert.ok(url.includes(side==='from'?'1.000000,10.000000;2.000000':'2.000000,11.000000;1.000000'));
   return Response.json({code:'Ok',routes:[{duration:600,distance:800,geometry:{coordinates:[[1,10],[2,11]]}}]});
  }};
  const result=await groundTransfer({...args,opts,side});assert.equal(result.mins,12);
 }
});
test('external estimates use the selected default without applying a learned traffic delay twice',()=>{
 const samples=Array.from({length:20},(_,i)=>({mode:'drive',baseMinutes:30,actualMinutes:65,at:now-(i+1)*60000}));
 assert.equal(roadPlan({...testJourney,samples,external:true}).margin,5);
 assert.ok(roadPlan({...testJourney,samples}).margin>5);
});
test('rolling validation selects a time window only after sufficient improvement',()=>{
 const samples=[];
 for(let i=1;i<=20;i++){
  const started=now-i*7*86400000;
  for(const shift of [0,360]){
   const t=started+shift*min;
   samples.push({fromZone:'UTC',mode:'drive',baseMinutes:30,actualMinutes:shift?65:32,started:t,leave:t,at:t+70*min});
  }
 }
 const result=roadPlan({...testJourney,samples});
 assert.equal(result.evidence.count,14);
 assert.equal(result.samplePool.length,20);
 assert.ok(result.evidence.focusedLoss<result.evidence.fullLoss);
 assert.equal(roadPlan({...testJourney,samples:samples.slice(0,16)}).samplePool.length,16);
 const leakage=samples.map(s=>({...s,predictedAt:1}));
 assert.equal(roadPlan({...testJourney,samples:leakage}).samplePool.length,40);
});
test('personal margins exclude future observations and forecasts applied as inputs',()=>{
 const samples=Array.from({length:15},(_,i)=>({mode:'drive',baseMinutes:30,actualMinutes:65,at:add(i-8),external:i<8}));
 assert.equal(roadPlan({...testJourney,samples}).margin,5);
});
test('tab reminder phases survive a sleeping tab and do not claim overdue departures are imminent',()=>{
 assert.deepEqual([11,10,1,0,-1,-30].map(n=>reminderPhase(add(n),10,now)),['waiting','soon','soon','due','passed','passed']);
});
test('local AI output goes through the parser and cannot insert an unmentioned city or date',()=>{
 const input='Going from Home and need to be at PES RR by 8 tomorrow morning. Taking the bus.';
 const raw={from:'Home',to:'PES RR',clock:'08:00',day:'tomorrow',mode:'bus'};
 assert.equal(suggestion(input,raw),'Home to PES RR by 08:00 tomorrow by bus');
 for(const extra of [{to:'Mysuru'},{day:'Friday'},{clock:'25:15'},{mode:'jet'}])assert.throws(()=>suggestion(input,{...raw,...extra}));
});
const timing={trips:[{mode:'walk',started:add(-20),leave:add(-21),deadline:now,at:add(-10),actualMinutes:10,baseMinutes:9,plannedMinutes:21,zone:'UTC',fromZone:'UTC'}],pins:[{name:'School',lat:12,lon:77}],manual:[{at:add(-60),mode:'drive',actualMinutes:32,baseMinutes:20}]};
const empty={trips:[],manual:[],pins:[]};
test('encrypted backups round-trip, reject a wrong passphrase and detect tampering',async()=>{
 const pass='test only passphrase',sealed=await encryptBackup(timing,pass);
 assert.ok(!JSON.stringify(sealed).includes('School'));
 assert.deepEqual(await decryptBackup(sealed,pass),timing);
 await assert.rejects(decryptBackup(sealed,'another phrase'));
 const altered={...sealed,ciphertext:(sealed.ciphertext[0]==='A'?'B':'A')+sealed.ciphertext.slice(1)};
 await assert.rejects(decryptBackup(altered,pass));
});
test('merging repeated backups is idempotent, pins are opt-in and local edits win',()=>{
 const first=mergeRecords(empty,timing,false);assert.equal(first.pins.length,0);
 const edited={...first,trips:[{...first.trips[0],at:add(-9),actualMinutes:11}]};
 const second=mergeRecords(edited,timing,true);
 assert.equal(second.pins.length,1);assert.equal(second.trips.length,1);assert.equal(second.trips[0].actualMinutes,11);
 assert.deepEqual(mergeRecords(second,timing,true),second);
});
test('backup validation rejects invalid times and coordinates, and strips unexpected fields',()=>{
 assert.throws(()=>cleanBackup({...timing,pins:[{name:'abc',lat:92,lon:179}]}));
 assert.throws(()=>cleanBackup({...timing,trips:[{...timing.trips[0],zone:'Mars/Olympus'}]}));
 assert.throws(()=>cleanBackup({...timing,manual:Array(501).fill(timing.manual[0])}));
 const clean=cleanBackup({...timing,trips:[{...timing.trips[0],name:'private'}]});
 assert.ok(!('name'in clean.trips[0]));
});
const origin='https://lastlight.test';
function req(path,id,body,site=origin){
 return new Request(origin+'/api/'+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',origin:site,...(id?{'oai-authenticated-user-id':id}:{})},body:body?JSON.stringify(body):undefined});
}
function bucket(){
 const files=new Map();let counter=0;
 return {get:async k=>files.get(k),delete:async k=>files.delete(k),put:async(k,data,{onlyIf})=>{
  const old=files.get(k);
  if(onlyIf.etagMatches?old?.etag!==onlyIf.etagMatches:old)return null;
  const file={etag:String(++counter),json:()=>JSON.parse(data)};
  files.set(k,file);return file;
 }};
}
const sealed={version:1,salt:'a'.repeat(24),iv:'b'.repeat(16),ciphertext:'c'.repeat(50)};
test('account snapshots are owner-scoped, protected against stale writes, and deletable',async()=>{
 const env={BUCKET:bucket()};
 const call=(owner,action,extra)=>handle(req('vault',owner,{action,...extra}),env);
 const saved=await call('alice','put',{blob:sealed,etag:null});assert.ok(saved.ok);
 assert.equal((await call('alice','put',{blob:sealed,etag:null})).status,409);
 assert.equal((await (await call('bob','read')).json()).blob,null);
 await call('bob','delete');
 const own=await (await call('alice','read')).json();assert.deepEqual(own.blob,sealed);
 assert.ok((await call('alice','put',{blob:sealed,etag:own.etag})).ok);
 assert.equal((await call('alice','put',{blob:sealed,etag:own.etag})).status,409);
 await call('alice','delete');
 assert.equal((await (await call('alice','read')).json()).blob,null);
});
test('account calls reject signed-out visitors, another origin, plaintext and oversized input',async()=>{
 const env={BUCKET:bucket()};
 assert.equal((await handle(req('vault',null,{action:'read'}),env)).status,401);
 assert.equal((await handle(req('vault','alice',{action:'read'},'https://another.test'),env)).status,403);
 assert.equal((await handle(req('vault','alice',{action:'put',blob:timing}),env)).status,400);
 assert.equal((await handle(req('vault','alice',{action:'put',blob:'x'.repeat(651000)}),env)).status,413);
});
test('capability response never exposes service credentials and static assets remain separate',async()=>{
 const env={HERE_API_KEY:'hidden',ASSETS:{fetch:()=>new Response('Home')}};
 assert.deepEqual(await (await handle(req('access','alice'),env)).json(),{here:true,vault:false,flights:false});
 assert.equal(await (await handle(new Request(origin+'/index.html'),env)).text(),'Home');
 assert.equal((await handle(req('flight','alice',{}),env)).status,503);
});
const route={mode:'drive',from:[12.98,77.59],to:[13.2,77.7],deadline:add(100)};
const section=(a,b,type='vehicle')=>({departure:{time:format(a)},arrival:{time:format(b)},type,summary:{typicalDuration:1200}});
test('car traffic estimate uses requested arrival time and keeps typical duration separate',async()=>{
 const reply=await hereRoute(route,'test',async url=>{
  assert.equal(url.searchParams.get('arrivalTime'),format(100));assert.equal(url.searchParams.get('transportMode'),'car');
  return Response.json({routes:[{sections:[section(71,100)]}]});
 },now);
 assert.equal(reply.durationMinutes,29);assert.equal(reply.typicalMinutes,20);
 await assert.rejects(hereRoute({...route,mode:'motorcycle'},'test',null,now));
});
test('international transit rejects broken connections, walking-only, critical and late journeys',async()=>{
 const result=await hereRoute({...route,mode:'transit'},'test',async url=>{
  assert.equal(url.host,'transit.router.hereapi.com');
  return Response.json({routes:[{sections:[section(80,99,'pedestrian')]},{sections:[section(72,101,'transit')]},{sections:[section(76,90,'transit'),section(88,99,'transit')]},{sections:[section(70,95,'transit')],notices:[{severity:'critical'}]},{sections:[section(60,92,'transit')]}]});
 },now);
 assert.equal(result.departure,add(60));
});
test('client ignores stale and future provider data',async t=>{
 t.mock.method(Date,'now',()=>now);
 let age=3;
 t.mock.method(globalThis,'fetch',async()=>Response.json({checkedAt:add(age),arrival:add(80),departure:add(40),durationMinutes:40}));
 const request=()=>requestRoute({lat:10,lon:20},{lat:11,lon:21},add(100),'drive');
 await assert.rejects(request(),/Expired/);age=-3;await assert.rejects(request(),/Expired/);age=0;assert.equal((await request()).provider,'here');
});
test('flight number search matches the airports and ticket instant, including cancellation',async()=>{
 const fake={flight:{iata:'XX123'},flight_status:'cancelled',departure:{iata:'BLR',scheduled:format(75)},arrival:{iata:'DXB',estimated:format(330)}};
 const ticket={number:'XX123',from:'BLR',to:'DXB',depart:add(75)};
 const provider=async()=>Response.json({data:[fake]});
 assert.equal((await flightStatus(ticket,'test',provider,now)).status,'cancelled');
 await assert.rejects(flightStatus({...ticket,to:'LHR'},'test',provider,now),/unique/);
 await assert.rejects(flightStatus({...ticket,depart:add(200)},'test',provider,now),/unique/);
 await assert.rejects(flightStatus(ticket,'test',async()=>Response.json({data:[fake,fake]}),now),/unique/);
});
test('provider timeout and upstream details do not leak secrets',async()=>{
 const response=await handle(req('route','alice',{...route,deadline:Date.now()+3600000}),{HERE_API_KEY:'hidden'},async url=>{throw Error(url.href)});
 assert.equal(response.status,502);assert.doesNotMatch(await response.text(),/hidden/);
});
