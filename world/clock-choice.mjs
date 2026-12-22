import {wallInstants,utcOffset} from './time.mjs';

// The same local minute can occur twice. A selection belongs only to that
// particular zone and input, even when another zone has the same UTC offset.
export function clockChoice(input,name,onChange){
 const panel=document.createElement('div'),message=document.createElement('span');
 const select=document.createElement('select');
 panel.className='clock-choice';panel.hidden=true;
 message.id=input.id+'-notice';message.setAttribute('role','status');
 select.setAttribute('aria-label',name+' UTC offset');
 select.setAttribute('aria-describedby',message.id);
 select.onchange=onChange;
 panel.append(message,select);input.after(panel);
 let previous,instants=[];
 function read(zone){
  const value=input.value,key=JSON.stringify([zone,value]);
  if(key!==previous){
   previous=key;
   instants=value&&zone?wallInstants(value,zone):[];
   panel.hidden=!value||!zone||instants.length===1;
   select.hidden=instants.length<2;
   select.replaceChildren();
   message.textContent='';
   if(!panel.hidden){
    if(!instants.length)message.textContent='This minute is skipped by a clock change. Choose another time.';
    else{
     message.textContent='The clock shows this time twice. Choose which one you mean.';
     select.add(new Option('Choose an offset',''));
     instants.forEach((ms,i)=>select.add(new Option((i?'Second':'First')+' · '+utcOffset(ms,zone),String(ms))));
    }
   }
  }
  const ms=instants.length===1?instants[0]:instants.find(t=>String(t)===select.value);
  return {ms,ambiguous:instants.length>1};
 }
 function requireTime(zone){
  const result=read(zone);
  if(!Number.isFinite(result.ms)){
   (result.ambiguous?select:input).focus();
   throw Error(result.ambiguous?'Choose the UTC offset for '+name.toLowerCase()+'.':'Enter a valid local time for '+name.toLowerCase()+'.');
  }
  return result;
 }
 return {read,requireTime};
}
