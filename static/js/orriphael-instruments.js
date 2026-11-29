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

function partialVoice(out,freq,vel,spec){
const c=Ctx(),amp=c.createGain();amp.gain.value=.0001;
const f=c.createBiquadFilter();f.type=spec.filterType||'lowpass';f.frequency.value=spec.cutoff||8000;f.Q.value=spec.q||.7;
const oscs=[];(spec.partials||[]).forEach(p=>{
const o=c.createOscillator();o.type=p.wave||'sine';o.frequency.value=freq*p.ratio;o.detune.value=p.detune||0;
const g=c.createGain();const dec=(spec.decay||2)/(p.decayDiv||1);
g.gain.setValueAtTime(p.gain*vel,c.currentTime);
g.gain.exponentialRampToValueAtTime(.0001,c.currentTime+dec);
o.connect(g);g.connect(f);o.start();o.stop(c.currentTime+dec+.1);oscs.push(o)});
f.connect(amp);amp.connect(out);
env(amp,vel,spec.a||.005,spec.d||.3,spec.s||.7,spec.r||.4);
return{amp,filter:f,freq,oscs,release:()=>release(amp,spec.r||.4)};
}
const KEY={
'Grand Piano':{partials:[{ratio:1,gain:1,wave:'triangle'},{ratio:2,gain:.5,decayDiv:1.4},{ratio:3,gain:.28,decayDiv:2},{ratio:4,gain:.15,decayDiv:2.8},{ratio:5.4,gain:.08,decayDiv:3.5}],noise:.08,decay:3,cutoff:9000,a:.002,d:2,s:.05,r:.6},
'Upright Piano':{partials:[{ratio:1,gain:1,wave:'triangle'},{ratio:2,gain:.42,decayDiv:1.6},{ratio:3,gain:.2,decayDiv:2.2},{ratio:5,gain:.08,decayDiv:3}],noise:.12,decay:2.5,cutoff:6500,a:.003,d:1.5,s:.05,r:.5},
'Rhodes EP':{partials:[{ratio:1,gain:1,wave:'sine'},{ratio:3,gain:.35,decayDiv:1.2},{ratio:7,gain:.15,decayDiv:1.8},{ratio:11,gain:.05,decayDiv:2.5}],noise:.04,decay:3,cutoff:5500,a:.001,d:2,s:.15,r:1.2},
'Wurlitzer':{partials:[{ratio:1,gain:1,wave:'triangle'},{ratio:2,gain:.4},{ratio:4,gain:.18,decayDiv:1.6}],noise:.06,decay:2,cutoff:4500,a:.001,d:1.2,s:.2,r:.7},
'Clavinet':{partials:[{ratio:1,gain:1,wave:'square'},{ratio:2,gain:.3},{ratio:3,gain:.15}],noise:.1,decay:1.2,cutoff:5000,q:2,a:.001,d:.6,s:.1,r:.25},
'Harpsichord':{partials:[{ratio:1,gain:1,wave:'sawtooth'},{ratio:2,gain:.55,decayDiv:1.4},{ratio:3,gain:.35,decayDiv:2},{ratio:4,gain:.2,decayDiv:2.6}],noise:.15,decay:1.6,cutoff:7500,q:1.2,a:.001,d:1,s:.3,r:.3},
'Church Organ':{partials:[{ratio:1,gain:1},{ratio:2,gain:.6},{ratio:3,gain:.4},{ratio:4,gain:.3},{ratio:6,gain:.2},{ratio:8,gain:.15}],decay:99,cutoff:9000,a:.05,d:.1,s:1,r:.4},
'Hammond Organ':{partials:[{ratio:.5,gain:.4},{ratio:1,gain:1},{ratio:1.5,gain:.5},{ratio:2,gain:.6},{ratio:3,gain:.35},{ratio:4,gain:.25},{ratio:6,gain:.15},{ratio:8,gain:.1}],decay:99,cutoff:7000,a:.01,d:.05,s:1,r:.15},
'Accordion':{partials:[{ratio:1,gain:1,wave:'sawtooth'},{ratio:1.003,gain:.6,wave:'sawtooth'},{ratio:2,gain:.3}],noise:.03,decay:99,cutoff:6000,q:1,a:.02,d:.1,s:1,r:.2},
'Mellotron':{partials:[{ratio:1,gain:1},{ratio:2,gain:.5},{ratio:3,gain:.25},{ratio:4,gain:.12}],noise:.2,decay:3.5,cutoff:4500,a:.01,d:.8,s:.85,r:.8}};

class KeyInstrument{constructor(name){const c=Ctx();this.name=name;this.spec=KEY[name]||KEY['Grand Piano'];
this.output=c.createGain();this.output.gain.value=.7;this.output.connect(Out());this.voices=new Set()}
setPreset(n){if(KEY[n]){this.spec=KEY[n];this.name=n}}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.9){const v=partialVoice(this.output,freq,vel,this.spec);this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}
dispose(){this.voices.forEach(v=>this.noteOff(v))}
get presetNames(){return Object.keys(KEY)}}

