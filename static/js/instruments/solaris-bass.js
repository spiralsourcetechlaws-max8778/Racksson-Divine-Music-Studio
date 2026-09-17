/**
 * Solaris Bass — mono analog-modelled bass synth.
 * 2 saw/square osc + sub + glide + filter envelope.
 */
(function () {
  'use strict';
  const Ctx = () => window.Orriphael.ctx;

  const PRESETS = {
    'Reese':        { o1:'sawtooth', o2:'sawtooth', detune:14, sub:0.5, cutoff:900, q:4, envAmt:1800, adsr:{a:0.005,d:0.2,s:0.7,r:0.3} },
    '808 Sub':      { o1:'sine', o2:'sine', detune:0, sub:0.9, cutoff:400, q:1, envAmt:600, adsr:{a:0.001,d:1.2,s:0.0,r:0.4} },
    'Acid':         { o1:'sawtooth', o2:'sawtooth', detune:2, sub:0.2, cutoff:600, q:12, envAmt:3200, adsr:{a:0.001,d:0.3,s:0.1,r:0.2} },
    'Warm Round':   { o1:'triangle', o2:'square', detune:5, sub:0.7, cutoff:1200, q:1, envAmt:800, adsr:{a:0.01,d:0.4,s:0.6,r:0.4} }
  };

  class SolarisBass {
    constructor() {
      const ctx = Ctx();
      this.output = ctx.createGain(); this.output.gain.value = 0.75;
      this.adsr = new window.OrriphaelMod.ADSR({a:0.005,d:0.2,s:0.7,r:0.3});
      this.preset = PRESETS['Reese'];
      this.currentFreq = 55;
      this.currentVoice = null;
      this.glide = 0.02;
    }
    applyPreset(p) { this.preset = p; this.adsr.a=p.adsr.a;this.adsr.d=p.adsr.d;this.adsr.s=p.adsr.s;this.adsr.r=p.adsr.r; }
    setCutoff(f) { this.preset.cutoff = f; if (this.currentVoice) this.currentVoice.filter.frequency.setTargetAtTime(f, Ctx().currentTime, 0.01); }
    setQ(q) { this.preset.q = q; if (this.currentVoice) this.currentVoice.filter.Q.setTargetAtTime(q, Ctx().currentTime, 0.01); }
    setADSR(a,d,s,r) { this.adsr.a=a;this.adsr.d=d;this.adsr.s=s;this.adsr.r=r; }

    noteOn(freq, velocity = 1) {
      const ctx = Ctx();
      const t = ctx.currentTime;
      if (this.currentVoice) this.noteOff(this.currentVoice, true);

      const o1 = ctx.createOscillator(); o1.type = this.preset.o1;
      const o2 = ctx.createOscillator(); o2.type = this.preset.o2; o2.detune.value = this.preset.detune;
      const sub = ctx.createOscillator(); sub.type = 'sine';
      const g1 = ctx.createGain(); g1.gain.value = 0.5;
      const g2 = ctx.createGain(); g2.gain.value = 0.4;
      const gSub = ctx.createGain(); gSub.gain.value = this.preset.sub;

      // glide from currentFreq
      o1.frequency.setValueAtTime(this.currentFreq, t);
      o1.frequency.exponentialRampToValueAtTime(freq, t + this.glide);
      o2.frequency.setValueAtTime(this.currentFreq, t);
      o2.frequency.exponentialRampToValueAtTime(freq, t + this.glide);
      sub.frequency.setValueAtTime(this.currentFreq / 2, t);
      sub.frequency.exponentialRampToValueAtTime(freq / 2, t + this.glide);
      this.currentFreq = freq;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = this.preset.q;
      filter.frequency.setValueAtTime(this.preset.cutoff, t);
      filter.frequency.linearRampToValueAtTime(this.preset.cutoff + this.preset.envAmt, t + this.adsr.a + this.adsr.d);

      const amp = ctx.createGain(); amp.gain.value = 0.0001;
      o1.connect(g1); o2.connect(g2); sub.connect(gSub);
      g1.connect(filter); g2.connect(filter); gSub.connect(filter);
      filter.connect(amp); amp.connect(this.output);

      this.adsr.trigger(amp.gain, velocity);
      o1.start(t); o2.start(t); sub.start(t);
      this.currentVoice = { o1, o2, sub, filter, amp };
      return this.currentVoice;
    }
    noteOff(voice, immediate = false) {
      const v = voice || this.currentVoice; if (!v) return;
      this.adsr.release(v.amp.gain);
      const delay = immediate ? 50 : (this.adsr.r + 0.1) * 1000;
      setTimeout(() => { try { v.o1.stop(); v.o2.stop(); v.sub.stop(); } catch(e){} }, delay);
      if (v === this.currentVoice) this.currentVoice = null;
    }
    dispose(){ if (this.currentVoice) this.noteOff(this.currentVoice, true); }
  }

  window.SolarisBass = { SolarisBass, PRESETS };
})();
