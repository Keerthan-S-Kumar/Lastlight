// Observations are supplied by the caller from this browser's confirmed trip log.
// Each value returned in minutes is an addition to the in-vehicle or walking baseline.
const settings = {
  typical: {ratio: 0, minimum: 0, quantile: .50},
  extra: {ratio: .15, minimum: 2, quantile: .75},
  careful: {ratio: .30, minimum: 5, quantile: .90}
};
const minObservations = 6;
const maxObservations = 60;
const priorWeight = 8;

function normalizeMode(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function minutesNumber(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return NaN;
  const result = Number(value);
  return Number.isFinite(result) && result > 0 ? result : NaN;
}

function timestamp(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : NaN;
  if (typeof value !== 'string' || !value.trim()) return NaN;
  return Date.parse(value);
}

function matchingOverruns(samples,mode,planned) {
  const rows = [], seen = new Set();
  for (const item of Array.isArray(samples) ? samples : []) {
    if (!item || normalizeMode(item.mode) !== mode) continue;
    const base = minutesNumber(item.baseMinutes), actual = minutesNumber(item.actualMinutes);
    const at = timestamp(item.at);
    if (!Number.isFinite(base) || !Number.isFinite(actual) || !Number.isFinite(at)) continue;
    if (base < planned/2 || base > planned*2) continue;
    const key = [at,base,actual].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({at, ratio:(actual-base)/base});
  }
  return rows.sort((a,b)=>b.at-a.at).slice(0,maxObservations).map(r=>r.ratio).sort((a,b)=>a-b);
}

function empiricalQuantile(sorted,fraction) {
  const position = fraction*(sorted.length-1);
  const low = Math.floor(position), mix = position-low;
  return sorted[low] + mix*(sorted[Math.ceil(position)]-sorted[low]);
}

export function predictAllowance(samples,{mode,baseMinutes,level='extra'}={}) {
  const base = minutesNumber(baseMinutes);
  const travelMode = normalizeMode(mode);
  if (!Number.isFinite(base) || !travelMode) throw new RangeError('Enter a travel mode and a positive baseline duration.');
  if (!Object.hasOwn(settings,level)) throw new RangeError('Choose typical, extra or careful.');
  const {ratio,minimum,quantile} = settings[level];
  const defaultMargin = Math.max(minimum, base*ratio);
  const overruns = matchingOverruns(samples,travelMode,base);
  const count = overruns.length;
  if (count < minObservations) {
    return {minutes:Math.ceil(defaultMargin), learned:false, count,
      method:'Default planning margin · personal estimate starts at six comparable trips'};
  }
  const personalMargin = base*Math.max(0,empiricalQuantile(overruns,quantile));
  // Shrink a small empirical sample toward the ordinary planning margin.
  // Applying the same weight across all three levels preserves their ordering.
  const weight = count / (count+priorWeight);
  const margin = personalMargin*weight + defaultMargin*(1-weight);
  // Fixed precision avoids rounding an exact minute up due to binary floating point.
  return {minutes:Math.ceil(Number(margin.toFixed(8))), learned:true, count,
    method:'Personal delay estimate · same-mode trip overruns blended with the default margin'};
}

// Replay each trip using only observations that preceded the prediction.
// Compare the same "extra" reserve policy, regardless of the actual start time.
export function compareMargins(samples) {
  const ordered=samples.filter(r=>r.baseMinutes>0&&r.actualMinutes>0&&Number.isFinite(r.at))
    .sort((a,b)=>a.at-b.at);
  let count=0,defaultCovered=0,learnedCovered=0,extra=0;
  for(let i=6;i<ordered.length;i++){
    const row=ordered[i], prior=ordered.slice(0,i).filter(prev=>prev.at<(row.predictedAt??row.started??row.at));
    const opts={mode:row.mode,baseMinutes:row.baseMinutes,level:'extra'};
    const adaptive=predictAllowance(prior,opts);
    if(!adaptive.learned)continue;
    const standard=predictAllowance([],opts);
    count++;
    defaultCovered+=Number(row.actualMinutes<=Math.ceil(row.baseMinutes+standard.minutes));
    learnedCovered+=Number(row.actualMinutes<=Math.ceil(row.baseMinutes+adaptive.minutes));
    extra+=adaptive.minutes-standard.minutes;
  }
  return count?{count,defaultCovered,learnedCovered,extra:Math.round(extra/count*10)/10}:null;
}

// Replay past overrun ratios at a new trip duration. No invented probabilities.
export function departureScenario(samples,{mode,baseMinutes,leave,deadline,delayMinutes=0,offset=0}){
  if(![baseMinutes,leave,deadline,delayMinutes,offset].every(Number.isFinite)||baseMinutes<=0||delayMinutes<0)throw Error('Invalid journey duration.');
  const departure=leave+offset*60000;
  const available=(deadline-departure)/60000-delayMinutes;
  const baseline=Math.ceil(baseMinutes),arrival=departure+(baseline+delayMinutes)*60000;
  const ratios=matchingOverruns(samples,normalizeMode(mode),baseMinutes);
  return {departure,arrival,slack:Math.floor(available-baseline),count:ratios.length,
    covered:ratios.length<minObservations?null:ratios.filter(r=>baseMinutes*(1+r)<=available+1e-8).length};
}
