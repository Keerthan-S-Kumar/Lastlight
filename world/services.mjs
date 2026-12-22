import {placeZone,localStamp} from './time.mjs';
const $=id=>document.getElementById(id);
const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text||'';return n};
export const access={here:false,flights:false,vault:false};
export async function api(path,body,signal){
 const response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:signal||AbortSignal.timeout(16000),cache:'no-store'});
 const data=await response.json();
 if(!response.ok)throw Error(data.error||'The service could not answer.');
 return data;
}
export async function checkAccess(){
 if(location.protocol!=='https:'||globalThis.readLastlight)return access;
 try{
  const response=await fetch('/api/access',{cache:'no-store',signal:AbortSignal.timeout(6000)});
  if(response.ok&&response.headers.get('content-type')?.includes('application/json')){
   const data=await response.json();
   for(const key of Object.keys(access))access[key]=data[key]===true;
  }
 }catch{}
 return access;
}
export function updateServiceChoice(mode){
 $('use-network-wrap').hidden=!access.here||!['drive','transit'].includes(mode);
 $('provider-label').textContent=mode==='drive'?'Use HERE traffic estimates':'Use HERE public transit';
}
export function enhanced(mode){
 return access.here&&['drive','transit'].includes(mode)&&$('use-network').checked;
}
export async function requestRoute(a,b,deadline,mode,opts={}){
 const coords=p=>[p.lat,p.lon];
 const result=await api('route',{from:coords(a),to:coords(b),deadline,mode},opts.signal);
 const age=Date.now()-result.checkedAt;
 if(!Number.isFinite(age)||age>120000||age< -60000||!(result.arrival<=deadline)||!(result.departure<result.arrival)||!Number.isFinite(result.durationMinutes)||result.durationMinutes<=0)throw Error('Expired or invalid route. Request a fresh estimate.');
 return {...result,provider:'here',source:mode==='transit'?'HERE public transit':'HERE traffic estimate',sourceURL:'https://www.here.com/',attribution:'© HERE',timeZone:placeZone(b),geometry:[],external:true};
}
export function statusPanel(host,flight){
 if(!access.flights||flight.example)return;
 for(const leg of flight.segments){
  const [from,to]=leg.airportPoints.map(p=>p.code);
  const panel=el('details'),summary=el('summary','Check '+from+' to '+to+' status');
  const label=el('label','Flight number'),input=el('input'),button=el('button','Check flight'),out=el('p');
  panel.className='scenario';input.placeholder='e.g. EK565';input.maxLength=9;button.className='quiet';
  out.setAttribute('role','status');label.append(input);
  panel.append(summary,label,el('small','Sends flight number and airport codes to Aviationstack. Available within 36 hours of departure.'),button,out);
  button.onclick=async()=>{
   const number=input.value.toUpperCase().replaceAll(' ','');
   button.disabled=true;out.textContent='Checking flight…';
   try{
    const report=await api('flight',{from,to,number,depart:leg.depart});
    const details=[report.number,report.status,report.terminal?'Terminal '+report.terminal:'',report.gate?'Gate '+report.gate:''];
    if(report.estimated){
     const delta=Math.round((report.estimated-leg.arrive)/60000);
     details.push((report.actual?'Arrived ':'Estimated landing ')+localStamp(report.estimated,placeZone(leg.airportPoints[1])));
     if(flight.stop&&leg===flight.segments[0]&&delta>flight.connection.spare)details.push('Your transfer minimum is at risk.');
     if(leg===flight.segments.at(-1)&&delta>flight.slack)details.push('Your destination deadline is at risk.');
    }
    details.push('Checked '+localStamp(report.checkedAt,placeZone(leg.airportPoints[0])),'Ticket times unchanged. Confirm with your airline.');
    out.textContent=details.filter(Boolean).join(' · ');
   }catch(error){out.textContent=error.message}finally{button.disabled=false}
  };
  host.append(panel);
 }
}
