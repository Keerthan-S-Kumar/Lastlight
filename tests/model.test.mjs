import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {predictRide} from '../model/reliability.mjs';

const root = new URL('../model/', import.meta.url);
const loadJson = name => JSON.parse(readFileSync(new URL(name, root)));
const source = loadJson('source.json');
const card = loadJson('model-card.json');
const weekday = {route:'Red', direction:0, from:'place-harsq', to:'place-pktrm',
  departure:'2026-03-16T08:15:00-04:00', scheduledMinutes:14};

test('historical estimates are directed, weekday-scoped and ordered', () => {
  const p = predictRide(weekday);
  assert.equal(p.trained, true);
  assert.ok(p.samples > 100);
  assert.ok(p.p50Minutes <= p.p80Minutes && p.p80Minutes <= p.p90Minutes && p.p90Minutes <= p.p95Minutes);
  assert.equal(predictRide({...weekday,direction:1}).trained, false);
  assert.equal(predictRide({...weekday,departure:'2026-03-15T12:00:00-04:00'}).trained, false);
  assert.equal(predictRide({...weekday,departure:'2026-03-14T01:00:00-04:00'}).trained, true);
  assert.equal(predictRide({...weekday,departure:'2026-03-16T01:00:00-04:00'}).trained, false);
  assert.equal(predictRide({...weekday,to:'place-unknown'}).samples, 0);
});

test('shipped JavaScript reproduces the reported holdout size, MAE, pinball loss and empirical coverage', () => {
  const rows = gunzipSync(readFileSync(new URL('rides.csv.gz',root))).toString().trim().split('\n').slice(1);
  const seen = new Set();
  let n=0, covered=0, error=0, pinball=0;
  for (const line of rows) {
    const [serviceDate,i,d,departure,seconds] = line.split(',');
    if (!source.testDates.includes(serviceDate) || seen.has(line) || +seconds<=0) continue;
    seen.add(line);
    const serviceDay = new Date(departure+'Z');
    if (serviceDay.getUTCHours()<3) serviceDay.setUTCDate(serviceDay.getUTCDate()-1);
    if (serviceDay.toISOString().slice(0,10)!==serviceDate) continue;
    const [route,from,to] = source.corridors[+i];
    // Both held-out dates and their early-morning tails fall within EDT.
    const p = predictRide({route,direction:+d,from,to,departure:departure+'-04:00',scheduledMinutes:10});
    assert.equal(p.trained, true);
    n++;
    const residual = +seconds - 60*p.p90Minutes;
    if (+seconds/60 <= p.p90Minutes) covered++;
    error += Math.abs(+seconds-60*p.p50Minutes);
    pinball += Math.max(.9*residual,-.1*residual);
  }
  assert.equal(n, card.holdout.observations);
  assert.ok(Math.abs(error/n-card.holdout.medianMAESeconds) < .0051);
  assert.ok(Math.abs(covered/n-card.holdout.coverage['90']) < .000051);
  assert.ok(Math.abs(pinball/n-card.holdout.p90PinballSeconds) < .0051);
});
