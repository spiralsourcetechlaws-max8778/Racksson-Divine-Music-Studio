(function(){
'use strict';
const Ctx=()=>window.Orriphael.ctx;
const Out=()=>window.Orriphael.master;
function env(amp,vel,a,d,s,r){const c=Ctx(),t=c.currentTime;
amp.gain.cancelScheduledValues(t);amp.gain.setValueAtTime(.0001,t);
amp.gain.linearRampToValueAtTime(vel,t+a);amp.gain.linearRampToValueAtTime(vel*s,t+a+d)}
function release(amp,r=.3){const c=Ctx(),t=c.currentTime;
amp.gain.cancelScheduledValues(t);amp.gain.setValueAtTime(amp.gain.value,t);
amp.gain.exponentialRampToValueAtTime(.0001,t+r)}

class LeadBase{constructor(name,spec){const c=Ctx();this.name=name;this.spec=spec;
this.output=c.createGain();this.output.gain.value=.5;this.output.connect(Out());this.voices=new Set()}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
dispose(){this.voices.forEach(v=>this.noteOff(v))}}

class SupersawLead extends LeadBase{constructor(){super('Supersaw Lead',{voices:7,detune:22})}
noteOn(freq,vel=.85){const c=Ctx();const amp=c.createGain();amp.gain.value=.0001;
const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=5000;f.Q.value=1.2;const oscs=[];
for(let i=0;i<this.spec.voices;i++){const o=c.createOscillator();o.type='sawtooth';o.frequency.value=freq;
o.detune.value=((i-(this.spec.voices-1)/2)/Math.max(1,(this.spec.voices-1)/2))*this.spec.detune;
const g=c.createGain();g.gain.value=1/this.spec.voices;o.connect(g);g.connect(f);o.start();oscs.push(o)}
const lfo=c.createOscillator();lfo.frequency.value=5.5;
const lg=c.createGain();lg.gain.value=freq*.004;lfo.connect(lg);
oscs.forEach(o=>lg.connect(o.detune));lfo.start();oscs.push(lfo);
f.connect(amp);amp.connect(this.output);env(amp,vel,.01,.1,.85,.3);
const v={amp,oscs,freq,release:()=>{release(amp,.3);setTimeout(()=>oscs.forEach(o=>{try{o.stop()}catch(e){}}),400)}};
this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}}

class SquareLead extends LeadBase{constructor(){super('Square Lead',{})}
noteOn(freq,vel=.85){const c=Ctx();
const o1=c.createOscillator();o1.type='square';o1.frequency.value=freq;
const o2=c.createOscillator();o2.type='square';o2.frequency.value=freq;o2.detune.value=-8;
const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=3500;f.Q.value=2;
const amp=c.createGain();amp.gain.value=.0001;
const g1=c.createGain();g1.gain.value=.5;const g2=c.createGain();g2.gain.value=.4;
o1.connect(g1);o2.connect(g2);g1.connect(f);g2.connect(f);f.connect(amp);amp.connect(this.output);
o1.start();o2.start();env(amp,vel,.005,.15,.8,.2);
const v={amp,oscs:[o1,o2],freq,release:()=>{release(amp,.2);setTimeout(()=>{try{o1.stop();o2.stop()}catch(e){}},300)}};
this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}}

class SineLead extends LeadBase{constructor(){super('Sine Lead',{})}
noteOn(freq,vel=.9){const c=Ctx();
const o=c.createOscillator();o.type='sine';o.frequency.value=freq;
const o2=c.createOscillator();o2.type='sine';o2.frequency.value=freq*2;
const g2=c.createGain();g2.gain.value=.25;
const amp=c.createGain();amp.gain.value=.0001;
o.connect(amp);o2.connect(g2);g2.connect(amp);amp.connect(this.output);
o.start();o2.start();env(amp,vel,.02,.15,.85,.4);
const v={amp,oscs:[o,o2],freq,release:()=>{release(amp,.4);setTimeout(()=>{try{o.stop();o2.stop()}catch(e){}},500)}};
this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}}

class PortamentoLead extends LeadBase{constructor(){super('Portamento Lead',{});this.glide=.08;this.lastFreq=261.63}
noteOn(freq,vel=.85){const c=Ctx(),t=c.currentTime;
const o=c.createOscillator();o.type='sawtooth';
o.frequency.setValueAtTime(this.lastFreq,t);
o.frequency.exponentialRampToValueAtTime(freq,t+this.glide);this.lastFreq=freq;
const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=4000;f.Q.value=3;
const amp=c.createGain();amp.gain.value=.0001;
o.connect(f);f.connect(amp);amp.connect(this.output);o.start();
env(amp,vel,.01,.1,.85,.3);
const v={amp,oscs:[o],freq,release:()=>{release(amp,.3);setTimeout(()=>{try{o.stop()}catch(e){}},400)}};
this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}}

const LEADS=['Supersaw Lead','Square Lead','Sine Lead','Portamento Lead'];
class LeadInstrument{constructor(name){this._make(name);this.name=name}
_make(n){if(n==='Supersaw Lead')this._i=new SupersawLead();
else if(n==='Square Lead')this._i=new SquareLead();
else if(n==='Sine Lead')this._i=new SineLead();
else if(n==='Portamento Lead')this._i=new PortamentoLead();
else this._i=new SupersawLead()}
setPreset(n){if(LEADS.includes(n)){if(this._i.dispose)this._i.dispose();this._make(n);this.name=n}}
setVolume(v){this._i.setVolume(v)}
noteOn(f,v){return this._i.noteOn(f,v)}noteOff(v){return this._i.noteOff(v)}
dispose(){if(this._i&&this._i.dispose)this._i.dispose()}
get presetNames(){return LEADS}}

function tunedVoice(out,freq,vel,spec){const c=Ctx();
const amp=c.createGain();amp.gain.value=.0001;
const P=spec.partials||[1],G=spec.gains||[1];
P.forEach((p,i)=>{const o=c.createOscillator();o.type=spec.wave||'sine';
o.frequency.value=freq*p;const g=c.createGain();const dec=(spec.decay||1.5)/(i+1);
g.gain.setValueAtTime(vel*G[i],c.currentTime);
g.gain.exponentialRampToValueAtTime(.0001,c.currentTime+dec);
o.connect(g);g.connect(amp);o.start();o.stop(c.currentTime+dec+.05)});
if(spec.mallet){const nb=c.createBufferSource();
const b=c.createBuffer(1,c.sampleRate*.02,c.sampleRate);const d=b.getChannelData(0);
for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.exp(-i/(d.length*.1));
nb.buffer=b;const hp=c.createBiquadFilter();hp.type='highpass';hp.frequency.value=spec.malletHP||4000;
const ng=c.createGain();ng.gain.value=vel*spec.mallet;
nb.connect(hp);hp.connect(ng);ng.connect(amp);nb.start()}
amp.connect(out);env(amp,vel,spec.a||.001,spec.d||.1,spec.s||.4,spec.r||.8);
return{amp,freq,release:()=>release(amp,spec.r||.8)}}

const TUNED={
'Timpani':{partials:[1,1.5,2.05,2.9],gains:[1,.5,.3,.15],decay:2.5,wave:'sine',mallet:.4,malletHP:800,a:.005,d:.5,s:.6,r:1.2},
'Xylophone':{partials:[1,3.9,9.2],gains:[1,.4,.15],decay:.6,wave:'sine',mallet:.5,malletHP:6000,a:.001,d:.4,s:0,r:.3},
'Marimba':{partials:[1,4,10],gains:[1,.35,.12],decay:1.2,wave:'sine',mallet:.3,malletHP:3000,a:.002,d:.6,s:.1,r:.6},
'Vibraphone':{partials:[1,4,8],gains:[1,.3,.1],decay:3.5,wave:'sine',a:.005,d:1,s:.5,r:1.5},
'Glockenspiel':{partials:[1,2.76,5.4,8.93],gains:[1,.5,.3,.15],decay:2,wave:'sine',mallet:.4,malletHP:8000,a:.001,d:.5,s:.1,r:.8},
'Celesta':{partials:[1,4,10,20],gains:[1,.25,.1,.05],decay:2,wave:'sine',a:.001,d:.3,s:.3,r:.8},
'Tubular Bells':{partials:[1,2.4,3.9,5.6],gains:[1,.4,.2,.1],decay:4,wave:'sine',mallet:.5,malletHP:5000,a:.001,d:1.5,s:.15,r:2.5}};

class TunedPercussionInstrument{constructor(name){const c=Ctx();this.name=name;
this.spec=TUNED[name]||TUNED.Xylophone;this.output=c.createGain();this.output.gain.value=.75;
this.output.connect(Out());this.voices=new Set()}
setPreset(n){if(TUNED[n]){this.spec=TUNED[n];this.name=n}}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.9){const v=tunedVoice(this.output,freq,vel,this.spec);this.voices.add(v);
setTimeout(()=>this.voices.delete(v),(this.spec.decay+1)*1000);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}
dispose(){this.voices.forEach(v=>this.noteOff(v))}
get presetNames(){return Object.keys(TUNED)}}

function worldPercVoice(out,freq,vel,spec){const c=Ctx();
const amp=c.createGain();amp.gain.value=vel;
const o=c.createOscillator();o.type='sine';
o.frequency.setValueAtTime(freq*spec.pitchShift,c.currentTime);
o.frequency.exponentialRampToValueAtTime(freq,c.currentTime+spec.pitchTime);
const og=c.createGain();og.gain.setValueAtTime(.8,c.currentTime);
og.gain.exponentialRampToValueAtTime(.0001,c.currentTime+spec.toneDecay);
o.connect(og);og.connect(amp);o.start();o.stop(c.currentTime+spec.toneDecay+.05);
if(spec.slap){const nb=c.createBufferSource();
const b=c.createBuffer(1,c.sampleRate*.1,c.sampleRate);const d=b.getChannelData(0);
for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.exp(-i/(d.length*.2));
nb.buffer=b;const bp=c.createBiquadFilter();bp.type='bandpass';bp.frequency.value=spec.slap;bp.Q.value=2;
const ng=c.createGain();ng.gain.value=spec.slapAmt||.4;nb.connect(bp);bp.connect(ng);ng.connect(amp);nb.start()}
amp.connect(out);release(amp,spec.toneDecay*.8);
return{amp,freq,release:()=>release(amp,.15)}}

const WP={
'Tabla':{pitchShift:2.4,pitchTime:.08,toneDecay:.6,slap:800,slapAmt:.4},
'Djembe':{pitchShift:3,pitchTime:.05,toneDecay:.5,slap:1200,slapAmt:.5},
'Congas':{pitchShift:2,pitchTime:.06,toneDecay:.7,slap:1000,slapAmt:.35},
'Bongos':{pitchShift:2.2,pitchTime:.04,toneDecay:.4,slap:1500,slapAmt:.45},
'Cajon':{pitchShift:1.8,pitchTime:.05,toneDecay:.4,slap:2000,slapAmt:.5},
'Handpan':{pitchShift:1.5,pitchTime:.1,toneDecay:2.5,slap:0,slapAmt:0},
'Steel Drum':{pitchShift:2,pitchTime:.08,toneDecay:1.5,slap:3000,slapAmt:.3},
'Taiko':{pitchShift:1.5,pitchTime:.1,toneDecay:1.5,slap:300,slapAmt:.6}};

class WorldPercussionInstrument{constructor(name){const c=Ctx();this.name=name;
this.spec=WP[name]||WP.Tabla;this.output=c.createGain();this.output.gain.value=.8;
this.output.connect(Out())}
setPreset(n){if(WP[n]){this.spec=WP[n];this.name=n}}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.9){return worldPercVoice(this.output,freq,vel,this.spec)}
noteOff(v){if(v&&v.release)v.release()}
dispose(){}
get presetNames(){return Object.keys(WP)}}

