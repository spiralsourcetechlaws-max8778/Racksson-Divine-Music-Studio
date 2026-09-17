(function () {
  'use strict';
  const Ctx = () => window.Orriphael.ctx;
  const Out = () => (window.Orriphael && window.Orriphael.master) || Ctx().destination;

  function buildVoice(spec, freq, vel, out) {
    const ctx = Ctx();
    const amp = ctx.createGain(); amp.gain.value = 0.0001;
    const filter = ctx.createBiquadFilter();
    filter.type = spec.filterType || 'lowpass';
    filter.frequency.value = spec.cutoff || 8000;
    filter.Q.value = spec.q || 0.7;

    (spec.partials || []).forEach(p => {
      const o = ctx.createOscillator();
      o.type = p.wave || 'sine';
      o.frequency.value = freq * p.ratio;
      o.detune.value = p.detune || 0;
      const g = ctx.createGain();
      const decayTime = (spec.decay || 2) / (p.decayDiv || 1);
      g.gain.setValueAtTime(p.gain * vel, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + decayTime);
      o.connect(g); g.connect(filter);
      o.start(); o.stop(ctx.currentTime + decayTime + 0.1);
    });

    if (spec.noise) {
      const nb = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate);
      const nd = nb.getChannelData(0);
      for (let i=0; i<nd.length; i++) nd[i] = (Math.random()*2-1) * Math.exp(-i/(nd.length*0.15));
      const n = ctx.createBufferSource(); n.buffer = nb;
      const ng = ctx.createGain(); ng.gain.value = spec.noise;
      n.connect(ng); ng.connect(filter); n.start();
    }

    filter.connect(amp); amp.connect(out);
    const t = ctx.currentTime;
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(vel, t + (spec.a || 0.005));
    amp.gain.linearRampToValueAtTime(vel * (spec.s || 0.7), t + (spec.a || 0.005) + (spec.d || 0.4));
    return { amp, filter, freq };
  }

  function releaseVoice(voice, r = 0.4) {
    const ctx = Ctx(); const t = ctx.currentTime;
    voice.amp.gain.cancelScheduledValues(t);
    voice.amp.gain.setValueAtTime(voice.amp.gain.value, t);
    voice.amp.gain.linearRampToValueAtTime(0.0001, t + r);
  }

  const SPECS = {
    'Grand Piano': { partials:[
        {ratio:1,gain:1.0,wave:'triangle'},
        {ratio:2,gain:0.5,decayDiv:1.4},
        {ratio:3,gain:0.28,decayDiv:2},
        {ratio:4,gain:0.15,decayDiv:2.8},
        {ratio:5.4,gain:0.08,decayDiv:3.5}],
      noise:0.08, decay:3, cutoff:9000, a:0.002, d:2, s:0.05, r:0.6 },
    'Upright Piano': { partials:[
        {ratio:1,gain:1.0,wave:'triangle'},
        {ratio:2,gain:0.42,decayDiv:1.6},
        {ratio:3,gain:0.2,decayDiv:2.2},
        {ratio:5,gain:0.08,decayDiv:3}],
      noise:0.12, decay:2.5, cutoff:6500, a:0.003, d:1.5, s:0.05, r:0.5 },
    'Rhodes EP': { partials:[
        {ratio:1,gain:1.0,wave:'sine'},
        {ratio:3,gain:0.35,decayDiv:1.2},
        {ratio:7,gain:0.15,decayDiv:1.8},
        {ratio:11,gain:0.05,decayDiv:2.5}],
      noise:0.04, decay:3, cutoff:5500, a:0.001, d:2, s:0.15, r:1.2 },
    'Wurlitzer': { partials:[
        {ratio:1,gain:1.0,wave:'triangle'},
        {ratio:2,gain:0.4},
        {ratio:4,gain:0.18,decayDiv:1.6}],
      noise:0.06, decay:2, cutoff:4500, a:0.001, d:1.2, s:0.2, r:0.7 },
    'Clavinet': { partials:[
        {ratio:1,gain:1.0,wave:'square'},
        {ratio:2,gain:0.3},{ratio:3,gain:0.15}],
      noise:0.1, decay:1.2, cutoff:5000, q:2, a:0.001, d:0.6, s:0.1, r:0.25 },
    'Harpsichord': { partials:[
        {ratio:1,gain:1.0,wave:'sawtooth'},
        {ratio:2,gain:0.55,decayDiv:1.4},
        {ratio:3,gain:0.35,decayDiv:2},
        {ratio:4,gain:0.2,decayDiv:2.6}],
      noise:0.15, decay:1.6, cutoff:7500, q:1.2, a:0.001, d:1, s:0.3, r:0.3 },
    'Church Organ': { partials:[
        {ratio:1,gain:1.0,wave:'sine'},{ratio:2,gain:0.6,wave:'sine'},
        {ratio:3,gain:0.4,wave:'sine'},{ratio:4,gain:0.3,wave:'sine'},
        {ratio:6,gain:0.2,wave:'sine'},{ratio:8,gain:0.15,wave:'sine'}],
      decay:99, cutoff:9000, a:0.05, d:0.1, s:1, r:0.4 },
    'Hammond Organ': { partials:[
        {ratio:0.5,gain:0.4,wave:'sine'},{ratio:1,gain:1.0,wave:'sine'},
        {ratio:1.5,gain:0.5,wave:'sine'},{ratio:2,gain:0.6,wave:'sine'},
        {ratio:3,gain:0.35,wave:'sine'},{ratio:4,gain:0.25,wave:'sine'},
        {ratio:6,gain:0.15,wave:'sine'},{ratio:8,gain:0.1,wave:'sine'}],
      decay:99, cutoff:7000, a:0.01, d:0.05, s:1, r:0.15 },
    'Accordion': { partials:[
        {ratio:1,gain:1.0,wave:'sawtooth'},
        {ratio:1.003,gain:0.6,wave:'sawtooth'},
        {ratio:2,gain:0.3}],
      noise:0.03, decay:99, cutoff:6000, q:1, a:0.02, d:0.1, s:1, r:0.2 },
    'Mellotron': { partials:[
        {ratio:1,gain:1.0,wave:'sine'},{ratio:2,gain:0.5},
        {ratio:3,gain:0.25},{ratio:4,gain:0.12}],
      noise:0.2, decay:3.5, cutoff:4500, a:0.01, d:0.8, s:0.85, r:0.8 }
  };

  class KeyInstrument {
    constructor(name) {
      const ctx = Ctx();
      this.name = name;
      this.spec = SPECS[name] || SPECS['Grand Piano'];
      this.output = ctx.createGain();
      this.output.gain.value = 0.7;
      this.output.connect(Out());
      this.voices = new Map();
    }
    applyPreset(n) { if (SPECS[n]) { this.spec = SPECS[n]; this.name = n; } }
    noteOn(freq, vel = 0.9) {
      if (!this.output) { const c = Ctx(); this.output = c.createGain(); this.output.connect(Out()); }
      const v = buildVoice(this.spec, freq, vel, this.output);
      v.freq = freq;
      this.voices.set(freq.toFixed(2), v);
      return v;
    }
    noteOff(v) {
      if (!v) return;
      releaseVoice(v, this.spec.r);
      const k = v.freq?.toFixed(2);
      if (k) setTimeout(() => this.voices.delete(k), (this.spec.r + 0.1) * 1000);
    }
  }

  window.OrriphaelKeys = { KeyInstrument, SPECS, ALL_NAMES: Object.keys(SPECS) };
})();
