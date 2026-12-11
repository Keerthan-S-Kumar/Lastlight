import {predictAllowance} from './personal-model.mjs';
export const modes={walk:'Walking',bike:'Cycling',motorcycle:'Motorcycle',drive:'Car',bus:'Bus',metro:'Metro',tram:'Tram',rail:'Rail',ferry:'Ferry',flight:'Flight',transfer:'Check-in / transfer',other:'Other'};
const minute=60000;
export function workBack(legs,deadline,samples,level){
 if(!Number.isFinite(deadline)||!legs.length)throw Error('Choose an arrival deadline and at least one leg.');
 const items=legs.map(({mode,baseMinutes})=>{
  if(!Object.hasOwn(modes,mode)||!Number.isFinite(baseMinutes)||baseMinutes<=0||baseMinutes>4320)throw Error('Each leg needs a duration greater than zero and at most 72 hours.');
  const estimate=mode==='transfer'?{minutes:0,learned:false,count:0,method:'Entered allowance'}:predictAllowance(samples,{mode,baseMinutes,level});
  return {mode,baseMinutes,...estimate};
 });
 let cursor=deadline;
 for(let i=items.length-1;i>=0;i--){
  const item=items[i];item.arrive=cursor;cursor-=Math.ceil(item.baseMinutes+item.minutes)*minute;item.leave=cursor;
 }
 return {items,leave:cursor,arrive:deadline,base:items.reduce((s,l)=>s+l.baseMinutes,0),duration:(deadline-cursor)/minute,margin:items.reduce((s,l)=>s+l.minutes,0)};
}
export const cityTrips={
 bengaluru:{mode:'transit',from:{name:'Mahatma Gandhi Road Metro',lat:12.97553,lon:77.60679},to:{name:'Jayanagar Metro',lat:12.92951,lon:77.58015}},
 airport:{mode:'transit',from:{name:'Majestic Bus Station',lat:12.97751,lon:77.57141},to:{name:'Kempegowda International Airport bus stop',lat:13.19916,lon:77.70774}},
 street:{mode:'walk',from:{name:'Mahatma Gandhi Road Metro',lat:12.97553,lon:77.60679},to:{name:'Cubbon Park Metro',lat:12.98096,lon:77.59757}}
};
