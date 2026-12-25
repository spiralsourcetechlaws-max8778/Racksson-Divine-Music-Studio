(function(){
'use strict';
const E={version:'4.2.0',ctx:null,master:null,limiter:null,analyser:null,
recorderDest:null,metronomeGain:null,tracks:new Map(),buses:{},
busNames:['A','B','C','D'],isPlaying:false,bpm:90,position:0,startTime:0,
loop:{enabled:false,start:0,end:16},metronome:false,listeners:{},
schedulerId:null,nextNoteTime:0,current16th:0};

E.on=function(e,fn){(this.listeners[e]=this.listeners[e]||[]).push(fn)};
E.emit=function(e,d){(this.listeners[e]||[]).forEach(fn=>{try{fn(d)}catch(err){console.warn(err)}})};

E.init=async function(){
  if(this.ctx)return this;
  const AC=window.AudioContext||window.webkitAudioContext;
  this.ctx=new AC({latencyHint:'interactive'});
  this.master=this.ctx.createGain();this.master.gain.value=.85;
  const eqL=this.ctx.createBiquadFilter();eqL.type='lowshelf';eqL.frequency.value=200;
  const eqM=this.ctx.createBiquadFilter();eqM.type='peaking';eqM.frequency.value=1000;eqM.Q.value=1;
  const eqH=this.ctx.createBiquadFilter();eqH.type='highshelf';eqH.frequency.value=4000;
  const comp=this.ctx.createDynamicsCompressor();
  comp.threshold.value=-12;comp.knee.value=6;comp.ratio.value=3;
  comp.attack.value=.01;comp.release.value=.25;
  this.limiter=this.ctx.createDynamicsCompressor();
  this.limiter.threshold.value=-1.5;this.limiter.knee.value=0;
  this.limiter.ratio.value=20;this.limiter.attack.value=.001;this.limiter.release.value=.08;
  this.analyser=this.ctx.createAnalyser();this.analyser.fftSize=2048;
  this.master.connect(eqL);eqL.connect(eqM);eqM.connect(eqH);
  eqH.connect(comp);comp.connect(this.limiter);
  this.limiter.connect(this.analyser);this.analyser.connect(this.ctx.destination);
  this.recorderDest=this.ctx.createMediaStreamDestination();
  this.limiter.connect(this.recorderDest);
  this.metronomeGain=this.ctx.createGain();this.metronomeGain.gain.value=.6;
  this.metronomeGain.connect(this.master);
  this.busNames.forEach(n=>{
    const i=this.ctx.createGain(),o=this.ctx.createGain();
    i.connect(o);o.connect(this.master);this.buses[n]={input:i,output:o}
  });
  this._busReverb(this.buses.A);this._busDelay(this.buses.B);

  // ==================================================
  // CRITICAL FIX: no more await ctx.resume() hang
  // ==================================================
  const unlockAudio = () => {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(()=>{});
    }
    if (window.SoundFeedback && window.SoundFeedback.ctx &&
        window.SoundFeedback.ctx.state === 'suspended') {
      window.SoundFeedback.ctx.resume().catch(()=>{});
    }
  };
  ['click','touchstart','keydown','pointerdown'].forEach(evt =>
    document.addEventListener(evt, unlockAudio, { passive: true })
  );

  window.Master = () => this.master;

  // Async init that NEVER hangs — returns immediately even if ctx is suspended
  window.OrriphaelEnsureAudio = async () => {
    try {
      await this.init();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(()=>{});
    } catch(e) { console.warn('[Orriphael] ensureAudio:', e); }
    return this;
  };

  window.Orriphael = this;
  console.log('[Orriphael] Engine ready ·', this.version);
  this.emit('ready');
  return this;
};

E._busReverb=function(bus){
  const c=this.ctx;const pre=c.createDelay(.2);pre.delayTime.value=.03;
  [0.0297,0.0371,0.0411,0.0437].forEach(t=>{
    const d=c.createDelay(1);d.delayTime.value=t;
    const fb=c.createGain();fb.gain.value=.72;
    d.connect(fb);fb.connect(d);pre.connect(d);
    const damp=c.createBiquadFilter();damp.type='lowpass';damp.frequency.value=4500;
    d.connect(damp);
    const wet=c.createGain();wet.gain.value=.9;
    damp.connect(wet);wet.connect(bus.output)
  })
};

E._busDelay=function(bus){
  const c=this.ctx;const dL=c.createDelay(2);dL.delayTime.value=.333;
  const dR=c.createDelay(2);dR.delayTime.value=.333;
  const fb=c.createGain();fb.gain.value=.45;
  const damp=c.createBiquadFilter();damp.type='lowpass';damp.frequency.value=3500;
  const mg=c.createChannelMerger(2);const wet=c.createGain();wet.gain.value=.9;
  bus.input.connect(dL);bus.input.connect(dR);
  dL.connect(damp);dR.connect(damp);
  damp.connect(fb);fb.connect(dL);fb.connect(dR);
  dL.connect(mg,0,0);dR.connect(mg,0,1);
  mg.connect(wet);wet.connect(bus.output)
};

E.createTrack=function(id,opts={}){
  if(this.tracks.has(id))return this.tracks.get(id);
  const c=this.ctx;
  const input=c.createGain(),fader=c.createGain(),pan=c.createStereoPanner();
  const an=c.createAnalyser();an.fftSize=512;
  const eqL=c.createBiquadFilter();eqL.type='lowshelf';eqL.frequency.value=200;
  const eqM=c.createBiquadFilter();eqM.type='peaking';eqM.frequency.value=1000;eqM.Q.value=1;
  const eqH=c.createBiquadFilter();eqH.type='highshelf';eqH.frequency.value=4000;
  const comp=c.createDynamicsCompressor();
  const sends={};
  this.busNames.forEach(n=>{sends[n]=c.createGain();sends[n].gain.value=0});
  input.connect(eqL);eqL.connect(eqM);eqM.connect(eqH);eqH.connect(comp);
  comp.connect(fader);fader.connect(pan);pan.connect(an);an.connect(this.master);
  this.busNames.forEach(n=>{fader.connect(sends[n]);sends[n].connect(this.buses[n].input)});
  const t={id,label:opts.label||id,
    nodes:{input,fader,pan,analyser:an,eqL,eqM,eqH,eqLow:eqL,comp,sends},
    state:{volume:.8,pan:0,muted:false,soloed:false,
           eq:{low:0,mid:0,high:0},sends:{A:0,B:0,C:0,D:0}}};
  this.tracks.set(id,t);return t;
};

E.setVolume=function(id,v){
  const t=this.tracks.get(id);if(!t)return;
  t.state.volume=v;
  t.nodes.fader.gain.setTargetAtTime(t.state.muted?0:v,this.ctx.currentTime,.01)
};
E.setPan=function(id,v){
  const t=this.tracks.get(id);if(!t)return;
  t.state.pan=v;t.nodes.pan.pan.setTargetAtTime(v,this.ctx.currentTime,.01)
};
E.setMute=function(id,m){
  const t=this.tracks.get(id);if(!t)return;
  t.state.muted=m;
  t.nodes.fader.gain.setTargetAtTime(m?0:t.state.volume,this.ctx.currentTime,.01)
};
E.setSolo=function(id,s){
  this.tracks.forEach(t=>{
    t.state.soloed=false;
    t.nodes.fader.gain.setTargetAtTime(t.state.muted?0:t.state.volume,this.ctx.currentTime,.01)
  });
  if(s)this.tracks.forEach(t=>{
    t.state.soloed=(t.id===id);
    t.nodes.fader.gain.setTargetAtTime(t.id===id?t.state.volume:0,this.ctx.currentTime,.01)
  })
};
E.setSend=function(id,bus,v){
  const t=this.tracks.get(id);if(!t||!t.nodes.sends[bus])return;
  t.state.sends[bus]=v;
  t.nodes.sends[bus].gain.setTargetAtTime(v,this.ctx.currentTime,.01)
};
E.setEQ=function(id,band,g){
  const t=this.tracks.get(id);if(!t)return;
  const n=band==='low'?t.nodes.eqL:band==='mid'?t.nodes.eqM:t.nodes.eqH;
  n.gain.setTargetAtTime(g,this.ctx.currentTime,.01);t.state.eq[band]=g
};
E.trackLevel=function(id){
  const t=this.tracks.get(id);if(!t)return 0;
  const b=new Uint8Array(t.nodes.analyser.fftSize);
  t.nodes.analyser.getByteTimeDomainData(b);
  let p=0;for(let i=0;i<b.length;i++){const v=Math.abs(b[i]-128)/128;if(v>p)p=v}
  return p
};
E.masterLevel=function(){
  const b=new Uint8Array(this.analyser.fftSize);
  this.analyser.getByteTimeDomainData(b);
  let p=0;for(let i=0;i<b.length;i++){const v=Math.abs(b[i]-128)/128;if(v>p)p=v}
  return p
};
E.setBpm=function(b){
  this.bpm=Math.max(40,Math.min(240,b));
  this.emit('bpm',this.bpm)
};
E.play=function(){
  if(this.isPlaying)return;
  if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{});
  this.isPlaying=true;
  this.startTime=this.ctx.currentTime-(this.position*(60/this.bpm));
  this.nextNoteTime=this.ctx.currentTime;
  this._tick();
  this.schedulerId=setInterval(()=>this._tick(),25);
  this.emit('play')
};
E.stop=function(){
  this.isPlaying=false;
  if(this.schedulerId){clearInterval(this.schedulerId);this.schedulerId=null}
  this.position=0;this.current16th=0;this.emit('stop')
};
E.pause=function(){
  if(!this.isPlaying)return;
  this.position=this.getPosition();this.isPlaying=false;
  if(this.schedulerId){clearInterval(this.schedulerId);this.schedulerId=null}
  this.emit('pause')
};
E.getPosition=function(){
  if(!this.isPlaying)return this.position;
  return(this.ctx.currentTime-this.startTime)*(this.bpm/60)
};
E._tick=function(){
  while(this.nextNoteTime<this.ctx.currentTime+.1){
    this.emit('clock:16th',{step:this.current16th,time:this.nextNoteTime});
    if(this.metronome)this._click(this.current16th,this.nextNoteTime);
    this.nextNoteTime+=(60/this.bpm)/4;
    this.current16th=(this.current16th+1)%16
  }
};
E._click=function(step,time){
  const o=this.ctx.createOscillator();
  o.frequency.value=step===0?1600:1000;
  const g=this.ctx.createGain();
  g.gain.setValueAtTime(.4,time);
  g.gain.exponentialRampToValueAtTime(.001,time+.05);
  o.connect(g);g.connect(this.metronomeGain);
  o.start(time);o.stop(time+.06)
};
E.getRecordStream=function(){
  return this.recorderDest?this.recorderDest.stream:null
};
E.recordToBlob=function(seconds){
  return new Promise((res,rej)=>{
    const stream=this.getRecordStream();if(!stream)return rej('no stream');
    const chunks=[];const mr=new MediaRecorder(stream);
    mr.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    mr.onstop=()=>res(new Blob(chunks,{type:'audio/webm'}));
    mr.onerror=rej;mr.start();
    setTimeout(()=>mr.stop(),seconds*1000)
  })
};
E.exportBufferToWav=function(buffer){
  const numCh=buffer.numberOfChannels,sr=buffer.sampleRate;
  const len=buffer.length*numCh*2;
  const d=new DataView(new ArrayBuffer(44+len));
  const ws=(o,s)=>{for(let i=0;i<s.length;i++)d.setUint8(o+i,s.charCodeAt(i))};
  ws(0,'RIFF');d.setUint32(4,36+len,true);ws(8,'WAVE');ws(12,'fmt ');
  d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,numCh,true);
  d.setUint32(24,sr,true);d.setUint32(28,sr*numCh*2,true);
  d.setUint16(32,numCh*2,true);d.setUint16(34,16,true);
  ws(36,'data');d.setUint32(40,len,true);
  const chans=[];for(let c=0;c<numCh;c++)chans.push(buffer.getChannelData(c));
  let off=44;
  for(let i=0;i<buffer.length;i++)for(let c=0;c<numCh;c++){
    const s=Math.max(-1,Math.min(1,chans[c][i]));
    d.setInt16(off,s*0x7FFF,true);off+=2
  }
  return new Blob([d.buffer],{type:'audio/wav'})
};
E.downloadBlob=function(blob,name){
  const u=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=u;a.download=name||`orriphael_${Date.now()}.wav`;
  a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)
};

