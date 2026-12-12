import {BENGALURU,clamp,createSurface,onSphere} from './earth-renderer.mjs';
import {icon} from './icons.mjs';

const initial={lat:20,lon:59,zoom:1};
const shortestAngle=(from,to)=>((to-from+540)%360)-180;
const byId=id=>document.getElementById(id);
export function createGlobe(enterCity){
  let target=BENGALURU;
  const host=byId('earth-surface'),scene=byId('earth-scene'),marker=byId('city-beacon');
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
    drift=value;phase=0;baseLon=camera.lon;baseLat=camera.lat;syncMotion();invalidate();
  }
  function request(){if(visible&&!document.hidden&&!frame)frame=requestAnimationFrame(render)}
  function invalidate(){dirty=true;request()}
  function render(now){
    frame=0;if(!visible||document.hidden||!width||!height)return;
    const animate=drift||Boolean(flight);
    if(!dirty&&animate&&now-last<1000/surface.fps){request();return}
    const dt=last?Math.min(80,now-last):0;last=now;
    if(flight){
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
    marker.hidden=p.z<=.05||x<10||x>width-10||y<10||y>height-10;
    marker.style.setProperty('--pin-x',x+'px');marker.style.setProperty('--pin-y',y+'px');marker.classList.toggle('label-left',x>width-111);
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
    setDrift(false);points.set(e.pointerId,{x:e.clientX,y:e.clientY});scene.setPointerCapture(e.pointerId);scene.classList.add('dragging');
    scene.focus({preventScroll:true});
  };
  scene.onpointermove=e=>{
    const old=points.get(e.pointerId);if(!old)return;
    const before=span();points.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(points.size===1)rotate(e.clientX-old.x,e.clientY-old.y);
    else if(before>2)zoom(span()/before);
  };
  scene.onpointerup=scene.onpointercancel=scene.onlostpointercapture=e=>{points.delete(e.pointerId);if(!points.size)scene.classList.remove('dragging')};
  scene.onkeydown=e=>{
    if(e.target!==scene)return;
    const delta={ArrowLeft:[16,0],ArrowRight:[-16,0],ArrowUp:[0,16],ArrowDown:[0,-16]}[e.key];
    if(delta){e.preventDefault();setDrift(false);rotate(...delta)}
    else if(['+','=','-','Enter','Home'].includes(e.key)){e.preventDefault();if(e.key==='Enter')enter();else if(e.key==='Home')reset();else zoom(e.key==='-'?1/1.32:1.32)}
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(frame);frame=0;last=0}else invalidate()});
  reduce.addEventListener('change',()=>{if(reduce.matches){const flying=Boolean(flight);flight=null;setDrift(false);if(flying)enterCity()}});
  syncMotion();
  return {setVisible,focusCity(place){
    target=place;flight=null;returnCamera=null;cancelGesture();
    Object.assign(camera,{lat:place.lat,lon:place.lon-7,zoom:1.08});setDrift(drift);
    const coords=document.createElement('small');coords.textContent=place.lat.toFixed(2)+'° N · '+place.lon.toFixed(2)+'° E';
    marker.querySelector('span').replaceChildren(place.name,coords);marker.setAttribute('aria-label','Zoom into '+place.name);
    const b=byId('earth-reset');b.title='Recenter on '+place.name;b.setAttribute('aria-label',b.title);
  }};
}

