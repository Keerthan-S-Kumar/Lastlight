import {placeZone} from './time.mjs';
import {swissBorder} from './swiss-boundary.mjs';

const minute=60_000;
const agencies={
  berlin:{name:'BVG via transport.rest',ttl:minute,gap:1000},
  entur:{name:'Entur',ttl:minute,gap:1100},
  photon:{name:'Photon',ttl:60*minute,gap:1100},
  valhalla:{name:'FOSSGIS motorcycle routing',ttl:30*minute,gap:1100},
  osrm:{name:'FOSSGIS routing',ttl:30*minute,gap:1100},
  swiss:{name:'Swiss public transport',ttl:minute,gap:1100},
  tfl:{name:'Transport for London',ttl:minute,gap:1300},
};
const sessions=new WeakMap();
function session(fetcher){
  if(!sessions.has(fetcher))sessions.set(fetcher,{values:new Map(),gates:new Map(),last:new Map(),backoff:new Map()});
  return sessions.get(fetcher);
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function requestJson(provider,url,{signal,fetcher=globalThis.fetch,init={}}={}){
  const settings=agencies[provider],s=session(fetcher),key=url.href+(init.body||'');
  const previous=s.values.get(key);
  signal?.throwIfAborted();
  if(previous && Date.now()-previous.at<settings.ttl)return Promise.resolve(previous.body);
  const acquire=async()=>{
    signal?.throwIfAborted();
    if(Date.now()<(s.backoff.get(provider)||0))throw Error(settings.name+' is rate limiting requests. Please try again later.');
    const remaining=(s.last.get(provider)||0)+settings.gap-Date.now();
    if(remaining>0)await delay(remaining);
    signal?.throwIfAborted();
    s.last.set(provider,Date.now());
  };
  const gate=(s.gates.get(provider)||Promise.resolve()).then(acquire);
  s.gates.set(provider,gate.catch(()=>{}));
  return gate.then(async()=>{
    const controller=new AbortController(),abort=()=>controller.abort(signal.reason);
    signal?.throwIfAborted();signal?.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(()=>controller.abort(),14000);
    try{
      const response=await fetcher(url.href,{...init,signal:controller.signal});
      if(response.status===429){
        const value=response.headers?.get('retry-after');
        const until=value && /^\d+$/.test(value)?Date.now()+Number(value)*1000:Date.parse(value);
        s.backoff.set(provider,Number.isFinite(until)?Math.max(until,Date.now()+1000):Date.now()+minute);
        throw Error(settings.name+' is rate limiting requests. Please try again later.');
      }
      if(!response.ok){
        if(provider==='osrm'&&response.status===400)throw Error('No route was found near these points for this mode. Try nearby street entrances.');
        if(provider==='tfl'&&[300,400,404].includes(response.status))throw Error('TfL could not match this journey. Try nearby stations or stops.');
        throw Error(settings.name+' returned HTTP '+response.status+'. Please try again later.');
      }
      const body=await response.json();
      if(s.values.size>=120)s.values.delete(s.values.keys().next().value);
      s.values.set(key,{at:Date.now(),body});return body;
    }catch(error){
      if(signal?.aborted)throw error;
      if(controller.signal.aborted)throw Error(settings.name+' took too long to reply. Please try again.');
      if(error instanceof TypeError)throw Error(settings.name+' could not be reached. Check your connection or try again later.');
      throw error;
    }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
  });
}
function validPoint(p){
  return Boolean(p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180);
}
function points(from,to){
  if(!validPoint(from)||!validPoint(to))throw Error('Select two valid places or enter latitude, longitude.');
  if(Math.abs(from.lat-to.lat)<1e-7&&Math.abs(from.lon-to.lon)<1e-7)throw Error('Choose two different places.');
}
const endpoints=p=>p.lat.toFixed(6)+','+p.lon.toFixed(6);
const geoPoints=p=>p.lon.toFixed(6)+','+p.lat.toFixed(6);
function coordinates(text){
  const match=/^([-+]?\d+(?:\.\d+)?),\s*([-+]?\d+(?:\.\d+)?)$/.exec(text);
  if(!match)return null;
  const p={lat:+match[1],lon:+match[2]};
  if(!validPoint(p))throw Error('Latitude must be between −90 and 90 and longitude between −180 and 180.');
  return {...p,name:text,label:text,detail:'Coordinates',countryCode:'',source:'Coordinates'};
}
export async function searchPlaces(query,options={}){
  const text=String(query??'').trim().replace(/\s+/g,' ');
  if(!text)return [];
  const point=coordinates(text);if(point)return [point];
  if(text.length<2)return [];
  if(text.length>220)throw Error('Shorten your place search to 220 characters.');
  const url=new URL('https://photon.komoot.io/api/');
  url.search=new URLSearchParams({q:text,limit:'7',lang:'en'});
  if(validPoint(options.bias)){
   url.searchParams.set('lat',options.bias.lat);url.searchParams.set('lon',options.bias.lon);
  }
  const packet=await requestJson('photon',url,options);
  if(!Array.isArray(packet.features))throw Error('Photon returned an unreadable place list.');
  const seen=new Set(),results=[];
  for(const feature of packet.features){
    const a=feature.properties||{},c=feature.geometry?.coordinates;
    if(!Array.isArray(c)||!validPoint({lat:c[1],lon:c[0]}))continue;
    const street=[a.housenumber,a.street].filter(Boolean).join(' ');
    const name=a.name||street||a.city||a.district||a.country;
    if(!name)continue;
    const detail=[...new Set([street,a.city||a.town||a.district||a.county,a.state,a.country].filter(v=>v&&v!==name))].join(', ');
    const label=detail?name+', '+detail:name;
    const key=[name,c[1].toFixed(4),c[0].toFixed(4)].join('|');
    if(!seen.has(key)){seen.add(key);results.push({name,label,detail,lat:c[1],lon:c[0],countryCode:String(a.countrycode||'').toUpperCase(),source:'Photon · OpenStreetMap'})}
  }
  return results;
}
const routeProfiles={walk:'foot',bike:'bike',drive:'car'};
const pathPoints=arr=>Array.isArray(arr)?arr.filter(p=>Array.isArray(p)&&validPoint({lon:p[0],lat:p[1]})).map(p=>[p[0],p[1]]):[];
export async function roadRoute(from,to,mode,options={}){
  points(from,to);
  if(mode==='motorcycle'){
    const url=new URL('https://valhalla1.openstreetmap.de/route');
    const locations=[from,to].map(({lat,lon})=>({lat,lon,search_cutoff:1000}));
    url.searchParams.set('json',JSON.stringify({locations,costing:'motorcycle',units:'kilometers',shape_format:'polyline6',directions_type:'none'}));
    const packet=await requestJson('valhalla',url,options),trip=packet.trip;
    const geometry=(trip?.legs||[]).flatMap(leg=>decodeLine(leg.shape));
    if(!(trip?.summary?.time>0)||!(trip.summary.length>0)||geometry.length<2)
      throw Error('No motorcycle route was returned. Try points on accessible streets.');
    return {mode,durationMinutes:trip.summary.time/60,distanceKm:trip.summary.length,geometry,
      source:'FOSSGIS · Valhalla motorcycle profile',sourceURL:'https://valhalla.openstreetmap.de/',provider:'valhalla',liveTraffic:false,
      attribution:'© OpenStreetMap contributors'};
  }
  if(!Object.hasOwn(routeProfiles,mode))throw Error('Choose walking, cycling, motorcycle or car.');
  const url=new URL('https://routing.openstreetmap.de/routed-'+routeProfiles[mode]+'/route/v1/driving/'+geoPoints(from)+';'+geoPoints(to));
  // OSRM selects its profile through the server instance. Bound snapping to avoid routing across seas or to distant roads.
  const radius=mode==='drive'?1500:600;
  url.search=new URLSearchParams({overview:'simplified',geometries:'geojson',radiuses:radius+';'+radius});
  const p=await requestJson('osrm',url,options),r=p.routes?.[0],geometry=pathPoints(r?.geometry?.coordinates);
  if(p.code!=='Ok'||!(r?.duration>0)||!(r.distance>0)||geometry.length<2)
    throw Error('No connected '+({walk:'walking',bike:'cycling',drive:'driving'})[mode]+' route was found. Try nearby street entrances.');
  return {mode,durationMinutes:r.duration/60,distanceKm:r.distance/1000,geometry,source:'FOSSGIS · OpenStreetMap',
    sourceURL:'https://routing.openstreetmap.de/about.html',provider:'osrm',liveTraffic:false,
    snapMeters:(p.waypoints||[]).map(w=>w.distance),attribution:'© OpenStreetMap contributors'};
}
export function googleDirections(from,to,mode='transit'){
  points(from,to);
  const modes={transit:'transit',bus:'transit',rail:'transit',tram:'transit',walk:'walking',bike:'bicycling',motorcycle:'two-wheeler',drive:'driving'};
  const url=new URL('https://www.google.com/maps/dir/');
  url.search=new URLSearchParams({api:'1',origin:endpoints(from),destination:endpoints(to),travelmode:modes[mode]||'transit'});
  return url.href;
}
function inSwiss(p){
  const code=String(p.countryCode||'').toUpperCase();
  if(code)return code==='CH';
  let inside=false;
  for(let i=0,j=swissBorder.length-1;i<swissBorder.length;j=i++){
    const [xi,yi]=swissBorder[i],[xj,yj]=swissBorder[j];
    if((yi>p.lat)!==(yj>p.lat)&&p.lon<(xj-xi)*(p.lat-yi)/(yj-yi)+xi)inside=!inside;
  }
  return inside;
}
function inLondon(p){
  if(p.countryCode&&!['GB','UK'].includes(String(p.countryCode).toUpperCase()))return false;
  // London catchment includes Heathrow and the central TfL network. The router decides actual service.
  return p.lat>=51.27&&p.lat<=51.70&&p.lon>=-.52&&p.lon<=.32;
}
export function transitProvider(from,to){
  if(!validPoint(from)||!validPoint(to))return null;
  const norwegian=p=>p.countryCode?String(p.countryCode).toUpperCase()==='NO':p.lat>57&&p.lat<72&&p.lon>4&&p.lon<32&&placeZone(p)==='Europe/Oslo';
  const berlin=p=>(!p.countryCode||p.countryCode==='DE')&&p.lat>=52.29&&p.lat<=52.70&&p.lon>=13.07&&p.lon<=13.79;
  if(norwegian(from)&&norwegian(to))return 'entur';
  if(berlin(from)&&berlin(to))return 'berlin';
  if(inSwiss(from)&&inSwiss(to))return 'swiss';
  if(inLondon(from)&&inLondon(to))return 'tfl';
  return null;
}
const formatters=new Map();
function wallParts(ms,zone){
  if(!formatters.has(zone))formatters.set(zone,new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}));
  return Object.fromEntries(formatters.get(zone).formatToParts(ms).map(x=>[x.type,x.value]));
}
function dateFields(ms,zone){
  const p=wallParts(ms,zone);return {date:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute};
}
function londonTime(value,latest=Infinity){
  if(typeof value!=='string')return null;
  if(/(?:Z|[+-]\d\d:?\d\d)$/.test(value)){const n=Date.parse(value);return Number.isFinite(n)?n:null}
  const match=/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)/.exec(value);
  if(!match)return null;
  const [,y,m,d,h,min,s]=match,utc=Date.UTC(+y,+m-1,+d,+h,+min,+s);
  // TfL emits un-offset London wall times. Round trip both GMT/BST candidates,
  // including the repeated autumn hour, and reject nonexistent spring times.
  for(const epoch of [utc,utc-3600000]){
    if(epoch>latest)continue;
    const a=wallParts(epoch,'Europe/London');
    if(a.year===y&&a.month===m&&a.day===d&&a.hour===h&&a.minute===min&&a.second===s)return epoch;
  }
  return null;
}
function swissTime(stop,kind){
  if(!stop)return null;
  const prognosis=stop.prognosis?.[kind],forecast=prognosis&&Date.parse(prognosis);
  if(Number.isFinite(forecast))return forecast;
  const epoch=stop[kind+'Timestamp'];
  if(Number.isFinite(epoch))return epoch*1000;
  const stamp=Date.parse(stop[kind]);return Number.isFinite(stamp)?stamp:null;
}
function decodeLine(encoded,precision=6){
  if(typeof encoded!=='string'||encoded.length>1000000||!Number.isInteger(precision)||precision<4||precision>7)return [];
  const scale=10**precision,coordinates=[];let i=0,lat=0,lon=0;
  function read(){
    let n=0,shift=0;
    while(i<encoded.length&&shift<=30){
      const value=encoded.charCodeAt(i++)-63;
      if(value<0||value>63)return null;
      n+=(value&31)*2**shift;if(value<32)return n%2?-(n+1)/2:n/2;
      shift+=5;
    }
    return null;
  }
  while(i<encoded.length){
    const dy=read(),dx=read();
    if(dy===null||dx===null)return [];
    lat+=dy;lon+=dx;
    if(!validPoint({lat:lat/scale,lon:lon/scale}))return [];
    coordinates.push([lon/scale,lat/scale]);
  }
  return coordinates;
}
function swissMode(category){
  const c=(category||'').toUpperCase();
  if(/(^B$|BUS|NFB|EV)/.test(c))return 'Bus';
  if(/(^T$|TRAM|NFT)/.test(c))return 'Tram';
  if(/BAT|SCHIFF|SHIP/.test(c))return 'Ferry';
  if(/GB|PB|FUN|LIFT|CABLE/.test(c))return 'Cableway';
  return 'Train';
}
const stopName=stop=>stop?.station?.name||stop?.location?.name||'Unnamed stop';
function swissJourney(connection){
  const legs=[];
  for(const section of connection.sections||[]){
    const departure=swissTime(section.departure,'departure'),arrival=swissTime(section.arrival,'arrival');
    if(departure===null||arrival===null||arrival<departure)return null;
    const ride=section.journey,mode=ride?swissMode(ride.category):'Walk';
    const label=ride?[ride.category,ride.number].filter(Boolean).join(' '):'';
    const geometry=decodeLine(section.geometry?.polyline,section.geometry?.precision);
    legs.push({from:stopName(section.departure),to:stopName(section.arrival),departure,arrival,mode,line:label||ride?.name||'',
      geometry,predicted:Boolean(section.departure.prognosis?.departure||section.arrival.prognosis?.arrival)});
  }
  return mapJourney(legs,'swiss');
}
const tflModes={walking:'Walk',bus:'Bus',tube:'Tube',tram:'Tram',overground:'Overground',dlr:'DLR','national-rail':'Train','elizabeth-line':'Elizabeth line','river-bus':'River bus','cable-car':'Cable car',coach:'Coach'};
function londonJourney(journey,deadline){
  let before=deadline;
  const legs=[];
  for(const s of [...(journey.legs||[])].reverse()){
    const arrival=londonTime(s.arrivalTime,before);
    if(arrival===null)return null;
    // Duration resolves journeys crossing an ambiguous autumn clock change.
    const expected=Number.isFinite(s.duration)?arrival-s.duration*minute:null;
    let departure=londonTime(s.departureTime,arrival);
    if(expected!==null&&departure!==null&&Math.abs(departure-expected)>30*minute){
      const early=londonTime(s.departureTime,expected+2*minute);
      if(early!==null&&Math.abs(early-expected)<Math.abs(departure-expected))departure=early;
    }
    if(departure===null||arrival<departure)return null;
    let geometry=[];try{const list=JSON.parse(s.path?.lineString||'[]');geometry=pathPoints(list.map(([lat,lon])=>[lon,lat]))}catch{}
    legs.unshift({from:s.departurePoint?.commonName||'Origin',to:s.arrivalPoint?.commonName||'Destination',
      departure,arrival,mode:tflModes[s.mode?.id]||s.mode?.name||'Transit',line:s.routeOptions?.[0]?.name||'',geometry,
      disrupted:Boolean(s.isDisrupted),predicted:false});
    before=departure;
  }
  return mapJourney(legs,'tfl');
}
function mapJourney(legs,provider){
  if(!legs.length||legs.every(l=>l.mode==='Walk')||legs.some((l,i)=>i&&l.departure<legs[i-1].arrival))return null;
  if(legs.some(l=>!Number.isFinite(l.departure)||!Number.isFinite(l.arrival)||l.arrival<l.departure))return null;
  const departure=legs[0].departure,arrival=legs.at(-1).arrival;
  if(!(arrival>departure))return null;
  return {departure,arrival,legs,geometry:legs.flatMap(l=>l.geometry),durationMinutes:(arrival-departure)/minute,provider,
    source:provider==='swiss'?'Swiss public transport':'Transport for London',timeZone:provider==='swiss'?'Europe/Zurich':'Europe/London',
    attribution:provider==='swiss'?'Timetable data: opentransportdata.swiss':'Powered by TfL Open Data',
    sourceURL:provider==='swiss'?'https://transport.opendata.ch':'https://tfl.gov.uk/plan-a-journey/',
    ...(provider==='entur'?{source:'Entur · Norway',timeZone:'Europe/Oslo',attribution:'Data from Entur AS · filtered and formatted by Lastlight · NLOD 2.0',sourceURL:'https://data.norge.no/nlod/en/2.0'}:{}),
    ...(provider==='berlin'?{source:'Berlin transit',timeZone:'Europe/Berlin',attribution:'BVG via transport.rest',sourceURL:'https://v6.bvg.transport.rest/'}:{})};
}
export async function transitRoute(from,to,deadline,options={}){
  points(from,to);
  if(!Number.isFinite(deadline))throw Error('Choose an arrival deadline.');
  const provider=transitProvider(from,to);
  if(!provider)return null;
  let routes;
  if(provider==='entur'){
    const coordinate=p=>'{coordinates:{latitude:'+p.lat.toFixed(6)+',longitude:'+p.lon.toFixed(6)+'}}';
    const query='{trip(from:'+coordinate(from)+',to:'+coordinate(to)+',dateTime:"'+new Date(deadline).toISOString()+'",arriveBy:true,numTripPatterns:4){tripPatterns{legs{mode expectedStartTime expectedEndTime aimedStartTime aimedEndTime realtime fromPlace{name} toPlace{name} line{publicCode name} pointsOnLink{points}}}}}';
    const init={method:'POST',headers:{'Content-Type':'application/json','ET-Client-Name':'keerthankumar-lastlight'},body:JSON.stringify({query})};
    const packet=await requestJson(provider,new URL('https://api.entur.io/journey-planner/v3/graphql'),{...options,init});
    if(packet.errors?.length)throw Error('Entur could not confirm this itinerary. Try different stations or a later time.');
    routes=(packet.data?.trip?.tripPatterns||[]).map(trip=>mapJourney((trip.legs||[]).map(l=>({
      departure:Date.parse(l.expectedStartTime||l.aimedStartTime),arrival:Date.parse(l.expectedEndTime||l.aimedEndTime),
      from:l.fromPlace?.name||'Start',to:l.toPlace?.name||'Destination',line:l.line?.publicCode||l.line?.name,
      mode:({foot:'Walk',rail:'Train',bus:'Bus',water:'Ferry',metro:'Metro',tram:'Tram'})[l.mode]||l.mode||'Transit',
      geometry:decodeLine(l.pointsOnLink?.points,5),predicted:!!l.realtime
    })),provider));
  }else if(provider==='berlin'){
    const url=new URL('https://v6.bvg.transport.rest/journeys');
    url.search=new URLSearchParams({'from.latitude':from.lat,'from.longitude':from.lon,'from.address':'Start','to.latitude':to.lat,'to.longitude':to.lon,'to.address':'Destination',arrival:new Date(deadline).toISOString(),results:'4',polylines:'true'});
    const packet=await requestJson(provider,url,options);
    routes=(packet.journeys||[]).filter(j=>!(j.legs||[]).some(l=>l.cancelled||l.reachable===false)).map(trip=>mapJourney((trip.legs||[]).map(l=>({
      departure:Date.parse(l.departure),arrival:Date.parse(l.arrival),mode:l.walking?'Walk':({subway:'U-Bahn',suburban:'S-Bahn',tram:'Tram',bus:'Bus',ferry:'Ferry'})[l.line?.product]||'Train',line:l.line?.name,
      from:l.origin?.name||l.origin?.address||'Start',to:l.destination?.name||l.destination?.address||'Destination',
      geometry:pathPoints((l.polyline?.features||[]).map(f=>f.geometry?.coordinates)),predicted:Number.isFinite(l.departureDelay)||Number.isFinite(l.arrivalDelay)
    })),provider));
  }else if(provider==='swiss'){
    const url=new URL('https://transport.opendata.ch/v1/connections');
    url.search=new URLSearchParams({from:endpoints(from),to:endpoints(to),...dateFields(deadline,'Europe/Zurich'),isArrivalTime:'1',geometry:'1',limit:'5'});
    const packet=await requestJson('swiss',url,options);
    routes=(packet.connections||[]).map(swissJourney);
  }else{
    const {date,time}=dateFields(deadline,'Europe/London');
    const url=new URL('https://api.tfl.gov.uk/Journey/JourneyResults/'+endpoints(from)+'/to/'+endpoints(to));
    url.search=new URLSearchParams({date:date.replaceAll('-',''),time:time.replace(':',''),timeIs:'Arriving',journeyPreference:'LeastTime',useMultiModalCall:'false'});
    const packet=await requestJson('tfl',url,options);
    routes=(packet.journeys||[]).map(j=>londonJourney(j,deadline));
  }
  const choices=routes.filter(r=>r&&r.arrival<=deadline).sort((a,b)=>b.departure-a.departure||a.arrival-b.arrival);
  if(!choices.length)throw Error(agencies[provider].name+' returned no usable transit journey arriving by that time. Try another deadline or nearby stops.');
  return choices[0];
}
