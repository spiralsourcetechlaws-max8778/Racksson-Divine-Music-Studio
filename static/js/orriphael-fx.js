(function(){
'use strict';
const Ctx=()=>window.Orriphael.ctx;
function makeDist(a){const k=a*100+1,n=1024,c=new Float32Array(n);
for(let i=0;i<n;i++){const x=i*2/n-1;c[i]=((3+k)*x*20*Math.PI/180)/(Math.PI+k*Math.abs(x))}return c}
class FilterFX{constructor(p={}){const c=Ctx();this.input=c.createGain();this.output=c.createGain();
this.f1=c.createBiquadFilter();this.f2=c.createBiquadFilter();
this.f1.type=this.f2.type=p.type||'lowpass';
this.f1.frequency.value=this.f2.frequency.value=p.freq||12000;this.f1.Q.value=p.q||.7;
this.input.connect(this.f1);this.f1.connect(this.f2);this.f2.connect(this.output)}
setParam(n,v){if(n==='freq'){this.f1.frequency.value=v;this.f2.frequency.value=v}
else if(n==='q')this.f1.Q.value=v;else if(n==='type'){this.f1.type=this.f2.type=v}}}
class Eq3FX{constructor(){const c=Ctx();this.input=c.createGain();this.output=c.createGain();
this.low=c.createBiquadFilter();this.low.type='lowshelf';this.low.frequency.value=200;
this.mid=c.createBiquadFilter();this.mid.type='peaking';this.mid.frequency.value=1000;this.mid.Q.value=1;
this.high=c.createBiquadFilter();this.high.type='highshelf';this.high.frequency.value=4000;
this.input.connect(this.low);this.low.connect(this.mid);this.mid.connect(this.high);this.high.connect(this.output)}
setParam(n,v){if(this[n])this[n].gain.value=v}}
class CompFX{constructor(){const c=Ctx();this.input=c.createGain();this.output=c.createGain();
this.comp=c.createDynamicsCompressor();this.input.connect(this.comp);this.comp.connect(this.output)}
setParam(n,v){if(this.comp[n])this.comp[n].value=v}}
class DistFX{constructor(p={}){const c=Ctx();this.input=c.createGain();this.output=c.createGain();
this.shaper=c.createWaveShaper();this.shaper.curve=makeDist(p.amount||.4);this.shaper.oversample='4x';
this.tone=c.createBiquadFilter();this.tone.type='lowpass';this.tone.frequency.value=8000;
this.post=c.createGain();this.post.gain.value=.7;
this.input.connect(this.shaper);this.shaper.connect(this.tone);this.tone.connect(this.post);this.post.connect(this.output)}
setParam(n,v){if(n==='amount')this.shaper.curve=makeDist(v);
else if(n==='tone')this.tone.frequency.value=v;else if(n==='level')this.post.gain.value=v}}
class ChorusFX{constructor(){const c=Ctx();this.input=c.createGain();this.output=c.createGain();
this.d1=c.createDelay(.05);this.d1.delayTime.value=.020;
this.d2=c.createDelay(.05);this.d2.delayTime.value=.024;
this.lfo=c.createOscillator();this.lfo.frequency.value=.6;
this.lg=c.createGain();this.lg.gain.value=.003;this.lfo.connect(this.lg);
this.lg.connect(this.d1.delayTime);this.lg.connect(this.d2.delayTime);
this.mix=c.createGain();this.mix.gain.value=.5;
this.input.connect(this.d1);this.input.connect(this.d2);
this.d1.connect(this.mix);this.d2.connect(this.mix);
this.input.connect(this.output);this.mix.connect(this.output);this.lfo.start()}
setParam(n,v){if(n==='rate')this.lfo.frequency.value=v;
else if(n==='depth')this.lg.gain.value=v*.01;else if(n==='mix')this.mix.gain.value=v}}
class FlangerFX{constructor(){const c=Ctx();this.input=c.createGain();this.output=c.createGain();
this.delay=c.createDelay(.02);this.delay.delayTime.value=.002;
this.fb=c.createGain();this.fb.gain.value=.6;
this.lfo=c.createOscillator();this.lfo.frequency.value=.3;
this.lg=c.createGain();this.lg.gain.value=.0015;this.lfo.connect(this.lg);this.lg.connect(this.delay.delayTime);
this.input.connect(this.delay);this.delay.connect(this.fb);this.fb.connect(this.delay);
this.delay.connect(this.output);this.input.connect(this.output);this.lfo.start()}
setParam(n,v){if(n==='rate')this.lfo.frequency.value=v;
else if(n==='depth')this.lg.gain.value=v*.005;else if(n==='feedback')this.fb.gain.value=v}}
class PhaserFX{constructor(stages=6){const c=Ctx();this.input=c.createGain();this.output=c.createGain();
this.stages=[];const F=[200,400,800,1600,3200,6400];let prev=this.input;
for(let i=0;i<stages;i++){const ap=c.createBiquadFilter();ap.type='allpass';
ap.frequency.value=F[i]||1000;ap.Q.value=.7;prev.connect(ap);prev=ap;this.stages.push(ap)}
prev.connect(this.output);this.input.connect(this.output);
this.lfo=c.createOscillator();this.lfo.frequency.value=.5;
this.lg=c.createGain();this.lg.gain.value=600;this.lfo.connect(this.lg);
this.stages.forEach(s=>this.lg.connect(s.frequency));this.lfo.start()}
setParam(n,v){if(n==='rate')this.lfo.frequency.value=v;else if(n==='depth')this.lg.gain.value=v*1500}}
class BitcrusherFX{constructor(){const c=Ctx();this.input=c.createGain();this.output=c.createGain();
this.bits=8;this.shaper=c.createWaveShaper();this.shaper.curve=this._curve(this.bits);
this.input.connect(this.shaper);this.shaper.connect(this.output)}
_curve(bits){const steps=Math.pow(2,bits),n=4096,c=new Float32Array(n);
for(let i=0;i<n;i++){const x=i/n*2-1;c[i]=Math.round(x*steps)/steps}return c}
setParam(n,v){if(n==='bits'){this.bits=Math.max(1,Math.min(16,v|0));this.shaper.curve=this._curve(this.bits)}}}
const FX={filter:FilterFX,eq:Eq3FX,comp:CompFX,dist:DistFX,chorus:ChorusFX,
flanger:FlangerFX,phaser:PhaserFX,bitcrush:BitcrusherFX};
class FXRack{constructor(dest){const c=Ctx();this.input=c.createGain();this.output=c.createGain();
this.slotCount=8;this.slots=new Array(8).fill(null);
this.input.connect(this.output);this.output.connect(dest)}
insert(i,type,p={}){const Cls=FX[type];if(!Cls)return null;this.remove(i);
const fx=new Cls(p);fx._type=type;this.slots[i]=fx;this._rewire();return fx}
remove(i){const f=this.slots[i];if(!f)return;
try{f.input.disconnect();f.output.disconnect()}catch(e){};this.slots[i]=null;this._rewire()}
_rewire(){try{this.input.disconnect()}catch(e){}
this.slots.forEach(s=>{if(s)try{s.output.disconnect()}catch(e){}});
let prev=this.input;this.slots.forEach(s=>{if(s){prev.connect(s.input);prev=s.output}});
prev.connect(this.output)}
setParam(i,n,v){const f=this.slots[i];if(f)f.setParam(n,v)}}
window.OrriphaelFX={...FX,FXRack,FX_TYPES:FX};
console.log('[Orriphael] FX module loaded');
})();
