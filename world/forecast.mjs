import {shortTime,placeZone} from './time.mjs';
export function forecastHour(hours,ms){
 const index=hours.time.indexOf(Math.round(ms/3600000)*3600);
 if(index<0)return null;
 const temp=hours.temperature_2m[index],rain=hours.precipitation_probability[index],wind=hours.wind_speed_10m[index];
 if(![temp,rain,wind].every(Number.isFinite))return null;
 return Math.round(temp)+'°C · '+rain+'% precipitation · '+Math.round(wind)+' km/h wind';
}
export function offerWeather(container,from,to,leave,deadline){
 const item=document.createElement('details'),title=document.createElement('summary'),desc=document.createElement('p'),action=document.createElement('button'),out=document.createElement('div'),credit=document.createElement('a');
 if(leave<Date.now()-3600000||deadline>Date.now()+6*86400000)return;
 title.textContent='Trip weather';desc.textContent='Check the nearest forecast hours. Open-Meteo receives both points rounded to 0.01°. Timing stays unchanged.';
 action.textContent='Check forecast';action.className='quiet';
 credit.textContent='Weather data by Open-Meteo';credit.href='https://open-meteo.com/';credit.target='_blank';credit.rel='noopener';credit.className='source-credit';
 out.setAttribute('role','status');item.className='info-card';item.append(title,desc,action,out,credit);container.append(item);
 action.onclick=async()=>{
  action.disabled=true;out.textContent='Getting hourly forecasts…';
  const query=new URLSearchParams({latitude:[from,to].map(p=>p.lat.toFixed(2)).join(','),longitude:[from,to].map(p=>p.lon.toFixed(2)).join(','),hourly:'temperature_2m,precipitation_probability,wind_speed_10m',timeformat:'unixtime',forecast_days:'7'});
  try{
   const res=await fetch('https://api.open-meteo.com/v1/forecast?'+query,{signal:AbortSignal.timeout(9000)});
   if(!res.ok)throw Error();
   const data=await res.json();
   const rows=[leave,deadline].map((time,i)=>{
    const p=document.createElement('p'),stamp=shortTime(Math.round(time/3600000)*3600000,placeZone(i?to:from));
    p.textContent=(i?'Destination':'Start')+' · '+stamp+' local · '+(forecastHour(data[i].hourly,time)||'Forecast unavailable');return p;
   });out.replaceChildren(...rows);action.hidden=true;
  }catch{out.textContent='Forecast unavailable. Please try again later.';action.disabled=false}
 };
}
