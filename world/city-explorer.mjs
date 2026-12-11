import {loadBengaluru,inBengaluru} from './bengaluru/planner.mjs';
import {cityTrips} from './itinerary.mjs';

export function createCityExplorer(onPick){
  const byId=id=>document.getElementById(id);
  let map,marker,selected={...cityTrips.bengaluru.from},stations=new Map();
  const status=byId('city-help'),select=byId('city-station');
  function choose(place){
    if(!inBengaluru(place)){status.textContent='Choose a point within Bengaluru’s active area.';return}
    selected=place;const coords=place.lat.toFixed(4)+'° N, '+place.lon.toFixed(4)+'° E';
    byId('city-place').textContent=place.name;byId('city-coordinate').textContent=coords;
    select.value=place.id||'';status.textContent='Tap a street or choose a station to move the pin.';
    if(!marker){
      marker=window.L.marker([place.lat,place.lon],{title:'Selected place',alt:'Selected place',interactive:false,
        icon:window.L.divIcon({className:'city-selected-pin',html:'<i></i>',iconSize:[24,24],iconAnchor:[12,23]})}).addTo(map);
    }else marker.setLatLng([place.lat,place.lon]);
  }
  function chooseLocation(latlng){
    choose({name:'Bengaluru map pin',lat:latlng.lat,lon:latlng.lng,countryCode:'IN'});
  }
  async function addStations(){
    try{
      const data=await loadBengaluru();
      const ids=new Set(data.patterns.filter(row=>row[0]==='Metro').flatMap(row=>row[3].map(stop=>stop[0])));
      const entries=[...ids].map(id=>{const [name,lat,lon]=data.stops[id];return {id,name,lat,lon,countryCode:'IN'}});
      for(const p of entries.sort((a,b)=>a.name.localeCompare(b.name))){
        stations.set(p.id,p);select.add(new Option(p.name,p.id));
        const dot=window.L.circleMarker([p.lat,p.lon],{radius:4.5,color:'#51468b',weight:2,fillColor:'#d7c9ff',fillOpacity:1,bubblingMouseEvents:false}).addTo(map);
        const name=document.createElement('span');name.textContent=p.name;dot.bindTooltip(name);dot.on('click',()=>choose(p));
      }
      select.disabled=false;
    }catch{select.options[0].text='Stations unavailable';select.disabled=true}
  }
  function show(){
    if(!map){
      const L=window.L;
      map=L.map(byId('city-streets'),{minZoom:10,maxZoom:19,maxBounds:[[12.70,77.34],[13.29,77.88]],maxBoundsViscosity:.95,
        scrollWheelZoom:true,touchZoom:true,keyboard:true}).setView([12.969,77.594],13);
      const layer=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(map);
      let loaded=false;layer.on('tileload',()=>{loaded=true});
      layer.on('tileerror',()=>{if(!loaded)status.textContent='Street tiles are unavailable. You can still choose a station or map point.'});
      map.on('click',e=>chooseLocation(e.latlng));choose(selected);addStations();
      byId('city-center-select').onclick=()=>chooseLocation(map.getCenter());
      select.onchange=()=>{const station=stations.get(select.value);if(station){choose(station);map.setView([station.lat,station.lon],Math.max(15,map.getZoom()),{animate:false})}};
      byId('city-start').onclick=()=>onPick('from',selected);byId('city-end').onclick=()=>onPick('to',selected);
    }
    requestAnimationFrame(()=>map.invalidateSize({pan:false}));
  }
  return {show};
}

