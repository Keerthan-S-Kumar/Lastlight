import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {workBack,cityTrips} from '../world/itinerary.mjs';
import {wallTime,resolveTime,placeZone} from '../world/time.mjs';
import {bengaluruRoute} from '../world/bengaluru/planner.mjs';
import {unwrapGeometry} from '../world/map.mjs';
const db=JSON.parse(fs.readFileSync(new URL('../world/bengaluru/timetable.json',import.meta.url)));
const deadline=Date.parse('2026-12-11T11:00:00+05:30');
for(const [id,check] of [['bengaluru','Metro'],['airport','Bus']])test('Bengaluru '+id+' yields a usable '+check+' journey',()=>{
 const {from,to}=cityTrips[id],r=bengaluruRoute(db,from,to,deadline);
 assert.ok(r.arrival<=deadline&&r.departure<r.arrival);assert.ok(r.legs.some(l=>l.mode===check));
 for(let i=1;i<r.legs.length;i++)assert.ok(r.legs[i].departure>=r.legs[i-1].arrival);
 assert.ok(r.geometry.length>2);
});
test('date boundary, half-hour zone and nonexistent wall times',()=>{
 assert.equal(placeZone(cityTrips.bengaluru.from),'Asia/Kolkata');assert.equal(resolveTime('2026-12-11T11:00','Asia/Kolkata').ms,deadline);
 assert.equal(wallTime(deadline,'Asia/Kolkata'),'2026-12-11T11:00');
 assert.equal(resolveTime('2026-03-08T02:15','America/New_York'),null);
 assert.ok(resolveTime('2026-11-01T01:30','America/New_York').ambiguous);
});
test('manual multi-leg journey budgets transfers once and rejects invalid times',()=>{
 const r=workBack([{mode:'rail',baseMinutes:60},{mode:'transfer',baseMinutes:15},{mode:'ferry',baseMinutes:22}],deadline,[],'extra');
 assert.equal(r.items[1].minutes,0);assert.equal(r.items[1].arrive,r.items[2].leave);assert.equal(r.leave,deadline-r.duration*60000);
 assert.throws(()=>workBack([{mode:'bus',baseMinutes:-1}],deadline,[],'extra'));
});
test('map route crosses the antimeridian in the short direction',()=>{
 assert.deepEqual(unwrapGeometry([[179,23],[-179,24]]),[[23,179],[24,181]]);
});
test('expired Bengaluru timetables do not present active services',()=>{
 const {from,to}=cityTrips.bengaluru;assert.throws(()=>bengaluruRoute(db,from,to,Date.parse('2030-01-01')),/outside/);
});
