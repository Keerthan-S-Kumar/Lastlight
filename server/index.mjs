// Deploy only behind Sites dispatch. It sets the authenticated account ID.
// A generic self-hosted origin must provide its own verified identity adapter.
const reply=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const minute=60000;
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
const fingerprint=async str=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(str))),n=>n.toString(16).padStart(2,'0')).join('');
const code=s=>typeof s==='string'&&/^[A-Z]{3}$/.test(s);
const instant=s=>typeof s==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(s)&&Number.isFinite(Date.parse(s))?Date.parse(s):null;
const clip=s=>typeof s==='string'?s.slice(0,140):'';
const point=p=>{
 if(!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||Math.abs(p[0])>90||Math.abs(p[1])>180)fail('Check both coordinates.');
 return p.map(n=>n.toFixed(6)).join(',');
};
async function upstream(url,fetcher){
 let res;
 try{
  res=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(12000)});
  if(res.ok)return await res.json();
 }catch{}
 fail(res?.status===429?'Provider limit reached. Try again later.':'Provider unavailable. Use the standard planner.',502);
}
export async function hereRoute({from,to,deadline,mode},key,fetcher=fetch,now=Date.now()){
 if(!['drive','transit'].includes(mode)||!Number.isSafeInteger(deadline)||deadline<=now||deadline-now>30*86400000)fail('Choose car or transit and a deadline within 30 days.');
 const transit=mode==='transit';
 const url=new URL(transit?'https://transit.router.hereapi.com/v8/routes':'https://router.hereapi.com/v8/routes');
 url.search=new URLSearchParams({origin:point(from),destination:point(to),arrivalTime:new Date(deadline).toISOString(),apiKey:key,...(transit?{}:{transportMode:'car',return:'summary'})});
 const packet=await upstream(url,fetcher);
 const plans=[];
 for(const route of packet.routes||[]){
  if(!route.sections?.length)continue;
  const legs=route.sections.map(s=>({
   departure:instant(s.departure?.time),arrival:instant(s.arrival?.time),
   from:clip(s.departure?.place?.name)||'Start',to:clip(s.arrival?.place?.name)||'End',
   mode:s.type==='pedestrian'?'Walk':clip(s.transport?.mode)||'Transfer',line:clip(s.transport?.name),
   predicted:!!s.departure?.delay||!!s.arrival?.delay
  }));
  if(legs.some((l,i)=>!l.departure||!l.arrival||l.arrival<l.departure||i&&legs[i-1].arrival>l.departure))continue;
  const departure=legs[0].departure,arrival=legs.at(-1).arrival;
  if(arrival>deadline||arrival<=departure||transit&&!route.sections.some(s=>s.type==='transit'))continue;
  if(route.sections.some(s=>s.notices?.some(n=>n.severity==='critical'))||route.notices?.some(n=>n.severity==='critical'))continue;
  const typical=route.sections.every(s=>s.summary?.typicalDuration>0)?route.sections.reduce((n,s)=>n+s.summary.typicalDuration,0):null;
  const durationMinutes=(arrival-departure)/minute;
  plans.push({departure,arrival,legs,durationMinutes,typicalMinutes:typical===null?null:typical/60,checkedAt:now});
 }
 if(!plans.length)fail('No usable HERE connection was returned for this deadline.',422);
 return plans.sort((a,b)=>b.departure-a.departure)[0];
}
export async function flightStatus({number,from,to,depart},key,fetcher=fetch,now=Date.now()){
 if(typeof number!=='string'||!(/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/).test(number)||!code(from)||!code(to)||!Number.isSafeInteger(depart)||Math.abs(depart-now)>36*3600000)fail('Enter an IATA flight number for a departure within 36 hours.');
 const url=new URL('https://api.aviationstack.com/v1/flights');
 url.search=new URLSearchParams({access_key:key,flight_iata:number,dep_iata:from,arr_iata:to});
 const packet=await upstream(url,fetcher);
 if(packet.error)fail('Flight provider unavailable.',502);
 const rows=(packet.data||[]).filter(f=>f.flight?.iata===number&&f.departure?.iata===from&&f.arrival?.iata===to&&Math.abs(instant(f.departure.scheduled)-depart)<=45*minute);
 if(rows.length!==1)fail('No unique flight matches your ticket. Check the airline.',422);
 const f=rows[0];
 return {number,status:clip(f.flight_status)||'unknown',estimated:instant(f.arrival.actual)||instant(f.arrival.estimated),actual:!!instant(f.arrival.actual),gate:clip(f.departure.gate),terminal:clip(f.departure.terminal),checkedAt:now};
}
const valid64=(s,max)=>typeof s==='string'&&s.length>=12&&s.length<=max&&/^[A-Za-z0-9+/]+={0,2}$/.test(s);
async function requestBody(request,max){
 if(!request.body||Number(request.headers.get('content-length'))>max)fail('Request is too large or missing.',413);
 const reader=request.body.getReader(),decoder=new TextDecoder();
 let data='',size=0;
 for(;;){
  const {done,value}=await reader.read();if(done)break;
  size+=value.byteLength;if(size>max){await reader.cancel();fail('Request is too large.',413)}
  data+=decoder.decode(value,{stream:true});
 }
 try{return JSON.parse(data+decoder.decode())}catch{fail('Unreadable request.')}
}
// Short-lived per-isolate throttle. Account or provider quotas still belong upstream.
const budget=new Map();
async function api(request,env,fetcher){
 const url=new URL(request.url),path=url.pathname.slice(5);
 const identity=request.headers.get('oai-authenticated-user-id');
 if(!identity)return reply({error:'Sign in to use this feature.'},401);
 if(path==='access'&&request.method==='GET')return reply({vault:!!env.BUCKET,here:!!env.HERE_API_KEY,flights:!!env.AVIATIONSTACK_KEY});
 if(request.method!=='POST'||request.headers.get('origin')!==url.origin||request.headers.get('content-type')?.split(';')[0]!=='application/json')return reply({error:'This request must come from Lastlight.'},403);
 const owner=await fingerprint(identity);
 if(path==='vault'){
  if(!env.BUCKET)fail('Account backup is unavailable.',503);
  const input=await requestBody(request,650000),key='backups/'+owner+'.json';
  if(input.action==='read'){
   const file=await env.BUCKET.get(key);
   return reply(file?{blob:await file.json(),etag:file.etag,updated:file.uploaded}:{blob:null,etag:null});
  }
  if(input.action==='delete'){await env.BUCKET.delete(key);return reply({deleted:true})}
  const b=input.blob;
  if(input.action!=='put'||b?.version!==1||!valid64(b.iv,16)||!valid64(b.salt,24)||!valid64(b.ciphertext,640000))fail('Invalid backup.');
  if(input.etag!==null&&!(typeof input.etag==='string'&&/^[a-zA-Z0-9-]{1,100}$/.test(input.etag)))fail('Refresh the remote copy first.');
  const onlyIf=input.etag===null?{etagDoesNotMatch:'*'}:{etagMatches:input.etag};
  const written=await env.BUCKET.put(key,JSON.stringify({version:1,iv:b.iv,salt:b.salt,ciphertext:b.ciphertext}),{onlyIf});
  if(!written)fail('Backup changed on another device. Refresh and try again.',409);
  return reply({etag:written.etag});
 }
 const input=await requestBody(request,1600);
 const now=Date.now(),recent=(budget.get(owner)||[]).filter(t=>now-t<60000);
 if(recent.length>=10)fail('Too many requests. Wait one minute.',429);
 if(budget.size>500)budget.delete(budget.keys().next().value);
 budget.set(owner,[...recent,now]);
 if(path==='route'&&env.HERE_API_KEY)return reply(await hereRoute(input,env.HERE_API_KEY,fetcher,now));
 if(path==='flight'&&env.AVIATIONSTACK_KEY)return reply(await flightStatus(input,env.AVIATIONSTACK_KEY,fetcher,now));
 return reply({error:'This provider has not been configured.'},503);
}
export async function handle(request,env={},fetcher=fetch){
 if(!new URL(request.url).pathname.startsWith('/api/'))return env.ASSETS?env.ASSETS.fetch(request):new Response('Not found',{status:404});
 try{return await api(request,env,fetcher)}
 catch(e){return reply({error:e.status?e.message:'This service is temporarily unavailable.'},e.status||503)}
}
export default {fetch:(request,env)=>handle(request,env)};
