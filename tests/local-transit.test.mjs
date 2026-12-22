import test from 'node:test';
import assert from 'node:assert/strict';
import {readSchedule,gtfsFiles} from '../world/local-transit.mjs';
import {deflateRawSync,crc32} from 'node:zlib';

const base={
 'agency.txt':'agency_name,agency_timezone\n"City, Rail",Asia/Kolkata',
 'routes.txt':'route_id,route_short_name,route_type\nR,Limited,2',
 'calendar.txt':'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nS,1,1,1,1,1,1,0,20260101,20271231',
 'calendar_dates.txt':'service_id,date,exception_type\nS,20261214,2\nS,20261213,1',
 'stops.txt':'stop_id,stop_name,stop_lat,stop_lon\r\nA,"Central, \"\"Main\"\"",12,77\r\nB,Park,13,78\r\nC,End,14,79',
 'trips.txt':'route_id,service_id,trip_id\nR,S,night\nR,S,later',
 'stop_times.txt':'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type\nnight,24:30:00,24:30:00,C,3,0,0\nnight,24:10:00,24:12:00,B,2,0,0\nnight,23:55:00,23:55:00,A,1,0,0\nlater,24:10:00,24:10:00,A,1,0,0\nlater,24:40:00,24:40:00,C,3,0,0'
};
const at=(date,time)=>Date.parse('2026-12-'+date+'T'+time+':00+05:30');
function plan(feed,date,time){return feed.route(feed.stops[0],feed.stops[2],at(date,time))}
test('a quoted name, unordered rows and a past-midnight arrival use the prior service day',()=>{
 const feed=readSchedule(base),trip=plan(feed,13,'00:38');
 assert.equal(feed.stops[0].name,'Central, "Main"');
 assert.equal(trip.departure,at(12,'23:55'));assert.equal(trip.arrival,at(13,'00:30'));
 assert.equal(trip.geometry.length,3);assert.equal(trip.durationMinutes,35);
 assert.equal(plan(feed,13,'00:40').departure,at(13,'00:10'));
});
test('calendar exceptions add Sunday and remove Monday',()=>{
 const feed=readSchedule(base);
 assert.equal(plan(feed,14,'00:40').departure,at(14,'00:10'));
 assert.throws(()=>plan(feed,15,'00:40'),/No direct service/);
});
test('frequency templates, stop restrictions, and missing service dates cannot produce departures',()=>{
 const files={...base,'frequencies.txt':'trip_id,start_time,end_time,headway_secs\nlater,07:00:00,08:00:00,900'};
 assert.equal(plan(readSchedule(files),13,'00:40').arrival,at(13,'00:30'));
 for(const value of [['A,1,0,0','A,1,1,0'],['C,3,0,0','C,3,0,1']]){
  const feed=readSchedule({...files,'stop_times.txt':base['stop_times.txt'].replace(...value)});
  assert.throws(()=>plan(feed,13,'00:40'));
 }
 assert.throws(()=>readSchedule({...files,'calendar.txt':'','calendar_dates.txt':''}));
});
test('a spring-forward service day is anchored to local noon minus twelve hours',()=>{
 const files={...base,'agency.txt':'agency_name,agency_timezone\nRegional,America/New_York','calendar_dates.txt':'service_id,date,exception_type\nS,20270314,1','stop_times.txt':'trip_id,arrival_time,departure_time,stop_id,stop_sequence\nnight,03:30:00,03:30:00,A,1\nnight,04:00:00,04:00:00,C,2'};
 const feed=readSchedule(files),trip=feed.route(feed.stops[0],feed.stops[2],Date.parse('2027-03-14T08:15Z'));
 assert.equal(trip.departure,Date.parse('2027-03-14T07:30Z'));
});
function archive(data){
 const locals=[],directory=[];let offset=0;
 for(const [file,s] of Object.entries(data)){
  const name=Buffer.from('feed/'+file),bytes=Buffer.from(s),packed=deflateRawSync(bytes);
  const local=Buffer.alloc(30),record=Buffer.alloc(46);
  local.writeUInt32LE(0x04034b50);local.writeUInt16LE(8,8);local.writeUInt16LE(name.length,26);
  record.writeUInt32LE(0x02014b50);record.writeUInt16LE(8,10);record.writeUInt16LE(name.length,28);record.writeUInt32LE(offset,42);
  for(const [b,i] of [[local,14],[record,16]]){b.writeUInt32LE(crc32(bytes),i);b.writeUInt32LE(packed.length,i+4);b.writeUInt32LE(bytes.length,i+8)}
  locals.push(local,name,packed);directory.push(record,name);offset+=local.length+name.length+packed.length;
 }
 const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(Object.keys(data).length,10);e.writeUInt32LE(offset,16);
 return Buffer.concat([...locals,...directory,e]);
}
test('GTFS ZIP and individual files yield equivalent service, corrupt archives are rejected',async()=>{
 const zipped=archive(base),fromZip=await gtfsFiles([new File([zipped],'regional.zip')]);
 const files=await gtfsFiles(Object.entries(base).map(([file,data])=>new File([data],file)));
 assert.deepEqual(fromZip,files);
 const trip=plan(readSchedule(fromZip),13,'00:40');assert.equal(trip.durationMinutes,30);
 zipped[65]^=1;await assert.rejects(gtfsFiles([new File([zipped],'bad.zip')]));
 await assert.rejects(gtfsFiles([new File(['z'],'broken.zip')]));
 await assert.rejects(gtfsFiles([{size:41*1024*1024,name:'huge.zip'}]));
});
