import {loadBengaluru,inBengaluru} from './bengaluru/planner.mjs';
const aliases={Bengaluru:['bangalore','blr','ಬೆಂಗಳೂರು'],Mumbai:['bombay','मुंबई'],Delhi:['dilli','दिल्ली'],Kolkata:['calcutta','কলকাতা'],Chennai:['madras','சென்னை'],Hyderabad:['హైదరాబాద్'],Pune:['poona','पुणे'],Kochi:['cochin'],Mysuru:['mysore'],Mysore:['mysuru'],Gurugram:['gurgaon'],Gurgaon:['gurugram'],Thiruvananthapuram:['trivandrum'],Visakhapatnam:['vizag'],'Port Blair':['sri vijaya puram'],Prayagraj:['allahabad'],Puducherry:['pondicherry'],Varanasi:['banaras','kashi']};
export const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{M}\p{N}]/gu,'');
const cache=new Map();
function get(file){
 if(!cache.has(file))cache.set(file,fetch(new URL('./india/'+file+'.json',import.meta.url)).then(r=>{
  if(!r.ok)throw Error('Local data unavailable. Try reloading.');
  return r.json();
 }).catch(e=>{cache.delete(file);throw e}));
 return cache.get(file);
}
export const homeCity={name:'Bengaluru',id:'1277333',lat:12.9716,lon:77.5946,state:'Karnataka',countryCode:'IN',network:'bengaluru'};
export const liveCities=new Set(['bengaluru','chennai','delhi','hyderabad','mumbai']);
export const loadNetwork=key=>key==='bengaluru'?loadBengaluru():Object.hasOwn(networks,key)?get(key):Promise.resolve(null);
export let places=[],networks={},stations=[];
export function populate(data,rail){
 networks=rail;
 places=data.places.map(([id,name,region,lat,lon])=>{
  const state=data.regions[region],keys=[name,...(aliases[name]||[])].map(norm);
  return {id,name,lat,lon,state,keys,countryCode:'IN',label:name+' · '+state};
 });
 stations=Object.entries(rail).flatMap(([key,row])=>row.stops.map(([name,lat,lon])=>({name,lat,lon,countryCode:'IN',key:norm(name),network:key,label:name+' · '+row.name+' Metro'})));
}
export async function initIndia(){populate(...await Promise.all([get('places'),get('stations')]))}
const km=(p,s)=>111.2*Math.hypot(p.lat-s.lat,(p.lon-s.lon)*Math.cos(p.lat*Math.PI/180));
export function closestNetwork(p,limit=18){
 if(!p)return '';
 if(inBengaluru(p))return 'bengaluru';
 let result='';
 for(const s of stations){
  const d=km(p,s);
  if(d<limit){result=s.network;limit=d}
 }
 return result;
}
export function journeyNetwork(a,b){
 if(!a||!b)return '';
 if(inBengaluru(a)&&inBengaluru(b))return 'bengaluru';
 const keys=new Set(stations.filter(s=>km(a,s)<1.35).map(s=>s.network));
 return stations.find(s=>keys.has(s.network)&&km(b,s)<1.35)?.network||'';
}
export function matches(query,state='',max=14){
 const q=norm(query),hits=[],starts=[],others=[];
 for(const p of places){
  if(state&&p.state!==state)continue;
  if(!q||p.keys.includes(q))hits.push(p);
  else if(p.keys.some(k=>k.startsWith(q)))starts.push(p);
  else if(p.keys.some(k=>k.includes(q))||norm(p.state).startsWith(q))others.push(p);
 }
 return [...hits,...starts,...others].slice(0,max);
}
export function searchIndia(query,scope){
 const q=norm(query);if(!q)return [];
 const result=stations.filter(p=>p.key.includes(q)||norm(p.label).includes(q));
 const rank=p=>(p.network===scope?0:2)+(p.key===q?0:1);
 result.sort((a,b)=>rank(a)-rank(b)||a.key.length-b.key.length);
 const towns=matches(query,'',4);
 return [...towns.filter(p=>p.keys.includes(q)),...result.slice(0,5),...towns.filter(p=>!p.keys.includes(q))];
}
