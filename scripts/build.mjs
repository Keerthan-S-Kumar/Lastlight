import fs from 'node:fs';
import path from 'node:path';
const dir='dist';
fs.mkdirSync(dir,{recursive:true});
for(const root of ['index.html','boston.html','world','ui','planner','transit','model']){
 fs.cpSync(root,path.join(dir,root),{recursive:true,filter:file=>{
  if(fs.statSync(file).isDirectory())return !/(tests?|data|raw|__pycache__)$/.test(file);
  return !/\.test\.mjs$/.test(file)&&/\.(html|css|mjs|js|json|svg|png|txt|webp)$/.test(file);
 }});
}
console.log('Built Lastlight in dist');
