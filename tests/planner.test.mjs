import test from 'node:test';
import assert from 'node:assert/strict';
import {MINUTE as M,localDateTime,parseBostonDate} from '../planner/time.mjs';
import {planJourneys} from '../planner/routes.mjs';
const predict=({scheduledMinutes:s})=>({p50Minutes:s,p80Minutes:s+3,p90Minutes:s+6,trained:true});
const leg=(from,to,line='Red')=>({from,to,line});
const train=(id,from,to,d,a,line='Red')=>({tripId:id,from,to,line,departure:d*M,arrival:a*M,source:'schedule',scheduledMinutes:a-d});
const direct={legs:[leg('A','B')],transfer:null};
const input={paths:[direct],deadline:60*M,now:10*M,walkIn:4,walkOut:3,predict};
test('works backwards from the door deadline, comparing timetable and model',()=>{
 const services=[train('early','A','B',34,50),train('late','A','B',40,57)];
 const r=planJourneys({...input,services});assert.equal(r.choices[0].leave,30*M);assert.equal(r.choices[0].final,56*M);assert.equal(r.nominal.leave,36*M);
 assert.equal(planJourneys({...input,services,margin:'typical'}).choices[0].leave,36*M);
});
test('checks transfer walks after a modelled late arrival and avoids duplicate first trains',()=>{
 const path={legs:[leg('A','B'),leg('C','D','Blue')],transfer:{minutes:5}};
 const services=[train('r','A','B',20,30),train('b1','C','D',36,45,'Blue'),train('b2','C','D',39,50,'Blue'),train('b3','C','D',40,51,'Blue')];
 const r=planJourneys({...input,paths:[path],services});assert.equal(r.choices.length,1);assert.equal(r.choices[0].rides[1].service.tripId,'b2');
});
test('rejects a train unreachable from the starting door and an invalid trip',()=>{
 assert.equal(planJourneys({...input,services:[train('passed','A','B',13,20),train('invalid','A','B',25,21)]}).choices.length,0);
});
test('preserves the predicted arrival as the live anchor and then adds model spread',()=>{
 const s={...train('live','A','B',30,50),source:'live',scheduledMinutes:10};
 const r=planJourneys({...input,services:[s]});assert.equal(r.choices[0].final,56*M);
});
test('Boston deadline roundtrips both UTC offsets and rejects missing spring hour',()=>{
 for(const date of ['2026-12-10T17:25','2026-07-10T07:10'])assert.equal(localDateTime(parseBostonDate(date,0)),date);
 assert.ok(Number.isNaN(parseBostonDate('2026-03-08T02:30',0)));
 const later=Date.parse('2026-11-01T06:00:00Z');assert.equal(parseBostonDate('2026-11-01T01:15',later),Date.parse('2026-11-01T06:15:00Z'));
});
