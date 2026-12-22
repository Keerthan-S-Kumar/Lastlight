import fs from 'node:fs';
import path from 'node:path';
const dir='dist/client';
const manifest=JSON.parse(fs.readFileSync('.openai/hosting.json','utf8'));
if(manifest.static||manifest.r2!=='BUCKET')throw Error('Missing backup binding in hosted release');
fs.mkdirSync('dist/server',{recursive:true});
fs.mkdirSync('dist/.openai',{recursive:true});
fs.copyFileSync('server/index.mjs','dist/server/index.js');
fs.copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
fs.mkdirSync(dir,{recursive:true});
for(const root of ['index.html','boston.html','world','ui','planner','transit','model']){
 fs.cpSync(root,path.join(dir,root),{recursive:true,filter:file=>{
  if(fs.statSync(file).isDirectory())return !['test','tests','data','raw','__pycache__'].includes(path.basename(file));
  return !/\.test\.mjs$/.test(file)&&/\.(html|css|mjs|js|json|svg|png|txt|webp)$/.test(file);
 }});
}
console.log('Built Lastlight browser assets in dist/client and private API in dist/server');
// Fail the build if a browser module imports a file excluded from the distribution.
for(const name of fs.readdirSync(dir,{recursive:true})){
 if(!name.endsWith('.mjs'))continue;
 const module=path.join(dir,name);
 for(const m of fs.readFileSync(module,'utf8').matchAll(/^import\s+[^;\n]*?['"](\.[^'"]+)['"]/gm)){
  if(!fs.existsSync(path.resolve(path.dirname(module),m[1])))throw new Error('Missing browser import '+m[1]+' in '+name);
 }
}
