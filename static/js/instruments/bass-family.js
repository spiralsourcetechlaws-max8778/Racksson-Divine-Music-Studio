(function () {
  'use strict';
  const Ctx = () => window.Orriphael.ctx;
  const Out = () => (window.Orriphael && window.Orriphael.master) || Ctx().destination;

  class Bass808 {
    constructor(){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.85;this.output.connect(Out());}
    noteOn(freq,vel=1){const ctx=Ctx();const t=ctx.currentTime;
      const o=ctx.createOscillator();o.type='sine';
      o.frequency.setValueAtTime(freq*1.6,t);o.frequency.exponentialRampToValueAtTime(freq,t+0.06);
      const g=ctx.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vel,t+0.005);
      g.gain.exponentialRampToValueAtTime(0.0001,t+1.2);
      o.connect(g);g.connect(this.output);o.start(t);o.stop(t+1.3);
      return {o,g,freq};}
    noteOff(v){if(!v)return;setTimeout(()=>{try{v.o.stop();}catch(e){}},100);}
  }
  class Bass909 {
    constructor(){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.8;this.output.connect(Out());}
    noteOn(freq,vel=0.9){const ctx=Ctx();const t=ctx.currentTime;
      const o=ctx.createOscillator();o.type='sawtooth';o.frequency.value=freq;
      const o2=ctx.createOscillator();o2.type='square';o2.frequency.value=freq;o2.detune.value=-10;
      const filter=ctx.createBiquadFilter();filter.type='lowpass';
      filter.frequency.setValueAtTime(300,t);filter.frequency.exponentialRampToValueAtTime(1800,t+0.08);
      filter.frequency.exponentialRampToValueAtTime(300,t+0.5);filter.Q.value=6;
      const g=ctx.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vel,t+0.005);
      g.gain.exponentialRampToValueAtTime(0.0001,t+0.7);
      o.connect(filter);o2.connect(filter);filter.connect(g);g.connect(this.output);
      o.start();o2.start();o.stop(t+0.75);o2.stop(t+0.75);
      return {o,o2,g,freq};}
    noteOff(){}
  }
  class BassReese {
    constructor(){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.7;this.output.connect(Out());this.detune=18;}
    setDetune(d){this.detune=d;}
    noteOn(freq,vel=0.85){const ctx=Ctx();const t=ctx.currentTime;
      const o1=ctx.createOscillator();o1.type='sawtooth';o1.frequency.value=freq;o1.detune.value=this.detune;
      const o2=ctx.createOscillator();o2.type='sawtooth';o2.frequency.value=freq;o2.detune.value=-this.detune;
      const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=800;filter.Q.value=4;
      const g=ctx.createGain();g.gain.value=0.0001;
      o1.connect(filter);o2.connect(filter);filter.connect(g);g.connect(this.output);
      o1.start();o2.start();g.gain.linearRampToValueAtTime(vel,t+0.02);
      return {o1,o2,g,filter,freq};}
    noteOff(v){if(!v)return;const t=Ctx().currentTime;v.g.gain.cancelScheduledValues(t);v.g.gain.setValueAtTime(v.g.gain.value,t);
      v.g.gain.exponentialRampToValueAtTime(0.0001,t+0.15);setTimeout(()=>{try{v.o1.stop();v.o2.stop();}catch(e){}},200);}
  }
  class BassAcid {
    constructor(){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.7;this.output.connect(Out());
      this.envMod=3200;this.reso=12;this.decay=0.3;}
    setEnvMod(v){this.envMod=v;} setReso(v){this.reso=v;} setDecay(v){this.decay=v;}
    noteOn(freq,vel=0.85){const ctx=Ctx();const t=ctx.currentTime;
      const o=ctx.createOscillator();o.type='sawtooth';o.frequency.value=freq;
      const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.Q.value=this.reso;
      filter.frequency.setValueAtTime(200,t);filter.frequency.linearRampToValueAtTime(200+this.envMod,t+0.005);
      filter.frequency.exponentialRampToValueAtTime(200,t+this.decay);
      const g=ctx.createGain();g.gain.value=0.0001;
      o.connect(filter);filter.connect(g);g.connect(this.output);o.start();
      g.gain.linearRampToValueAtTime(vel,t+0.005);g.gain.exponentialRampToValueAtTime(0.0001,t+this.decay+0.1);
      return {o,g,filter,freq};}
    noteOff(v){if(!v)return;setTimeout(()=>{try{v.o.stop();}catch(e){}},400);}
  }
  class BassUpright {
    constructor(){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.75;this.output.connect(Out());}
    noteOn(freq,vel=0.85){const ctx=Ctx();const t=ctx.currentTime;
      const o=ctx.createOscillator();o.type='triangle';o.frequency.value=freq;
      const o2=ctx.createOscillator();o2.type='sine';o2.frequency.value=freq*0.5;
      const n=ctx.createBufferSource();
      const b=ctx.createBuffer(1,ctx.sampleRate*0.05,ctx.sampleRate);
      const d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.exp(-i/(d.length*0.1));
      n.buffer=b;const ng=ctx.createGain();ng.gain.value=0.3;
      const g=ctx.createGain();g.gain.value=0.0001;
      const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=2000;filter.Q.value=1;
      o.connect(filter);o2.connect(filter);n.connect(ng);ng.connect(filter);
      filter.connect(g);g.connect(this.output);o.start();o2.start();n.start();
      g.gain.linearRampToValueAtTime(vel,t+0.008);g.gain.exponentialRampToValueAtTime(0.0001,t+2.0);
      return {o,o2,g,freq};}
    noteOff(v){if(!v)return;const t=Ctx().currentTime;v.g.gain.cancelScheduledValues(t);v.g.gain.setValueAtTime(v.g.gain.value,t);
      v.g.gain.exponentialRampToValueAtTime(0.0001,t+0.15);setTimeout(()=>{try{v.o.stop();v.o2.stop();}catch(e){}},200);}
  }
  class BassSineSub {
    constructor(){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.9;this.output.connect(Out());}
    noteOn(freq,vel=1){const ctx=Ctx();const t=ctx.currentTime;
      const o=ctx.createOscillator();o.type='sine';o.frequency.value=freq;
      const g=ctx.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vel,t+0.02);
      o.connect(g);g.connect(this.output);o.start();
      return {o,g,freq};}
    noteOff(v){if(!v)return;const t=Ctx().currentTime;v.g.gain.cancelScheduledValues(t);v.g.gain.setValueAtTime(v.g.gain.value,t);
      v.g.gain.exponentialRampToValueAtTime(0.0001,t+0.15);setTimeout(()=>{try{v.o.stop();}catch(e){}},200);}
  }
  window.OrriphaelBass = { Bass808, Bass909, BassReese, BassAcid, BassUpright, BassSineSub,
    ALL: ['808 Sub','909 Bass','Reese','Acid 303','Upright Jazz','Sine Sub'] };
})();
