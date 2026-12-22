import {api,access} from './services.mjs';
import {modes} from './itinerary.mjs';
import {finish} from './records.mjs';
import {norm} from './india.mjs';

const $=id=>document.getElementById(id);
const b64=bytes=>{
 let s='';
 for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(s);
};
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const encode=s=>new TextEncoder().encode(s);
async function keyFor(pass,salt){
 if(typeof pass!=='string'||pass.length<10)throw Error('Use at least 10 characters for the backup passphrase.');
 const key=await crypto.subtle.importKey('raw',encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function encryptBackup(data,pass){
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const key=await keyFor(pass,salt);
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encode(JSON.stringify(data)));
 const ciphertext=b64(new Uint8Array(encrypted));
 if(ciphertext.length>640000)throw Error('Too much data. Exclude saved places or reduce your trip log.');
 return {version:1,salt:b64(salt),iv:b64(iv),ciphertext};
}
export async function decryptBackup(blob,pass){
 if(blob?.version!==1||!blob.ciphertext||blob.ciphertext.length>640000)throw Error('Choose a Lastlight encrypted backup.');
 try{
  const key=await keyFor(pass,bytes(blob.salt));
  const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(blob.iv)},key,bytes(blob.ciphertext));
  return JSON.parse(new TextDecoder().decode(data));
 }catch{throw Error('Check the passphrase and file. No changes were made.')}
}
const zone=z=>{
 if(typeof z!=='string'||z.length>80)throw Error('Invalid time zone.');
 new Intl.DateTimeFormat('en',{timeZone:z});return z;
};
const validTime=n=>Number.isSafeInteger(n)&&n>0&&n<8640000000000000;
const validMode=mode=>typeof mode==='string'&&(Object.hasOwn(modes,mode)||['transit','custom'].includes(mode));
function sample(r){
 if(!validMode(r?.mode)||!validTime(r.at)||r.at>Date.now()+60000||![r.baseMinutes,r.actualMinutes].every(n=>Number.isFinite(n)&&n>0&&n<=4320))throw Error('Invalid timing record.');
 return {mode:r.mode,at:r.at,baseMinutes:r.baseMinutes,actualMinutes:r.actualMinutes};
}
function trip(r){
 const common=sample(r);
 if(![r.leave,r.started,r.deadline].every(validTime)||r.deadline<=r.leave||!(r.plannedMinutes>0&&r.plannedMinutes<=10080)||!Number.isFinite(r.plannedMinutes))throw Error('Invalid trip timing.');
 const value={...common,leave:r.leave,started:r.started,deadline:r.deadline,zone:zone(r.zone),plannedMinutes:r.plannedMinutes,external:r.external===true};
 if(r.fromZone)value.fromZone=zone(r.fromZone);
 if(r.toZone)value.toZone=zone(r.toZone);
 if(validTime(r.predictedAt))value.predictedAt=r.predictedAt;
 if(['typical','extra','careful'].includes(r.level))value.level=r.level;
 if(Number.isInteger(r.delayMinutes)&&r.delayMinutes>=0&&r.delayMinutes<=1440)value.delayMinutes=r.delayMinutes;
 return finish(value,r.at);
}
function pin(p){
 if(typeof p?.name!=='string'||!norm(p.name)||p.name.length>40||!Number.isFinite(p.lat)||Math.abs(p.lat)>90||!Number.isFinite(p.lon)||Math.abs(p.lon)>180)throw Error('Invalid place.');
 return {name:p.name,lat:p.lat,lon:p.lon,...(p.zone?{zone:zone(p.zone)}:{})};
}
export function cleanBackup(data){
 if(![data?.trips,data?.manual,data?.pins].every(rows=>Array.isArray(rows)&&rows.length<=500))throw Error('Invalid or oversized backup.');
 return {trips:data.trips.map(trip),manual:data.manual.map(sample),pins:data.pins.map(pin)};
}
export function mergeRecords(current,incoming,places){
 const local=cleanBackup(current),remote=cleanBackup(incoming);
 const result={};
 for(const group of ['trips','manual','pins']){
  const id=group==='pins'?r=>norm(r.name):group==='trips'?r=>String(r.started):r=>String(r.at);
  const existing=new Set(local[group].map(id));
  const combined=[...local[group]];
  if(group!=='pins'||places)for(const r of remote[group]){
   if(existing.has(id(r)))continue;
   existing.add(id(r));combined.push(r);
  }
  if(combined.length>500)throw Error('This merge exceeds 500 entries. Nothing was overwritten.');
  result[group]=group==='pins'?combined:combined.sort((a,b)=>b.at-a.at);
 }
 return result;
}
export function setupBackups({get,commit}){
 const pass=$('backup-password'),pins=$('backup-places'),status=$('backup-status'),file=$('backup-file');
 if(!globalThis.crypto?.subtle){$('backup-panel').hidden=true;return}
 const run=fn=>async()=>{
  const buttons=['backup-export','backup-import','cloud-save','cloud-restore','cloud-delete'].map($);
  buttons.forEach(b=>b.disabled=true);status.textContent='Working…';
  try{await fn();pass.value=''}catch(error){status.textContent=error.message}
  finally{buttons.forEach(b=>b.disabled=false)}
 };
 const seal=()=>{
  const current=get();
  return encryptBackup(cleanBackup({...current,pins:pins.checked?current.pins:[]}),pass.value);
 };
 async function restore(blob){
  if(!blob)throw Error('No account backup found.');
  const incoming=await decryptBackup(blob,pass.value);
  const local=get(),next=mergeRecords(local,incoming,pins.checked);
  const added=Object.keys(next).map(k=>next[k].length-local[k].length);
  if(!added.some(Boolean)){status.textContent='No new records to import.';return}
  if(!confirm('Add '+added[0]+' trips, '+added[1]+' legs and '+added[2]+' places? Existing entries stay unchanged.')){status.textContent='Import cancelled.';return}
  commit(next);status.textContent='Backup merged on this device.';
 }
 $('backup-export').onclick=run(async()=>{
  const blob=await seal(),a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(blob)],{type:'application/json'}));a.download='Lastlight-private.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  status.textContent='Encrypted copy prepared. Keep your passphrase separately.';
 });
 $('backup-import').onclick=run(async()=>{
  const source=file.files[0];if(!source||source.size>650000)throw Error('Select an encrypted Lastlight backup up to 650 KB.');
  await restore(JSON.parse(await source.text()));
 });
 $('backup-cloud').hidden=!access.vault;
 $('cloud-save').onclick=run(async()=>{
  const blob=await seal(),remote=await api('vault',{action:'read'});
  if(!confirm('Save this encrypted snapshot to your signed-in account? '+(remote.etag?'It will replace the existing account snapshot.':'No account snapshot exists yet.'))){status.textContent='Save cancelled.';return}
  await api('vault',{action:'put',blob,etag:remote.etag});status.textContent='Encrypted account backup saved.';
 });
 $('cloud-restore').onclick=run(async()=>restore((await api('vault',{action:'read'})).blob));
 $('cloud-delete').onclick=run(async()=>{
  if(!confirm('Permanently delete your account backup? Your local log stays on this device.')){status.textContent='Deletion cancelled.';return}
  await api('vault',{action:'delete'});status.textContent='Account backup deleted.';
 });
}