function karplus(out,freq,vel,decay,bright){
const c=Ctx();const N=Math.max(64,Math.floor(c.sampleRate/freq));
const buf=c.createBuffer(1,N,c.sampleRate);const d=buf.getChannelData(0);
for(let i=0;i<N;i++){const s=Math.random()*2-1;d[i]=s*(1-bright)+Math.sin(2*Math.PI*i/N)*bright}
const src=c.createBufferSource();src.buffer=buf;src.loop=true;
const fb=c.createGain();fb.gain.value=.995;
const lp=c.createBiquadFilter();lp.type='lowpass';lp.frequency.value=Math.min(12000,freq*8+2000);
const amp=c.createGain();amp.gain.value=vel;
src.connect(lp);lp.connect(fb);fb.connect(lp);lp.connect(amp);amp.connect(out);src.start();
amp.gain.setValueAtTime(vel,c.currentTime);
amp.gain.exponentialRampToValueAtTime(.0001,c.currentTime+decay);
return{amp,src,freq,release:()=>{amp.gain.exponentialRampToValueAtTime(.0001,c.currentTime+.15);
setTimeout(()=>{try{src.stop()}catch(e){}},200)}};
}
function bowed(out,freq,vel,decay){
const c=Ctx();
const o1=c.createOscillator();o1.type='sawtooth';o1.frequency.value=freq;
const o2=c.createOscillator();o2.type='sawtooth';o2.frequency.value=freq;o2.detune.value=6;
const o3=c.createOscillator();o3.type='sawtooth';o3.frequency.value=freq*1.005;o3.detune.value=-6;
const g1=c.createGain();g1.gain.value=.4;const g2=c.createGain();g2.gain.value=.3;const g3=c.createGain();g3.gain.value=.3;
const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=freq*8+800;f.Q.value=3;
const form=c.createBiquadFilter();form.type='peaking';form.frequency.value=1200;form.Q.value=1.5;form.gain.value=6;
const amp=c.createGain();amp.gain.value=.0001;
const vib=c.createOscillator();vib.frequency.value=5.5;
const vg=c.createGain();vg.gain.value=freq*.005;
vib.connect(vg);vg.connect(o1.detune);vg.connect(o2.detune);vg.connect(o3.detune);
o1.connect(g1);o2.connect(g2);o3.connect(g3);g1.connect(f);g2.connect(f);g3.connect(f);
f.connect(form);form.connect(amp);amp.connect(out);
o1.start();o2.start();o3.start();vib.start();
env(amp,vel*.8,.08,.3,.85,.5);
return{amp,freq,release:()=>{release(amp,.4);
setTimeout(()=>{try{o1.stop();o2.stop();o3.stop();vib.stop()}catch(e){}},500)}};
}
const STR={
Violin:{bow:1,decay:2.5},Viola:{bow:1,decay:2.5},Cello:{bow:1,decay:3},'Double Bass':{bow:1,decay:3.5},
Harp:{pluck:1,decay:3,bright:.3},'Acoustic Guitar':{pluck:1,decay:2.5,bright:.55},
'Electric Guitar':{pluck:1,decay:2,bright:.7},'Bass Guitar':{pluck:1,decay:2,bright:.35},
Banjo:{pluck:1,decay:1.3,bright:.75},Mandolin:{pluck:1,decay:1.2,bright:.7},
Sitar:{pluck:1,decay:2.8,bright:.6},Koto:{pluck:1,decay:2,bright:.6},
Erhu:{bow:1,decay:2},Zither:{pluck:1,decay:2.2,bright:.5}};

class StringInstrument{constructor(name){const c=Ctx();this.name=name;
this.spec=STR[name]||STR.Violin;this.output=c.createGain();this.output.gain.value=.65;
this.output.connect(Out());this.voices=new Set()}
setPreset(n){if(STR[n]){this.spec=STR[n];this.name=n}}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.9){let v;if(this.spec.bow)v=bowed(this.output,freq,vel,this.spec.decay);
else v=karplus(this.output,freq,vel,this.spec.decay,this.spec.bright);
this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}
dispose(){this.voices.forEach(v=>this.noteOff(v))}
get presetNames(){return Object.keys(STR)}}

