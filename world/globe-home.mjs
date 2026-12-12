import {coords as coordinateLabel} from './world.mjs';
import {BENGALURU,clamp,createSurface,onSphere} from './earth-renderer.mjs';
import {icon} from './icons.mjs';

const initial={lat:20,lon:59,zoom:1};
const shortestAngle=(from,to)=>((to-from+540)%360)-180;
const byId=id=>document.getElementById(id);
export function createGlobe(enterCity){
  let target=BENGALURU,places=[],selectPlace,hits=[],turn=null,touch=null;
  const overlay=document.createElement('canvas'),ctx=overlay.getContext('2d');
  overlay.className='city-lights';overlay.setAttribute('aria-hidden','true');
  function drawLights(r,x,y,now){
    const ratio=Math.min(2,devicePixelRatio||1);
    if(overlay.width!==Math.round(width*ratio)||overlay.height!==Math.round(height*ratio)){
      overlay.width=Math.round(width*ratio);overlay.height=Math.round(height*ratio);
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height);
    hits=[];
    const gap=r>200?21:16;
    for(const place of places){
      const p=onSphere(place,camera);if(p.z<.16)continue;
      const a=width/2+p.x*r,b=height/2-p.y*r;
      if(a<8||a>width-8||b<8||b>height-8||Math.hypot(a-x,b-y)<gap||hits.some(h=>Math.hypot(h.a-a,h.b-b)<gap))continue;
      hits.push({a,b,place});
      const size=drift&&!reduce.matches?2.45+.45*Math.sin(now*.002+place.lat):2.4;
      ctx.beginPath();ctx.arc(a,b,size,0,Math.PI*2);ctx.fillStyle='#ffe099';ctx.fill();
      ctx.strokeStyle='#4b351b';ctx.lineWidth=1;ctx.stroke();
      ctx.beginPath();ctx.arc(a,b,size+2.5,0,Math.PI*2);ctx.strokeStyle='#ffd48775';ctx.stroke();
    }
  }
  function nearest(e){
    const box=scene.getBoundingClientRect();
    let best=null,dist=e.pointerType==='touch'?17:10;
    for(const h of hits){
      const d=Math.hypot(e.clientX-box.left-h.a,e.clientY-box.top-h.b);
      if(d<dist){best=h.place;dist=d}
    }
    return best;
  }
  const host=byId('earth-surface'),scene=byId('earth-scene'),marker=byId('city-beacon');
  host.append(overlay);
  const zoomOutput=byId('earth-zoom');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)'),camera={...initial},points=new Map();
  let surface,width=0,height=0,visible=false,frame=0,last=0,dirty=true;
  let drift=!reduce.matches,phase=0,baseLon=camera.lon,baseLat=camera.lat,flight=null,returnCamera=null;
  function syncMotion(){
    const label=drift?'Pause globe motion':'Play globe motion',b=byId('earth-motion');
    b.title=label;b.setAttribute('aria-label',label);b.replaceChildren(icon(drift?'pause':'play'));
    scene.classList.toggle('orbital-motion',drift);
  }
  function setDrift(value){
    turn=null;drift=value;phase=0;baseLon=camera.lon;baseLat=camera.lat;syncMotion();invalidate();
  }
  function request(){if(visible&&!document.hidden&&!frame)frame=requestAnimationFrame(render)}
  function invalidate(){dirty=true;request()}
  function render(now){
    frame=0;if(!visible||document.hidden||!width||!height)return;
    const animate=drift||Boolean(flight)||Boolean(turn);
    if(!dirty&&animate&&now-last<1000/surface.fps){request();return}
    const dt=last?Math.min(80,now-last):0;last=now;
    if(turn){
      const t=clamp((now-turn.started)/860,0,1),k=t*t*(3-2*t);
      camera.lon=turn.lon+shortestAngle(turn.lon,target.lon-7)*k;
      camera.lat=turn.lat+(target.lat-turn.lat)*k;
      camera.zoom=turn.zoom+(1.08-turn.zoom)*k-.18*Math.sin(k*Math.PI);
      if(t===1){turn=null;baseLon=camera.lon;baseLat=camera.lat;phase=0}
    }else if(flight){
      const t=clamp((now-flight.started)/520,0,1),k=t*t*(3-2*t);
      camera.lat=flight.lat+(target.lat-flight.lat)*k;camera.lon=flight.lon+shortestAngle(flight.lon,target.lon)*k;
      camera.zoom=flight.zoom+(Math.max(2.3,flight.zoom)-flight.zoom)*k;
      if(t===1){returnCamera={lat:flight.lat,lon:flight.lon,zoom:Math.min(flight.zoom,1.25)};flight=null;enterCity();return}
    }else if(drift){
      phase+=dt/1000;camera.lon=baseLon+10*Math.sin(phase*.13);camera.lat=clamp(baseLat+2*Math.sin(phase*.10),-84,84);
    }
    const r=Math.min(width*.415,height*.425)*camera.zoom;
    surface.draw(camera,width,height,r);
    const p=onSphere(target,camera),x=width/2+p.x*r,y=height/2-p.y*r;
    drawLights(r,x,y,now);
    marker.hidden=p.z<=.05||x<10||x>width-10||y<10||y>height-10;
    marker.style.setProperty('--pin-x',x+'px');marker.style.setProperty('--pin-y',y+'px');marker.classList.toggle('label-left',x>width-165&&x>width/2);
    const readout=camera.zoom.toFixed(1)+'×';if(zoomOutput.value!==readout)zoomOutput.value=readout;
    byId('earth-out').disabled=camera.zoom<=.76;
    byId('earth-in').disabled=camera.zoom>=3.2&&p.z<.985;
    dirty=false;if(animate)request();
  }
  function measure(){
    width=scene.clientWidth;height=scene.clientHeight;invalidate();
  }
  new ResizeObserver(measure).observe(scene);
  function cancelGesture(){points.clear();scene.classList.remove('dragging')}
  function setVisible(value){
    visible=value;
    if(value){
      if(returnCamera){Object.assign(camera,returnCamera);returnCamera=null}
      if(!surface)surface=createSurface(host,invalidate);
      last=0;measure();
    }else{cancelAnimationFrame(frame);frame=0;flight=null;cancelGesture()}
  }
  function enter(){
    if(!visible||flight)return;
    setDrift(false);cancelGesture();
    if(reduce.matches){enterCity();return}
    flight={...camera,started:performance.now()};invalidate();
  }
  function reset(){flight=null;Object.assign(camera,{lat:target.lat,lon:target.lon,zoom:1});setDrift(false)}
  function zoom(factor){
    if(flight)return;
    setDrift(false);const next=clamp(camera.zoom*factor,.75,3.2),point=onSphere(target,camera);
    if(factor>1&&point.z>.90){
      const follow=clamp((next-camera.zoom)*1.15,0,.7);
      camera.lon+=shortestAngle(camera.lon,target.lon)*follow;
      camera.lat+=(target.lat-camera.lat)*follow;
      if(next>=3.15){enter();return}
    }
    camera.zoom=next;invalidate();
  }
  function rotate(dx,dy){
    if(flight)return;
    const rate=100/(Math.min(width,height)*camera.zoom*.55||1);
    camera.lon=((camera.lon-dx*rate+540)%360)-180;camera.lat=clamp(camera.lat+dy*rate,-85,85);invalidate();
  }
  byId('earth-in').onclick=()=>zoom(1.32);byId('earth-out').onclick=()=>zoom(1/1.32);
  byId('earth-reset').onclick=reset;byId('earth-motion').onclick=()=>{flight=null;setDrift(!drift)};
  byId('enter-city').onclick=marker.onclick=enter;
  scene.addEventListener('wheel',e=>{
    e.preventDefault();const step=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?height:1);
    zoom(Math.exp(-clamp(step,-150,150)*.0028));
  },{passive:false});
  const span=()=>{const [a,b]=points.values();return b?Math.hypot(a.x-b.x,a.y-b.y):0};
  scene.onpointerdown=e=>{
    if(e.target.closest('button')||e.button!==0||flight)return;
    touch=points.size?null:{x:e.clientX,y:e.clientY,p:nearest(e)};setDrift(false);points.set(e.pointerId,{x:e.clientX,y:e.clientY});scene.setPointerCapture(e.pointerId);scene.classList.add('dragging');
    scene.focus({preventScroll:true});
  };
  scene.onpointermove=e=>{
    const old=points.get(e.pointerId);
    if(!old){
      if(e.target.closest('button'))return;
      const candidate=nearest(e);scene.title=candidate?.name||'';scene.classList.toggle('over-city',!!candidate);return;
    }
    if(touch&&Math.hypot(e.clientX-touch.x,e.clientY-touch.y)>5)touch=null;
    const before=span();points.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(points.size===1)rotate(e.clientX-old.x,e.clientY-old.y);
    else if(before>2)zoom(span()/before);
  };
  scene.onpointerup=scene.onpointercancel=scene.onlostpointercapture=e=>{
    const city=e.type==='pointerup'&&points.has(e.pointerId)&&touch?.p;
    points.delete(e.pointerId);touch=null;if(!points.size)scene.classList.remove('dragging');
    if(city)selectPlace(city);
  };
  scene.onkeydown=e=>{
    if(e.target!==scene)return;
    const delta={ArrowLeft:[16,0],ArrowRight:[-16,0],ArrowUp:[0,16],ArrowDown:[0,-16]}[e.key];
    if(delta){e.preventDefault();setDrift(false);rotate(...delta)}
    else if(['+','=','-','Enter','Home'].includes(e.key)){e.preventDefault();if(e.key==='Enter')enter();else if(e.key==='Home')reset();else zoom(e.key==='-'?1/1.32:1.32)}
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(frame);frame=0;last=0}else invalidate()});
  reduce.addEventListener('change',()=>{if(reduce.matches){const flying=Boolean(flight);flight=null;setDrift(false);if(flying)enterCity()}});
  syncMotion();
  return {setVisible,setTargets(list,fn){places=list;selectPlace=fn;invalidate()},focusCity(place){
    target=place;flight=null;returnCamera=null;cancelGesture();
    if(visible&&!reduce.matches){turn={...camera,started:performance.now()};invalidate()}
    else{Object.assign(camera,{lat:place.lat,lon:place.lon-7,zoom:1.08});setDrift(drift)}
    const coords=document.createElement('small');coords.textContent=coordinateLabel(place);
    marker.querySelector('span').replaceChildren(place.code||place.name,coords);marker.setAttribute('aria-label','Zoom into '+place.name);
    const b=byId('earth-reset');b.title='Recenter on '+place.name;b.setAttribute('aria-label',b.title);
  }};
}

