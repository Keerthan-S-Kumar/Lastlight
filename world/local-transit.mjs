import {wallTime,wallInstants} from './time.mjs';
import {norm} from './india.mjs';

const MB=1024*1024;
const wanted=new Set(['agency','calendar','calendar_dates','stops','routes','trips','stop_times','frequencies']);
const allowed=name=>wanted.has(name.replace(/\.txt$/i,''))&&name.endsWith('.txt');
const filename=path=>path.split('/').at(-1).toLowerCase();
const decoder=new TextDecoder('utf-8',{fatal:true});
const crcTable=Array.from({length:256},(_,n)=>{
 for(let bit=0;bit<8;bit++)n=(n>>>1)^(n&1?0xedb88320:0);
 return n;
});
function crc32(bytes){
 let crc=-1;
 for(const byte of bytes)crc=(crc>>>8)^crcTable[(crc^byte)&255];
 return (crc^-1)>>>0;
}
async function unpack(bytes,expected){
 const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
 const out=new Uint8Array(expected);let size=0;
 for(;;){
  const {value,done}=await reader.read();if(done)break;
  if(size+value.length>expected){await reader.cancel();throw Error('Invalid compressed timetable size.')}
  out.set(value,size);size+=value.length;
 }
 if(size!==expected)throw Error('Incomplete timetable file.');
 return out;
}
export async function gtfsFiles(uploads){
 const files={},store=(name,bytes)=>{
  if(Object.hasOwn(files,name))throw Error('Choose a single timetable.');
  files[name]=decoder.decode(bytes);
 };
 if(!uploads.length||uploads.reduce((n,f)=>n+f.size,0)>40*MB)throw Error('Choose one GTFS ZIP or text files up to 40 MB.');
 if(uploads.length!==1||!uploads[0].name.toLowerCase().endsWith('.zip')){
  for(const f of uploads){
   const name=filename(f.name);if(allowed(name))store(name,new Uint8Array(await f.arrayBuffer()));
  }
  return files;
 }
 const buffer=await uploads[0].arrayBuffer(),view=new DataView(buffer);
 const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
 let end=buffer.byteLength-22;
 while(end>=Math.max(0,buffer.byteLength-65557)&&u32(end)!==0x06054b50)end--;
 if(end<0||u32(end)!==0x06054b50||u16(end+10)>2048)throw Error('Unsupported archive. Try the original agency ZIP.');
 let pos=u32(end+16),size=0;
 for(let i=0;i<u16(end+10);i++){
  if(u32(pos)!==0x02014b50)throw Error('Invalid archive index.');
  const len=u16(pos+28),path=decoder.decode(new Uint8Array(buffer,pos+46,len)),name=filename(path);
  const flags=u16(pos+8),method=u16(pos+10),checksum=u32(pos+16),compressed=u32(pos+20),uncompressed=u32(pos+24),offset=u32(pos+42);
  pos+=46+len+u16(pos+30)+u16(pos+32);
  if(!allowed(name)||path.startsWith('__MACOSX/'))continue;
  size+=uncompressed;
  if(size>40*MB||flags&1||![0,8].includes(method)||u32(offset)!==0x04034b50)throw Error('Use an unencrypted GTFS archive under 40 MB expanded.');
  const payload=new Uint8Array(buffer,offset+30+u16(offset+26)+u16(offset+28),compressed);
  const bytes=method===8?await unpack(payload,uncompressed):payload;
  if(bytes.length!==uncompressed||crc32(bytes)!==checksum)throw Error('The timetable archive failed its integrity check.');
  store(name,bytes);
 }
 return files;
}
function csv(text,accept){
 if(!text)return;
 let row=[],keys,quoted=false,field='',count=0;
 for(let i=0;i<=text.length;i++){
  const c=text[i]??'\n';
  if(c==='"'){
   if(quoted&&text[i+1]==='"'){field+='"';i++}else quoted=!quoted;
  }else if(!quoted&&(c===','||c==='\n')){
   row.push(field.trim());field='';
   if(row.length>160)throw Error('Too many timetable columns.');
   if(c!=='\n')continue;
   if(!keys)keys=row;
   else if(row.length>1||row[0]){
    if(++count>420000)throw Error('Use a smaller timetable with up to 420,000 rows per file.');
    const obj=Object.create(null);
    keys.forEach((k,j)=>obj[k]=row[j]||'');accept(obj);
   }
   row=[];
  }else field+=c;
  if(field.length>65536)throw Error('Invalid timetable field length.');
 }
 if(quoted)throw Error('Unclosed quotes in the timetable.');
}
function seconds(s){
 const m=/^(\d{1,2}):([0-5]\d):([0-5]\d)$/.exec(s);
 return m&&+m[1]<48?(+m[1]*60+Number(m[2]))*60+Number(m[3]):null;
}
const days=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
const names={0:'Tram',1:'Metro',2:'Train',3:'Bus',4:'Ferry',5:'Cable tram',6:'Gondola',7:'Funicular',11:'Trolleybus',12:'Monorail'};
export function readSchedule(files){
 const read=(name,fn)=>csv(files[name+'.txt'],fn);
 const agencies=new Set(),zones=new Set();
 read('agency',r=>{agencies.add(r.agency_name);zones.add(r.agency_timezone)});
 if(zones.size!==1||!Array.from(zones)[0])throw Error('A single agency time zone is required.');
 const zone=[...zones][0];wallTime(Date.now(),zone);
 const stops=new Map(),routes=new Map(),trips=new Map(),calendar=new Map(),exceptions=new Map();
 read('stops',r=>{
  const lat=Number(r.stop_lat),lon=Number(r.stop_lon);
  if(r.stop_id&&r.stop_name&&r.stop_lat&&r.stop_lon&&Math.abs(lat)<=90&&Math.abs(lon)<=180&&(!r.location_type||r.location_type==='0'))
   stops.set(r.stop_id,{name:r.stop_name,key:norm(r.stop_name),lat,lon,zone,localId:r.stop_id,label:r.stop_name+' · '+r.stop_id});
 });
 read('routes',r=>routes.set(r.route_id,{mode:names[r.route_type]||'Service',line:r.route_short_name||r.route_long_name||r.route_id}));
 read('calendar',r=>calendar.set(r.service_id,r));
 read('calendar_dates',r=>exceptions.set(r.service_id+'|'+r.date,r.exception_type==='1'));
 read('trips',r=>{if(routes.has(r.route_id)&&r.service_id&&r.trip_id)trips.set(r.trip_id,{route:routes.get(r.route_id),service:r.service_id,calls:[]})});
 read('frequencies',r=>trips.delete(r.trip_id));
 read('stop_times',r=>{
  const trip=trips.get(r.trip_id),point=stops.get(r.stop_id);
  if(!trip||!point||!r.stop_sequence)return;
  trip.calls.push({point,seq:+r.stop_sequence,arr:seconds(r.arrival_time),dep:seconds(r.departure_time),
   board:!r.pickup_type||r.pickup_type==='0',exit:!r.drop_off_type||r.drop_off_type==='0',estimated:r.timepoint==='0'});
 });
 const board=new Map();
 for(const trip of trips.values()){
  trip.calls.sort((a,b)=>a.seq-b.seq);
  trip.calls.forEach((call,index)=>{
   if(!call.board||call.dep===null||index===trip.calls.length-1)return;
   const id=call.point.localId;
   if(!board.has(id))board.set(id,[]);
   board.get(id).push({trip,index});
  });
 }
 if(!board.size||!calendar.size&&!exceptions.size)throw Error('No fixed departures with a service calendar. Frequency-only feeds are unsupported.');
 const source=[...agencies].filter(Boolean).join(' / ').slice(0,110)||'Imported operator';
 function route(from,to,cutoff){
  const today=Date.parse(wallTime(cutoff,zone).slice(0,10)+'T00:00Z');
  let best;
  for(const d of [0,-1]){
   const date=new Date(today+d*86400000),iso=date.toISOString().slice(0,10),key=iso.replaceAll('-','');
   const noon=wallInstants(iso+'T12:00',zone)[0];if(!noon)continue;
   const start=noon-43200000;
   for(const {trip,index} of board.get(from.localId)||[]){
    const rule=calendar.get(trip.service);
    const runs=exceptions.get(trip.service+'|'+key)??(rule&&rule.start_date<=key&&rule.end_date>=key&&rule[days[date.getUTCDay()]]==='1');
    if(!runs)continue;
    const a=trip.calls[index],departure=start+a.dep*1000;
    if(departure>cutoff||best&&departure<=best.departure)continue;
    for(let j=index+1;j<trip.calls.length;j++){
     const b=trip.calls[j];if(!b.exit||b.point.localId!==to.localId||b.arr===null||b.arr<=a.dep)continue;
     const arrival=start+b.arr*1000;if(arrival>cutoff)continue;
     const geometry=trip.calls.slice(index,j+1).map(c=>[c.point.lon,c.point.lat]);
     const leg={...trip.route,from:from.name,to:to.name,departure,arrival,geometry};
     best={departure,arrival,geometry,legs:[leg],timeZone:zone,provider:'import',source:source+' · imported timetable'+(a.estimated||b.estimated?' · estimated times':''),attribution:source,durationMinutes:(arrival-departure)/60000};
     break;
    }
   }
  }
  if(!best)throw Error('No direct service in this timetable meets your deadline. Check service dates and the stop direction.');
  return best;
 }
 return {zone,source,stops:[...stops.values()],route};
}

