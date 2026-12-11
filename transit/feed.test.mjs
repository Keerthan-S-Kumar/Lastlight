import test from 'node:test';
import assert from 'node:assert/strict';
import {STATIONS,pathsBetween,exampleServices} from './network.mjs';
import {scheduleWindows,joinServices,loadTransit} from './feeds.mjs';

const min=60000;
const time=Date.parse('2026-12-10T14:00:00-05:00');
const empty={data:[],included:[]};
const red=pathsBetween('place-harsq','place-cntsq');
const iso=offset=>new Date(time+offset*min).toISOString();
const included=['harsq','cntsq'].map((id,i)=>({type:'stop',id:'platform'+i,relationships:{parent_station:{data:{id:'place-'+id}}}}));
function stopEvent(trip,platform,attrs={}){
  return {attributes:{direction_id:0,stop_sequence:2+platform,...attrs},relationships:{
    trip:{data:{id:trip}},stop:{data:{id:'platform'+platform}},route:{data:{id:'Red'}}}};
}
const rowPair=(id,attrs={})=>[
  stopEvent(id,0,{departure_time:iso(12),...attrs}),
  stopEvent(id,1,{arrival_time:iso(16),...attrs})
];
const body=rows=>({data:rows,included});
const response=(packet,ts=time)=>new Response(JSON.stringify(packet),{headers:{'last-modified':new Date(ts).toUTCString()}});

test('network covers connected routes, separate Red branches and explicit street transfers',()=>{
  assert.equal(STATIONS.length,52);
  for(const a of STATIONS)for(const b of STATIONS){
    const paths=pathsBetween(a.id,b.id);
    if(a===b){assert.equal(paths.length,0);continue}
    assert.ok(paths.length>0);
    for(const p of paths){
      assert.ok(p.legs.length<=2);
      assert.equal(p.legs[0].from,a.id);assert.equal(p.legs.at(-1).to,b.id);
      assert.ok(p.legs.every(l=>l.minutes>0&&l.stops[0]===l.from&&l.stops.at(-1)===l.to));
    }
  }
  assert.equal(pathsBetween('place-asmnl','place-brntn')[0].transfer.from,'place-jfk');
  assert.equal(pathsBetween('place-harsq','place-aport')[0].transfer.kind,'street');
  assert.equal(pathsBetween('place-harsq','place-bbsta')[0].transfer.kind,'station');
});

test('MBTA service days use Boston local time after midnight and split at 03:00',()=>{
  const now=Date.parse('2026-12-10T00:10:00-05:00'),deadline=now+45*min;
  assert.deepEqual(scheduleWindows(now,deadline),[{date:'2026-12-09',min:'24:05',max:'25:30'}]);
  const before=Date.parse('2026-12-10T02:45:00-05:00');
  assert.deepEqual(scheduleWindows(before,before+18*min),[{date:'2026-12-09',min:'26:40',max:'27:00'},{date:'2026-12-10',min:'03:00',max:'03:40'}]);
});

test('join uses matching trips and boarding stops, honors cancelled/skipped service, and separates modeled arrival',()=>{
  const schedule=body(['live','delay','cancel','skip','wrong','board','orphan'].flatMap(id=>rowPair(id,id==='board'?{pickup_type:1}:{})));
  const observed=body([
    stopEvent('live',0,{departure_time:iso(14)}),stopEvent('live',1,{arrival_time:iso(18)}),
    stopEvent('delay',0,{departure_time:iso(17)}),
    stopEvent('cancel',1,{schedule_relationship:'CANCELLED'}),
    stopEvent('skip',0,{schedule_relationship:'SKIPPED'}),
    stopEvent('wrong',1,{arrival_time:iso(17),stop_sequence:0}),
    stopEvent('unjoined',1,{arrival_time:iso(16)})
  ]);
  const services=joinServices(red,schedule,observed);
  assert.deepEqual(services.map(s=>s.tripId).sort(),['delay','live','orphan']);
  const delayed=services.find(s=>s.tripId==='delay');
  assert.equal(delayed.source,'mixed');assert.equal(delayed.arrivalSource,'projected');
  assert.equal(delayed.scheduledMinutes,4);assert.equal(delayed.arrival,time+21*min);
  assert.equal(services.find(s=>s.tripId==='live').source,'live');
  assert.equal(services.find(s=>s.tripId==='orphan').source,'schedule');
});

test('expired predictions are withheld while valid scheduled trips and relevant alerts survive',async()=>{
  const alerts={data:[
    {id:'relevant',attributes:{header:'Harvard platform information',informed_entity:[{route:'Red',stop:'place-harsq'}],active_period:[{start:iso(-15),end:iso(20)}]}},
    {id:'other',attributes:{header:'Assembly station information',informed_entity:[{route:'Orange',stop:'place-astao'}]}},
    {id:'past',attributes:{header:'Expired',informed_entity:[{route:'Red'}],active_period:[{start:iso(-66),end:iso(-30)}]}}
  ]};
  const fetcher=async url=>{
    const endpoint=new URL(url).pathname;
    if(endpoint==='/alerts')return response(alerts);
    if(endpoint==='/schedules')return response(body(rowPair('train')));
    return response(body([stopEvent('train',0,{schedule_relationship:'CANCELLED'})]),time-4*min);
  };
  const result=await loadTransit({paths:red,now:time,deadline:time+60*min,fetcher});
  assert.equal(result.status.predictions.state,'stale');
  assert.equal(result.services.length,1);assert.equal(result.services[0].source,'schedule');
  assert.deepEqual(result.alerts.map(a=>a.id),['relevant']);assert.equal(result.alerts[0].scope,'station');
});

test('a distant departure does not fetch forecasts and an empty timetable stays empty',async()=>{
  const endpoints=new Set();
  const result=await loadTransit({paths:pathsBetween('place-qnctr','place-brntn'),now:time,deadline:time+8*60*min,fetcher:async url=>{endpoints.add(new URL(url).pathname);return response(empty)}});
  assert.ok(!endpoints.has('/predictions'));assert.equal(result.status.predictions.state,'outside-window');
  assert.equal(result.services.length,0);
  const examples=exampleServices(red,{now:time,deadline:time+60*min});
  assert.ok(examples.length && examples.every(s=>s.source==='example' && s.arrival>s.departure));
});
