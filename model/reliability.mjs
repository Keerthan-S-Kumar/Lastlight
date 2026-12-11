import {weights} from './weights.mjs';

const eastern = new Intl.DateTimeFormat('en-US', {timeZone:'America/New_York', weekday:'short',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});

function departureFeatures(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const p = Object.fromEntries(eastern.formatToParts(date).map(v=>[v.type,v.value]));
  const h = +p.hour + (+p.minute)/60 + (+p.second)/3600;
  const weekend = h < 3 ? ['Sun','Mon'].includes(p.weekday) : ['Sat','Sun'].includes(p.weekday);
  return {hour:h < 3 ? h+24 : h, weekend};
}

function treeValue(node,hour) {
  // sklearn tree inference converts input feature columns to float32.
  hour = Math.fround(hour);
  while (Array.isArray(node)) node = hour <= node[0] ? node[1] : node[2];
  return node;
}

// The fallback margins are product choices; they are not calibrated percentiles.
function timetable(scheduledMinutes, reason) {
  const base = Number(scheduledMinutes);
  if (!Number.isFinite(base) || base <= 0) throw new RangeError('A positive ride duration is required');
  return {trained:false,source:'Schedule estimate',reason,samples:0,p50Minutes:base,
    p80Minutes:base+Math.max(1,.15*base),p90Minutes:base+Math.max(2,.3*base),
    p95Minutes:base+Math.max(3,.45*base)};
}

export function predictRide({route,direction,from,to,departure,scheduledMinutes}) {
  const model = weights[[route,direction,from,to].join('|')];
  if (!model) return timetable(scheduledMinutes,'No historical model for this direction and station pair.');
  const features = departureFeatures(departure);
  if (!features || features.weekend) return timetable(scheduledMinutes,'The historical sample covers weekdays only.');
  const center = model.pointModel==='time-bucket' ? model.buckets[Math.floor(features.hour/2)] : model.trees.reduce((sum,tree)=>sum+treeValue(tree,features.hour),model.intercept);
  const [p50Minutes,p80Minutes,p90Minutes,p95Minutes] = model.adjustments.map(s=>Math.max(1,center+s)/60);
  return {trained:true,source:'Historical ride model',pointModel:model.pointModel,samples:model.samples,calibrationSamples:model.calibrationSamples,
    p50Minutes,p80Minutes,p90Minutes,p95Minutes};
}
