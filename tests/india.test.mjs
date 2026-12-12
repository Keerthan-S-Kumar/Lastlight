import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {populate,places,matches,stations,journeyNetwork,searchIndia} from '../world/india.mjs';
import {bengaluruRoute} from '../world/bengaluru/planner.mjs';
import {finish,intent,calendar,metrics} from '../world/records.mjs';
const read=k=>JSON.parse(readFileSync(new URL('../world/india/'+k+'.json',import.meta.url)));
const index=read('stations');
populate(read('places'),index);
const now=Date.parse('2026-12-12T09:00:00+05:30');
test('Indian place index and common city aliases',()=>{
 assert.equal(new Set(places.map(p=>p.state)).size,36);
 assert.ok(places.length>7000);
 for(const q of ['Bangalore','ಬೆಂಗಳೂರು','BLR'])assert.equal(matches(q)[0].name,'Bengaluru');
 assert.equal(matches('bombay')[0].name,'Mumbai');
 assert.equal(matches('madras')[0].name,'Chennai');
 assert.equal(matches('','Ladakh')[0].state,'Ladakh');
 assert.equal(searchIndia('Rajiv Chowk','delhi')[0].network,'delhi');
 assert.ok(stations.length>800);
});
for(const [area,meta] of Object.entries(index)){
 const data=read(area);
 test(meta.name+' station pair resolves a valid weekend and weekday departure',()=>{
  const row=data.patterns.filter(r=>r[0]==='Metro').sort((a,b)=>b[4].length-a[4].length)[0]||data.patterns[0];
  const point=i=>{const [name,lat,lon]=data.stops[row[3][i][0]];return {name,lat,lon}};
  const a=point(0),b=point(Math.min(6,row[3].length-1));
  assert.equal(journeyNetwork(a,b),area);
  for(const offset of [0,2]){
   const deadline=now+offset*86400000+330*60000;
   const trip=bengaluruRoute(data,a,b,deadline);
   assert.ok(trip.arrival<=deadline&&trip.departure<deadline&&trip.departure>deadline-4*3600000);
   assert.ok(trip.legs.length>=3);
   assert.ok(trip.legs.every((l,i)=>l.arrival>=l.departure&&(!i||l.departure>=trip.legs[i-1].arrival)));
  }
  assert.throws(()=>bengaluruRoute(data,a,b,now+400*86400000),/snapshot/);
 });
}
test('local request parser checks deadlines and understands saved names',()=>{
 const trip=intent('Mumbai to Pune by 6 pm tomorrow by car',[],now);
 assert.equal(trip.mode,'drive');assert.equal(trip.when,'2026-12-13T18:00');
 assert.equal(intent('from home to Delhi by 9:30 am by metro',[{name:'Home',lat:28.4,lon:77.1}],now).mode,'transit');
 assert.throws(()=>intent('Mumbai to Pune by 42:99',[],now));
 assert.throws(()=>intent('Mumbai to Pune by 6 am today',[],now));
});
test('tracked trips keep deadlines distinct from time budgets and export UTC calendar alarms',()=>{
 const active={leave:now,started:now+600000,deadline:now+1200000,baseMinutes:10,plannedMinutes:20};
 const row=finish(active,now+1500000);
 assert.deepEqual(metrics([row]),{onTime:0,error:'5.0',within:100});
 assert.throws(()=>finish(active,now));
 const ics=calendar(active,now);assert.match(ics,/DTSTART:20261212T033000Z/);assert.match(ics,/TRIGGER:-PT10M/);
});

test('Bhopal morning deadline only permits the previous service day',()=>{
 const data=read('bhopal'),seq=data.patterns[0][3];
 const at=i=>{const [name,lat,lon]=data.stops[seq[i][0]];return {name,lat,lon}};
 assert.ok(bengaluruRoute(data,at(0),at(6),now).departure<now-9*3600000);
});

import {compareMargins} from '../world/personal-model.mjs';
import {forecastHour} from '../world/forecast.mjs';
test('chronological replay excludes future observations, ties and unmatched modes',()=>{
 const samples=Array.from({length:8},(_,i)=>({mode:'drive',baseMinutes:20,actualMinutes:30,at:now+i*60000}));
 assert.equal(compareMargins(samples.slice(0,6)),null);
 assert.equal(compareMargins(samples.reverse()).count,2);
 samples[0].predictedAt=now+5*60000;
 assert.equal(compareMargins(samples).count,1);
 samples[1].mode='walk';
 assert.equal(compareMargins(samples),null);
});
test('hourly weather looks up each timestamp in UTC and omits missing data',()=>{
 const hours={time:[3600,7200],temperature_2m:[25,24],precipitation_probability:[10,null],wind_speed_10m:[11,9]};
 assert.match(forecastHour(hours,3600100),/25°C · 10%/);
 assert.equal(forecastHour(hours,7200000),null);
 assert.equal(forecastHour(hours,9100000),null);
});