function brassVoice(out,freq,vel,spec){const c=Ctx();
const carrier=c.createOscillator();carrier.type='sawtooth';carrier.frequency.value=freq;
const mod=c.createOscillator();mod.type='sine';mod.frequency.value=freq*(spec.modRatio||2);
const mg=c.createGain();mg.gain.value=freq*(spec.modIndex||1.2);mod.connect(mg);mg.connect(carrier.frequency);
const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=freq*6+400;f.Q.value=spec.q||2;
const form=c.createBiquadFilter();form.type='peaking';form.frequency.value=spec.formant||1800;form.Q.value=1.2;form.gain.value=6;
const amp=c.createGain();amp.gain.value=.0001;
const vib=c.createOscillator();vib.frequency.value=5;
const vg=c.createGain();vg.gain.value=freq*.003;vib.connect(vg);vg.connect(carrier.detune);
carrier.connect(f);f.connect(form);form.connect(amp);amp.connect(out);carrier.start();mod.start();vib.start();
env(amp,vel,.05,.1,.9,.4);
return{amp,freq,release:()=>{release(amp,.2);setTimeout(()=>{try{carrier.stop();mod.stop();vib.stop()}catch(e){}},300)}}}
function reedVoice(out,freq,vel,spec){const c=Ctx();
const o1=c.createOscillator();o1.type='sawtooth';o1.frequency.value=freq;
const o2=c.createOscillator();o2.type='square';o2.frequency.value=freq;o2.detune.value=-3;
const g1=c.createGain();g1.gain.value=.6;const g2=c.createGain();g2.gain.value=.3;
const f1=c.createBiquadFilter();f1.type='peaking';f1.frequency.value=spec.f1;f1.Q.value=4;f1.gain.value=10;
const f2=c.createBiquadFilter();f2.type='peaking';f2.frequency.value=spec.f2;f2.Q.value=3;f2.gain.value=6;
const lp=c.createBiquadFilter();lp.type='lowpass';lp.frequency.value=8000;
const amp=c.createGain();amp.gain.value=.0001;
const vib=c.createOscillator();vib.frequency.value=5;
const vg=c.createGain();vg.gain.value=freq*.004;vib.connect(vg);vg.connect(o1.detune);vg.connect(o2.detune);
o1.connect(g1);o2.connect(g2);g1.connect(f1);g2.connect(f1);f1.connect(f2);f2.connect(lp);lp.connect(amp);amp.connect(out);
o1.start();o2.start();vib.start();env(amp,vel,.04,.1,.9,.4);
return{amp,freq,release:()=>{release(amp,.2);setTimeout(()=>{try{o1.stop();o2.stop();vib.stop()}catch(e){}},300)}}}
function fluteVoice(out,freq,vel,spec){const c=Ctx();
const o=c.createOscillator();o.type='triangle';o.frequency.value=freq;
const nb=c.createBuffer(1,c.sampleRate*2,c.sampleRate);const nd=nb.getChannelData(0);
for(let i=0;i<nd.length;i++)nd[i]=Math.random()*2-1;
const noise=c.createBufferSource();noise.buffer=nb;noise.loop=true;
const nbp=c.createBiquadFilter();nbp.type='bandpass';nbp.frequency.value=freq*3;nbp.Q.value=6;
const ng=c.createGain();ng.gain.value=spec.air||.15;
const form=c.createBiquadFilter();form.type='peaking';form.frequency.value=spec.formant||2500;form.Q.value=2;form.gain.value=4;
const amp=c.createGain();amp.gain.value=.0001;
const vib=c.createOscillator();vib.frequency.value=5.5;
const vg=c.createGain();vg.gain.value=freq*.005;vib.connect(vg);vg.connect(o.detune);
o.connect(form);noise.connect(nbp);nbp.connect(ng);ng.connect(form);form.connect(amp);amp.connect(out);
o.start();noise.start();vib.start();env(amp,vel,.06,.1,.9,.4);
return{amp,freq,release:()=>{release(amp,.2);setTimeout(()=>{try{o.stop();noise.stop();vib.stop()}catch(e){}},300)}}}
const BRASS={
Trumpet:{eng:'brass',modRatio:2,modIndex:1.5,formant:1800,q:2},
Trombone:{eng:'brass',modRatio:2,modIndex:1.2,formant:1100,q:2},
'French Horn':{eng:'brass',modRatio:2,modIndex:.8,formant:800,q:1.5},
Tuba:{eng:'brass',modRatio:2,modIndex:.7,formant:500,q:1.5},
Flugelhorn:{eng:'brass',modRatio:2,modIndex:1.1,formant:1400,q:2},
Cornet:{eng:'brass',modRatio:2,modIndex:1.4,formant:1700,q:2},
Euphonium:{eng:'brass',modRatio:2,modIndex:1,formant:900,q:1.8},
Bugle:{eng:'brass',modRatio:2,modIndex:1.3,formant:1600,q:2},
Flute:{eng:'flute',formant:2500,air:.15},Piccolo:{eng:'flute',formant:3200,air:.12},
Clarinet:{eng:'reed',f1:1500,f2:2500},Oboe:{eng:'reed',f1:1400,f2:3000},
Bassoon:{eng:'reed',f1:500,f2:1200},'Alto Sax':{eng:'reed',f1:1100,f2:2000},
'Tenor Sax':{eng:'reed',f1:900,f2:1700},'Bari Sax':{eng:'reed',f1:700,f2:1400},
Recorder:{eng:'flute',formant:2200,air:.2},'Pan Flute':{eng:'flute',formant:2000,air:.3},
Shakuhachi:{eng:'flute',formant:1600,air:.35},Ocarina:{eng:'flute',formant:1200,air:.2}};
class BrassWindInstrument{constructor(name){const c=Ctx();this.name=name;
this.spec=BRASS[name]||BRASS.Trumpet;this.output=c.createGain();this.output.gain.value=.6;
this.output.connect(Out());this.voices=new Set()}
setPreset(n){if(BRASS[n]){this.spec=BRASS[n];this.name=n}}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.9){let v;const e=this.spec.eng;
if(e==='brass')v=brassVoice(this.output,freq,vel,this.spec);
else if(e==='reed')v=reedVoice(this.output,freq,vel,this.spec);
else v=fluteVoice(this.output,freq,vel,this.spec);
this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}
dispose(){this.voices.forEach(v=>this.noteOff(v))}
get presetNames(){return Object.keys(BRASS)}}

