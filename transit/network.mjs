import {stationRows} from './station-data.mjs';

export const LINES = ['Red','Orange','Blue'];
const central = 'alfcl davis portr harsq cntsq knncl chmnl pktrm dwnxg sstat brdwy andrw jfk';
const stops = labels => labels.split(' ').map(id => 'place-' + id);
// Patterns are ordered in MBTA direction 0. Edge times are illustrative only.
const patterns = [
  {line:'Red',stops:stops(central+' shmnl fldcr smmnl asmnl'),minutes:[3,3,3,3,3,3,3,1,2,2,3,3,3,3,2,2]},
  {line:'Red',stops:stops(central+' nqncy wlsta qnctr qamnl brntn'),minutes:[3,3,3,3,3,3,3,1,2,2,3,3,7,3,3,3,5]},
  {line:'Orange',stops:stops('ogmnl mlmnl welln astao sull ccmnl north haecl state dwnxg chncl tumnl bbsta masta rugg rcmnl jaksn sbmnl grnst forhl'),minutes:[3,4,3,2,3,3,2,2,2,1,2,3,3,2,2,2,2,2,2]},
  {line:'Blue',stops:stops('wondl rbmnl bmmnl sdmnl orhte wimnl aport mvbcl aqucl state gover bomnl'),minutes:[2,2,2,2,3,2,3,3,2,2,1]}
];

export const STATIONS = stationRows.map(([id,name,lat,lon]) => ({
  id,name,lat,lon,lines:LINES.filter(line=>patterns.some(p=>p.line===line && p.stops.includes(id)))
})).sort((a,b)=>a.name.localeCompare(b.name));

function direct(from,to){
  if(from===to)return [];
  const legs=[];
  for(const pattern of patterns){
    const a=pattern.stops.indexOf(from),b=pattern.stops.indexOf(to);
    if(a<0 || b<0)continue;
    if(legs.some(l=>l.line===pattern.line))continue;
    const lo=Math.min(a,b),hi=Math.max(a,b);
    const stationIds=pattern.stops.slice(lo,hi+1);
    legs.push({from,to,line:pattern.line,direction:a<b?0:1,
      stops:a<b?stationIds:stationIds.reverse(),minutes:pattern.minutes.slice(lo,hi).reduce((s,v)=>s+v,0)});
  }
  return legs;
}

const junctions=[
  {from:'place-dwnxg',to:'place-dwnxg',minutes:5,kind:'station'},
  {from:'place-state',to:'place-state',minutes:5,kind:'station'},
  {from:'place-jfk',to:'place-jfk',minutes:7,kind:'station'},
  {from:'place-pktrm',to:'place-gover',minutes:9,kind:'street'},
  {from:'place-dwnxg',to:'place-state',minutes:7,kind:'street'}
];
const pathId=(legs,transfer)=>legs.map(l=>[l.line,l.from,l.to].join(':')).join('/')+(transfer?'@'+transfer.kind:'');

export function pathsBetween(from,to){
  const directLegs=direct(from,to);
  if(directLegs.length)return directLegs.map(leg=>({id:pathId([leg]),legs:[leg],transfer:null}));
  if(from===to)return [];
  const result=[];
  for(const j of junctions){
    const moves=j.from===j.to?[j]:[j,{...j,from:j.to,to:j.from}];
    for(const transfer of moves){
      for(const first of direct(from,transfer.from)){
        for(const second of direct(transfer.to,to)){
          if(first.line===second.line && transfer.from!=='place-jfk')continue;
          if(transfer.kind==='street' && ![first.line,second.line].every(l=>l==='Red'||l==='Blue'))continue;
          if(first.stops.includes(to)||second.stops.includes(from))continue;
          const legs=[first,second];
          result.push({id:pathId(legs,transfer),legs,transfer});
        }
      }
    }
  }
  return result;
}

export function exampleServices(paths,{deadline,now=Date.now()}){
  const services=[],firstMinute=Math.ceil((Math.max(now,deadline-180*60000))/60000);
  const lastMinute=Math.ceil(deadline/60000)+25;
  const legs=new Map(paths.flatMap(p=>p.legs.map(l=>[[l.line,l.from,l.to].join('/'),l])));
  for(const [i,p] of patterns.entries()){
    for(const direction of [0,1]){
      const order=direction?[...p.stops].reverse():p.stops;
      const edges=direction?[...p.minutes].reverse():p.minutes;
      const elapsed=[0];for(const t of edges)elapsed.push(elapsed.at(-1)+t);
      const headway=p.line==='Red'?14:8;
      for(const leg of legs.values()){
        const a=order.indexOf(leg.from),b=order.indexOf(leg.to);
        if(leg.line!==p.line||a<0||b<=a)continue;
        const offset=3*i+2*direction;
        const start=Math.ceil((firstMinute-elapsed[a]-offset)/headway)*headway+offset;
        for(let run=start;run+elapsed[a]<=lastMinute;run+=headway){
          const tripId=['example',i,direction,run].join('-');
          const departure=(run+elapsed[a])*60000,arrival=(run+elapsed[b])*60000;
          services.push({id:[tripId,leg.from,leg.to].join('/'),tripId,line:p.line,from:leg.from,to:leg.to,
            direction,departure,arrival,source:'example',departureSource:'example',arrivalSource:'example',
            scheduledMinutes:elapsed[b]-elapsed[a],scheduledDeparture:departure,scheduledArrival:arrival});
        }
      }
    }
  }
  return services.sort((a,b)=>a.departure-b.departure);
}
