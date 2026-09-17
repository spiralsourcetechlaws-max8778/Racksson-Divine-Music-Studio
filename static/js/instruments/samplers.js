(function () {
  'use strict';
  const Ctx = () => window.Orriphael.ctx;
  const Out = () => (window.Orriphael && window.Orriphael.master) || Ctx().destination;

  class CosmicSampler {
    constructor(){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.8;this.output.connect(Out());
      this.buffers=new Map();this.pitchMap=new Map();this.rootNote=60;}
    async load(name,url){const ctx=Ctx();
      try{const r=await fetch(url);const a=await r.arrayBuffer();const b=await ctx.decodeAudioData(a);this.buffers.set(name,b);return b;}
      catch(e){console.warn('load failed',name,e);return null;}}
    mapNote(n,b){this.pitchMap.set(n,b);}
    play(name,freq=null,vel=0.9,when=null){const ctx=Ctx();const b=this.buffers.get(name);if(!b)return null;
      const s=ctx.createBufferSource();s.buffer=b;
      if(freq){const semi=12*Math.log2(freq/261.63);s.playbackRate.value=Math.pow(2,semi/12);}
      const g=ctx.createGain();g.gain.value=vel;s.connect(g);g.connect(this.output);s.start(when??ctx.currentTime);
      return {src:s,g,freq};}
    playNote(freq,vel=0.9){if(this.pitchMap.size){const notes=[...this.pitchMap.keys()].sort((a,b)=>a-b);
      const note=notes[Math.floor(notes.length/2)];return this.play(this.pitchMap.get(note),freq,vel);}
      const first=this.buffers.keys().next().value;if(first)return this.play(first,freq,vel);return null;}
    noteOn(freq,vel){return this.playNote(freq,vel);}
    noteOff(v){if(!v)return;const t=Ctx().currentTime;v.g.gain.cancelScheduledValues(t);v.g.gain.setValueAtTime(v.g.gain.value,t);
      v.g.gain.exponentialRampToValueAtTime(0.0001,t+0.15);setTimeout(()=>{try{v.src.stop();}catch(e){}},200);}
  }
  const VOWELS = {Aah:[800,1150,2900,3900],Ooh:[300,870,2240,3200],Eeh:[400,2000,2550,3500],Mmm:[300,900,2200,3000]};
  class DivineChoir {
    constructor(vowel='Aah'){const ctx=Ctx();this.output=ctx.createGain();this.output.gain.value=0.55;this.output.connect(Out());
      this.vowel=vowel;this.ensemble=6;}
    setVowel(v){if(VOWELS[v])this.vowel=v;} setEnsemble(n){this.ensemble=Math.max(1,Math.min(12,n|0));}
    noteOn(freq,vel=0.7){const ctx=Ctx();const amp=ctx.createGain();amp.gain.value=0.0001;
      const formants=VOWELS[this.vowel];const oscs=[];
      for(let i=0;i<this.ensemble;i++){const o=ctx.createOscillator();o.type='sawtooth';o.frequency.value=freq;
        o.detune.value=(Math.random()-0.5)*25;let prev=o;
        formants.forEach((f,j)=>{const bp=ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.value=f;bp.Q.value=8;
          const g=ctx.createGain();g.gain.value=(0.6/(j+1))/this.ensemble;prev.connect(bp);bp.connect(g);prev=g;});
        prev.connect(amp);o.start();oscs.push(o);}
      amp.connect(this.output);amp.gain.linearRampToValueAtTime(vel,ctx.currentTime+0.35);
      return {amp,oscs,freq};}
    noteOff(v){if(!v)return;const t=Ctx().currentTime;v.amp.gain.cancelScheduledValues(t);v.amp.gain.setValueAtTime(v.amp.gain.value,t);
      v.amp.gain.exponentialRampToValueAtTime(0.0001,t+0.6);setTimeout(()=>v.oscs.forEach(o=>{try{o.stop();}catch(e){}}),700);}
  }
  window.OrriphaelSamplers = { CosmicSampler, DivineChoir, VOWELS };
})();
