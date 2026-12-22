import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve('dist/client'),port=Number(process.env.PORT||4179);
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript','.txt':'text/plain','.png':'image/png','.webp':'image/webp','.mjs':'text/javascript','.json':'application/json','.svg':'image/svg+xml'};
http.createServer(async(req,res)=>{
 try{
  const route=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/dist\/(?:client\/)?/,'/'),file=path.resolve(root,'.'+(route==='/'?'/index.html':route));
  if(!file.startsWith(root+path.sep)||!types[path.extname(file)]){res.writeHead(404).end();return}
  const body=await fs.readFile(file);res.writeHead(200,{'content-type':types[path.extname(file)],'cache-control':'no-cache'});res.end(body);
 }catch{res.writeHead(404).end('Missing')}
}).listen(port,'127.0.0.1',()=>console.log('http://localhost:'+port));
