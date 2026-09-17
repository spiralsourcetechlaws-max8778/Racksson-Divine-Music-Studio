(function(){
'use strict';
const DB='orriphael-takes',STORE='takes';let dbP=null;
function openDB(){if(dbP)return dbP;dbP=new Promise((res,rej)=>{
const r=indexedDB.open(DB,1);
r.onupgradeneeded=e=>{const db=e.target.result;
if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:'id',autoIncrement:true})};
r.onsuccess=e=>res(e.target.result);r.onerror=()=>rej(r.error)});return dbP}
async function tx(m){const db=await openDB();return db.transaction(STORE,m).objectStore(STORE)}
const TakeStore={
async add(t){const s=await tx('readwrite');return new Promise((res,rej)=>{
const r=s.add(t);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})},
async list(){const s=await tx('readonly');return new Promise((res,rej)=>{
const r=s.getAll();r.onsuccess=()=>res(r.result||[]);r.onerror=()=>rej(r.error)})},
async get(id){const s=await tx('readonly');return new Promise((res,rej)=>{
const r=s.get(id);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})},
async remove(id){const s=await tx('readwrite');return new Promise((res,rej)=>{
const r=s.delete(id);r.onsuccess=()=>res();r.onerror=()=>rej(r.error)})},
async clear(){const s=await tx('readwrite');return new Promise((res,rej)=>{
const r=s.clear();r.onsuccess=()=>res();r.onerror=()=>rej(r.error)})},
_bufCache:new Map(),
async toBuffer(id){if(this._bufCache.has(id))return this._bufCache.get(id);
const t=await this.get(id);if(!t)return null;
const arr=await t.blob.arrayBuffer();
const buf=await window.Orriphael.ctx.decodeAudioData(arr);
this._bufCache.set(id,buf);return buf},
invalidate(id){this._bufCache.delete(id)}};
window.TakeStore=TakeStore;
console.log('[Orriphael] TakeStore ready');
})();
