(function () {
  'use strict';
  const Ctx = () => window.Orriphael.ctx;
  const Out = () => (window.Orriphael && window.Orriphael.master) || Ctx().destination;

  function pluck(out, freq, vel, decay = 2, brightness = 0.5) {
    const ctx = Ctx();
    const N = Math.max(64, Math.floor(ctx.sampleRate / freq));
    const buf = ctx.createBuffer(1, N, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < N; i++) {
      const s = Math.random() * 2 - 1;
      data[i] = s * (1 - brightness) + Math.sin(2*Math.PI*i/N) * brightness;
    }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const fb = ctx.createGain(); fb.gain.value = 0.995;
    const lp = ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value = Math.min(12000, freq*8+2000);
    const amp = ctx.createGain(); amp.gain.value = vel;
    src.connect(lp); lp.connect(fb); fb.connect(lp);
    lp.connect(amp); amp.connect(out);
    src.start();
    const t = ctx.currentTime;
    amp.gain.setValueAtTime(vel, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    return { src, amp, freq, stop: () => { try { src.stop(); } catch(e){} } };
  }

  function bow(out, freq, vel, sustain = 1.5) {
    const ctx = Ctx();
    const o1 = ctx.createOscillator(); o1.type='sawtooth'; o1.frequency.value = freq;
    const o2 = ctx.createOscillator(); o2.type='sawtooth'; o2.frequency.value = freq; o2.detune.value = 6;
    const o3 = ctx.createOscillator(); o3.type='sawtooth'; o3.frequency.value = freq * 1.005; o3.detune.value = -6;
    const g1 = ctx.createGain(); g1.gain.value = 0.4;
    const g2 = ctx.createGain(); g2.gain.value = 0.3;
    const g3 = ctx.createGain(); g3.gain.value = 0.3;
    const filt = ctx.createBiquadFilter(); filt.type='lowpass'; filt.frequency.value = freq*8+800; filt.Q.value = 3;
    const formant = ctx.createBiquadFilter(); formant.type='peaking'; formant.frequency.value = 1200; formant.Q.value = 1.5; formant.gain.value = 6;
    const amp = ctx.createGain(); amp.gain.value = 0.0001;

    const vib = ctx.createOscillator(); vib.frequency.value = 5.5;
    const vibG = ctx.createGain(); vibG.gain.value = freq * 0.005;
    vib.connect(vibG); vibG.connect(o1.detune); vibG.connect(o2.detune); vibG.connect(o3.detune);
    vib.start();

    o1.connect(g1); o2.connect(g2); o3.connect(g3);
    g1.connect(filt); g2.connect(filt); g3.connect(filt);
    filt.connect(formant); formant.connect(amp); amp.connect(out);
    o1.start(); o2.start(); o3.start();

    const t = ctx.currentTime;
    amp.gain.linearRampToValueAtTime(vel * 0.8, t + 0.08);
    amp.gain.linearRampToValueAtTime(vel * 0.7, t + 0.3);

    return { amp, freq, o1, o2, o3, vib, stop: () => { try { o1.stop(); o2.stop(); o3.stop(); vib.stop(); } catch(e){} } };
  }

  const SPECS = {
    Violin:{type:'bow',decay:2.5,out:0.6}, Viola:{type:'bow',decay:2.5,out:0.6},
    Cello:{type:'bow',decay:3,out:0.6}, 'Double Bass':{type:'bow',decay:3.5,out:0.7},
    Harp:{type:'pluck',decay:3,brightness:0.3,out:0.7},
    'Acoustic Guitar':{type:'pluck',decay:2.5,brightness:0.55,out:0.7},
    'Electric Guitar':{type:'pluck',decay:2,brightness:0.7,out:0.6},
    'Bass Guitar':{type:'pluck',decay:2,brightness:0.35,out:0.75},
    Banjo:{type:'pluck',decay:1.3,brightness:0.75,out:0.6},
    Mandolin:{type:'pluck',decay:1.2,brightness:0.7,out:0.6},
    Sitar:{type:'pluck',decay:2.8,brightness:0.6,out:0.65},
    Koto:{type:'pluck',decay:2,brightness:0.6,out:0.6},
    Erhu:{type:'bow',decay:2,out:0.55},
    Zither:{type:'pluck',decay:2.2,brightness:0.5,out:0.6}
  };

  class StringInstrument {
    constructor(name) {
      const ctx = Ctx();
      this.name = name;
      this.spec = SPECS[name] || SPECS.Violin;
      this.output = ctx.createGain();
      this.output.gain.value = this.spec.out || 0.6;
      this.output.connect(Out());
      this.voices = new Set();
    }
    applyPreset(n) { if (SPECS[n]) { this.spec = SPECS[n]; this.name = n; this.output.gain.value = this.spec.out; } }
    noteOn(freq, vel = 0.9) {
      let v;
      if (this.spec.type === 'pluck') {
        v = pluck(this.output, freq, vel, this.spec.decay, this.spec.brightness);
        this.voices.add(v);
        setTimeout(() => this.voices.delete(v), this.spec.decay * 1000 + 100);
      } else {
        v = bow(this.output, freq, vel, this.spec.decay);
        this.voices.add(v);
      }
      return v;
    }
    noteOff(v) {
      if (!v) return;
      if (v.amp) {
        const t = Ctx().currentTime;
        v.amp.gain.cancelScheduledValues(t);
        v.amp.gain.setValueAtTime(v.amp.gain.value, t);
        v.amp.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
      }
      setTimeout(() => { v.stop?.(); this.voices.delete(v); }, 500);
    }
  }

  window.OrriphaelStrings = { StringInstrument, SPECS, ALL_NAMES: Object.keys(SPECS) };
})();
