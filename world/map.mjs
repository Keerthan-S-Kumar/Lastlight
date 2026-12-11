// Draw a Natural Earth locator with an orthographic projection centered on the visible map.
let outline;
async function land(){
 if(!outline)outline=fetch(new URL('./vendor/land-110m.json',import.meta.url)).then(r=>r.json()).then(t=>{
  const {scale,translate}=t.transform;
  const arcs=t.arcs.map(arc=>{let x=0,y=0;return arc.map(p=>{x+=p[0];y+=p[1];return [x*scale[0]+translate[0],y*scale[1]+translate[1]]})});
  return t.objects.land.geometries.flatMap(g=>(g.type==='MultiPolygon'?g.arcs:[g.arcs]).map(poly=>poly[0].flatMap(id=>id<0?[...arcs[~id]].reverse():arcs[id])));
 }).catch(()=>[]);
 return outline;
}
const rad=Math.PI/180;
function paintGlobe(canvas,rings,lat,lon){
 const c=canvas.getContext('2d'),s=canvas.width/2,r=s-5,phi=lat*rad;
 function project(x,y){const a=(x-lon)*rad,b=y*rad,cos=Math.cos(b);return [s+r*cos*Math.sin(a),s-r*(Math.cos(phi)*Math.sin(b)-Math.sin(phi)*cos*Math.cos(a)),Math.sin(phi)*Math.sin(b)+Math.cos(phi)*cos*Math.cos(a)]}
 c.clearRect(0,0,s*2,s*2);c.save();c.beginPath();c.arc(s,s,r,0,2*Math.PI);c.fillStyle='#243d49';c.fill();c.clip();
 const line=(points,color,width)=>{c.beginPath();let on=false;for(const [x,y] of points){const [a,b,z]=project(x,y);if(z<=0){on=false;continue}if(on)c.lineTo(a,b);else c.moveTo(a,b);on=true}c.strokeStyle=color;c.lineWidth=width;c.stroke()};
 for(let y=-60;y<=60;y+=30)line(Array.from({length:181},(_,i)=>[-180+i*2,y]),'#42616b',1);
 for(let x=-180;x<180;x+=30)line(Array.from({length:91},(_,i)=>[x,-90+i*2]),'#42616b',1);
 for(const ring of rings)line(ring,'#bad7c0',1.65);
 c.fillStyle='#ddff63';c.beginPath();c.arc(s,s,4,0,2*Math.PI);c.fill();c.restore();
}
export function unwrapGeometry(points){
 let prev=null;
 return points.filter(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])).map(([lon,lat])=>{
  if(prev!==null)lon+=360*Math.round((prev-lon)/360);prev=lon;return [lat,lon]
 });
}
export function createAtlas(container,{onPick}){
 const L=window.L,div=document.createElement('div'),globe=document.createElement('button'),canvas=document.createElement('canvas'),state=document.createElement('div');
 div.className='ll-map';globe.className='globe-locator';globe.title='Show world or fit journey';globe.setAttribute('aria-label',globe.title);canvas.width=canvas.height=156;globe.append(canvas);state.className='map-state';state.setAttribute('role','status');state.hidden=true;container.replaceChildren(div,globe,state);
 const map=L.map(div,{minZoom:2,maxZoom:19,scrollWheelZoom:false,zoomControl:true}).setView([12.97,77.59],12);
 const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(map);
 let points=L.layerGroup().addTo(map),bounds=null,picking=null,rings=[],world=false,errors=0,successes=0;
 function paint(){const p=map.getCenter();paintGlobe(canvas,rings,p.lat,p.lng)}
 land().then(v=>{rings=v;paint()});map.on('moveend',paint);paint();
 function say(s){state.hidden=!s;state.textContent=s}
 tiles.on('tileerror',()=>{if(++errors>=3&&successes===0&&!picking)say('Street tiles unavailable. Pins and route still work.')});
 tiles.on('tileload',()=>{successes++;if(!picking)say('')});
 function select(p){if(!picking)return;const side=picking;picking=null;say('');div.style.cursor='';const lon=((p.lng+180)%360+360)%360-180;onPick(side,{name:'Map pin '+p.lat.toFixed(4)+', '+lon.toFixed(4),lat:p.lat,lon})}
 map.on('click',e=>select(e.latlng));div.addEventListener('keydown',e=>{if(e.key==='Enter'&&picking){e.preventDefault();select(map.getCenter())}if(e.key==='Escape'){picking=null;say('');div.style.cursor=''}});
 function fit(){if(bounds?.isValid())map.fitBounds(bounds,{padding:[36,36],maxZoom:15,animate:false})}
 globe.onclick=()=>{world=!world;if(world)map.setView(map.getCenter(),2,{animate:false});else fit()};
 return {show({from,to,geometry=[]}){
  points.clearLayers();const overlay=unwrapGeometry(geometry),pinned=[];
  for(const [p,label] of [[from,'A'],[to,'B']])if(p){const ref=label==='A'?overlay[0]?.[1]:overlay.at(-1)?.[1]??pinned[0]?.[1];const lng=Number.isFinite(ref)?p.lon+360*Math.round((ref-p.lon)/360):p.lon;const pos=[p.lat,lng];pinned.push(pos);
   const marker=L.marker(pos,{title:p.name,icon:L.divIcon({className:'ll-pin',html:'<span class="pin-label '+(label==='B'?'end':'')+'"><b>'+label+'</b></span>',iconSize:[30,30],iconAnchor:[15,29]})}).addTo(points);
   const tip=document.createElement('span');tip.textContent=p.name;marker.bindTooltip(tip);
  }
  if(overlay.length>1){L.polyline(overlay,{color:'#fff',weight:8,opacity:.85}).addTo(points);L.polyline(overlay,{color:'#4d409d',weight:4,opacity:.96}).addTo(points)}
  bounds=L.latLngBounds([...overlay,...pinned]);world=false;fit();
 },pick(side){picking=side;div.style.cursor='crosshair';say('Choose '+(side==='from'?'the starting point':'the destination')+' on the map, or pan and press Enter.');div.focus()},invalidate(){map.invalidateSize()},destroy(){map.remove()}};
}
