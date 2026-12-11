import test from 'node:test';
import assert from 'node:assert/strict';
import {roadRoute,googleDirections} from '../world/providers.mjs';
import {roadNotices,nearbyRoadNotices,activeRoadNotices,trafficUrls} from '../world/conditions.mjs';
import {cityTrips} from '../world/itinerary.mjs';

const {from,to}=cityTrips.bengaluru;
const sample=roadNotices[0], [lon,lat]=sample.center;
test('a road event applies during its local window and expires at the end',()=>{
  assert.deepEqual(activeRoadNotices(sample.start-1),[]);
  assert.deepEqual(activeRoadNotices(sample.start),[sample]);
  assert.deepEqual(activeRoadNotices(sample.end),[]);
  const crossing=[[lon-.03,lat],[lon+.03,lat]];
  assert.deepEqual(nearbyRoadNotices([crossing],sample.start-60000,sample.start),[sample]);
  assert.deepEqual(nearbyRoadNotices([crossing],sample.end,sample.end+60000),[]);
});
test('route proximity checks segments, single access points, and gaps between legs',()=>{
  const from=[lon-.03,lat],to=[lon+.03,lat],start=sample.start;
  assert.equal(nearbyRoadNotices([[from,to]],start,start).length,1);
  assert.equal(nearbyRoadNotices([[from],[to]],start,start).length,0);
  assert.equal(nearbyRoadNotices([[sample.center]],start,start).length,1);
  assert.equal(nearbyRoadNotices([[]],start,start).length,0);
});
test('two-wheeler routing sends the motorcycle profile and decodes a real polyline6 shape',async()=>{
  const fetcher=async url=>{
    const parsed=new URL(url),args=JSON.parse(parsed.searchParams.get('json'));
    assert.equal(parsed.hostname,'valhalla1.openstreetmap.de');assert.equal(args.costing,'motorcycle');
    assert.equal(args.locations[0].lat,from.lat);assert.equal(args.shape_format,'polyline6');
    return {ok:true,json:async()=>({trip:{summary:{time:900,length:5.5},legs:[{shape:'??o}@o}@'}]}})};
  };
  const road=await roadRoute(from,to,'motorcycle',{fetcher});
  assert.deepEqual(road.geometry,[[0,0],[.001,.001]]);assert.equal(road.durationMinutes,15);assert.equal(road.liveTraffic,false);
  assert.equal(new URL(googleDirections(from,to,'motorcycle')).searchParams.get('travelmode'),'two-wheeler');
});
test('an unavailable motorcycle route never silently switches to car',async()=>{
  const fetcher=async()=>({ok:true,json:async()=>({trip:{summary:{time:900,length:5.5},legs:[{shape:'_'}]}})});
  await assert.rejects(roadRoute(from,to,'motorcycle',{fetcher}),/No motorcycle route/);
});
test('traffic opens a dedicated Waze view centered on the selected map and respects supported zooms',()=>{
  const {embed,full}=trafficUrls(12.97,77.59,19),u=new URL(embed);
  assert.equal(u.origin,'https://embed.waze.com');assert.equal(u.searchParams.get('zoom'),'17');
  assert.equal(u.searchParams.get('lat'),'12.97');assert.equal(new URL(full).searchParams.get('latlng'),'12.97,77.59');
});
