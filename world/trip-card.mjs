import {localStamp} from './time.mjs';
import {unwrapGeometry} from './map.mjs';
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const stamp=(ms,z)=>localStamp(ms,z)+' · '+new Intl.DateTimeFormat('en-GB',{timeZone:z,year:'numeric'}).format(ms);
function sketch(points){
 const path=unwrapGeometry(points);if(path.length<2)return '';
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
 for(const [lat,lon] of path){left=Math.min(left,lon);right=Math.max(right,lon);top=Math.min(top,lat);bottom=Math.max(bottom,lat)}
 const aspect=Math.max(.01,Math.cos((bottom+top)*Math.PI/360));
 const k=Math.min(600/Math.max(.000001,(right-left)*aspect),134/Math.max(.000001,bottom-top));
 const xy=([lat,lon])=>[(320+(lon-(left+right)/2)*k*aspect).toFixed(2),(87-(lat-(bottom+top)/2)*k).toFixed(2)];
 const line=path.filter((_,i)=>!(i%Math.ceil(path.length/600))||i===path.length-1).map(xy);
 return '<svg viewBox="0 0 640 174" role="img" aria-label="Route overview"><polyline points="'+line.join(' ')+'" stroke="#dfb158" fill="none" stroke-width="4" stroke-linejoin="round"/>'+[line[0],line.at(-1)].map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="7" fill="#ffe8aa" stroke="#97753a" stroke-width="2"/>').join('')+'</svg><small>Illustrative path · For reference only</small>';
}
export function renderCard({origin,destination,fromZone,zone,leave,deadline,source,detail,steps,geometry=[],extra='',credit='',now=Date.now()}){
 const time=(text,ms,z)=>'<section><small>'+text+'</small><h2>'+esc(stamp(ms,z))+'</h2><p>'+esc(z.replaceAll('_',' '))+'</p></section>';
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;;style-src &#39;unsafe-inline&#39;"><title>Lastlight · Offline trip</title><style>'+
 'body{color:#faf6ec;background:#090909;font:16px/1.5 system-ui;margin:0}main{max-width:660px;padding:26px;margin:auto}h1{line-height:1.15;letter-spacing:-.04em}h2,p{margin:5px 0}article,section{padding:15px 0;border-top:1px solid #605039}strong,small{color:#ffd483}section p,footer{color:#c4bdb1}small,footer{font-size:14px}svg{display:block;width:100%;background:#131211;border-radius:16px}footer{padding:16px 0}*{overflow-wrap:anywhere}@media print{body{background:white}*{color:black!important}article,section{break-inside:avoid}}</style></head><body><main><strong>Lastlight · Offline itinerary</strong><h1>'+
 esc(origin)+' to '+esc(destination)+'</h1>'+time('Leave by · origin time',leave,fromZone)+time('Arrival deadline',deadline,zone)+sketch(geometry)+
 '<h3>'+esc(source)+'</h3><p>'+esc(detail)+'</p><p>'+esc(extra)+'</p>'+
 steps.map(([a,b])=>'<article>'+esc(a)+'<br><strong>'+esc(b)+'</strong></article>').join('')+
 '<footer>'+esc(credit)+'<br>Saved '+esc(stamp(now,fromZone))+'. This snapshot cannot update. Recheck the route, traffic and service changes before departure.</footer></main></body></html>';
}
export function exportCard(options){
 const a=document.createElement('a');
 const url=URL.createObjectURL(new Blob([renderCard(options)],{type:'text/html;charset=utf-8'}));
 a.href=url;a.download='Lastlight-trip.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
