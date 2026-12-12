import {createSurface,onSphere,clamp} from './earth-renderer.mjs';
import {placeZone,localStamp} from './time.mjs';

const $=id=>document.getElementById(id);
let globe;
export function openFlightView(plan){
 if(!globe)globe=viewer();
 globe(plan);
}
function viewer(){
 const dialog=$('air-view'),stage=$('air-stage'),layer=$('air-overlay'),ctx=layer.getContext('2d');
 const timeline=$('air-range'),toggle=$('air-play'),pref=matchMedia('(prefers-reduced-motion: reduce)');
 let current,points,phase=0,playing=false,raf=0,last=0,dirty=true,lastMinute=-1;
 const surface=createSurface(stage,redraw);
 function redraw(){dirty=true;request()}
 function request(){if(dialog.open&&!document.hidden&&!raf)raf=requestAnimationFrame(paint)}
 function play(on){playing=on;toggle.textContent=on?'Pause':'Play';last=0;request()}
 function paint(now){
  raf=0;if(!dialog.open||document.hidden)return;
  if(!dirty&&last&&now-last<1000/surface.fps){if(playing)request();return}
  if(playing&&last)phase+=Math.min(80,now-last)/14500;
  if(phase>1.1)phase=0;
  last=now;dirty=false;
  const f=Math.min(phase,1);
  timeline.value=Math.round(f*1000);
  const w=stage.clientWidth,h=stage.clientHeight,r=Math.min(w*.414,h*.44),ratio=Math.min(2,devicePixelRatio||1);
  if(!w||!h)return;
  if(layer.width!==Math.round(w*ratio)||layer.height!==Math.round(h*ratio)){layer.width=Math.round(w*ratio);layer.height=Math.round(h*ratio)}
  ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
  const midpoint=points[64],camera={lat:clamp(midpoint.lat-6,-85,85),lon:midpoint.lon+(f-.5)*Math.min(15,current.routeKm/1000)};
  surface.draw(camera,w,h,r);
  const route=points.map((point,i)=>{
   const p=onSphere(point,camera),k=r*(1+.065*Math.sin(i*Math.PI/128));
   return [w/2+k*p.x,h/2-k*p.y];
  });
  const step=f*128,i=Math.min(127,Math.floor(step)),[ax,ay]=route[i],[bx,by]=route[i+1];
  const x=ax+(bx-ax)*(step-i),y=ay+(by-ay)*(step-i);
  const path=(list,color,thickness,dash=[])=>{
   ctx.beginPath();ctx.setLineDash(dash);ctx.strokeStyle=color;ctx.lineWidth=thickness;
   list.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();ctx.setLineDash([]);
  };
  path(route,'#0e0c08aa',5);path(route,'#fff2c8ac',1.7,[4,5]);
  ctx.shadowColor='#f9bb51';ctx.shadowBlur=9;
  path([...route.slice(0,i+1),[x,y]],'#ffce70',2.8);ctx.shadowBlur=0;
  const labels=[];
  for(const [j,port] of current.airportPoints.entries()){
   const [px,py]=route[j?128:0];
   ctx.beginPath();ctx.arc(px,py,4.5,0,Math.PI*2);ctx.fillStyle='#ffdf86';ctx.fill();ctx.strokeStyle='#271d0f';ctx.stroke();
   const left=clamp(px-23,4,w-50);
   let top=clamp(py+(py<h/2?-36:12),4,h-28);
   if(j&&Math.abs(labels[0][0]-left)<52&&Math.abs(labels[0][1]-top)<28)top=top+52>h?top-28:top+28;
   labels.push([left,top]);ctx.fillStyle='#17130e';ctx.fillRect(left,top,46,23);
   ctx.font='600 14px ui-monospace,monospace';ctx.fillStyle='#ffe09a';ctx.textAlign='center';ctx.fillText(port.code,left+23,top+16);
  }
  ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(by-ay,bx-ax));
  ctx.fillStyle='#fff5de';ctx.shadowColor='#f5b443';ctx.shadowBlur=8;ctx.beginPath();
  for(const p of [[13,0],[10,2],[3,2],[-4,12],[-6,12],[-3,2],[-9,1.6],[-12,5],[-13,5],[-12,0],[-13,-5],[-12,-5],[-9,-1.6],[-3,-2],[-6,-12],[-4,-12],[3,-2],[10,-2]])ctx.lineTo(...p);
  ctx.closePath();ctx.fill();ctx.restore();
  const t=Math.floor((current.depart+(current.arrive-current.depart)*f)/60000);
  if(t!==lastMinute){
   lastMinute=t;
   current.airportPoints.forEach((port,j)=>{$('air-clock-'+j).textContent=localStamp(t*60000,placeZone(port))});
   timeline.setAttribute('aria-valuetext',Math.round(100*f)+'% of scheduled duration');
  }
  if(playing)request();
 }
 new ResizeObserver(redraw).observe(stage);
 $('air-close').onclick=()=>dialog.close();
 dialog.onclose=()=>{cancelAnimationFrame(raf);raf=0;playing=false};
 document.addEventListener('visibilitychange',()=>{last=0;redraw()});
 pref.onchange=()=>{if(pref.matches)play(false)};
 timeline.oninput=()=>{phase=Number(timeline.value)/1000;play(false);redraw()};
 toggle.onclick=()=>{if(!playing&&phase>=1)phase=0;play(!playing)};
 return plan=>{
  current=plan;points=plan.geometry.map(([lon,lat])=>({lat,lon}));
  $('air-title').textContent=plan.airportPoints.map(p=>p.code).join('  /  ');
  $('air-caption').textContent=(plan.example?'Sample ticket · ':'')+plan.routeKm.toLocaleString()+' km · Illustrative path';
  plan.airportPoints.forEach((p,i)=>{$('air-code-'+i).textContent=p.code+' local time'});
  phase=pref.matches ? .5 : 0;lastMinute=-1;dialog.showModal();play(!pref.matches);redraw();
 };
}
