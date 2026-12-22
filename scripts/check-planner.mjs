import {registerHooks} from 'node:module';
import {pathToFileURL} from 'node:url';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd()+'/dist/client/',html=fs.readFileSync(root+'index.html','utf8');
const files=fs.readdirSync(root,{recursive:true}).filter(name=>fs.statSync(root+name).isFile());
for(const file of files){
 if(file.endsWith('.json'))JSON.parse(fs.readFileSync(root+file));
 if(file.endsWith('.html')){
  const content=fs.readFileSync(root+file,'utf8');
  for(const [,uri]of content.matchAll(/(?:src|href)="(\.\.?\/[^"]+)"/g)){
   const path=new URL(uri,pathToFileURL(root+file));assert.ok(fs.existsSync(path),path.href);
  }
 }
}
console.log(files.length,'assets checked');
class E{
 constructor(tag,id='',value=''){Object.assign(this,{tag,id,children:[],value,dataset:{},style:{},text:'',className:'',classList:{toggle(){},add(){},remove(){}},hidden:false})}
 setAttribute(k,v){this[k]=v} removeAttribute(k){delete this[k]}
 append(...n){this.children.push(...n);for(const x of n)x.parent=this}
 add(x){this.append(x)}
 after(x){this.next=x;if(this.parent){x.parent=this.parent;this.parent.children.splice(this.parent.children.indexOf(this)+1,0,x)}}
 replaceChildren(...n){this.text='';this.children=[];this.append(...n)}
 set textContent(s){this.text=s||'';this.children=[]}
 get textContent(){return this.text+this.children.map(v=>v.textContent).join(' ')}
 get firstChild(){return this.children[0]}
 get options(){return this.children}
 get valueAsNumber(){return this.value===''?NaN:Number(this.value)}
 get childElementCount(){return this.children.length}
 all(){return this.children.flatMap(c=>[c,...c.all()])}
 querySelector(sel){return this.all().find(e=>e.tag===sel||sel==='.'+e.className)}
 focus(){} addEventListener(){}
}
const nodes=new Map();
for(const [tag,name,id] of html.matchAll(/<(\w+)[^>]*?\sid="([^"]+)"[^>]*>/g)){
 assert.ok(!nodes.has(id),id);const el=new E(name,id,tag.match(/value="([^"]+)"/)?.[1]??'');
 if(tag.includes(' hidden'))el.hidden=true;
 nodes.set(id,el);
}
const $=id=>{assert.ok(nodes.has(id),id);return nodes.get(id)};
const memory=new Map(),tab=new E('button');
globalThis.document={getElementById:$,createElement:n=>new E(n),querySelectorAll:()=>[],querySelector:s=>tab,addEventListener(){},removeEventListener(){},createTextNode:s=>{const el=new E('text');el.textContent=s;return el}};
globalThis.Option=class extends E{constructor(text,value){super('option','',value);this.textContent=text}};
globalThis.window={addEventListener(){}};
globalThis.localStorage={getItem:key=>memory.get(key),setItem:(k,v)=>memory.set(k,v)};
globalThis.location=new URL('https://example.test/');
globalThis.fetch=async url=>{assert.equal(url.protocol,'file:');return {ok:true,json:async()=>JSON.parse(fs.readFileSync(url))}};
let instant=Date.parse('2026-12-12T10:00:00Z');Date.now=()=>instant;
globalThis.setInterval=()=>1;
registerHooks({load(url,context,next){
 if(url.endsWith('/world/workspace.mjs'))return {format:'module',source:'export const setupWorkspace=()=>({syncHash(){},open(){},setZone(){},setNetwork(){},setTargets(){}}),eventCard=()=>document.createElement("article");',shortCircuit:true};
 if(url.endsWith('/world/map.mjs'))return {format:'module',source:'export const createAtlas=()=>({showPins(){},show(){},setNetwork(){}}),unwrapGeometry=x=>x;',shortCircuit:true};
 return next(url,context);
}});
$('margin').value='extra';$('delay').value='0';$('travel-mode').value='transit';
await import(pathToFileURL(root+'world/app.mjs'));
await new Promise(r=>setImmediate(r));
assert.match($('answer').textContent,/Bengaluru timetable/);
const submit=()=>$('intent').onsubmit({preventDefault(){}});
$('request').value='Mahatma Gandhi Road to Jayanagar by 9 am tomorrow by metro';await submit();
assert.match($('intent-result').textContent,/Several places/);
const sel=$('intent-choices').querySelector('select');
sel.value=sel.children.find(o=>o.textContent.includes('Namma Metro')).value;
await submit();await $('plan').onclick();
assert.match($('answer').textContent,/Bengaluru timetable/);
const button=(id,title)=>$(id).all().find(x=>x.tag==='button'&&x.textContent===title);
button('answer','Start trip').onclick();instant+=31*60000;button('tracker','Arrived').onclick();
assert.match($('tracker').textContent,/Arrival history/);
assert.doesNotMatch(memory.get('lastlight.personal.v2'),/Jayanagar|Mahatma|lat"|lon"/);
$('flight-example').onclick();await $('plan').onclick();
assert.match($('answer').textContent,/Sample departure/);
assert.ok(!button('answer','Start trip'));
$('request').value='JFK to LHR by 3 pm on 2027-11-07 by flight';await submit();
$('takeoff').value='2027-11-07T01:30';$('landing').value='2027-11-07T14:00';await $('plan').onclick();
assert.match($('form-status').textContent,/UTC offset/);
const fold=$('takeoff').next.children[1];fold.value=fold.children[2].value;
await $('plan').onclick();assert.match($('answer').textContent,/JFK to LHR/);
assert.equal($('chip-time').textContent,'23:30');
assert.ok(button('answer','Start trip'));
$('when').value='2027-11-07T14:10';$('when').oninput();await $('plan').onclick();
assert.match($('answer').textContent,/Misses the deadline/);assert.ok(!button('answer','Start trip'));assert.equal($('trip-chip').hidden,true);
console.log('In-memory distribution checks passed for station choices, Bengaluru timetable, trip completion and storage, sample ticket, repeated ticket time and missed deadline.');
$('request').value='BLR to LHR by 5 pm on 2027-02-03 by flight';
await submit();
$('takeoff').value='2027-02-03T06:00';
$('landing').value='2027-02-03T14:20';
$('stop-code').value='DXB';$('stop-land').value='2027-02-03T08:40';$('stop-leave').value='2027-02-03T10:40';
$('stop-min').value=90;await $('plan').onclick();
assert.match($('answer').textContent,/BLR to DXB to LHR/);
assert.match($('answer').textContent,/30 min spare/);
assert.ok(button('answer','BLR – DXB · 3D')&&button('answer','DXB – LHR · 3D'));
$('stop-min').value=135;await $('plan').onclick();
assert.match($('answer').textContent,/Connection short by 15 min/);
assert.equal($('trip-chip').hidden,true);
$('request').value='Mumbai to Pune by 6 pm tomorrow by car';await submit();
$('known-time').value=180;$('known-time').oninput();await $('plan').onclick();
assert.match($('answer').textContent,/your entered travel time/);
assert.equal($('chip-time').textContent,'14:33');
button('answer','Start reminder').onclick();
assert.ok(button('answer','Stop'));
$('traffic-minutes').value=200;$('traffic-apply').onclick();
assert.equal($('chip-time').textContent,'14:10');
assert.equal($('watch-banner').hidden,true);
console.log('Connection, separate 3D legs, short transfer warning, reminder, offline car planner and traffic adjustments passed.');
