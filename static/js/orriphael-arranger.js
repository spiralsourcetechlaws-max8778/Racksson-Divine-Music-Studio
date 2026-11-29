(function(){
'use strict';
const A={tracks:[],isPlaying:false,startCtxTime:0,startPosSec:0,
playheadRAF:null,activeSources:[],durationSec:60,onPlayhead:null,
addTrack(name){const id='trk_'+Math.random().toString(36).slice(2,8);
this.tracks.push({id,name:name||`Track ${this.tracks.length+1}`,gain:.9,clips:[]});return id},
removeTrack(id){this.tracks=this.tracks.filter(t=>t.id!==id)},
addClip(tid,c){const t=this.tracks.find(x=>x.id===tid);if(t)t.clips.push(c)},
removeClip(tid,i){const t=this.tracks.find(x=>x.id===tid);if(t)t.clips.splice(i,1)},
computeDuration(){let max=0;
for(const t of this.tracks)for(const c of t.clips){
const e=c.startSec+c.durationSec;if(e>max)max=e}
this.durationSec=Math.max(20,max+2);return this.durationSec},
async play(fromSec=null){if(this.isPlaying)return;await window.OrriphaelEnsureAudio();
const ctx=window.Orriphael.ctx;if(ctx.state==='suspended')await ctx.resume();
const startPos=fromSec!=null?fromSec:this.startPosSec;this.startPosSec=startPos;
this.startCtxTime=ctx.currentTime;this.isPlaying=true;this.activeSources=[];
for(const track of this.tracks){const tg=ctx.createGain();tg.gain.value=track.gain;
tg.connect(window.Orriphael.master);
for(const clip of track.clips){const end=clip.startSec+clip.durationSec;
if(end<=startPos)continue;const buf=await window.TakeStore.toBuffer(clip.takeId);
if(!buf)continue;const src=ctx.createBufferSource();src.buffer=buf;
const g=ctx.createGain();g.gain.value=clip.gain!=null?clip.gain:1;
src.connect(g);g.connect(tg);
const dS=Math.max(0,clip.startSec-startPos);
const off=Math.max(0,startPos-clip.startSec)+(clip.offsetSec||0);
const dur=clip.durationSec-Math.max(0,startPos-clip.startSec);
if(dur>0){src.start(ctx.currentTime+dS,off,dur);this.activeSources.push(src)}}}
this._loop()},
stop(){this.isPlaying=false;this.startPosSec=0;
for(const s of this.activeSources){try{s.stop()}catch(e){}}this.activeSources=[];
if(this.playheadRAF)cancelAnimationFrame(this.playheadRAF);
if(this.onPlayhead)this.onPlayhead(0)},
pause(){if(!this.isPlaying)return;const p=this.getPosition();this.stop();this.startPosSec=p},
getPosition(){if(!this.isPlaying)return this.startPosSec;
return this.startPosSec+(window.Orriphael.ctx.currentTime-this.startCtxTime)},
_loop(){const tick=()=>{if(!this.isPlaying)return;const p=this.getPosition();
if(this.onPlayhead)this.onPlayhead(p);if(p>=this.durationSec){this.stop();return}
this.playheadRAF=requestAnimationFrame(tick)};tick()},
async renderWAV(){const online=window.Orriphael.ctx;
const dur=this.computeDuration();const sr=online.sampleRate;
const off=new OfflineAudioContext(2,Math.ceil(dur*sr),sr);
for(const track of this.tracks){const g=off.createGain();g.gain.value=track.gain;g.connect(off.destination);
for(const clip of track.clips){const buf=await window.TakeStore.toBuffer(clip.takeId);
if(!buf)continue;const src=off.createBufferSource();src.buffer=buf;
const cg=off.createGain();cg.gain.value=clip.gain!=null?clip.gain:1;
src.connect(cg);cg.connect(g);src.start(clip.startSec,clip.offsetSec||0,clip.durationSec)}}
const rendered=await off.startRendering();return bufferToWavBlob(rendered)},
serialize(){return JSON.stringify({version:'1.0',created:Date.now(),
tracks:this.tracks,durationSec:this.durationSec},null,2)},
async loadFromJSON(t){const d=JSON.parse(t);this.tracks=d.tracks||[];this.durationSec=d.durationSec||60}};
function bufferToWavBlob(buffer){const numCh=buffer.numberOfChannels,sr=buffer.sampleRate;
const len=buffer.length*numCh*2;const d=new DataView(new ArrayBuffer(44+len));
const ws=(o,s)=>{for(let i=0;i<s.length;i++)d.setUint8(o+i,s.charCodeAt(i))};
ws(0,'RIFF');d.setUint32(4,36+len,true);ws(8,'WAVE');ws(12,'fmt ');
d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,numCh,true);
d.setUint32(24,sr,true);d.setUint32(28,sr*numCh*2,true);
d.setUint16(32,numCh*2,true);d.setUint16(34,16,true);
ws(36,'data');d.setUint32(40,len,true);
const chans=[];for(let c=0;c<numCh;c++)chans.push(buffer.getChannelData(c));
let off=44;for(let i=0;i<buffer.length;i++)for(let c=0;c<numCh;c++){
const s=Math.max(-1,Math.min(1,chans[c][i]));
d.setInt16(off,s*0x7FFF,true);off+=2}
return new Blob([d.buffer],{type:'audio/wav'})}
window.OrriphaelArranger=A;
console.log('[Orriphael] Arranger ready');
})();