function tineVoice(out,freq,vel,spec){const c=Ctx();const amp=c.createGain();amp.gain.value=vel;
const parts=spec.partials||[1,4.2,8.7];
parts.forEach((p,i)=>{const o=c.createOscillator();o.type='sine';o.frequency.value=freq*p;
const g=c.createGain();const dec=spec.decay||2;
g.gain.setValueAtTime(vel/(i+1),c.currentTime);
g.gain.exponentialRampToValueAtTime(.0001,c.currentTime+dec);
o.connect(g);g.connect(amp);o.start();o.stop(c.currentTime+dec+.1)});
amp.connect(out);return{amp,freq,release:()=>{amp.gain.exponentialRampToValueAtTime(.0001,c.currentTime+.15)}}}
function droneVoice(out,freq,vel,spec){const c=Ctx();
const o1=c.createOscillator();o1.type=spec.wave||'sawtooth';o1.frequency.value=freq;
const o2=c.createOscillator();o2.type=spec.wave||'sawtooth';o2.frequency.value=freq*1.5;
const o3=c.createOscillator();o3.type='sine';o3.frequency.value=freq*.5;
const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=spec.cutoff||1800;f.Q.value=spec.q||3;
const amp=c.createGain();amp.gain.value=.0001;
const lfo=c.createOscillator();lfo.frequency.value=spec.wobble||.8;
const lg=c.createGain();lg.gain.value=freq*.01;lfo.connect(lg);lg.connect(o1.detune);
o1.connect(f);o2.connect(f);o3.connect(f);f.connect(amp);amp.connect(out);
o1.start();o2.start();o3.start();lfo.start();env(amp,vel,.1,.2,.9,.4);
return{amp,freq,release:()=>{release(amp,.5);setTimeout(()=>{try{o1.stop();o2.stop();o3.stop();lfo.stop()}catch(e){}},600)}}}
const VOWELS={Aah:[800,1150,2900],Ooh:[300,870,2240],Eeh:[400,2000,2550],Mmm:[300,900,2200]};
function vocalVoice(out,freq,vel,spec){const c=Ctx();
const s1=c.createOscillator();s1.type='sawtooth';s1.frequency.value=freq;
const s2=c.createOscillator();s2.type='sawtooth';s2.frequency.value=freq;s2.detune.value=8;
const mix=c.createGain();mix.gain.value=.5;s1.connect(mix);s2.connect(mix);
const formants=VOWELS[spec.vowel||'Aah'];const gains=[1,.6,.35];let prev=mix;
formants.forEach((f,i)=>{const bp=c.createBiquadFilter();bp.type='bandpass';bp.frequency.value=f;bp.Q.value=12;
const g=c.createGain();g.gain.value=gains[i];prev.connect(bp);bp.connect(g);prev=g});
const amp=c.createGain();amp.gain.value=.0001;prev.connect(amp);amp.connect(out);
s1.start();s2.start();env(amp,vel*.6,.1,.2,.9,.4);
return{amp,freq,release:()=>{release(amp,.5);setTimeout(()=>{try{s1.stop();s2.stop()}catch(e){}},600)}}}
function sacredVoice(out,freq,vel,spec){const c=Ctx();
const parts=spec.partials||[1,2.76,5.40,8.93];const dec=spec.decay||5;
const amp=c.createGain();amp.gain.value=vel;
parts.forEach((p,i)=>{const o=c.createOscillator();o.type='sine';o.frequency.value=freq*p;
const g=c.createGain();g.gain.setValueAtTime(vel/(i+1),c.currentTime);
g.gain.exponentialRampToValueAtTime(.0001,c.currentTime+dec/(i+1));
o.connect(g);g.connect(amp);o.start();o.stop(c.currentTime+dec+.2)});
amp.connect(out);return{amp,freq,release:()=>{amp.gain.exponentialRampToValueAtTime(.0001,c.currentTime+.5)}}}
const WORLD={
Didgeridoo:{eng:'drone',cutoff:800,q:6,wobble:1.2},Kalimba:{eng:'tine',partials:[1,4.2,8.7],decay:1.5},
Bagpipes:{eng:'drone',cutoff:2500,q:4,wobble:.4},'Uilleann Pipes':{eng:'drone',cutoff:2200,q:3,wobble:.6},
Bansuri:{eng:'vocal',vowel:'Aah'},Sarod:{eng:'tine',partials:[1,3,5.5,7.7],decay:3},
Guzheng:{eng:'tine',partials:[1,2.3,4.1,6.2],decay:2.5},Shamisen:{eng:'tine',partials:[1,2.4,5.1],decay:1.8},
Kora:{eng:'tine',partials:[1,3.4,6.8],decay:2.2},Charango:{eng:'tine',partials:[1,2.1,3.4,5],decay:1.8},
Balalaika:{eng:'tine',partials:[1,2.7,4.4],decay:1.6},Duduk:{eng:'vocal',vowel:'Ooh'},
Ney:{eng:'vocal',vowel:'Eeh'},Oud:{eng:'tine',partials:[1,2,3.5,5],decay:2.5},
'Solo Soprano':{eng:'vocal',vowel:'Aah'},'Solo Alto':{eng:'vocal',vowel:'Aah'},
'Solo Tenor':{eng:'vocal',vowel:'Ooh'},'Solo Bass':{eng:'vocal',vowel:'Ooh'},
'Choir Aah':{eng:'vocal',vowel:'Aah'},'Choir Ooh':{eng:'vocal',vowel:'Ooh'},
'Vocal Pad':{eng:'vocal',vowel:'Mmm'},Gregorian:{eng:'vocal',vowel:'Mmm'},
'Om Drone':{eng:'sacred',partials:[1,2,3],decay:8},'Chakra Harp':{eng:'sacred',partials:[1,2.7,5.4,8.9,12.5],decay:6},
'Sun Gong':{eng:'sacred',partials:[1,1.5,2.4,3.7,5.6],decay:9},'Moon Bowl':{eng:'sacred',partials:[1,2.76,5.40],decay:7},
'Crystal Pyramid':{eng:'sacred',partials:[1,3,5,7,9],decay:5},'Tuning Fork':{eng:'sacred',partials:[1,6.2],decay:8},
'Starseed Bells':{eng:'sacred',partials:[1,2.4,4.8,7.2],decay:4},'Akashic Pad':{eng:'sacred',partials:[1,1.01,2.01,3.01,4.01],decay:10},
'Light Language':{eng:'vocal',vowel:'Eeh'},'Merkaba Pulse':{eng:'sacred',partials:[1,1.5,2.25,3.375],decay:6},
'Aether Strings':{eng:'sacred',partials:[1,2,3,4,5,6],decay:7},'Nebula Choir':{eng:'vocal',vowel:'Aah'}};

class WorldInstrument{constructor(name){const c=Ctx();this.name=name;
this.spec=WORLD[name]||WORLD.Kalimba;this.output=c.createGain();this.output.gain.value=.6;
this.output.connect(Out());this.voices=new Set()}
setPreset(n){if(WORLD[n]){this.spec=WORLD[n];this.name=n}}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.9){let v;const e=this.spec.eng;
if(e==='tine')v=tineVoice(this.output,freq,vel,this.spec);
else if(e==='drone')v=droneVoice(this.output,freq,vel,this.spec);
else if(e==='vocal')v=vocalVoice(this.output,freq,vel,this.spec);
else if(e==='sacred')v=sacredVoice(this.output,freq,vel,this.spec);
if(v)this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}
dispose(){this.voices.forEach(v=>this.noteOff(v))}
get presetNames(){return Object.keys(WORLD)}}

