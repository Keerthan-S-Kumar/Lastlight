import {coords} from './world.mjs';
import {loadNetwork,homeCity} from './india.mjs';
import {cityTrips} from './itinerary.mjs';

export function createCityExplorer(onPick){
  const byId=id=>document.getElementById(id);
  let map,marker,layerGroup,place=homeCity,revision=0,selected={...cityTrips.bengaluru.from},stations=new Map();
  const status=byId('city-help'),select=byId('city-station');
  function choose(place){
    selected=place;const displayCoords=coords(place,4);
    byId('city-place').textContent=place.name;byId('city-coordinate').textContent=displayCoords;
    select.value=stations.has(place.id)?place.id:'';status.textContent=select.closest('label').hidden?'Tap any street to move the pin.':'Tap a street or choose a station to move the pin.';
    if(!marker){
      marker=window.L.marker([place.lat,place.lon],{title:'Selected place',alt:'Selected place',interactive:false,
        icon:window.L.divIcon({className:'city-selected-pin',html:'<i></i>',iconSize:[24,24],iconAnchor:[12,23]})}).addTo(map);
    }else marker.setLatLng([place.lat,place.lon]);
  }
  function chooseLocation(latlng){
    choose({name:'Map pin · '+latlng.lat.toFixed(3)+', '+latlng.wrap().lng.toFixed(3),lat:latlng.lat,lon:latlng.wrap().lng});
  }
  async function addStations(){
    const token=++revision;stations.clear();select.options.length=1;select.options[0].text='Choose a station';select.disabled=true;
    select.closest('label').hidden=!place.network;
    if(layerGroup)layerGroup.clearLayers();else layerGroup=window.L.layerGroup().addTo(map);
    if(!place.network){status.textContent='Tap any street to move the pin.';return}
    try{
      const data=await loadNetwork(place.network);if(token!==revision)return;
      const ids=new Set(data.patterns.filter(row=>row[0]!=='Bus').flatMap(row=>row[3].map(stop=>stop[0])));
      const entries=[...ids].map(id=>{const [name,lat,lon]=data.stops[id];return {id,name,lat,lon,countryCode:'IN'}});
      for(const p of entries.sort((a,b)=>a.name.localeCompare(b.name))){
        stations.set(p.id,p);select.add(new Option(p.name,p.id));
        const dot=window.L.circleMarker([p.lat,p.lon],{radius:4.5,color:'#634423',weight:2,fillColor:'#ffdf87',fillOpacity:1,bubblingMouseEvents:false}).addTo(layerGroup);
        const name=document.createElement('span');name.textContent=p.name;dot.bindTooltip(name);dot.on('click',()=>choose(p));
      }
      select.disabled=false;
    }catch{if(token!==revision)return;select.options[0].text='Stations unavailable';select.disabled=true}
  }
  function show(){
    if(!map){
      const L=window.L;
      map=L.map(byId('city-streets'),{minZoom:3,maxZoom:19,
        scrollWheelZoom:true,touchZoom:true,keyboard:true}).setView([selected.lat,selected.lon],13);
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
  return {show,focusCity(next){
    place=next;selected=next;
    if(map){map.setView([next.lat,next.lon],next.code?14:13,{animate:false});choose(next);addStations()}
  }};
}

