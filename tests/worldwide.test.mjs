import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {populateWorld,globalSearch,airports,highlights,coords,preferredAirport,distance,byId} from '../world/world.mjs';
import {placeZone,wallTime,resolveTime} from '../world/time.mjs';
import {unwrapGeometry} from '../world/map.mjs';
import {airTimeline,arc} from '../world/air.mjs';
import {intent} from '../world/records.mjs';
import {demoStops} from '../world/examples.mjs';
import {transitProvider,transitRoute} from '../world/providers.mjs';
const read=file=>JSON.parse(fs.readFileSync(new URL('../world/gazetteer/'+file+'.json',import.meta.url)));
const index=read('world');
populateWorld(index,read('airports'));
const airport=code=>airports().find(p=>p.code===code);
const time=Date.parse('2026-12-13T13:00:00Z');
test('every indexed row has a unique ID, country and coordinates, with no missing shards',()=>{
 const ids=new Set(),counts={};
 for(const shard of index.shards){
  for(const [id,name,lat,lon,region,zone] of read('cities-'+shard)){
   assert.ok(name&&Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180);
   assert.ok(!ids.has(id));ids.add(id);
   const [code]=index.regions[region];assert.ok(index.countries[code]);assert.ok(zone in index.zones);
   counts[code]=(counts[code]||0)+1;
  }
 }
 assert.equal(ids.size,index.cities+index.polar);
 assert.equal(Object.keys(counts).length,247);assert.deepEqual(counts,index.counts);
 for(const z of index.zones.filter(Boolean))assert.doesNotThrow(()=>new Intl.DateTimeFormat('en',{timeZone:z}));
});
test('every featured city is searchable from its link and airport codes are distinct',async()=>{
 for(const p of highlights())assert.equal((await byId(p.id)).name,p.name);
 assert.equal(airports().length,4133);
 assert.equal(new Set(airports().map(a=>a.code)).size,4133);
 for(const a of airports()){
  assert.ok(Math.abs(a.lat)<=90&&Math.abs(a.lon)<=180);
  assert.ok(placeZone(a));
 }
});
for(const [term,cc] of Object.entries({'Tokyo':'JP','東京':'JP','Oslo':'NO','New York':'US','London, Canada':'CA','Cape Town':'ZA','Sao Paulo':'BR','Auckland':'NZ','McMurdo':'AQ','Zürich':'CH','서울':'KR','LHR':'GB','Dubai':'AE','Kiritimati':'KI'})){
 test('country matching for '+term,async()=>{
  const rows=await globalSearch(term,{deep:false});
  if(term==='Kiritimati'&&!rows.length)assert.equal(airport('CXI').countryCode,cc);
  else assert.equal(rows[0]?.countryCode,cc);
 });
}
test('lazy search reaches small localities outside highlighted cities',async t=>{
 t.mock.method(globalThis,'fetch',async url=>({ok:true,json:async()=>JSON.parse(fs.readFileSync(url))}));
 const rows=await globalSearch('Húsavík',{country:'IS'});assert.ok(rows.some(p=>p.geo==='2629833'&&p.alias==='Húsavík'));
 assert.equal((await byId(rows[0].id)).name,rows[0].name);
});
test('country and region filters disambiguate names and airport suggestion selects passenger transport',async()=>{
 const [London]=await globalSearch('London',{country:'CA',deep:false});
 assert.equal(London.countryCode,'CA');assert.equal(London.zone,'America/Toronto');
 const [nyc]=await globalSearch('nyc',{deep:false});
 assert.equal(preferredAirport(nyc).port.type,'large_airport');
 assert.equal(preferredAirport(nyc).port.code,'LGA');
 assert.match(coords({lat:-33.86,lon:-73}),/S.*W/);
});
test('date line arc fits a narrow span and stays on the short path',()=>{
 const a=airport('NAN'),b=airport('APW');
 const path=unwrapGeometry(arc(a,b));
 assert.ok(path.length>100);assert.ok(Math.abs(Math.abs(path[0][1]-path.at(-1)[1])-(360-Math.abs(a.lon-b.lon)))<1e-5);
 assert.ok(distance(a,b)<1400);
 assert.ok(path.every(([y,x],i)=>Math.abs(y)<=90&&(!i||Math.abs(x-path[i-1][1])<1)));
});
test('ticket arriving on an earlier local date still gets correct airport and destination buffers',()=>{
 const depart=resolveTime('2026-12-15T09:00',placeZone(airport('AKL'))).ms;
 const arrive=resolveTime('2026-12-14T19:00',placeZone(airport('HNL'))).ms;
 const plan=airTimeline({depart,arrive,deadline:arrive+80*60000,access:30,checkin:150,exit:30,bags:40,delay:10});
 assert.equal(wallTime(plan.leave,'Pacific/Auckland'),'2026-12-15T05:50');
 assert.equal(plan.slack,10);assert.equal((arrive-depart)/3600000,9);
});
test('negative slack is visible, impossible ticket times fail',()=>{
 const trip={depart:time,arrive:time+7200000,deadline:time+7200000,bags:30,exit:10,checkin:60,access:20};
 assert.equal(airTimeline(trip).slack,-40);
 assert.throws(()=>airTimeline({...trip,arrive:time-60000}));
 assert.throws(()=>airTimeline({...trip,checkin:-5}));
});
test('airport intent resolves destination-local deadline and date',()=>{
 const result=intent('BLR to LHR by 7 pm tomorrow by flight',[],time);
 assert.equal(result.mode,'flight');assert.equal(result.when,'2026-12-14T19:00');assert.equal(result.to.code,'LHR');
 assert.equal(placeZone(result.from),'Asia/Kolkata');
});
test('provider boundaries exclude unsupported pairs',()=>{
 for(const key of ['berlin','swiss','entur','tfl'])assert.equal(transitProvider(...demoStops(key)),key);
 assert.equal(transitProvider(airport('LHR'),airport('OSL')),null);
 assert.equal(transitProvider(airport('ARN'),airport('ARN')),null);
});
const at=minutes=>new Date(time+minutes*60000).toISOString();
test('Entur uses an arrival deadline and distinct query cache keys',async()=>{
 const calls=[];
 const fetcher=async(url,init)=>{
  calls.push(JSON.parse(init.body).query);
  const legs=delta=>[{mode:'rail',expectedStartTime:at(delta-30),expectedEndTime:at(delta),line:{publicCode:'R1'},realtime:true}];
  return {ok:true,json:async()=>({data:{trip:{tripPatterns:[{legs:legs(-10)},{legs:legs(2)},{legs:legs(-3)}]}}})};
 };
 const trip=await transitRoute(...demoStops('entur'),time,{fetcher});
 assert.equal(trip.arrival,time-3*60000);assert.ok(trip.legs[0].predicted);
 assert.match(calls[0],/arriveBy:true/);assert.equal(trip.timeZone,'Europe/Oslo');
 await transitRoute(...demoStops('entur'),time+60000,{fetcher});
 assert.equal(calls.length,2);
});
test('Berlin ignores cancelled trains, broken connections and arrivals after the deadline',async()=>{
 const leg=(a,b,props={})=>({departure:at(a),arrival:at(b),line:{name:'S5',product:'suburban'},...props});
 const fetcher=async url=>{
  assert.equal(new URL(url).searchParams.get('arrival'),at(0));
  const journeys=[[leg(-6,-2,{cancelled:true})],[leg(-5,-1,{reachable:false})],[leg(-15,-2),leg(-5,0)],[leg(-7,2)],[leg(-17,-9)]].map(legs=>({legs}));
  return {ok:true,json:async()=>({journeys})};
 };
 const trip=await transitRoute(...demoStops('berlin'),time,{fetcher});
 assert.equal(trip.departure,time-17*60000);
 assert.equal(trip.legs[0].mode,'S-Bahn');
});

