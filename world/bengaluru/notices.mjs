const notices=new Map();
export function relevantNotices(feed,when,now=Date.now()){
 const asOf=Number(feed?.header?.timestamp)*1000;
 if(!Number.isFinite(asOf)||now-asOf>3600000||asOf-now>300000)return {state:'stale',asOf,items:[]};
 const items=[];
 for(const entity of feed.entity||[]){
  const a=entity.alert;if(!a)continue;
  const periods=a.impactPeriod?.length?a.impactPeriod:a.activePeriod;
  if(periods?.length&&!periods.some(p=>(p.start==null||+p.start*1000<=when)&&(p.end==null||+p.end*1000>=when)))continue;
  const english=field=>field?.translation?.find(t=>t.language==='en')?.text||field?.translation?.[0]?.text;
  const title=english(a.headerText),href=english(a.url);
  if(title)items.push({title,url:typeof href==='string'&&href.startsWith('https://')?href:null});
 }
 return {state:'fresh',asOf,items};
}
export async function metroNotices(when,city='bengaluru'){
 const url='https://metro.reclaim.city/rt/'+encodeURIComponent(city)+'/service_alerts.json';
 let recent=notices.get(city);
 const now=Date.now();if(!recent||now-recent.at>=60000){
  const response=await fetch(url,{signal:AbortSignal.timeout(9000)});if(!response.ok)throw Error('Notice feed unavailable.');
  recent={at:now,data:await response.json()};notices.set(city,recent);
 }
 return relevantNotices(recent.data,when,now);
}