class PadInstrument{constructor(name){const c=Ctx();this.name=name;
this.output=c.createGain();this.output.gain.value=.5;this.output.connect(Out());
this.spec=this._spec(name);this.voices=new Set()}
_spec(n){const S={'Warm Pad':{harmonics:[1,2,3,4,5],gains:[1,.6,.35,.2,.1],cutoff:2800,a:.8},
'Glass Pad':{harmonics:[1,3,5,7,9],gains:[1,.5,.3,.15,.08],cutoff:5000,a:.6},
'Sweep Pad':{harmonics:[1,2,3,4,5,6,7,8],gains:[1,.7,.5,.4,.3,.2,.15,.1],cutoff:3500,a:1.2},
'Choir Pad':{harmonics:[1,2,3,4,5,6],gains:[1,.6,.4,.25,.15,.1],cutoff:3200,a:.9}};
return S[n]||S['Warm Pad']}
setPreset(n){this.spec=this._spec(n);this.name=n}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.65){const c=Ctx();
const amp=c.createGain();amp.gain.value=.0001;
const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=this.spec.cutoff;
const oscs=[];
const lfo=c.createOscillator();lfo.frequency.value=.2;
const lg=c.createGain();lg.gain.value=4;lfo.connect(lg);lfo.start();oscs.push(lfo);
this.spec.harmonics.forEach((h,i)=>{
const o1=c.createOscillator();o1.type='sine';o1.frequency.value=freq*h;
const o2=c.createOscillator();o2.type='sine';o2.frequency.value=freq*h;o2.detune.value=6;
const g=c.createGain();g.gain.value=this.spec.gains[i]*.5;
lg.connect(o1.detune);
o1.connect(g);o2.connect(g);g.connect(f);o1.start();o2.start();oscs.push(o1,o2)});
f.connect(amp);amp.connect(this.output);env(amp,vel,this.spec.a,.3,.85,1.5);
const v={amp,oscs,freq,release:()=>{release(amp,1.8);
setTimeout(()=>oscs.forEach(o=>{try{o.stop()}catch(e){}}),2000)}};
this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}
dispose(){this.voices.forEach(v=>this.noteOff(v))}
get presetNames(){return['Warm Pad','Glass Pad','Sweep Pad','Choir Pad']}}

const I=window.OrriphaelInstruments;
if(!I){console.warn('[Extra] core missing');return}
I.LeadInstrument=LeadInstrument;I.LEADS=LEADS;
I.TunedPercussionInstrument=TunedPercussionInstrument;I.TUNED_PERC=Object.keys(TUNED);
I.WorldPercussionInstrument=WorldPercussionInstrument;I.WORLD_PERC=Object.keys(WP);
I.PadInstrument=PadInstrument;I.PADS=['Warm Pad','Glass Pad','Sweep Pad','Choir Pad'];

const _create=I.create.bind(I);
I.create=function(cat,name){
if(cat==='leads')return new LeadInstrument(name);
if(cat==='tuned')return new TunedPercussionInstrument(name);
if(cat==='worldperc')return new WorldPercussionInstrument(name);
if(cat==='pads')return new PadInstrument(name);
return _create(cat,name)};
console.log('[Orriphael] Extra instruments loaded');
})();
