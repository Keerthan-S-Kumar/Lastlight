import {icon,drawIcons} from './icons.mjs';
import {activeRoadNotices,trafficUrls} from './conditions.mjs';
import {metroNotices} from './bengaluru/notices.mjs';
import {localStamp} from './time.mjs';

const byId=id=>document.getElementById(id);
const textNode=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e};

export function eventCard(event,nearby=false) {
  const el=document.createElement('article');el.className='event-flag';
  const title=textNode('h4',event.title), detail=textNode('p',event.description);
  const dates=textNode('p',event.dates+(nearby?' · Near your journey. Allow for road access.':''));
  const source=textNode('a','Read police advisory');source.href=event.source;source.target='_blank';source.rel='noopener';
  el.append(title,detail,dates,source);return el;
}

export function setupWorkspace(atlas) {
  drawIcons();
  const theme=byId('theme');
  function setTheme(name,save){
    const isLight=name==='light';document.documentElement.dataset.theme=isLight?'light':'dark';
    const title='Switch to '+(isLight?'dark':'light')+' mode';theme.title=title;theme.setAttribute('aria-label',title);
    theme.replaceChildren(icon(isLight?'moon':'sun'));
    document.querySelector('meta[name="theme-color"]').content=isLight?'#f1f3f6':'#10131c';
    if(save)try{localStorage.setItem('lastlight.theme',name)}catch{}
  }
  let initial='dark';try{initial=localStorage.getItem('lastlight.theme')||initial}catch{}
  setTheme(initial,false);theme.onclick=()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark',true);
  let view='journey',zone='Asia/Kolkata',trafficFrame=null,lastTrafficUrl='',noticeJob=0;
  function tick(){
    const tf=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',...(zone==='Asia/Kolkata'?{}:{timeZoneName:'short'})});
    byId('local-clock').textContent=tf.format(Date.now())+(zone==='Asia/Kolkata'?' IST':'');byId('local-clock').title=zone;
  }
  function browseTraffic(on){
    const target=on?atlas.center():null;
    byId('traffic-map').hidden=!on;byId('traffic-footer').hidden=!on;byId('route-stage').hidden=on;byId('route-tools').hidden=on;
    const toggle=byId('map-toggle');toggle.setAttribute('aria-pressed',String(on));toggle.replaceChildren(icon(on?'route':'pulse'),textNode('span',on?'Journey map':'Live traffic'));
    byId('map-eyebrow').textContent=on?'Waze Live Map':'Journey map';
    if(!on){requestAnimationFrame(()=>atlas.invalidate());return}
    const {embed,full}=trafficUrls(target.lat,target.lon,target.zoom);
    for(const id of ['waze-link','waze-full'])byId(id).href=full;
    if(!trafficFrame){
      trafficFrame=document.createElement('iframe');trafficFrame.title='Waze live traffic and incident reports';
      trafficFrame.referrerPolicy='strict-origin-when-cross-origin';byId('traffic-map').append(trafficFrame);
    }
    if(embed!==lastTrafficUrl){trafficFrame.src=embed;lastTrafficUrl=embed}
  }
  async function refresh(){
    const now=Date.now(),current=++noticeJob,out=byId('metro-status'),btn=byId('refresh-notices');
    const events=activeRoadNotices(now);
    atlas.setEvents(events);
    byId('city-events').replaceChildren(...(events.length?events.map(e=>eventCard(e)):[textNode('p','No current curated notice is listed. Check the police channel for newly announced diversions.')]));
    btn.disabled=true;out.replaceChildren(textNode('p','Checking Bengaluru Metro…'));
    try{
      const result=await metroNotices(now);if(current!==noticeJob)return;
      const message=result.state==='stale'?'The last feed update is too old to confirm current conditions.':result.items.length?'Metro-wide notices active now.':'No active Metro notice was returned.';
      out.replaceChildren(textNode('p',message));
      if(Number.isFinite(result.asOf))out.append(textNode('p','Feed time · '+localStamp(result.asOf,'Asia/Kolkata')));
      for(const item of result.items){const a=textNode(item.url?'a':'span',item.title);if(item.url){a.href=item.url;a.target='_blank';a.rel='noopener'}const p=document.createElement('p');p.append(a);out.append(p)}
    }catch{if(current===noticeJob)out.replaceChildren(textNode('p','Live notices are unavailable. Check BMRCL for service changes.'))}
    finally{if(current===noticeJob)btn.disabled=false}
  }
  const panes=[...document.querySelectorAll('.pane')];
  function open(id,focus=true,updateHash=true){
    if(!panes.some(p=>p.id===id))id='journey';
    expandMap(false);
    const enteringTraffic=view!=='traffic'&&id==='traffic';view=id;
    for(const pane of panes)pane.hidden=pane.id!==id;
    for(const b of document.querySelectorAll('[data-view]')){if(b.dataset.view===id)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}
    browseTraffic(id==='traffic');if(enteringTraffic)refresh();
    if(focus){byId(id).focus({preventScroll:true});byId(id).scrollTop=0}
    if(updateHash&&location.hash!=='#'+id)history.replaceState(null,'','#'+id);
  }
  function expandMap(on){
    document.querySelector('.desk').classList.toggle('wide-map',on);
    const btn=byId('expand-map'),label=on?'Restore planner':'Expand map';
    btn.replaceChildren(icon(on?'collapse':'expand'));btn.setAttribute('aria-pressed',String(on));btn.setAttribute('aria-label',label);btn.title=label;
    requestAnimationFrame(()=>atlas.invalidate());
  }
  byId('open-journey-map').onclick=()=>{expandMap(true);byId('expand-map').focus({preventScroll:true})};
  byId('expand-map').onclick=()=>expandMap(byId('expand-map').getAttribute('aria-pressed')!=='true');
  byId('trip-chip').onclick=()=>open('departure');
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&byId('expand-map').getAttribute('aria-pressed')==='true'){expandMap(false);byId('expand-map').focus()}});
  for(const button of document.querySelectorAll('[data-view],[data-go]'))button.onclick=()=>open(button.dataset.view||button.dataset.go);
  byId('map-toggle').onclick=()=>open(view==='traffic'?'journey':'traffic');
  byId('refresh-notices').onclick=refresh;
  byId('network').onclick=e=>{const b=e.currentTarget,on=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',String(on));atlas.toggleNetwork(on)};
  const syncHash=()=>open(location.hash.slice(1),false,false);window.addEventListener('hashchange',syncHash);
  window.setInterval(()=>{if(document.hidden)return;tick();if(view==='traffic')refresh();else atlas.setEvents(activeRoadNotices(Date.now()))},60_000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();if(view==='traffic')refresh()}});
  atlas.setEvents(activeRoadNotices(Date.now()));
  tick();
  return {open,syncHash,setZone(value){zone=value||'Asia/Kolkata';tick()}};
}