// ===== SYNTHS =====
class OrriphaelPrime{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.55;this.output.connect(Out());this.voices=new Set()}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.85){const c=Ctx();
const amp=c.createGain();amp.gain.value=.0001;
const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=2400;f.Q.value=1.5;
const oscs=[];[['sawtooth',7,.5],['triangle',-7,.5],['square',0,.3]].forEach(([w,det,g])=>{
const o=c.createOscillator();o.type=w;o.frequency.value=freq;o.detune.value=det;
const gn=c.createGain();gn.gain.value=g;o.connect(gn);gn.connect(f);o.start();oscs.push(o)});
const sub=c.createOscillator();sub.type='sine';sub.frequency.value=freq/2;
const sg=c.createGain();sg.gain.value=.4;sub.connect(sg);sg.connect(f);sub.start();oscs.push(sub);
f.connect(amp);amp.connect(this.output);env(amp,vel,.02,.3,.8,.5);
const v={amp,oscs,freq,release:()=>{release(amp,.5);setTimeout(()=>oscs.forEach(o=>{try{o.stop()}catch(e){}}),600)}};
this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}
dispose(){this.voices.forEach(v=>this.noteOff(v))}}

class SeraphFM{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.5;this.output.connect(Out());this.voices=new Set()}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.85){const c=Ctx();
const amp=c.createGain();amp.gain.value=.0001;
const carrier=c.createOscillator();carrier.type='sine';carrier.frequency.value=freq;
const ratios=[1,2,3,5],indices=[2,1.5,.8,.4];const oscs=[carrier];let last=null;
for(let i=1;i<ratios.length;i++){const m=c.createOscillator();m.type='sine';m.frequency.value=freq*ratios[i];
const mg=c.createGain();mg.gain.value=freq*ratios[i]*indices[i];
m.connect(mg);if(last)mg.connect(last.frequency);else mg.connect(carrier.frequency);
m.start();oscs.push(m);last=m}
carrier.connect(amp);amp.connect(this.output);carrier.start();env(amp,vel,.001,1,.3,.6);
const v={amp,oscs,freq,release:()=>{release(amp,.6);setTimeout(()=>oscs.forEach(o=>{try{o.stop()}catch(e){}}),700)}};
this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}
dispose(){this.voices.forEach(v=>this.noteOff(v))}}

class SolarisBass{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.75;this.output.connect(Out());this.voices=new Set()}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.9){const c=Ctx();
const o1=c.createOscillator();o1.type='sawtooth';o1.frequency.value=freq;
const o2=c.createOscillator();o2.type='sawtooth';o2.frequency.value=freq;o2.detune.value=14;
const sub=c.createOscillator();sub.type='sine';sub.frequency.value=freq/2;
const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=900;f.Q.value=4;
const amp=c.createGain();amp.gain.value=.0001;
const g1=c.createGain();g1.gain.value=.5;const g2=c.createGain();g2.gain.value=.4;const gs=c.createGain();gs.gain.value=.6;
o1.connect(g1);o2.connect(g2);sub.connect(gs);g1.connect(f);g2.connect(f);gs.connect(f);
f.connect(amp);amp.connect(this.output);o1.start();o2.start();sub.start();
env(amp,vel,.005,.2,.7,.3);
const v={amp,freq,release:()=>{release(amp,.3);setTimeout(()=>{try{o1.stop();o2.stop();sub.stop()}catch(e){}},400)}};
this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}
dispose(){this.voices.forEach(v=>this.noteOff(v))}}

class VioletFlame{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.5;
this.output.connect(Out());this.detuneSpread=18;this.n=7;this.voices=new Set()}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.85){const c=Ctx();const amp=c.createGain();amp.gain.value=.0001;
const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=4000;f.Q.value=2;const oscs=[];
for(let i=0;i<this.n;i++){const o=c.createOscillator();o.type='sawtooth';o.frequency.value=freq;
o.detune.value=((i-(this.n-1)/2)/Math.max(1,(this.n-1)/2))*this.detuneSpread;
const g=c.createGain();g.gain.value=1/this.n;o.connect(g);g.connect(f);o.start();oscs.push(o)}
f.connect(amp);amp.connect(this.output);env(amp,vel,.02,.2,.85,.3);
const v={amp,oscs,freq,release:()=>{release(amp,.3);setTimeout(()=>oscs.forEach(o=>{try{o.stop()}catch(e){}}),400)}};
this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}
dispose(){this.voices.forEach(v=>this.noteOff(v))}}

class GoldenPad{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.5;this.output.connect(Out());this.voices=new Set()}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.7){const c=Ctx();const amp=c.createGain();amp.gain.value=.0001;
const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=3500;
const H=[1,2,3,4,5,6,8],G=[1,.55,.35,.22,.14,.09,.05];const oscs=[];
H.forEach((h,i)=>{const o=c.createOscillator();o.type='sine';o.frequency.value=freq*h;
const g=c.createGain();g.gain.value=G[i];o.connect(g);g.connect(f);o.start();oscs.push(o)});
f.connect(amp);amp.connect(this.output);env(amp,vel,1,.4,.85,1.5);
const v={amp,oscs,freq,release:()=>{release(amp,1.5);setTimeout(()=>oscs.forEach(o=>{try{o.stop()}catch(e){}}),1700)}};
this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}
dispose(){this.voices.forEach(v=>this.noteOff(v))}}

class ModularSpiral{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.5;this.output.connect(Out());this.voices=new Set()}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.75){const c=Ctx();const amp=c.createGain();amp.gain.value=.0001;
const fib=[1,1,2,3,5,8,13,21];const oscs=[];
fib.forEach((f,i)=>{const o=c.createOscillator();o.type='triangle';o.frequency.value=freq*(f/4);
const g=c.createGain();g.gain.value=.6/(i+1);
const ph=(i*.6180339887)%1;const dl=c.createDelay(.5);dl.delayTime.value=ph*.05;
o.connect(dl);dl.connect(g);g.connect(amp);o.start();oscs.push(o)});
amp.connect(this.output);env(amp,vel,.6,.3,.85,1.2);
const v={amp,oscs,freq,release:()=>{release(amp,1.2);setTimeout(()=>oscs.forEach(o=>{try{o.stop()}catch(e){}}),1400)}};
this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}
dispose(){this.voices.forEach(v=>this.noteOff(v))}}

