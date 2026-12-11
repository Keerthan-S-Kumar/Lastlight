// Hand-drawn rapid-transit topology. The coordinates are schematic artwork.
// Keys are the MBTA parent station IDs used in schedules and predictions.
const points = {
  alfcl:[42,72,'Alewife'], davis:[67,72,'Davis'], portr:[91,72,'Porter'],
  harsq:[139,120,'Harvard'], cntsq:[178,137,'Central'], knncl:[234,137,'Kendall/MIT'],
  chmnl:[288,167,'Charles/MGH'], pktrm:[321,200,'Park Street'],
  dwnxg:[370,249,'Downtown Crossing'], sstat:[407,282,'South Station'],
  brdwy:[427,302,'Broadway'], andrw:[449,324,'Andrew'], jfk:[469,344,'JFK/UMass'],
  shmnl:[469,365,'Savin Hill'], fldcr:[469,384,'Fields Corner'], smmnl:[469,403,'Shawmut'],
  asmnl:[469,422,'Ashmont'], nqncy:[501,362,'North Quincy'], wlsta:[530,362,'Wollaston'],
  qnctr:[559,362,'Quincy Center'], qamnl:[591,362,'Quincy Adams'], brntn:[624,395,'Braintree'],
  ogmnl:[496,33,'Oak Grove'], mlmnl:[473,56,'Malden Center'], welln:[452,77,'Wellington'],
  astao:[433,96,'Assembly'], sull:[414,115,'Sullivan Square'], ccmnl:[414,137,'Community College'],
  north:[414,157,'North Station'], haecl:[414,181,'Haymarket'], state:[414,205,'State'],
  chncl:[344,275,'Chinatown'], tumnl:[327,292,'Tufts Medical Center'], bbsta:[285,309,'Back Bay'],
  masta:[260,309,'Massachusetts Avenue'], rugg:[237,309,'Ruggles'], rcmnl:[215,331,'Roxbury Crossing'],
  jaksn:[196,350,'Jackson Square'], sbmnl:[178,368,'Stony Brook'], grnst:[160,386,'Green Street'],
  forhl:[139,407,'Forest Hills'], bomnl:[343,169,'Bowdoin'], gover:[375,169,'Government Center'],
  aqucl:[459,205,'Aquarium'], mvbcl:[498,205,'Maverick'], aport:[552,160,'Airport'],
  wimnl:[575,137,'Wood Island'], orhte:[596,116,'Orient Heights'], sdmnl:[622,106,'Suffolk Downs'],
  bmmnl:[649,106,'Beachmont'], rbmnl:[673,82,'Revere Beach'], wondl:[703,52,'Wonderland']
};
const routes = [
  ['Red','alfcl davis portr harsq cntsq knncl chmnl pktrm dwnxg sstat brdwy andrw jfk'],
  ['Red','jfk shmnl fldcr smmnl asmnl'],
  ['Red','jfk nqncy wlsta qnctr qamnl brntn'],
  ['Orange','ogmnl mlmnl welln astao sull ccmnl north haecl state dwnxg chncl tumnl bbsta masta rugg rcmnl jaksn sbmnl grnst forhl'],
  ['Blue','bomnl gover state aqucl mvbcl aport wimnl orhte sdmnl bmmnl rbmnl wondl']
].map(([line, ids]) => [line,ids.split(' ')]);
const colors={Red:'#ff796e',Orange:'#f7ad68',Blue:'#7cb8ff'};
// Additional vertices keep the rail diagram octilinear between stations.
const bends={
 'harsq-cntsq':[[156,137]], 'knncl-chmnl':[[258,137]],
 'dwnxg-sstat':[[374,249]], 'jfk-nqncy':[[487,362]], 'tumnl-bbsta':[[310,309]],
 'gover-state':[[378,169]], 'mvbcl-aport':[[507,205]], 'orhte-sdmnl':[[606,106]]
};
const edges=[], neighbors=new Map();
for(const [line,stops] of routes){
  for(let i=1;i<stops.length;i++){
    const a=stops[i-1], b=stops[i], key=a+'-'+b;
    const coords=[points[a],...(bends[key]||[]),points[b]];
    edges.push({a,b,line,coords:coords.map(([x,y])=>x+','+y).join(' ')});
    for(const [origin,to] of [[a,b],[b,a]]) {
      if(!neighbors.has(origin))neighbors.set(origin,[]);
      neighbors.get(origin).push(to);
    }
  }
}
const stationLine=Object.fromEntries(routes.flatMap(([line,stops])=>stops.map(k=>[k,line])));
const permanentLabels={
 alfcl:[0,-13,'middle'], harsq:[-9,24,'end'], knncl:[-1,-13,'middle'],
 pktrm:[-11,1,'end'], dwnxg:[14,1,'start'], sstat:[12,4,'start'], jfk:[15,-9,'start'],
 asmnl:[-10,3,'end'], brntn:[11,4,'start'], ogmnl:[12,3,'start'], north:[12,-4,'start'],
 state:[13,-12,'start'], bbsta:[0,23,'middle'], forhl:[-8,21,'middle'],
 wondl:[0,-13,'middle'], aport:[12,3,'start']
};
const landmarks=[
 [138,44,'CAMBRIDGE'],[287,370,'SOUTH END'],[74,224,'BACK BAY'],
 [579,38,'EAST BOSTON'],[673,248,'BOSTON'],[673,266,'HARBOR']
];
const svgNS='http://www.w3.org/2000/svg';
function svgEl(name,attrs={},value){
  const el=document.createElementNS(svgNS,name);
  for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
  if(value!==undefined)el.textContent=value;
  return el;
}
function chainBetween(start,end){
  if(start===end)return [start];
  if(!neighbors.has(start)||!neighbors.has(end))return [];
  const queue=[start],parent=new Map([[start,null]]);
  for(let i=0;i<queue.length;i++){
    const here=queue[i];
    for(const next of neighbors.get(here)){
      if(parent.has(next))continue;
      parent.set(next,here);
      if(next===end){
        const path=[end];let cursor=end;
        while((cursor=parent.get(cursor))!==null)path.unshift(cursor);
        return path;
      }
      queue.push(next);
    }
  }
  return [];
}
const shortId=id=>typeof id==='string'?id.replace(/^place-/,''):'';
let instance=0;
export function renderMap(container,paths=[]){
  if(!container)return;
  const legs=(Array.isArray(paths[0])?paths:[paths]).map(leg=>leg.map(shortId).filter(s=>Object.hasOwn(points,s))).filter(leg=>leg.length);
  const visited=new Set(), activeEdges=new Set();
  for(const leg of legs){
    leg.forEach(k=>visited.add(k));
    for(let i=1;i<leg.length;i++){
      const section=chainBetween(leg[i-1],leg[i]);
      section.forEach(k=>visited.add(k));
      for(let j=1;j<section.length;j++)activeEdges.add([section[j-1],section[j]].sort().join('/'));
    }
  }
  const start=legs[0]?.[0],end=legs.at(-1)?.at(-1);
  const selected=Boolean(start&&end&&start!==end);
  const highlighted=selected?new Set([start,end,...legs.slice(1).map(l=>l[0])]):new Set();
  const fig=document.createElement('figure');fig.className='network-figure';
  const id='map-'+(++instance);
  const svg=svgEl('svg',{viewBox:'0 0 754 450',role:'img','aria-labelledby':id+'-title '+id+'-desc','class':'network-svg'});
  svg.append(svgEl('title',{id:id+'-title'},'Boston rapid transit schematic'),
    svgEl('desc',{id:id+'-desc'},selected?'Selected journey from '+points[start][2]+' to '+points[end][2]+'. Highlighted stations and line segments show the route.':'Red, Orange and Blue lines with their stations and downtown transfers.'));
  const defs=svgEl('defs'), lattice=svgEl('pattern',{id:id+'-grid',width:24,height:24,patternUnits:'userSpaceOnUse'});
  lattice.append(svgEl('path',{d:'M24 0H0V24',fill:'none',stroke:'#3a4b55','stroke-width':.65,opacity:'.55'}));
  const wave=svgEl('pattern',{id:id+'-water',width:12,height:12,patternUnits:'userSpaceOnUse',patternTransform:'rotate(32)'});
  wave.append(svgEl('rect',{width:12,height:12,fill:'#172f3c'}),svgEl('path',{d:'M1 0V12',stroke:'#203e4b','stroke-width':1}));
  defs.append(lattice,wave);svg.append(defs,svgEl('rect',{width:754,height:450,fill:'#18252c'}),svgEl('rect',{width:754,height:450,fill:'url(#'+id+'-grid)'}));
  const water='M-20 169C44 178 109 208 174 202S252 166 294 147S367 112 402 125S446 160 484 145S530 124 547 132L556 145C511 153 496 183 470 178S423 152 399 147S343 158 310 174S221 224 173 222S50 204 -20 190Z M754 135L707 140L685 161L695 182L659 184L645 169L623 178L628 203L600 211L580 194L565 205L568 224L543 236L528 227L516 239L534 257L524 271L493 271L485 285L506 300L528 293L548 309L556 286L580 293L598 318L617 318L617 337L641 352L648 379L684 384L715 370L754 390Z';
  svg.append(svgEl('path',{d:water,fill:'url(#'+id+'-water)',stroke:'#2c4954','stroke-width':1}));
  for(const [x,y,label] of landmarks)svg.append(svgEl('text',{x,y,'class':'map-district','text-anchor':'middle','aria-hidden':'true'},label));
  svg.append(svgEl('text',{x:129,y:215,transform:'rotate(-1 129 215)','text-anchor':'middle','class':'map-water-name','aria-hidden':'true'},'Charles River'));
  // Draw the entire network before the selected itinerary so transfers stay legible.
  const lineLayer=svgEl('g',{'stroke-linecap':'round','stroke-linejoin':'round',fill:'none'});
  for(const edge of edges)lineLayer.append(svgEl('polyline',{points:edge.coords,stroke:colors[edge.line],'stroke-opacity':selected?.37:.9,'stroke-width':4}));
  if(selected)for(const edge of edges){
    if(!activeEdges.has([edge.a,edge.b].sort().join('/')))continue;
    lineLayer.append(svgEl('polyline',{points:edge.coords,stroke:'#0d171b','stroke-width':9}),
      svgEl('polyline',{points:edge.coords,stroke:colors[edge.line],'stroke-width':5.5}));
  }
  svg.append(lineLayer);
  const join=new Set(['dwnxg','state']);
  for(const [k,[x,y]] of Object.entries(points)){
    const compound=highlighted.has(k)||join.has(k),ink=selected&&!visited.has(k)?'#758185':'#f3f2dd';
    if(highlighted.has(k))svg.append(svgEl('circle',{cx:x,cy:y,r:12,fill:'none',stroke:'#daff63','stroke-width':1.5}));
    const c=svgEl('circle',{cx:x,cy:y,r:compound?5.8:2.85,fill:highlighted.has(k)?'#daff63':'#17242b',stroke:compound?ink:colors[stationLine[k]],'stroke-width':compound?2.6:1.8});
    c.append(svgEl('title',{},points[k][2]));svg.append(c);
  }
  const labelsToDraw=new Set([...Object.keys(permanentLabels),...highlighted]);
  for(const k of labelsToDraw){
    const [x,y,label]=points[k],layout=permanentLabels[k]||[x>665?-10:10,y>404?-10:-11,x>665?'end':'start'];
    svg.append(svgEl('text',{x:x+layout[0],y:y+layout[1],'class':'map-stop'+(highlighted.has(k)?' map-active':''),'text-anchor':layout[2],opacity:selected&&!visited.has(k)?.73:1},label));
  }
  const controls=document.createElement('div');controls.className='map-controls';controls.setAttribute('aria-label','Map zoom');
  const button=(symbol,title)=>{
    const b=document.createElement('button');b.type='button';b.textContent=symbol;b.title=title;b.setAttribute('aria-label',title);controls.append(b);return b;
  };
  const zoomOut=button('−','Zoom out'),zoomIn=button('+','Zoom in'),reset=button('⤢','Fit network');
  let zoom=1,cx=377,cy=225;
  const pointers=new Map();
  const bounded=(v,min,max)=>Math.max(min,Math.min(v,max));
  function show(){
    const w=754/zoom,h=450/zoom;
    cx=bounded(cx,w/2,754-w/2);cy=bounded(cy,h/2,450-h/2);
    svg.setAttribute('viewBox',[cx-w/2,cy-h/2,w,h].join(' '));
    svg.classList.toggle('is-zoomed',zoom>1);zoomOut.disabled=reset.disabled=zoom===1;zoomIn.disabled=zoom>=3;
  }
  zoomIn.onclick=()=>{
    if(zoom===1&&selected){const coords=[...visited].map(k=>points[k]);cx=coords.reduce((total,p)=>total+p[0],0)/coords.length;cy=coords.reduce((total,p)=>total+p[1],0)/coords.length}
    zoom=Math.min(3,zoom+.5);show();
  };
  zoomOut.onclick=()=>{zoom=Math.max(1,zoom-.5);show()};
  reset.onclick=()=>{zoom=1;show()};
  svg.tabIndex=0;svg.setAttribute('aria-label','Boston station map. Use the zoom controls and arrow keys to explore.');
  function zoomAt(factor,clientX,clientY){
    const rect=svg.getBoundingClientRect(),screenScale=Math.min(rect.width/754,rect.height/450);
    const next=bounded(zoom*factor,1,3);
    if(screenScale && Number.isFinite(clientX)){
      const change=(1/zoom-1/next)/screenScale;
      cx+=(clientX-rect.left-rect.width/2)*change;cy+=(clientY-rect.top-rect.height/2)*change;
    }
    zoom=next;show();
  }
  svg.addEventListener('wheel',e=>{
    e.preventDefault();zoomAt(Math.exp(-bounded(e.deltaY*(e.deltaMode===1?16:1),-160,160)*.003),e.clientX,e.clientY);
  },{passive:false});
  svg.onkeydown=e=>{
    if(['+','=','-','Home'].includes(e.key)){
      e.preventDefault();if(e.key==='Home')reset.click();else zoomAt(e.key==='-'?.8:1.25);return;
    }
    if(zoom===1||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();const amount=45/zoom;
    if(e.key==='ArrowLeft')cx-=amount;if(e.key==='ArrowRight')cx+=amount;
    if(e.key==='ArrowUp')cy-=amount;if(e.key==='ArrowDown')cy+=amount;show();
  };
  function distance(){const [a,b]=pointers.values();return b?Math.hypot(a.x-b.x,a.y-b.y):0}
  svg.onpointerdown=e=>{
    if(e.button!==0)return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});svg.setPointerCapture(e.pointerId);
  };
  svg.onpointermove=e=>{
    const old=pointers.get(e.pointerId);if(!old)return;
    const before=distance();pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2&&before>1){
      const [a,b]=pointers.values();zoomAt(distance()/before,(a.x+b.x)/2,(a.y+b.y)/2);return;
    }
    if(pointers.size!==1||zoom===1)return;
    const rect=svg.getBoundingClientRect(),scale=Math.min(rect.width/754,rect.height/450)*zoom;if(!scale)return;
    cx-=(e.clientX-old.x)/scale;cy-=(e.clientY-old.y)/scale;show();
  };
  svg.onpointerup=svg.onpointercancel=svg.onlostpointercapture=e=>pointers.delete(e.pointerId);
  show();fig.append(svg,controls);container.replaceChildren(fig);
}
