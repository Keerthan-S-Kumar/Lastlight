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
 c.clearRect(0,0,s*2,s*2);c.save();c.beginPath();c.arc(s,s,r,0,2*Math.PI);const ocean=c.createRadialGradient(s*.58,s*.42,1,s*1.05,s*1.08,r*1.37);
 ocean.addColorStop(0,'#56788b');ocean.addColorStop(.48,'#2a465d');ocean.addColorStop(1,'#0f1c31');
 c.fillStyle=ocean;c.fill();c.clip();
 const line=(points,color,width)=>{c.beginPath();let on=false;for(const [x,y] of points){const [a,b,z]=project(x,y);if(z<=0){on=false;continue}if(on)c.lineTo(a,b);else c.moveTo(a,b);on=true}c.strokeStyle=color;c.lineWidth=width;c.stroke()};
 for(let y=-60;y<=60;y+=30)line(Array.from({length:181},(_,i)=>[-180+i*2,y]),'#77929d88',1);
 for(let x=-180;x<180;x+=30)line(Array.from({length:91},(_,i)=>[x,-90+i*2]),'#77929d88',1);
 for(const ring of rings)line(ring,'#c4e6cd',1.75);
 const shade=c.createRadialGradient(s*.62,s*.60,r*.25,s,s,r);
 shade.addColorStop(0,'#d9ffec0a');shade.addColorStop(.70,'#14182d00');shade.addColorStop(1,'#0b142f70');
 c.fillStyle=shade;c.fillRect(0,0,s*2,s*2);
 c.strokeStyle='#dcff8266';c.lineWidth=2;c.beginPath();c.arc(s,s,8,0,2*Math.PI);c.stroke();
 c.fillStyle='#deff8b';c.beginPath();c.arc(s,s,3.3,0,2*Math.PI);c.fill();c.restore();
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
 const map=L.map(div,{minZoom:0,maxZoom:19,scrollWheelZoom:true,touchZoom:true,doubleClickZoom:true,keyboard:true,zoomControl:true}).setView([12.97,77.59],12);
 const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(map);
 const stars=L.layerGroup().addTo(map);
 const network=L.layerGroup().addTo(map),eventLayer=L.layerGroup().addTo(map);
 const networkPane=map.createPane('network');networkPane.style.zIndex='385';
 let needsFit=false;
 let points=L.layerGroup().addTo(map),bounds=null,picking=null,rings=[],world=false,errors=0,successes=0;
 function paint(){const p=map.getCenter();paintGlobe(canvas,rings,p.lat,p.lng)}
 land().then(v=>{rings=v;paint()});map.on('moveend',paint);paint();
 function say(s){state.hidden=!s;state.textContent=s}
 tiles.on('tileerror',()=>{if(++errors>=3&&successes===0&&!picking)say('Street tiles unavailable. Pins and route still work.')});
 tiles.on('tileload',()=>{successes++;if(!picking)say('')});
 function select(p){if(!picking)return;const side=picking;picking=null;say('');div.style.cursor='';const lon=((p.lng+180)%360+360)%360-180;onPick(side,{name:'Map pin '+p.lat.toFixed(4)+', '+lon.toFixed(4),lat:p.lat,lon})}
 map.on('click',e=>select(e.latlng));div.addEventListener('keydown',e=>{if(e.key==='Enter'&&picking){e.preventDefault();select(map.getCenter())}if(e.key==='Escape'){picking=null;say('');div.style.cursor=''}});
 function fit(){if(bounds?.isValid() && div.clientWidth && div.clientHeight){
  needsFit=false;
  const small=map.getSize().y<270;
  map.fitBounds(bounds,{paddingTopLeft:small?[32,35]:[52,55],paddingBottomRight:small?[32,24]:[52,55],maxZoom:15,animate:false});
 }}
 let availableLines=null;
 function setNetwork(data){
  if(availableLines===data)return;
  availableLines=data;network.clearLayers();
  const colors={Green:'#36b887',Purple:'#a18aeb',Pink:'#e884b1',Yellow:'#cda649'};
  const paths=new Set(),stations=new Set();
  for(const [kind,line,,sequence] of data.patterns){
   if(kind!=='Metro'&&kind!=='Rail')continue;
   const color=colors[line.split(' ')[0]]||'#cd9e45';
   for(let i=0;i<sequence.length;i++){
    const id=sequence[i][0],stop=data.stops[id],point=[stop[1],stop[2]];
    if(i){
     const other=sequence[i-1][0],key=[id,other].sort().join('|')+line;
     if(!paths.has(key)){paths.add(key);L.polyline([data.stops[other].slice(1,3),point],{pane:'network',color,weight:3,opacity:.73,interactive:false}).addTo(network)}
    }
    if(!stations.has(id)){
     stations.add(id);
     const station=L.circleMarker(point,{pane:'network',radius:3.8,color,weight:1.6,fillColor:'#253244',fillOpacity:1}).addTo(network);
     const label=document.createElement('span');label.textContent=stop[0]+' · '+line;station.bindTooltip(label);
    }
   }
  }
 }
 new ResizeObserver(()=>{if(div.clientWidth && div.clientHeight){map.invalidateSize({pan:false});if(needsFit&&!world&&!picking)fit()}}).observe(div);
 globe.onclick=()=>{world=!world;if(world)map.setView(map.getCenter(),2,{animate:false});else fit()};
 let eventKey='';
 function setEvents(events){
  const key=events.map(e=>e.id).join(',');
  if(eventKey===key)return;
  eventKey=key;eventLayer.clearLayers();
  for(const e of events){
   const link=document.createElement('a');link.href=e.source;link.target='_blank';link.rel='noopener';link.textContent='Police advisory';
   const popup=document.createElement('div'),title=document.createElement('strong'),detail=document.createElement('p');
   title.textContent=e.title;detail.textContent=e.description+' '+e.dates+'.';popup.append(title,detail,link);
   L.marker([e.center[1],e.center[0]],{title:e.title,alt:'Road advisory: '+e.title,zIndexOffset:-50,
    icon:L.divIcon({className:'notice-pin',html:'<b aria-hidden="true">!</b>',iconSize:[22,22],iconAnchor:[11,11]})})
    .addTo(eventLayer).bindPopup(popup);
  }
 }
 function showPins(pins){
  stars.clearLayers();
  for(const p of pins){
   const star=L.marker([p.lat,p.lon],{zIndexOffset:-300,title:p.name,alt:p.name,icon:L.divIcon({className:'star-pin',html:'★',iconSize:[24,24],iconAnchor:[12,12]})}).addTo(stars);
   const title=document.createElement('strong');title.textContent=p.name;star.bindTooltip(title);
   const panel=document.createElement('div');panel.append(title.cloneNode(true));
   for(const side of ['from','to']){
    const b=document.createElement('button');b.textContent=side==='from'?'Start here':'End here';b.onclick=()=>{map.closePopup();onPick(side,p)};panel.append(b);
   }
   star.bindPopup(panel);star.on('click',()=>{if(picking){const side=picking;picking=null;div.style.cursor='';say('');map.closePopup();onPick(side,p)}});
  }
 }
 return {showPins,setEvents,setNetwork, toggleNetwork(on){if(on)network.addTo(map);else network.remove()}, center(){const pending=needsFit&&bounds?.isValid(),c=pending?bounds.getCenter():map.getCenter();return {lat:c.lat,lon:((c.lng+540)%360)-180,zoom:pending?12:map.getZoom()}},show({from,to,geometry=[],airports,ground}){
  points.clearLayers();const overlay=unwrapGeometry(geometry),pinned=[];
  for(const [p,label] of [[from,'A'],[to,'B']])if(p){const ref=label==='A'?overlay[0]?.[1]:overlay.at(-1)?.[1]??pinned[0]?.[1];const lng=Number.isFinite(ref)?p.lon+360*Math.round((ref-p.lon)/360):p.lon;const pos=[p.lat,lng];pinned.push(pos);
   const marker=L.marker(pos,{title:p.name,icon:L.divIcon({className:'ll-pin',html:'<span class="pin-label '+(label==='B'?'end':'')+'"><b>'+label+'</b></span>',iconSize:[30,30],iconAnchor:[15,29]})}).addTo(points);
   const tip=document.createElement('span');tip.textContent=p.name;marker.bindTooltip(tip);
  }
  if(airports&&overlay.length){
   for(const [index,p] of airports.entries()){
    const point=index===0?overlay[0]:overlay.at(-1);
    if(ground[index].length>1){
     const road=unwrapGeometry(ground[index]),ref=index===0?road.at(-1):road[0];
     const shift=360*Math.round((point[1]-ref[1])/360);
     const path=road.map(([lat,lon])=>[lat,lon+shift]);
     L.polyline(path,{className:'route-stroke',weight:4,interactive:false}).addTo(points);
     pinned.push(...path);
    }
    if((index===0?from:to).code!==p.code){
     const node=document.createElement('span');node.textContent=p.code;
     L.circleMarker(point,{radius:6,color:'#543809',fillColor:'#ffd070',fillOpacity:1}).bindTooltip(node).addTo(points);
    }
   }
  }
  if(overlay.length>1){L.polyline(overlay,{className:'route-case',weight:9,opacity:.85,interactive:false}).addTo(points);L.polyline(overlay,{className:airports?'route-stroke flight-arc':'route-stroke',weight:4.5,opacity:.96,interactive:false}).addTo(points)}
  bounds=L.latLngBounds([...overlay,...pinned]);world=false;needsFit=bounds.isValid();fit();
 },pick(side){picking=side;div.style.cursor='crosshair';say('Choose '+(side==='from'?'the starting point':'the destination')+' on the map, or pan and press Enter.');div.focus()},invalidate(){if(div.clientWidth&&div.clientHeight){map.invalidateSize({pan:false});if(needsFit)fit()}},destroy(){map.remove()}};
}
