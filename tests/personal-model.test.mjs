import test from 'node:test';
import assert from 'node:assert/strict';
import {predictAllowance} from '../world/personal-model.mjs';

const plan = {mode:'bus',baseMinutes:30,level:'extra'};
const logs = (overruns,mode='bus',baseMinutes=30) => overruns.map((delay,i)=>({
  mode,baseMinutes,actualMinutes:baseMinutes+delay,at:Date.UTC(2026,0,1+i)
}));

test('defaults are explicitly unlearned and distinguish planning preferences',()=>{
  assert.equal(predictAllowance([],plan).minutes,5);
  assert.equal(predictAllowance(undefined,{...plan,level:'typical'}).minutes,0);
  assert.deepEqual([predictAllowance([],plan).learned,predictAllowance([],plan).count],[false,0]);
  assert.equal(predictAllowance(logs([5,5,6,7,8]),plan).learned,false);
  assert.throws(()=>predictAllowance([], {mode:'rail',baseMinutes:0}),RangeError);
  assert.throws(()=>predictAllowance([], {...plan,level:'invalid'}),RangeError);
});

test('learns from genuine matching inputs, ignores corrupt, duplicate, mismatched and dissimilar trips',()=>{
  const comparable = logs([6,7,5,9,12,8]);
  const sample = [...comparable, ...logs([150],'flight',600),...logs([90],'bus',120),
    {mode:'bus',baseMinutes:0,actualMinutes:30,at:1000},null,
    {mode:'bus',baseMinutes:30,actualMinutes:31,at:'n/a'},
    {mode:'bus',baseMinutes:30,actualMinutes:false,at:1000},comparable[1]];
  const output = predictAllowance(sample,{...plan,mode:' BUS '});
  assert.equal(output.count,6);
  assert.equal(output.learned,true);
  assert.equal(output.minutes,7);
  assert.deepEqual(output,predictAllowance(comparable,plan));
  assert.equal(predictAllowance(sample,{...plan,mode:'flight',baseMinutes:600}).count,1);
});

test('retains the newest comparable observations and never grants negative time',()=>{
  const many = logs([...Array(10).fill(90),...Array(60).fill(0)]);
  assert.equal(predictAllowance(many,plan).count,60);
  assert.deepEqual(predictAllowance(many,plan),predictAllowance(many.slice(10),plan));
  const fast = logs([-5,-5,-10,-8,-9,-10]);
  assert.equal(predictAllowance(fast,{...plan,level:'typical'}).minutes,0);
});

test('all levels remain ordered under small, inconsistent and highly delayed samples',()=>{
  for (const mode of ['driving','walking','cycling','train','bus','ferry','flight']) {
    for (const delays of [[23,24],[-3,-3,-3,0,0,75],[15,15,15,15,15,15],[-3,-1,0,4,6,8,10,36,51,90]]) {
      const sample = logs(delays,mode);
      const values = ['typical','extra','careful'].map(level=>predictAllowance(sample,{mode,baseMinutes:30,level}).minutes);
      assert.ok(values.every(Number.isInteger));
      assert.ok(0<=values[0] && values[0]<=values[1] && values[1]<=values[2]);
    }
  }
});
