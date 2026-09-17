/**
 * Seraph FM — 4-operator FM synth.
 * Algorithms simplified: stack of modulators on one carrier.
 */
(function () {
  'use strict';
  const Ctx = () => window.Orriphael.ctx;

  const PRESETS = {
    'Celestial Bell': { ratios:[1,2,3,5], indices:[2,1.5,0.8,0.4], adsr:{a:0.001,d:1.5,s:0.0,r:1.8}, filter:7000 },
    'Ethereal Pad':   { ratios:[1,1.5,2,4], indices:[0.8,0.6,0.4,0.3], adsr:{a:1.0,d:0.5,s:0.85,r:2.0}, filter:3200 },
    'Electric Piano': { ratios:[1,3,7,11], indices:[1.2,0.4,0.15,0.05], adsr:{a:0.001,d:0.8,s:0.3,r:0.5}, filter:5000 },
    'Bright Lead':    { ratios:[1,2,4,8], indices:[2,1,0.6,0.3], adsr:{a:0.01,d:0.3,s:0.6,r:0.5}, filter:6000 }
  };

  class SeraphFM {
    constructor(opts = {}) {
      const ctx = Ctx();
      this.output = ctx.createGain(); this.output.gain.value = 0.6;
      this.filter = ctx.createBiquadFilter();
      this.filter.type = 'lowpass'; this.filter.frequency.value = 5000;
      this.filter.connect(this.output);
      this.adsr = new window.OrriphaelMod.ADSR({a:0.001,d:1,s:0.3,r:0.6});
      this.preset = PRESETS['Celestial Bell'];
      this._voices = new Set();
    }
    applyPreset(p) { this.preset = p; this.filter.frequency.value = p.filter; this.adsr.a=p.adsr.a; this.adsr.d=p.adsr.d; this.adsr.s=p.adsr.s; this.adsr.r=p.adsr.r; }
    setADSR(a,d,s,r) { this.adsr.a=a;this.adsr.d=d;this.adsr.s=s;this.adsr.r=r; }

    noteOn(freq, velocity = 1) {
      const ctx = Ctx();
      const { ratios, indices } = this.preset;
      const carrier = ctx.createOscillator(); carrier.frequency.value = freq; carrier.type='sine';
      const amp = ctx.createGain(); amp.gain.value = 0.0001;
      // Modulators chain onto carrier frequency
      let lastMod = null;
      for (let i = 1; i < ratios.length; i++) {
        const m = ctx.createOscillator();
        m.type = 'sine'; m.frequency.value = freq * ratios[i];
        const mg = ctx.createGain(); mg.gain.value = freq * ratios[i] * indices[i];
        m.connect(mg);
        if (lastMod) mg.connect(lastMod.frequency); else mg.connect(carrier.frequency);
        m.start();
        lastMod = m;
        this._voices.add(m);
      }
      carrier.connect(amp); amp.connect(this.filter);
      this.adsr.trigger(amp.gain, velocity);
      carrier.start();
      this._voices.add(carrier); this._voices.add(amp);
      const voice = { carrier, amp, mods: [...this._voices] };
      return voice;
    }
    noteOff(voice) {
      if (!voice) return;
      this.adsr.release(voice.amp.gain);
      setTimeout(() => { try { voice.carrier.stop(); } catch(e){} }, (this.adsr.r + 0.1) * 1000);
    }
    dispose(){}
  }

  window.SeraphFM = { SeraphFM, PRESETS };
})();
