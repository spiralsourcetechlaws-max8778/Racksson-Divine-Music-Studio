(function () {
  'use strict';
  const Ctx = () => window.Orriphael.ctx;
  const Out = () => (window.Orriphael && window.Orriphael.master) || Ctx().destination;

  class VioletFlame {
    constructor(){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.55;this.output.connect(Out());
      this.filter=ctx.createBiquadFilter();this.filter.type='lowpass';this.filter.frequency.value=4000;this.filter.Q.value=2;this.filter.connect(this.output);
      this.detuneSpread=18;this.voicesPerNote=7;}
    setCutoff(f){this.filter.frequency.value=f;} setQ(q){this.filter.Q.value=q;} setDetune(d){this.detuneSpread=d;} setVoices(n){this.voicesPerNote=Math.max(1,Math.min(9,n|0));}
    noteOn(freq,vel=0.85){const ctx=Ctx();const amp=ctx.createGain();amp.gain.value=0.0001;const oscs=[];
      const n=this.voicesPerNote;
      for(let i=0;i<n;i++){const o=ctx.createOscillator();o.type='sawtooth';o.frequency.value=freq;
        o.detune.value=((i-(n-1)/2)/Math.max(1,(n-1)/2))*this.detuneSpread;
        const g=ctx.createGain();g.gain.value=1/n;o.connect(g);g.connect(amp);o.start();oscs.push(o);}
      amp.connect(this.filter);amp.gain.linearRampToValueAtTime(vel,ctx.currentTime+0.02);
      return {amp,oscs,freq};}
    noteOff(v){if(!v)return;const t=Ctx().currentTime;v.amp.gain.cancelScheduledValues(t);v.amp.gain.setValueAtTime(v.amp.gain.value,t);
      v.amp.gain.exponentialRampToValueAtTime(0.0001,t+0.25);setTimeout(()=>v.oscs.forEach(o=>{try{o.stop();}catch(e){}}),300);}
  }
  class GoldenPad {
    constructor(){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.5;this.output.connect(Out());
      this.lfo=ctx.createOscillator();this.lfo.frequency.value=0.15;this.lfoGain=ctx.createGain();this.lfoGain.gain.value=3;
      this.lfo.connect(this.lfoGain);this.lfo.start();
      this.harmonics=[1,2,3,4,5,6,8];this.gains=[1,0.55,0.35,0.22,0.14,0.09,0.05];}
    noteOn(freq,vel=0.7){const ctx=Ctx();const amp=ctx.createGain();amp.gain.value=0.0001;
      const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=3500;const oscs=[];
      this.harmonics.forEach((h,i)=>{const o=ctx.createOscillator();o.type='sine';o.frequency.value=freq*h;
        const g=ctx.createGain();g.gain.value=this.gains[i];this.lfoGain.connect(o.detune);o.connect(g);g.connect(filter);o.start();oscs.push(o);});
      filter.connect(amp);amp.connect(this.output);amp.gain.linearRampToValueAtTime(vel,ctx.currentTime+1.2);
      return {amp,oscs,freq};}
    noteOff(v){if(!v)return;const t=Ctx().currentTime;v.amp.gain.cancelScheduledValues(t);v.amp.gain.setValueAtTime(v.amp.gain.value,t);
      v.amp.gain.exponentialRampToValueAtTime(0.0001,t+1.8);setTimeout(()=>v.oscs.forEach(o=>{try{o.stop();}catch(e){}}),2000);}
  }
  class GranularCloud {
    constructor(){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.45;this.output.connect(Out());
      this.grainSize=0.08;this.density=30;this.spread=0.4;this.active=false;}
    setGrainSize(s){this.grainSize=s;} setDensity(d){this.density=d;} setSpread(s){this.spread=s;}
    _playGrain(freq,vel,when){const ctx=Ctx();const o=ctx.createOscillator();o.type='sine';
      o.frequency.value=freq*(1+(Math.random()-0.5)*this.spread);
      const g=ctx.createGain();const dur=this.grainSize;
      g.gain.setValueAtTime(0,when);g.gain.linearRampToValueAtTime(vel*0.5,when+dur*0.2);g.gain.linearRampToValueAtTime(0,when+dur);
      o.connect(g);g.connect(this.output);o.start(when);o.stop(when+dur+0.02);}
    noteOn(freq,vel=0.7){this.active=true;const ctx=Ctx();this._freq=freq;this._vel=vel;this._nextGrain=ctx.currentTime;
      const self=this;const tick=()=>{if(!self.active)return;const now=ctx.currentTime;
        while(self._nextGrain<now+0.1){self._playGrain(self._freq,self._vel,self._nextGrain);self._nextGrain+=1/self.density;}
        setTimeout(tick,30);};tick();return {freq,amp:{gain:{value:1}}};}
    noteOff(){this.active=false;}
  }
  class ModularSpiral {
    constructor(){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.5;this.output.connect(Out());}
    noteOn(freq,vel=0.75){const ctx=Ctx();const amp=ctx.createGain();amp.gain.value=0.0001;
      const fib=[1,1,2,3,5,8,13,21];const oscs=[];
      fib.forEach((f,i)=>{const o=ctx.createOscillator();o.type='triangle';o.frequency.value=freq*(f/4);
        const g=ctx.createGain();g.gain.value=0.6/(i+1);
        const phase=(i*0.6180339887)%1;const delay=ctx.createDelay(0.5);delay.delayTime.value=phase*0.05;
        o.connect(delay);delay.connect(g);g.connect(amp);o.start();oscs.push(o);});
      amp.connect(this.output);amp.gain.linearRampToValueAtTime(vel,ctx.currentTime+0.6);
      return {amp,oscs,freq};}
    noteOff(v){if(!v)return;const t=Ctx().currentTime;v.amp.gain.cancelScheduledValues(t);v.amp.gain.setValueAtTime(v.amp.gain.value,t);
      v.amp.gain.exponentialRampToValueAtTime(0.0001,t+1.2);setTimeout(()=>v.oscs.forEach(o=>{try{o.stop();}catch(e){}}),1400);}
  }
  class ArpAngel {
    constructor(){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.55;this.output.connect(Out());
      this.rate=4;this.mode='up';this.stepIndex=0;this.interval=null;this.octaves=2;this.held=[];this.synths=null;}
    setRate(n){this.rate=n;} setMode(m){this.mode=m;} setOctaves(o){this.octaves=o;} setSynth(s){this.synths=s;}
    _scheduleTick(){if(this.interval)clearInterval(this.interval);
      const bpm=window.Orriphael.bpm;const sec=60/bpm/this.rate;
      this.interval=setInterval(()=>this._tick(),sec*1000);}
    _tick(){if(!this.held.length||!this.synths)return;const seq=this._buildSequence();if(!seq.length)return;
      const f=seq[this.stepIndex%seq.length];this.stepIndex++;
      const v=this.synths.noteOn(f,0.75);setTimeout(()=>this.synths.noteOff(v),60/window.Orriphael.bpm*800*0.4);}
    _buildSequence(){const base=this.held.slice().sort((a,b)=>a-b);let s=[];
      for(let o=0;o<this.octaves;o++)s.push(...base.map(f=>f*Math.pow(2,o)));
      if(this.mode==='down')s=s.reverse();
      else if(this.mode==='updown')s=[...s,...s.slice(1,-1).reverse()];
      else if(this.mode==='random')s=s.sort(()=>Math.random()-0.5);
      return s;}
    noteOn(f){if(!this.held.includes(f))this.held.push(f);if(!this.interval)this._scheduleTick();}
    noteOff(f){this.held=this.held.filter(x=>x!==f);if(!this.held.length&&this.interval){clearInterval(this.interval);this.interval=null;this.stepIndex=0;}}
    stop(){if(this.interval)clearInterval(this.interval);this.interval=null;this.held=[];}
  }
  class VocoderSynth {
    constructor(){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.6;this.output.connect(Out());
      this.bands=[200,400,800,1200,2000,3200,5000,7000];}
    noteOn(freq,vel=0.7){const ctx=Ctx();const c=ctx.createOscillator();c.type='sawtooth';c.frequency.value=freq;
      const amp=ctx.createGain();amp.gain.value=0.0001;let prev=c;
      this.bands.forEach(f=>{const bp=ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.value=f;bp.Q.value=8;
        const g=ctx.createGain();g.gain.value=0.4;prev.connect(bp);bp.connect(g);prev=g;});
      prev.connect(amp);amp.connect(this.output);c.start();amp.gain.linearRampToValueAtTime(vel,ctx.currentTime+0.05);
      return {amp,carrier:c,freq};}
    noteOff(v){if(!v)return;const t=Ctx().currentTime;v.amp.gain.cancelScheduledValues(t);v.amp.gain.setValueAtTime(v.amp.gain.value,t);
      v.amp.gain.exponentialRampToValueAtTime(0.0001,t+0.15);setTimeout(()=>{try{v.carrier.stop();}catch(e){}},200);}
  }
  const CHAKRA_TONES = {'Root 139':139.0,'Sacral 417':417.0,'Solar 528':528.0,'Heart 639':639.0,
    'Throat 741':741.0,'Third Eye 852':852.0,'Crown 963':963.0,'A=432':432.0};
  class ChakraOscillator {
    constructor(){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.6;this.output.connect(Out());
      this.voices=new Map();}
    play(name,vel=0.7){const f=CHAKRA_TONES[name];if(!f)return;this.stop(name);
      const ctx=Ctx();const o=ctx.createOscillator();o.type='sine';o.frequency.value=f;
      const g=ctx.createGain();g.gain.value=0.0001;o.connect(g);g.connect(this.output);o.start();
      g.gain.linearRampToValueAtTime(vel,ctx.currentTime+0.3);this.voices.set(name,{o,g});}
    stop(name){const v=this.voices.get(name);if(!v)return;const c=Ctx();
      v.g.gain.cancelScheduledValues(c.currentTime);v.g.gain.linearRampToValueAtTime(0.0001,c.currentTime+0.4);
      setTimeout(()=>{try{v.o.stop();}catch(e){}this.voices.delete(name);},500);}
    stopAll(){[...this.voices.keys()].forEach(k=>this.stop(k));}
    get tones(){return CHAKRA_TONES;}}
  class SacredGeometrySynth {
    constructor(){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.5;this.output.connect(Out());
      this.lfos=[];
      for(let i=1;i<=3;i++){const l=ctx.createOscillator();l.type='sine';l.frequency.value=0.1*i*1.618;
        const g=ctx.createGain();g.gain.value=2+i*3;l.connect(g);l.start();this.lfos.push(g);}}
    noteOn(freq,vel=0.7){const ctx=Ctx();const amp=ctx.createGain();amp.gain.value=0.0001;
      const parts=[1,1.618,2.618,4.236,6.854];const oscs=[];
      parts.forEach((p,i)=>{const o=ctx.createOscillator();o.type='sine';o.frequency.value=freq*p;
        const g=ctx.createGain();g.gain.value=0.6/(i+1);this.lfos.forEach(l=>l.connect(o.detune));
        o.connect(g);g.connect(amp);o.start();oscs.push(o);});
      amp.connect(this.output);amp.gain.linearRampToValueAtTime(vel,ctx.currentTime+0.4);
      return {amp,oscs,freq};}
    noteOff(v){if(!v)return;const t=Ctx().currentTime;v.amp.gain.cancelScheduledValues(t);v.amp.gain.setValueAtTime(v.amp.gain.value,t);
      v.amp.gain.exponentialRampToValueAtTime(0.0001,t+1.5);setTimeout(()=>v.oscs.forEach(o=>{try{o.stop();}catch(e){}}),1700);}
  }
  window.OrriphaelSynthsExtra = { VioletFlame, GoldenPad, GranularCloud, ModularSpiral, ArpAngel, VocoderSynth, ChakraOscillator, SacredGeometrySynth, CHAKRA_TONES,
    ALL: ['Violet Flame','Golden Pad','Granular Cloud','Modular Spiral','Arp-Angel','Vocoder','Chakra Oscillator','Sacred Geometry'] };
})();