import {renderCard} from '../world/trip-card.mjs';
test('offline cards preserve local dates, escape untrusted text and work without scripts or hosted assets',()=>{
 const html=renderCard({origin:'Tokyo <script>bad()</script>',destination:'Honolulu',fromZone:'Asia/Tokyo',zone:'Pacific/Honolulu',leave:time,deadline:time+36000000,source:'Local test',detail:'Data & times',steps:[['Walk','09:00']],geometry:arc(airport('HND'),airport('HNL'))});
 assert.doesNotMatch(html,/<script|<link |<img /);
 assert.match(html,/&lt;script&gt;/);assert.match(html,/Pacific\/Honolulu/);assert.match(html,/<polyline/);
});

import {departureScenario} from '../world/personal-model.mjs';
test('leave-time slider keeps known delays separate and avoids small-sample confidence',()=>{
 const opts={mode:'drive',baseMinutes:20,delayMinutes:5,leave:time,deadline:time+30*60000};
 const samples=[20,21,22,23,24,25].map((actualMinutes,i)=>({mode:'drive',baseMinutes:20,actualMinutes,at:time-i*60000}));
 assert.equal(departureScenario(samples.slice(0,5),opts).covered,null);
 assert.equal(departureScenario(samples,opts).covered,6);
 const shifted=departureScenario(samples,{...opts,offset:4});
 assert.equal(shifted.slack,1);assert.equal(shifted.covered,2);
 assert.equal(shifted.arrival,time+29*60000);
 assert.equal(departureScenario(samples,{...opts,offset:10}).slack,-5);
});
