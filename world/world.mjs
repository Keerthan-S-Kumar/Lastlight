import {norm,places,matches,homeCity,closestNetwork} from './india.mjs';
import {placeZone,shortTime} from './time.mjs';
import {transitProvider} from './providers.mjs';

const cache=new Map();
async function load(key){
 if(!cache.has(key))cache.set(key,fetch(new URL('./gazetteer/'+key+'.json',import.meta.url)).then(r=>{
  if(!r.ok)throw Error('World index temporarily unavailable.');
  return r.json();
 }).catch(e=>{cache.delete(key);throw e}));
 return cache.get(key);
}
export const coords=(p,n=2)=>Math.abs(p.lat).toFixed(n)+'° '+(p.lat<0?'S':'N')+' · '+Math.abs(p.lon).toFixed(n)+'° '+(p.lon<0?'W':'E');
export function distance(a,b){
 const r=Math.PI/180;
 return 12742*Math.asin(Math.sqrt(Math.min(1,Math.sin((b.lat-a.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((b.lon-a.lon)*r/2)**2)));
}
const aliases={
 '5128581':['nyc','new york','manhattan nyc'],'1850147':['東京','とうきょう'],'2643743':['londres','伦敦'],'2988507':['parís','巴黎'],
 '292223':['دبي'],'3143244':['oslo norway'],'1835848':['서울'],'1816670':['北京','peking'],'1796236':['上海'],
 '2950159':['berlin germany'],'1609350':['กรุงเทพมหานคร','krung thep'],'360630':['القاهرة'],'1880252':['新加坡'],
 '524901':['москва','moskva'],'3117735':['madrid españa'],'3435910':['buenos aires argentina'],'3451190':['rio'],
 '745044':['istanbul','İstanbul'],'2761369':['wien'],'2867714':['munich','münchen'],'1819729':['香港'],'2147714':['sydney australia'],
 '5368361':['los angeles','la'],'3169070':['roma'],'3530597':['ciudad de méxico','cdmx'],'2657896':['zurich','zuerich']
};
let data,featured=[],aerodromes=[],citiesById=new Map();
export const cityTargets=()=>featured;
export const airports=()=>aerodromes;
export const countryName=code=>data?.countries[code]||code;
export const where=p=>[...new Set([p.state,countryName(p.countryCode)].filter(s=>s&&s!==p.name))].join(', ')||countryName(p.countryCode);
function decode(shard,[num,name,lat,lon,region,tz,key]){
 const [countryCode,state]=data.regions[region],id=shard+'-'+num;
 const p={name,lat,lon,countryCode,state,zone:data.zones[tz],id,geo:String(num)};
 p.keys=[norm(name),key,...(aliases[num]||[]).map(norm)].filter(Boolean);
 p.label=name+' · '+where(p);
 return p;
}
export function populateWorld(index,ports){
 data=index;featured=index.major.map(([shard,...r])=>decode(shard,r));
 aerodromes=ports.map(([code,name,city,countryCode,lat,lon,type])=>({type,code,name,city,countryCode,lat,lon,id:'air-'+code,
  label:code+' · '+name+', '+countryName(countryCode),keys:[norm(code),norm(city),norm(name)]}));
 citiesById=new Map([...featured,...aerodromes,...places].map(p=>[p.id,p]));
}
export async function initWorld(){populateWorld(...await Promise.all([load('world'),load('airports')]))}
export function airSearch(input,limit=6,cc=''){
 const q=norm(input),out=[];
 for(const p of aerodromes){
  if(cc&&p.countryCode!==cc)continue;
  const [code,city,name]=p.keys;
  const rank=code===q?0:city===q?1:city.startsWith(q)?2:name.startsWith(q)?3:name.includes(q)?4:5;
  if(rank<5)out.push({rank,p});
 }
 return out.sort((a,b)=>a.rank-b.rank||Number(b.p.type==='large_airport')-Number(a.p.type==='large_airport')).slice(0,limit).map(o=>o.p);
}
export function preferredAirport(point){
 const choices=nearestAirports(point,40);
 return choices.find(row=>row.port.type==='large_airport'&&row.km<=65)
  ||choices.find(row=>row.port.type==='medium_airport'&&row.km<=45)
  ||choices.find(row=>row.port.type.endsWith('_airport'))||choices[0];
}
export function nearestAirports(point,count=4){
 return aerodromes.map(port=>({port,km:distance(point,port)})).sort((a,b)=>a.km-b.km).slice(0,count);
}
const shardCache=new Map();
async function block(prefix){
 if(!data?.shards.includes(prefix))return [];
 if(!shardCache.has(prefix)){
  if(shardCache.size>=3){const k=shardCache.keys().next().value;shardCache.delete(k);cache.delete('cities-'+k)}
  const rows=(await load('cities-'+prefix)).map(row=>decode(prefix,row));
  shardCache.set(prefix,rows);
 }
 return shardCache.get(prefix);
}
export async function byId(id){
 if(citiesById.has(id))return citiesById.get(id);
 // The two directories load in parallel. Legacy India IDs can arrive last.
 if(/^\d+$/.test(id))return places.find(p=>String(p.id)===id);
 if(/^[a-z0-9]-\d+$/.test(id))return (await block(id[0])).find(p=>p.id===id);
}
const exploreIds=['1277333','1850147','2643743','5128581','292223','1880252','2988507','2147714','3448439','3369157','2950159','3143244','2657896','1275339','4930956','360630','3435910','1609350','1835848','1796236','1816670','745044','5368361','3530597','3451190','1819729','3117735','524901','184745','6167865','2193733','1566083','3601783','292968','1138958','2968815','2925533','1863967','108410','2800866','1880252','993800','2306104','2332459','3435910','3936456','3871336','3117735','3688689','3439389','2063523','1853909','5856195','2078025','728385'];
export function highlights(){
 const map=new Map(featured.map(p=>[p.geo,p]));
 return [...new Set(exploreIds)].map(id=>map.get(id)).filter(Boolean);
}
function countryMatch(q){
 const alias={usa:'US',uk:'GB',uae:'AE',korea:'KR',england:'GB',america:'US'};
 return Object.hasOwn(alias,q)?alias[q]:Object.keys(data?.countries||{}).find(cc=>norm(countryName(cc))===q||norm(cc)===q);
}
export async function globalSearch(value,{country='',state='',limit=35,deep=true,air=true}={}){
 const [head,...parts]=value.split(','),q=norm(head),extra=parts.map(norm).filter(Boolean);
 const region=countryMatch(extra.at(-1)||'');
 if(region){country=region;extra.pop()}
 const countryOnly=(!country&&q.length>2)?countryMatch(q):null;
 if(!q&&!country)return (data?highlights():places).slice(0,limit);
 const candidates=deep&&q.length>=2?await block(q[0]):[];
 const rows=[],seen=new Set();
 const add=(p,rank)=>{
  if(country&&p.countryCode!==country||state&&p.state!==state)return;
  if(extra.some(v=>!norm(where(p)).includes(v)))return;
  const id=p.geo||p.id;if(seen.has(id))return;
  seen.add(id);rows.push({rank,p});
 };
 if(!country||country==='IN'){
  for(const p of matches(head,state,limit)){
   if(p.keys.includes(q)||(!data&&p.keys.some(k=>k.startsWith(q)))||state&&(!q||p.keys.some(k=>k.startsWith(q))))add({...p,zone:'Asia/Kolkata'},p.keys.includes(q)?0:3);
  }
 }
 for(const pool of [featured,candidates]){
  for(const p of pool){
   if(country&&p.countryCode!==country)continue;
   if(p.keys.includes(q))add(p,0);
   else if(!q||p.keys.some(k=>k.startsWith(q)))add(p,3);
   else if(countryOnly===p.countryCode||q.length>=4&&norm(p.state).startsWith(q))add(p,5);
   else if(pool===featured&&q.length>2&&p.keys.some(k=>k.includes(q)))add(p,6);
  }
 }
 if(deep&&data?.aliasCount&&q.length>=2&&!rows.some(v=>v.rank===0)){
  const n=Array.from(q).reduce((s,c)=>s+c.codePointAt(0),0)%48;
  const alt=await load('aliases-'+n).catch(()=>[]);
  const hits=alt.filter(([k,,code])=>k===q&&(!country||code===country)).slice(0,4);
  for(const [,id] of hits){
   const p=await byId(id).catch(()=>null);
   if(p)add({...p,label:head.trim()+' · '+p.label,alias:head.trim()},1);
  }
 }
 if(air&&q.length>=2)for(const p of airSearch(q,4,country))add(p,norm(p.code)===q?-1:4);
 return rows.sort((a,b)=>a.rank-b.rank).slice(0,limit).map(o=>o.p);
}
export function localClock(p,ms=Date.now()){return shortTime(ms,placeZone(p))}
export function availability(p){
 if(p.countryCode==='AQ')return 'Map only';
 const area=closestNetwork(p,9);
 if(area)return 'Metro nearby';
 const service=transitProvider(p,p);
 if(service)return {entur:'Entur',berlin:'BVG',tfl:'TfL',swiss:'Swiss transit'}[service];
 if(p.geo==='4930956')return 'Boston rail';
 return p.code?'Airport':'Map & roads';
}
export function picker(select){
 const $=id=>document.getElementById(id),dialog=$('india-picker'),input=$('india-query'),region=$('region'),list=$('india-list'),country=$('country');
 const countries=Object.entries(data?.countries||{IN:'India'}).sort((a,b)=>a[1].localeCompare(b[1]));
 for(const [cc,name] of countries)country.add(new Option(name,cc));
 for(const s of [...new Set(places.map(p=>p.state))].sort())region.add(new Option(s,s));
 let version=0,activeId=homeCity.id,task=0,delay;
 const activate=p=>{task++;if(dialog.open)dialog.close();activeId=p.id;select(p)};
 const render=rows=>{
  list.replaceChildren();
  if(!rows.length)list.textContent='No matches. Try a different spelling, country or airport code.';
  for(const place of rows){
   const b=document.createElement('button'),title=document.createElement('span'),sub=document.createElement('small'),clock=document.createElement('time');
   title.textContent=place.code?place.code+' · '+place.name:place.alias?place.alias+' · '+place.name:place.name;clock.textContent=localClock(place);
   sub.textContent=where(place)+' · '+availability(place);b.append(title,sub,clock);
   b.onclick=()=>activate(place);list.append(b);
  }
  list.scrollTop=0;
 };
 function show(immediate=false){
  clearTimeout(delay);
  const id=++version;list.textContent='Searching…';
  const run=async()=>{
   const value=input.value,opts={country:country.value,state:region.value,limit:65};
   try{
    const rows=await globalSearch(value,opts);
    if(id===version)render(rows);
    return rows;
   }catch{
    const rows=await globalSearch(value,{...opts,deep:false});
    if(id===version){render(rows);list.append(document.createTextNode('Showing cached major cities only.'))}
    return rows;
   }
  };
  if(immediate)return run();
  delay=setTimeout(run,155);
 }
 country.onchange=()=>{region.value='';region.hidden=country.value!=='IN';show(true)};
 region.onchange=()=>show(true);input.oninput=()=>show();
 input.onkeydown=async e=>{if(e.key==='Enter'){e.preventDefault();const job=version+1;const rows=await show(true);if(rows[0]&&job===version&&dialog.open)activate(rows[0])}};
 for(const b of document.querySelectorAll('[data-india]')){
  b.disabled=false;b.onclick=()=>{input.value='';country.value='';country.onchange();dialog.showModal();input.focus()};
 }
 document.addEventListener('keydown',e=>{
  if(e.key!=='/'||e.metaKey||e.ctrlKey||e.altKey||e.target.closest('input,textarea,select,dialog,[contenteditable]'))return;
  if(!$('home').hidden||!$('journey').hidden){e.preventDefault();document.querySelector('.choose-city').click()}
 });
 $('close-india').onclick=()=>dialog.close();
 $('india-caption').textContent=places.length.toLocaleString('en-IN')+' places across '+new Set(places.map(p=>p.state)).size+' states and union territories';
 $('global-stats').textContent=data?data.cities.toLocaleString('en-US')+' populated places in '+(countries.length-1)+' countries and territories, '+data.polar+' Antarctic research stations and '+aerodromes.length.toLocaleString('en-US')+' airport codes.':'World index could not load. Reload to try again.';
 async function restore(){
  const id=new URL(location.href).searchParams.get('city')||homeCity.id;
  if(id===activeId)return;
  const job=++task;
  const p=await byId(id).catch(()=>null);if(job===task&&p)activate(p);
 }
 window.addEventListener('popstate',restore);restore();
 return activate;
}