class GranularCloud{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.45;this.output.connect(Out());
this.active=false;this.grainSize=.08;this.density=30;this.spread=.4}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.7){this.active=true;const c=Ctx();this._f=freq;this._v=vel;this._n=c.currentTime;
const self=this;const tick=()=>{if(!self.active)return;const now=c.currentTime;
while(self._n<now+.1){const o=c.createOscillator();o.type='sine';
o.frequency.value=self._f*(1+(Math.random()-.5)*self.spread);
const g=c.createGain();const d=self.grainSize;
g.gain.setValueAtTime(0,self._n);g.gain.linearRampToValueAtTime(self._v*.5,self._n+d*.2);
g.gain.linearRampToValueAtTime(0,self._n+d);
o.connect(g);g.connect(self.output);o.start(self._n);o.stop(self._n+d+.02);self._n+=1/self.density}
setTimeout(tick,30)};tick();return{freq,release:()=>{this.active=false}}}
noteOff(){this.active=false}
dispose(){this.active=false}}

class VocoderSynth{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.6;this.output.connect(Out());
this.bands=[200,400,800,1200,2000,3200,5000,7000];this.voices=new Set()}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.7){const c=Ctx();const amp=c.createGain();amp.gain.value=.0001;
const carrier=c.createOscillator();carrier.type='sawtooth';carrier.frequency.value=freq;let prev=carrier;
this.bands.forEach(f=>{const bp=c.createBiquadFilter();bp.type='bandpass';bp.frequency.value=f;bp.Q.value=8;
const g=c.createGain();g.gain.value=.4;prev.connect(bp);bp.connect(g);prev=g});
prev.connect(amp);amp.connect(this.output);carrier.start();env(amp,vel,.05,.2,.8,.15);
const v={amp,carrier,freq,release:()=>{release(amp,.15);setTimeout(()=>{try{carrier.stop()}catch(e){}},200)}};
this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}
dispose(){this.voices.forEach(v=>this.noteOff(v))}}

class SacredGeometrySynth{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.5;this.output.connect(Out());this.voices=new Set()}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.7){const c=Ctx();const amp=c.createGain();amp.gain.value=.0001;
const P=[1,1.618,2.618,4.236,6.854];const oscs=[];
P.forEach((p,i)=>{const o=c.createOscillator();o.type='sine';o.frequency.value=freq*p;
const g=c.createGain();g.gain.value=.6/(i+1);o.connect(g);g.connect(amp);o.start();oscs.push(o)});
amp.connect(this.output);env(amp,vel,.4,.3,.85,1.5);
const v={amp,oscs,freq,release:()=>{release(amp,1.5);setTimeout(()=>oscs.forEach(o=>{try{o.stop()}catch(e){}}),1700)}};
this.voices.add(v);return v}
noteOff(v){if(!v)return;if(v.release)v.release();this.voices.delete(v)}
dispose(){this.voices.forEach(v=>this.noteOff(v))}}

const CHAKRA_TONES={'Root 139':139,'Sacral 417':417,'Solar 528':528,'Heart 639':639,
'Throat 741':741,'Third Eye 852':852,'Crown 963':963,'A=432':432};
class ChakraOscillator{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.6;
this.output.connect(Out());this.voices=new Map()}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
play(name,vel=.7){const f=CHAKRA_TONES[name];if(!f)return;this.stop(name);
const c=Ctx();const o=c.createOscillator();o.type='sine';o.frequency.value=f;
const g=c.createGain();g.gain.value=.0001;o.connect(g);g.connect(this.output);o.start();
g.gain.linearRampToValueAtTime(vel,c.currentTime+.3);this.voices.set(name,{o,g})}
stop(name){const v=this.voices.get(name);if(!v)return;const c=Ctx();
v.g.gain.cancelScheduledValues(c.currentTime);v.g.gain.linearRampToValueAtTime(.0001,c.currentTime+.4);
setTimeout(()=>{try{v.o.stop()}catch(e){};this.voices.delete(name)},500)}
stopAll(){[...this.voices.keys()].forEach(k=>this.stop(k))}
noteOn(f,v){return null}noteOff(){}dispose(){this.stopAll()}
get tones(){return CHAKRA_TONES}}

class ArpAngel{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.55;this.output.connect(Out());
this.held=[];this.stepIndex=0;this.interval=null;this.rate=4;this.octaves=2;this.mode='up';this._s=new OrriphaelPrime()}
setSynth(s){this._s=s}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
_build(){const base=[...this.held].sort((a,b)=>a-b);let s=[];
for(let o=0;o<this.octaves;o++)s.push(...base.map(f=>f*Math.pow(2,o)));
if(this.mode==='down')s=s.reverse();
else if(this.mode==='updown')s=[...s,...s.slice(1,-1).reverse()];
return s}
noteOn(freq){if(!this.held.includes(freq))this.held.push(freq);
if(!this.interval){const self=this;const sec=60/window.Orriphael.bpm/this.rate;
this.interval=setInterval(()=>{if(!self.held.length||!self._s)return;const seq=self._build();
const f=seq[self.stepIndex%seq.length];self.stepIndex++;
const v=self._s.noteOn(f,.75);setTimeout(()=>self._s.noteOff(v),300)},sec*1000)}}
noteOff(freq){this.held=this.held.filter(f=>f!==freq);
if(!this.held.length&&this.interval){clearInterval(this.interval);this.interval=null;this.stepIndex=0}}
dispose(){if(this.interval)clearInterval(this.interval);this.held=[]}}

