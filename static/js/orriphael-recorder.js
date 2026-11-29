(function(){
'use strict';
const R={
  mediaRecorder:null,
  chunks:[],
  startedAt:0,
  isRecording:false,
  currentInstrument:'unknown',
  currentBpm:90,
  onLevel:null,
  _raf:null,
  _analyser:null,

  async init(){
    await window.OrriphaelEnsureAudio();
  },

  async start(opts={}){
    if(this.isRecording)return{ok:false,error:'already recording'};
    await this.init();
    const stream=window.Orriphael.getRecordStream();
    if(!stream)return{ok:false,error:'no master stream'};
    this.currentInstrument=opts.instrument||'unknown';
    this.currentBpm=opts.bpm||window.Orriphael.bpm;
    if(opts.countIn&&opts.countIn>0)await this._countIn(opts.countIn);
    this.chunks=[];
    try{this.mediaRecorder=new MediaRecorder(stream)}
    catch(e){return{ok:false,error:e.message}}
    this.mediaRecorder.ondataavailable=e=>{
      if(e.data&&e.data.size)this.chunks.push(e.data);
    };
    this.mediaRecorder.start(100);
    this.startedAt=window.Orriphael.ctx.currentTime;
    this.isRecording=true;
    this._startMeter();
    return{ok:true};
  },

  async stop(opts={}){
    if(!this.isRecording||!this.mediaRecorder)return null;
    const duration=window.Orriphael.ctx.currentTime-this.startedAt;
    const blob=await new Promise(res=>{
      this.mediaRecorder.onstop=()=>res(new Blob(this.chunks,{type:this.mediaRecorder.mimeType||'audio/webm'}));
      this.mediaRecorder.stop();
    });
    this.isRecording=false;
    this._stopMeter();

    const take={
      name:opts.name||`${this.currentInstrument} — ${new Date().toLocaleTimeString()}`,
      instrument:this.currentInstrument,
      duration,
      bpm:this.currentBpm,
      mime:blob.type,
      blob,
      created:Date.now()
    };

    // 1. Save locally to IndexedDB
    const id=await window.TakeStore.add(take);
    take.id=id;

    // 2. Best-effort server upload (non-blocking)
    this._uploadToServer(blob,take).catch(err=>{
      console.warn('[Recorder] Server upload skipped:',err.message);
    });

    return take;
  },

  async _uploadToServer(blob,take){
    const fd=new FormData();
    const safe=take.name.replace(/[^a-z0-9]/gi,'_').slice(0,80);
    fd.append('audio_data',blob,`${safe}.webm`);
    fd.append('title',take.name);
    fd.append('chakra_frequency','');
    const res=await fetch('/api/save-recording',{method:'POST',body:fd});
    if(!res.ok)throw new Error(`HTTP ${res.status}`);
    const data=await res.json();
    console.log('[Recorder] Uploaded to server:',data.filename);
    return data;
  },

  cancel(){
    if(!this.isRecording)return;
    try{this.mediaRecorder.onstop=null;this.mediaRecorder.stop()}catch(e){}
    this.isRecording=false;
    this.chunks=[];
    this._stopMeter();
  },

  async _countIn(beats){
    const ctx=window.Orriphael.ctx;
    const gain=ctx.createGain();
    gain.gain.value=.5;
    gain.connect(ctx.destination);
    const spb=60/this.currentBpm;
    for(let i=0;i<beats;i++){
      const t=ctx.currentTime+i*spb;
      const o=ctx.createOscillator();
      o.frequency.value=i===0?1600:1000;
      const g=ctx.createGain();
      g.gain.setValueAtTime(.4,t);
      g.gain.exponentialRampToValueAtTime(.001,t+.08);
      o.connect(g);g.connect(gain);o.start(t);o.stop(t+.1);
    }
    await new Promise(r=>setTimeout(r,beats*spb*1000+100));
  },

  _startMeter(){
    const ctx=window.Orriphael.ctx;
    this._analyser=ctx.createAnalyser();
    this._analyser.fftSize=512;
    try{
      const src=ctx.createMediaStreamSource(window.Orriphael.getRecordStream());
      src.connect(this._analyser);
    }catch(e){return}
    const buf=new Uint8Array(this._analyser.fftSize);
    const tick=()=>{
      if(!this.isRecording)return;
      this._analyser.getByteTimeDomainData(buf);
      let peak=0;
      for(let i=0;i<buf.length;i++){
        const v=Math.abs(buf[i]-128)/128;
        if(v>peak)peak=v;
      }
      if(this.onLevel)this.onLevel(peak);
      this._raf=requestAnimationFrame(tick);
    };
    tick();
  },

  _stopMeter(){
    if(this._raf)cancelAnimationFrame(this._raf);
    this._raf=null;
    if(this.onLevel)this.onLevel(0);
  }
};
window.OrriphaelRecord=R;
console.log('[Orriphael] Recorder ready (server-upload enabled)');
})();
