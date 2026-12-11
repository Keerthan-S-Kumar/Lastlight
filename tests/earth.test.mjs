import test from 'node:test';
import assert from 'node:assert/strict';
import {BENGALURU,onSphere} from '../world/earth-renderer.mjs';

test('Bengaluru is directly in front when the globe camera is centred on it',()=>{
  const p=onSphere(BENGALURU,BENGALURU);
  assert.ok(Math.abs(p.x)<1e-12&&Math.abs(p.y)<1e-12&&Math.abs(p.z-1)<1e-12);
});
test('a city on the far hemisphere is occluded and crossing the dateline is continuous',()=>{
  const rear=onSphere(BENGALURU,{lat:-BENGALURU.lat,lon:BENGALURU.lon+180});
  assert.ok(rear.z<-.9999);
  const p=onSphere({lon:-179,lat:0},{lon:179,lat:0});
  assert.ok(p.x>0&&p.x<.04&&p.z>.99);
});
test('camera pan preserves the radius used for street-map marker alignment',()=>{
  const p=onSphere(BENGALURU,{lat:72,lon:-88});
  assert.ok(Math.abs(Math.hypot(p.x,p.y,p.z)-1)<1e-12);
});