// Legacy bridge
if(!window.rackEngine){
  window.rackEngine={
    get ctx(){return E.ctx},get master(){return E.master},
    get isInitialized(){return!!E.ctx},
    init(){return E.init()},
    setMasterVolume(v){if(E.master)E.master.gain.value=v},
    getMediaStream(){return E.getRecordStream()},
    _bufs:{},
    async loadSample(k,u){
      try{const r=await fetch(u);const a=await r.arrayBuffer();
      this._bufs[k]=await E.ctx.decodeAudioData(a);return this._bufs[k]}
      catch(e){return null}
    },
    playSample(k,w=0,g=1){
      const b=this._bufs[k];if(!b)return;
      const s=E.ctx.createBufferSource();s.buffer=b;
      const gn=E.ctx.createGain();gn.gain.value=g;
      s.connect(gn);gn.connect(E.master);s.start(E.ctx.currentTime+w)
    },
    _ch:{},
    startChakra(id,f){
      if(this._ch[id])return;
      const o=E.ctx.createOscillator();o.type='sine';o.frequency.value=f;
      const g=E.ctx.createGain();g.gain.value=.0001;
      o.connect(g);g.connect(E.master);o.start();
      g.gain.linearRampToValueAtTime(.18,E.ctx.currentTime+.25);
      this._ch[id]={o,g}
    },
    stopChakra(id){
      const n=this._ch[id];if(!n)return;
      n.g.gain.linearRampToValueAtTime(.0001,E.ctx.currentTime+.35);
      setTimeout(()=>{try{n.o.stop()}catch(e){};delete this._ch[id]},450)
    }
  }
}
// ============================================================
// Instrument → Mixer routing (v5.2)
// ============================================================
E._instrumentRoutes = new WeakMap();

E.routeInstrument = function(instrument, targetId){
  if (!instrument || !instrument.output) return false;
  targetId = targetId || 'master';
  let target = null;
  if (targetId === 'master'){
    target = this.master;
  } else {
    const track = this.tracks.get(targetId);
    if (track && track.nodes && track.nodes.input){
      target = track.nodes.input;
    }
  }
  if (!target) return false;
  try { instrument.output.disconnect(); } catch(e){}
  try { instrument.output.connect(target); } catch(e){ return false; }
  this._instrumentRoutes.set(instrument, targetId);
  return true;
};

E.getInstrumentRoute = function(instrument){
  return this._instrumentRoutes.get(instrument) || 'master';
};

window.Orriphael=E;
console.log('[Orriphael] Engine module loaded · no-hang variant · routing API');
})();
