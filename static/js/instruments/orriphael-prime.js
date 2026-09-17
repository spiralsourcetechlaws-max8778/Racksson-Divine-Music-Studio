/**
 * Orriphael Prime — flagship subtractive synth.
 * 2 × OSC (waveform, octave, detune) + sub + noise + filter + ADSR.
 */
(function () {
  'use strict';
  const Ctx = () => window.Orriphael.ctx;

  const PRESETS = {
    'Cosmic Pad':    { o1:{wave:'sawtooth',oct:0,detune:7}, o2:{wave:'triangle',oct:0,detune:-7}, sub:0.3, noise:0.02, filter:{type:'lowpass',freq:2400,q:1.2}, adsr:{a:1.2,d:0.8,s:0.8,r:2.5} },
    'Seraph Lead':   { o1:{wave:'sawtooth',oct:0,detune:0}, o2:{wave:'square',oct:0,detune:12}, sub:0.15, noise:0.05, filter:{type:'lowpass',freq:4000,q:4}, adsr:{a:0.01,d:0.2,s:0.5,r:0.4} },
    'Violet Flame':  { o1:{wave:'sawtooth',oct:0,detune:12}, o2:{wave:'sawtooth',oct:0,detune:-12}, sub:0.4, noise:0.0, filter:{type:'lowpass',freq:3200,q:2}, adsr:{a:0.05,d:0.4,s:0.6,r:0.8} },
    'Bell Tine':     { o1:{wave:'sine',oct:0,detune:0}, o2:{wave:'sine',oct:12,detune:3}, sub:0, noise:0, filter:{type:'lowpass',freq:8000,q:0.7}, adsr:{a:0.001,d:0.9,s:0.0,r:1.5} }
  };

  class OrriphaelPrime {
    constructor(opts = {}) {
      const ctx = Ctx();
      this.output = ctx.createGain(); this.output.gain.value = 0.7;

      this.o1 = ctx.createOscillator();
      this.o2 = ctx.createOscillator();
      this.o1Gain = ctx.createGain();
      this.o2Gain = ctx.createGain();
      this.sub = ctx.createOscillator(); this.sub.type = 'sine';
      this.subGain = ctx.createGain(); this.subGain.gain.value = 0.3;

      // Noise buffer
      const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const nd = noiseBuf.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
      this.noise = ctx.createBufferSource(); this.noise.buffer = noiseBuf; this.noise.loop = true;
      this.noiseGain = ctx.createGain(); this.noiseGain.gain.value = 0.0;

      this.mixer = ctx.createGain();
      this.filter = ctx.createBiquadFilter();
      this.filter.type = 'lowpass'; this.filter.frequency.value = 2400; this.filter.Q.value = 1;

      this.amp = ctx.createGain(); this.amp.gain.value = 0.0001;

      this.o1.connect(this.o1Gain); this.o1Gain.connect(this.mixer);
      this.o2.connect(this.o2Gain); this.o2Gain.connect(this.mixer);
      this.sub.connect(this.subGain); this.subGain.connect(this.mixer);
      this.noise.connect(this.noiseGain); this.noiseGain.connect(this.mixer);
      this.mixer.connect(this.filter); this.filter.connect(this.amp); this.amp.connect(this.output);

      this.o1.start(); this.o2.start(); this.sub.start(); this.noise.start();

      this.adsr = new window.OrriphaelMod.ADSR({ a: 0.01, d: 0.2, s: 0.7, r: 0.4 });
      this.lfo = null;

      this.applyPreset(PRESETS['Cosmic Pad']);
      this._voiceCount = 0;
      this._voices = new Map();
    }

    applyPreset(p) {
      this.o1.type = p.o1.wave;
      this.o2.type = p.o2.wave;
      this.o1.detune.value = p.o1.detune;
      this.o2.detune.value = p.o2.detune;
      this.subGain.gain.value = p.sub;
      this.noiseGain.gain.value = p.noise;
      this.filter.type = p.filter.type;
      this.filter.frequency.value = p.filter.freq;
      this.filter.Q.value = p.filter.q;
      this.adsr.a = p.adsr.a; this.adsr.d = p.adsr.d; this.adsr.s = p.adsr.s; this.adsr.r = p.adsr.r;
    }

    setFilter(freq, q) { this.filter.frequency.value = freq; this.filter.Q.value = q; }
    setOsc(id, wave, oct, detune) {
      const o = id === 1 ? this.o1 : this.o2;
      o.type = wave;
      o.detune.value = detune;
    }
    setMix(o1, o2, sub, noise) {
      this.o1Gain.gain.value = o1; this.o2Gain.gain.value = o2;
      this.subGain.gain.value = sub; this.noiseGain.gain.value = noise;
    }
    setADSR(a, d, s, r) { this.adsr.a=a; this.adsr.d=d; this.adsr.s=s; this.adsr.r=r; }

    noteOn(freq, velocity = 1) {
      const ctx = Ctx();
      this._voiceCount++;
      const o1 = ctx.createOscillator(); o1.type = this.o1.type;
      const o2 = ctx.createOscillator(); o2.type = this.o2.type;
      o1.frequency.value = freq; o2.frequency.value = freq;
      o1.detune.value = this.o1.detune.value; o2.detune.value = this.o2.detune.value;
      const g = ctx.createGain(); g.gain.value = 0.0001;
      const f = ctx.createBiquadFilter();
      f.type = this.filter.type;
      f.frequency.value = this.filter.frequency.value;
      f.Q.value = this.filter.Q.value;
      o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.output);
      this.adsr.trigger(g.gain, velocity);
      o1.start(); o2.start();
      const voice = { o1, o2, g, f, startTime: ctx.currentTime };
      this._voices.set(o1, voice);
      return voice;
    }

    noteOff(voiceOrOsc) {
      const voice = this._voices.get(voiceOrOsc) || voiceOrOsc;
      if (!voice) return;
      this.adsr.release(voice.g.gain);
      setTimeout(() => {
        try { voice.o1.stop(); voice.o2.stop(); } catch(e){}
        this._voices.delete(voice.o1);
      }, (this.adsr.r + 0.1) * 1000);
    }

    dispose() {
      try { this.o1.stop(); this.o2.stop(); this.sub.stop(); this.noise.stop(); } catch(e){}
    }
  }

  window.OrriphaelPrime = { OrriphaelPrime, PRESETS };
})();
