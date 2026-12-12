// Known endpoints for optional demonstrations. Providers return the travel times.
const pairs={
 tfl:[['Westminster',51.5011,-.125],['King’s Cross St Pancras',51.5307,-.1238]],
 swiss:[['Zürich HB',47.3782,8.5402],['Bern station',46.949,7.4391]],
 entur:[['Oslo S',59.91097,10.75237],['Oslo Airport',60.1939,11.1004]],
 berlin:[['Alexanderplatz',52.521,13.412],['Berlin Hauptbahnhof',52.525,13.369]]
};
export const demoStops=key=>pairs[key]?.map(([name,lat,lon])=>({name,lat,lon}));
export function cityJumps(targets,activate,clock){
 const host=document.getElementById('city-jumps');
 const ticks=[];
 for(const id of ['1850147','2643743','5128581']){
  const p=targets.find(t=>t.geo===id);
  if(!p)continue;
  const b=document.createElement('button'),time=document.createElement('time');
  b.textContent=p.name.replace('New York City','New York');
  b.onclick=()=>activate(p);b.append(time);host.append(b);
  ticks.push(()=>{time.textContent=clock(p)});
 }
 const refresh=()=>ticks.forEach(fn=>fn());
 refresh();setInterval(()=>{if(!document.hidden)refresh()},15000);
 document.addEventListener('visibilitychange',refresh);
}