// ===== DRUMS =====
class SpiralDrums{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.9;this.output.connect(Out())}
hit(pad,when,vel=.9){const c=Ctx();const t=when??c.currentTime;
const fns=[this._kick,this._snare,this._hatC,this._hatO,this._clap,this._tom,this._tom,this._tom,
this._rim,this._crash,this._crash,this._kick,this._snare,this._clap,this._rim,this._hatC];
if(fns[pad])fns[pad].call(this,t,vel)}
_kick(t,v){const c=Ctx();const o=c.createOscillator();o.type='sine';
o.frequency.setValueAtTime(150,t);o.frequency.exponentialRampToValueAtTime(45,t+.12);
const g=c.createGain();g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+.4);
o.connect(g);g.connect(this.output);o.start(t);o.stop(t+.45)}
_snare(t,v){const c=Ctx();const nb=c.createBufferSource();
const b=c.createBuffer(1,c.sampleRate*.3,c.sampleRate);const d=b.getChannelData(0);
for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;nb.buffer=b;
const hp=c.createBiquadFilter();hp.type='highpass';hp.frequency.value=1200;
const g=c.createGain();g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+.18);
nb.connect(hp);hp.connect(g);g.connect(this.output);nb.start(t);
const o=c.createOscillator();o.type='triangle';o.frequency.value=180;
const og=c.createGain();og.gain.setValueAtTime(v*.6,t);og.gain.exponentialRampToValueAtTime(.001,t+.1);
o.connect(og);og.connect(this.output);o.start(t);o.stop(t+.2)}
_hatC(t,v){this._hat(t,v,.05)}_hatO(t,v){this._hat(t,v,.25)}
_hat(t,v,dur){const c=Ctx();const nb=c.createBufferSource();
const b=c.createBuffer(1,c.sampleRate*.2,c.sampleRate);const d=b.getChannelData(0);
for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;nb.buffer=b;
const hp=c.createBiquadFilter();hp.type='highpass';hp.frequency.value=7000;
const g=c.createGain();g.gain.setValueAtTime(v*.5,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);
nb.connect(hp);hp.connect(g);g.connect(this.output);nb.start(t);nb.stop(t+dur+.02)}
_clap(t,v){const c=Ctx();for(let i=0;i<4;i++){const tt=t+i*.008;
const nb=c.createBufferSource();const b=c.createBuffer(1,c.sampleRate*.15,c.sampleRate);
const d=b.getChannelData(0);for(let j=0;j<d.length;j++)d[j]=Math.random()*2-1;nb.buffer=b;
const bp=c.createBiquadFilter();bp.type='bandpass';bp.frequency.value=1500;bp.Q.value=1.2;
const g=c.createGain();g.gain.setValueAtTime(v*.4,tt);g.gain.exponentialRampToValueAtTime(.001,tt+.12);
nb.connect(bp);bp.connect(g);g.connect(this.output);nb.start(tt)}}
_tom(t,v){const c=Ctx();const o=c.createOscillator();o.type='sine';
o.frequency.setValueAtTime(180,t);o.frequency.exponentialRampToValueAtTime(120,t+.15);
const g=c.createGain();g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+.35);
o.connect(g);g.connect(this.output);o.start(t);o.stop(t+.4)}
_rim(t,v){const c=Ctx();const o=c.createOscillator();o.type='square';o.frequency.value=800;
const g=c.createGain();g.gain.setValueAtTime(v*.3,t);g.gain.exponentialRampToValueAtTime(.001,t+.04);
o.connect(g);g.connect(this.output);o.start(t);o.stop(t+.05)}
_crash(t,v){const c=Ctx();const nb=c.createBufferSource();
const b=c.createBuffer(1,c.sampleRate*2,c.sampleRate);const d=b.getChannelData(0);
for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;nb.buffer=b;
const hp=c.createBiquadFilter();hp.type='highpass';hp.frequency.value=4000;
const g=c.createGain();g.gain.setValueAtTime(v*.35,t);g.gain.exponentialRampToValueAtTime(.001,t+1.6);
nb.connect(hp);hp.connect(g);g.connect(this.output);nb.start(t);nb.stop(t+1.7)}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
get pads(){return['Kick','Snare','Hat Closed','Hat Open','Clap','Tom Low','Tom Mid','Tom Hi','Rim','Crash','Ride','Kick 2','Snare 2','Clap 2','Rim 2','Hat Trip']}}

// ===== BASS FAMILY =====
class Bass808{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.85;this.output.connect(Out())}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=1){const c=Ctx(),t=c.currentTime;
const o=c.createOscillator();o.type='sine';
o.frequency.setValueAtTime(freq*1.6,t);o.frequency.exponentialRampToValueAtTime(freq,t+.06);
const g=c.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vel,t+.005);
g.gain.exponentialRampToValueAtTime(.0001,t+1.2);
o.connect(g);g.connect(this.output);o.start(t);o.stop(t+1.3);
return{amp:g,freq,release:()=>{g.gain.exponentialRampToValueAtTime(.0001,c.currentTime+.15);
setTimeout(()=>{try{o.stop()}catch(e){}},200)}}}
noteOff(v){if(v&&v.release)v.release()}dispose(){}}

class BassReese{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.7;
this.output.connect(Out());this.detune=18;this.voices=new Set()}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.85){const c=Ctx(),t=c.currentTime;
const o1=c.createOscillator();o1.type='sawtooth';o1.frequency.value=freq;o1.detune.value=this.detune;
const o2=c.createOscillator();o2.type='sawtooth';o2.frequency.value=freq;o2.detune.value=-this.detune;
const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=800;f.Q.value=4;
const g=c.createGain();g.gain.value=.0001;
o1.connect(f);o2.connect(f);f.connect(g);g.connect(this.output);o1.start(t);o2.start(t);
g.gain.linearRampToValueAtTime(vel,t+.02);
const v={amp:g,freq,release:()=>{release(g,.15);setTimeout(()=>{try{o1.stop();o2.stop()}catch(e){}},200)}};
this.voices.add(v);return v}
noteOff(v){if(v&&v.release)v.release();this.voices.delete(v)}dispose(){}}