export function setupLocalTransit(apply,invalidate){
 const $=id=>document.getElementById(id);
 let feed=null,rev=0;
 const current=(from,to)=>!!feed&&from?.feedRev===rev&&to?.feedRev===rev;
 const search=side=>{
  const input=$('local-'+side),options=$('local-'+side+'-list'),q=norm(input.value);
  options.replaceChildren();
  const hits=feed.stops.filter(p=>!q||p.key.includes(q)||norm(p.localId)===q).slice(0,60);
  for(const p of hits)options.add(new Option(p.label,p.localId));
  options.disabled=!hits.length;
 };
 for(const side of ['from','to'])$('local-'+side).oninput=()=>{if(feed)search(side)};
 $('local-files').onchange=async e=>{
  const token=++rev;feed=null;$('local-fields').hidden=true;invalidate();
  $('local-note').textContent='Reading the timetable on this device…';
  try{
   const data=readSchedule(await gtfsFiles([...e.target.files]));
   if(token!==rev)return;
   feed=data;
   $('local-note').textContent=feed.source+' · '+feed.stops.length.toLocaleString()+' stops · '+feed.zone;
   for(const side of ['from','to']){$('local-'+side).value='';search(side)}
   $('local-fields').hidden=false;
  }catch(error){if(token===rev)$('local-note').textContent=error.message}
 };
 $('use-local').onclick=()=>{
  if(!feed)return;
  const points=['from','to'].map(side=>feed.stops.find(s=>s.localId===$('local-'+side+'-list').value));
  if(!points[0]||!points[1]||points[0]===points[1]){$('local-note').textContent='Choose two distinct stops.';return}
  apply(...points.map(p=>({...p,feedRev:rev})));
 };
 $('remove-local').onclick=()=>{
  rev++;feed=null;$('local-fields').hidden=true;$('local-files').value='';$('local-note').textContent='Timetable removed.';
  for(const s of ['from','to']){$('local-'+s).value='';$('local-'+s+'-list').replaceChildren()}
  invalidate();
 };
 return {current,route:(a,b,cutoff)=>feed.route(a,b,cutoff)};
}
