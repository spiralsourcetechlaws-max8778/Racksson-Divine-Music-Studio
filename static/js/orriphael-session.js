(function(){
'use strict';
const DB='orriphael-sessions', STORE='sessions';
const S={
  _db:null,
  async openDB(){
    if(this._db)return this._db;
    return new Promise((res,rej)=>{
      const r=indexedDB.open(DB,1);
      r.onupgradeneeded=e=>{
        const db=e.target.result;
        if(!db.objectStoreNames.contains(STORE))
          db.createObjectStore(STORE,{keyPath:'id',autoIncrement:true});
      };
      r.onsuccess=e=>{this._db=e.target.result;res(this._db)};
      r.onerror=rej;
    });
  },
  serialize(){
    if(!window.Orriphael)return null;
    const tracks=[];
    Orriphael.tracks.forEach((t,id)=>{
      tracks.push({id,label:t.label,state:JSON.parse(JSON.stringify(t.state))});
    });
    return {
      version:'1.0',
      created:Date.now(),
      bpm:Orriphael.bpm,
      masterVolume:Orriphael.master.gain.value,
      tracks
    };
  },
  deserialize(d){
    if(!d||!window.Orriphael)return;
    Orriphael.setBpm(d.bpm||90);
    if(typeof d.masterVolume==='number')Orriphael.master.gain.value=d.masterVolume;
    (d.tracks||[]).forEach(t=>{
      let tr=Orriphael.tracks.get(t.id);
      if(!tr)tr=Orriphael.createTrack(t.id,{label:t.label});
      if(tr){
        Orriphael.setVolume(t.id,t.state.volume);
        Orriphael.setPan(t.id,t.state.pan);
        Orriphael.setMute(t.id,t.state.muted);
        ['low','mid','high'].forEach(b=>Orriphael.setEQ(t.id,b,t.state.eq[b]));
        Object.entries(t.state.sends||{}).forEach(([b,v])=>Orriphael.setSend(t.id,b,v));
      }
    });
  },
  async save(name=null){
    const d=this.serialize();
    if(!d)return null;
    d.name=name||('Session '+new Date().toLocaleString());
    const db=await this.openDB();
    const localId=await new Promise((res,rej)=>{
      const r=db.transaction(STORE,'readwrite').objectStore(STORE).add(d);
      r.onsuccess=()=>res(r.result);
      r.onerror=rej;
    });
    // Best-effort server mirror (non-blocking)
    try {
      fetch('/api/sessions',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify(d)
      }).then(r=>{
        if(r.ok)console.log('[Session] Mirrored to server');
      }).catch(()=>{});
    } catch(e){}
    return localId;
  },
  async list(){
    const db=await this.openDB();
    return new Promise((res,rej)=>{
      const r=db.transaction(STORE,'readonly').objectStore(STORE).getAll();
      r.onsuccess=()=>res(r.result);
      r.onerror=rej;
    });
  },
  async load(id){
    const db=await this.openDB();
    return new Promise((res,rej)=>{
      const r=db.transaction(STORE,'readonly').objectStore(STORE).get(id);
      r.onsuccess=()=>{const d=r.result;if(d)this.deserialize(d);res(d)};
      r.onerror=rej;
    });
  },
  async remove(id){
    const db=await this.openDB();
    return new Promise((res,rej)=>{
      const r=db.transaction(STORE,'readwrite').objectStore(STORE).delete(id);
      r.onsuccess=()=>res();
      r.onerror=rej;
    });
  },
  downloadJSON(name=null){
    const d=this.serialize();
    if(!d)return;
    const blob=new Blob([JSON.stringify(d,null,2)],{type:'application/json'});
    const u=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=u;a.download=name||`orriphael_session_${Date.now()}.json`;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(u),1000);
  },
  async uploadJSON(file){
    const text=await file.text();
    this.deserialize(JSON.parse(text));
  }
};
window.OrriphaelSession=S;
console.log('[Orriphael] Session module ready (server-mirrored)');
})();