class BassAcid{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.7;this.output.connect(Out());
this.envMod=3200;this.reso=12;this.decay=.3;this.voices=new Set()}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.85){const c=Ctx(),t=c.currentTime;
const o=c.createOscillator();o.type='sawtooth';o.frequency.value=freq;
const f=c.createBiquadFilter();f.type='lowpass';f.Q.value=this.reso;
f.frequency.setValueAtTime(200,t);f.frequency.linearRampToValueAtTime(200+this.envMod,t+.005);
f.frequency.exponentialRampToValueAtTime(200,t+this.decay);
const g=c.createGain();g.gain.value=.0001;o.connect(f);f.connect(g);g.connect(this.output);o.start(t);
g.gain.linearRampToValueAtTime(vel,t+.005);g.gain.exponentialRampToValueAtTime(.0001,t+this.decay+.1);
const v={amp:g,freq,release:()=>{setTimeout(()=>{try{o.stop()}catch(e){}},400)}};
this.voices.add(v);return v}
noteOff(v){if(v&&v.release)v.release();this.voices.delete(v)}dispose(){}}

class BassUpright{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.75;this.output.connect(Out());this.voices=new Set()}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=.85){const c=Ctx(),t=c.currentTime;
const o=c.createOscillator();o.type='triangle';o.frequency.value=freq;
const o2=c.createOscillator();o2.type='sine';o2.frequency.value=freq*.5;
const nb=c.createBufferSource();const b=c.createBuffer(1,c.sampleRate*.05,c.sampleRate);
const d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.exp(-i/(d.length*.1));
nb.buffer=b;const ng=c.createGain();ng.gain.value=.3;
const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=2000;
const g=c.createGain();g.gain.value=.0001;
o.connect(f);o2.connect(f);nb.connect(ng);ng.connect(f);f.connect(g);g.connect(this.output);
o.start(t);o2.start(t);nb.start(t);
g.gain.linearRampToValueAtTime(vel,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+2);
const v={amp:g,freq,release:()=>{release(g,.15);setTimeout(()=>{try{o.stop();o2.stop()}catch(e){}},200)}};
this.voices.add(v);return v}
noteOff(v){if(v&&v.release)v.release();this.voices.delete(v)}dispose(){}}

class BassSineSub{constructor(){const c=Ctx();this.output=c.createGain();this.output.gain.value=.9;this.output.connect(Out());this.voices=new Set()}
setVolume(v){this.output.gain.value=Math.max(0,Math.min(1.5,v))}
noteOn(freq,vel=1){const c=Ctx(),t=c.currentTime;
const o=c.createOscillator();o.type='sine';o.frequency.value=freq;
const g=c.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vel,t+.02);
o.connect(g);g.connect(this.output);o.start(t);
const v={amp:g,freq,release:()=>{release(g,.15);setTimeout(()=>{try{o.stop()}catch(e){}},200)}};
this.voices.add(v);return v}
noteOff(v){if(v&&v.release)v.release();this.voices.delete(v)}dispose(){}}

// ===== EXPORT =====
window.OrriphaelInstruments={
KeyInstrument,KEYS:Object.keys(KEY),
StringInstrument,STRINGS:Object.keys(STR),
BrassWindInstrument,BRASS:Object.keys(BRASS),
WorldInstrument,WORLD:Object.keys(WORLD),
OrriphaelPrime,SeraphFM,SolarisBass,VioletFlame,GoldenPad,
GranularCloud,ModularSpiral,VocoderSynth,SacredGeometrySynth,ChakraOscillator,ArpAngel,
SYNTHS:['Orriphael Prime','Seraph FM','Solaris Bass','Violet Flame','Golden Pad','Granular Cloud','Modular Spiral','Vocoder','Sacred Geometry','Chakra Oscillator','Arp-Angel'],
SpiralDrums,
Bass808,BassReese,BassAcid,BassUpright,BassSineSub,
BASS:['808 Sub','Reese','Acid 303','Upright Jazz','Sine Sub'],
create(cat,name){const M=window.OrriphaelInstruments;
if(cat==='keys')return new M.KeyInstrument(name);
if(cat==='strings')return new M.StringInstrument(name);
if(cat==='brass')return new M.BrassWindInstrument(name);
if(cat==='world')return new M.WorldInstrument(name);
if(cat==='bass'){if(name==='808 Sub')return new M.Bass808();if(name==='Reese')return new M.BassReese();
if(name==='Acid 303')return new M.BassAcid();if(name==='Upright Jazz')return new M.BassUpright();
if(name==='Sine Sub')return new M.BassSineSub()}
if(cat==='synth'){if(name==='Orriphael Prime')return new M.OrriphaelPrime();
if(name==='Seraph FM')return new M.SeraphFM();if(name==='Solaris Bass')return new M.SolarisBass();
if(name==='Violet Flame')return new M.VioletFlame();if(name==='Golden Pad')return new M.GoldenPad();
if(name==='Granular Cloud')return new M.GranularCloud();if(name==='Modular Spiral')return new M.ModularSpiral();
if(name==='Vocoder')return new M.VocoderSynth();if(name==='Sacred Geometry')return new M.SacredGeometrySynth();
if(name==='Chakra Oscillator')return new M.ChakraOscillator();if(name==='Arp-Angel')return new M.ArpAngel()}
return null}};
console.log('[Orriphael] Instrument library loaded');
})();
