import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const html=readFileSync(process.argv[2]||'../Lastlight-Releases/Lastlight.html','utf8');
const ids=[...html.matchAll(/<[^>]+\sid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(ids.length,new Set(ids).size,'Duplicate element IDs in portable HTML');
for(const [,id] of html.matchAll(/<use href="#([^"]+)"/g))assert.ok(ids.includes(id),'Missing symbol '+id);
const extract=(s,match)=>{const start=s.indexOf(match);assert.ok(start>=0);return s.slice(start+match.length,s.indexOf('</script>',start))};
const context=vm.createContext({URL,Blob,Response,atob,DecompressionStream,document:{querySelectorAll:()=>[],addEventListener(){}}});
vm.runInContext(extract(html,'<script id="local-data">'),context);
const names=vm.runInContext('Object.keys(packed)',context);
for(const name of names){
 const response=await context.readLastlight(name);
 assert.equal(await response.text(),readFileSync('dist/client/'+name,'utf8'),name);
}
const boston=await (await fetch(context.lastlightBoston)).text();
const sources=await (await fetch(context.lastlightCredits)).text();
assert.ok(sources.includes('data:application/json;base64,'));
for(const [page,entry] of [[html,'world/app.mjs'],[boston,'ui/app.mjs']]){
 const imports=JSON.parse(extract(page,'<script type="importmap">')).imports;
 const modules=new Map();
 for(const [id,value] of Object.entries(imports)){
  const code=Buffer.from(value.split(',')[1],'base64').toString();
  modules.set(id,new vm.SourceTextModule(code,{identifier:id,context}));
 }
 const load=id=>{assert.ok(modules.has(id),id);return modules.get(id)};
 await load('lastlight/'+entry).link(load);
 if(entry.startsWith('world')){
  for(const name of ['world','india','request'])await load('lastlight/world/'+name+'.mjs').evaluate();
  const lib=name=>load('lastlight/world/'+name+'.mjs').namespace;
  await Promise.all([lib('india').initIndia(),lib('world').initWorld()]);
  assert.equal(lib('world').airports().length,4133);
  assert.equal((await lib('request').requestOptions('Húsavík, Iceland to Reykjavík by 9 am tomorrow')).from[0].geo,'2629833');
 }
}
console.log('Both portable module graphs linked. All '+names.length+' gzipped JSON files matched across builds. Lazy search passed.');
