(function () {
  'use strict';
  const Ctx = () => window.Orriphael.ctx;
  const Out = () => (window.Orriphael && window.Orriphael.master) || Ctx().destination;

  function brassVoice(out, freq, vel, spec) {
    const ctx = Ctx();
    const carrier = ctx.createOscillator(); carrier.type='sawtooth'; carrier.frequency.value = freq;
    const mod = ctx.createOscillator(); mod.type='sine'; mod.frequency.value = freq * spec.modRatio;
    const mg = ctx.createGain(); mg.gain.value = freq * spec.modIndex;
    mod.connect(mg); mg.connect(carrier.frequency);
    const filter = ctx.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value = freq*6+400; filter.Q.value = spec.q||2;
    const formant = ctx.createBiquadFilter(); formant.type='peaking'; formant.frequency.value = spec.formant||1800; formant.Q.value=1.2; formant.gain.value=spec.formantGain||6;
    const amp = ctx.createGain(); amp.gain.value = 0.0001;
    carrier.connect(filter); filter.connect(formant); formant.connect(amp); amp.connect(out);
    const vib = ctx.createOscillator(); vib.frequency.value = 5;
    const vg = ctx.createGain(); vg.gain.value = freq * 0.003;
    vib.connect(vg); vg.connect(carrier.detune); vib.start();
    carrier.start(); mod.start();
    amp.gain.linearRampToValueAtTime(vel, ctx.currentTime + 0.05);
    return { amp, freq, stop: () => { try{carrier.stop();mod.stop();vib.stop();}catch(e){} } };
  }
  function reedVoice(out, freq, vel, spec) {
    const ctx = Ctx();
    const o1 = ctx.createOscillator(); o1.type='sawtooth'; o1.frequency.value = freq;
    const o2 = ctx.createOscillator(); o2.type='square'; o2.frequency.value = freq; o2.detune.value = -3;
    const g1 = ctx.createGain(); g1.gain.value=0.6;
    const g2 = ctx.createGain(); g2.gain.value=0.3;
    const f1 = ctx.createBiquadFilter(); f1.type='peaking'; f1.frequency.value=spec.f1; f1.Q.value=4; f1.gain.value=10;
    const f2 = ctx.createBiquadFilter(); f2.type='peaking'; f2.frequency.value=spec.f2; f2.Q.value=3; f2.gain.value=6;
    const lp = ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=8000;
    const amp = ctx.createGain(); amp.gain.value=0.0001;
    o1.connect(g1); o2.connect(g2); g1.connect(f1); g2.connect(f1); f1.connect(f2); f2.connect(lp); lp.connect(amp); amp.connect(out);
    const vib = ctx.createOscillator(); vib.frequency.value=5;
    const vg = ctx.createGain(); vg.gain.value=freq*0.004; vib.connect(vg); vg.connect(o1.detune); vg.connect(o2.detune); vib.start();
    o1.start(); o2.start();
    amp.gain.linearRampToValueAtTime(vel, ctx.currentTime + 0.04);
    return { amp, freq, stop:()=>{try{o1.stop();o2.stop();vib.stop();}catch(e){}} };
  }
  function fluteVoice(out, freq, vel, spec) {
    const ctx = Ctx();
    const o = ctx.createOscillator(); o.type='triangle'; o.frequency.value = freq;
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = nb.getChannelData(0); for (let i=0;i<nd.length;i++) nd[i]=Math.random()*2-1;
    const noise = ctx.createBufferSource(); noise.buffer=nb; noise.loop=true;
    const nbp = ctx.createBiquadFilter(); nbp.type='bandpass'; nbp.frequency.value=freq*3; nbp.Q.value=6;
    const ng = ctx.createGain(); ng.gain.value=spec.air||0.15;
    const fm = ctx.createBiquadFilter(); fm.type='peaking'; fm.frequency.value=spec.formant||2500; fm.Q.value=2; fm.gain.value=4;
    const amp = ctx.createGain(); amp.gain.value=0.0001;
    o.connect(fm); noise.connect(nbp); nbp.connect(ng); ng.connect(fm); fm.connect(amp); amp.connect(out);
    const vib = ctx.createOscillator(); vib.frequency.value=5.5;
    const vg = ctx.createGain(); vg.gain.value=freq*0.005; vib.connect(vg); vg.connect(o.detune); vib.start();
    o.start(); noise.start();
    amp.gain.linearRampToValueAtTime(vel, ctx.currentTime+0.06);
    return { amp, freq, stop:()=>{try{o.stop();noise.stop();vib.stop();}catch(e){}} };
  }

  const SPECS = {
    Trumpet:{engine:'brass',modRatio:2,modIndex:1.5,formant:1800,q:2,vol:0.55},
    Trombone:{engine:'brass',modRatio:2,modIndex:1.2,formant:1100,q:2,vol:0.6},
    'French Horn':{engine:'brass',modRatio:2,modIndex:0.8,formant:800,q:1.5,vol:0.6},
    Tuba:{engine:'brass',modRatio:2,modIndex:0.7,formant:500,q:1.5,vol:0.65},
    Flugelhorn:{engine:'brass',modRatio:2,modIndex:1.1,formant:1400,q:2,vol:0.55},
    Cornet:{engine:'brass',modRatio:2,modIndex:1.4,formant:1700,q:2,vol:0.55},
    Euphonium:{engine:'brass',modRatio:2,modIndex:1.0,formant:900,q:1.8,vol:0.6},
    Bugle:{engine:'brass',modRatio:2,modIndex:1.3,formant:1600,q:2,vol:0.55},
    Flute:{engine:'flute',formant:2500,air:0.15,vol:0.5},
    Piccolo:{engine:'flute',formant:3200,air:0.12,vol:0.5},
    Clarinet:{engine:'reed',f1:1500,f2:2500,vol:0.55},
    Oboe:{engine:'reed',f1:1400,f2:3000,vol:0.55},
    Bassoon:{engine:'reed',f1:500,f2:1200,vol:0.6},
    'Alto Sax':{engine:'reed',f1:1100,f2:2000,vol:0.6},
    'Tenor Sax':{engine:'reed',f1:900,f2:1700,vol:0.6},
    'Bari Sax':{engine:'reed',f1:700,f2:1400,vol:0.65},
    Recorder:{engine:'flute',formant:2200,air:0.2,vol:0.45},
    'Pan Flute':{engine:'flute',formant:2000,air:0.3,vol:0.5},
    Shakuhachi:{engine:'flute',formant:1600,air:0.35,vol:0.5},
    Ocarina:{engine:'flute',formant:1200,air:0.2,vol:0.45}
  };

  class BrassWindInstrument {
    constructor(name) {
      const ctx = Ctx();
      this.name = name;
      this.spec = SPECS[name] || SPECS.Trumpet;
      this.output = ctx.createGain();
      this.output.gain.value = this.spec.vol;
      this.output.connect(Out());
    }
    applyPreset(n) { if (SPECS[n]) { this.spec = SPECS[n]; this.name = n; this.output.gain.value = this.spec.vol; } }
    noteOn(freq, vel = 0.9) {
      if (this.spec.engine === 'brass') return brassVoice(this.output, freq, vel, this.spec);
      if (this.spec.engine === 'reed')  return reedVoice(this.output, freq, vel, this.spec);
      return fluteVoice(this.output, freq, vel, this.spec);
    }
    noteOff(v) {
      if (!v) return;
      const t = Ctx().currentTime;
      v.amp.gain.cancelScheduledValues(t);
      v.amp.gain.setValueAtTime(v.amp.gain.value, t);
      v.amp.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      setTimeout(() => v.stop?.(), 300);
    }
  }
  window.OrriphaelBrass = { BrassWindInstrument, SPECS, ALL_NAMES: Object.keys(SPECS) };
})();
