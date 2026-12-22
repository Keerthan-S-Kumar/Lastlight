// Produce one double-clickable HTML file. Keep the module graph intact, including
// live ESM bindings. Only requested JSON shards are decompressed at runtime.
import fs from 'node:fs';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
const out=process.argv[2]||'../Lastlight-Releases/Lastlight.html';
const files=fs.readdirSync('dist/client',{recursive:true}).filter(f=>fs.statSync('dist/client/'+f).isFile());
const raw=f=>fs.readFileSync('dist/client/'+f);
const read=f=>raw(f).toString('utf8');
const uri=(file,type)=>'data:'+type+';base64,'+raw(file).toString('base64');
const encode=s=>Buffer.from(s).toString('base64');
const modules={},json={};
for(const name of files){
 if(name.endsWith('.json'))json[name]=gzipSync(raw(name),{level:7}).toString('base64');
 if(!name.endsWith('.mjs'))continue;
 const dir=path.posix.dirname(name);
 let source=read(name).replace(/^(\s*(?:export|import)\s+[^;\n]+?\s+from\s*)['"](\.\.?\/[^'"]+)['"]/gm,
  (_,prefix,p)=>prefix+JSON.stringify('lastlight/'+path.posix.join(dir,p)));
 source=source.replaceAll("new URL('./vendor/earth-atlas.webp',import.meta.url).href",JSON.stringify(uri('world/vendor/earth-atlas.webp','image/webp')))
  .replace(/fetch\(new URL\(([^\n]+?),import.meta.url\)\)/g,(_,p)=>'globalThis.readLastlight('+JSON.stringify(dir+'/')+'+('+p+').slice(2))')
  .replace("fetch('./model/model-card.json')","globalThis.readLastlight('model/model-card.json')")
  .replaceAll("'./boston.html'","globalThis.lastlightBoston")
  .replaceAll("'./world/bengaluru/sources.html'","globalThis.lastlightCredits");
 if(source.includes('import.meta.url'))throw Error('Unpacked path in '+name);
 modules['lastlight/'+name]='data:text/javascript;base64,'+encode(source);
}
function styles(s){
 return s.replace(/<link rel="stylesheet" href="\.\/([^"]+)">/g,(_,file)=>'<style>'+read(file).replace("@import url('./vendor/leaflet.css');",()=>read('world/vendor/leaflet.css'))+'</style>');
}
const boston=styles(read('boston.html')).replace(/href="\.\/(?:#home|#journey)?"/g,'href="#" onclick="history.back();return false"')
 .replace('href="./model/model-card.json" download','href="'+uri('model/model-card.json','application/json')+'" download="model-card.json"')
 .replace('<script type="module" src="./ui/app.mjs"></script>',()=>'<script>globalThis.readLastlight=async()=>new Response(Uint8Array.from(atob("'+raw('model/model-card.json').toString('base64')+'"),c=>c.charCodeAt(0)))</script>'+
 '<script type="importmap">'+JSON.stringify({imports:Object.fromEntries(Object.entries(modules).filter(([name])=>!name.startsWith('lastlight/world/')))})+'</script><script type="module">import "lastlight/ui/app.mjs"</script>');
const credits=read('world/bengaluru/sources.html').replace('<link rel="stylesheet" href="../shell.css">',()=>'<style>'+read('world/shell.css')+'</style>')
 .replace('href="../../#coverage"','href="#" onclick="history.back();return false"')
 .replace('href="./timetable.json" download','href="'+uri('world/bengaluru/timetable.json','application/json')+'" download="timetable.json"');
const setup=`
const packed=${JSON.stringify(json)};
const bytes=s=>Uint8Array.from(atob(s),v=>v.charCodeAt(0));
globalThis.readLastlight=async name=>{
 if(!packed[name])throw Error("Missing packaged resource "+name);
 const stream=new Blob([bytes(packed[name])]).stream().pipeThrough(new DecompressionStream("gzip"));
 return new Response(stream,{headers:{"content-type":"application/json"}});
};
const page=content=>URL.createObjectURL(new Blob([bytes(content)],{type:'text/html;charset=utf-8'}));
globalThis.lastlightBoston=page('${encode(boston)}');
globalThis.lastlightCredits=page('${encode(credits)}');
for(const link of document.querySelectorAll('a[href="./boston.html"]'))link.href=globalThis.lastlightBoston;
for(const link of document.querySelectorAll('a[href="./world/bengaluru/sources.html"]'))link.href=globalThis.lastlightCredits;
document.addEventListener("click",async e=>{
 const a=e.target.closest('a[download]');
 if(!a)return;
 const name=a.getAttribute('href')?.slice(2);
 if(!packed[name])return;
 e.preventDefault();
 const b=document.createElement('a');
 b.href=URL.createObjectURL(await (await readLastlight(name)).blob());b.download=name.split('/').at(-1);
 b.click();setTimeout(()=>URL.revokeObjectURL(b.href),30000);
},true);
`;
const sprite=read('world/mobility.svg').replaceAll('<symbol id="','<symbol id="lastlight-icon-').replace('<svg ','<svg aria-hidden="true" width="0" height="0" style="position:absolute" ');
let html=styles(read('index.html')).replace('./world/mark.svg',uri('world/mark.svg','image/svg+xml'))
 .replaceAll('./world/mark.svg',uri('world/mark.svg','image/svg+xml'))
 .replaceAll('./world/folded-map.svg',uri('world/folded-map.svg','image/svg+xml'))
 .replaceAll('./world/mobility.svg#','#lastlight-icon-').replace('<body>',()=>'<body>'+sprite)
 .replace('<script src="./world/vendor/leaflet.js"></script>',()=>'<script>'+read('world/vendor/leaflet.js').replace(/\/\/# sourceMappingURL=.*/,'')+'</script>')
 .replace('<script type="module" src="./world/app.mjs"></script>',()=>'<script id="local-data">'+setup+'</script><script type="importmap">'+JSON.stringify({imports:Object.fromEntries(Object.entries(modules).filter(([name])=>name.startsWith('lastlight/world/')))})+'</script><script type="module">import "lastlight/world/app.mjs"</script>');
if(!html.includes('id="local-data"')||/<script[^>]* src=|<link rel="stylesheet"/.test(html))throw Error('Incomplete HTML package');
html=html.replace('</body>',()=>files.filter(f=>/LICENSE/i.test(f)).map(f=>'<template>'+read(f).replaceAll('&','&amp;').replaceAll('<','&lt;')+'</template>').join('')+'</body>');
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,html);
console.log('Portable HTML ·',Object.keys(json).length,'datasets ·',Object.keys(modules).length,'modules ·',fs.statSync(out).size,'bytes');
