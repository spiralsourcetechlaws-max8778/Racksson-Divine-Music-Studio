/**
 * Spiral Drums — 16-pad synthesized drum machine.
 * All sounds procedurally generated (no samples needed).
 */
(function () {
  'use strict';
  const Ctx = () => window.Orriphael.ctx;

  function playKick(out, time, vel = 1) {
    const ctx = Ctx();
    const osc = ctx.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(45, time + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.4);
    osc.connect(g); g.connect(out);
    osc.start(time); osc.stop(time + 0.45);
  }
  function playSnare(out, time, vel = 1) {
    const ctx = Ctx();
    const noise = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random()*2-1;
    noise.buffer = buf;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    noise.connect(hp); hp.connect(g); g.connect(out);
    // body
    const osc = ctx.createOscillator(); osc.type='triangle'; osc.frequency.value = 180;
    const og = ctx.createGain(); og.gain.setValueAtTime(vel*0.6, time); og.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
    osc.connect(og); og.connect(out);
    noise.start(time); osc.start(time); osc.stop(time + 0.2);
  }
  function playHat(out, time, vel = 1, open = false) {
    const ctx = Ctx();
    const noise = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random()*2-1;
    noise.buffer = buf;
    const hp = ctx.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=7000;
    const g = ctx.createGain();
    const dur = open ? 0.25 : 0.05;
    g.gain.setValueAtTime(vel*0.5, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    noise.connect(hp); hp.connect(g); g.connect(out);
    noise.start(time); noise.stop(time + dur + 0.02);
  }
  function playClap(out, time, vel = 1) {
    const ctx = Ctx();
    for (let i = 0; i < 4; i++) {
      const t = time + i * 0.008;
      const noise = ctx.createBufferSource();
      const buf = ctx.createBuffer(1, ctx.sampleRate * 0.15, ctx.sampleRate);
      const d = buf.getChannelData(0); for (let j=0;j<d.length;j++) d[j]=Math.random()*2-1;
      noise.buffer = buf;
      const bp = ctx.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=1500; bp.Q.value=1.2;
      const g = ctx.createGain(); g.gain.setValueAtTime(vel*0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      noise.connect(bp); bp.connect(g); g.connect(out);
      noise.start(t);
    }
  }
  function playTom(out, time, vel = 1, baseFreq = 120) {
    const ctx = Ctx();
    const osc = ctx.createOscillator(); osc.type='sine';
    osc.frequency.setValueAtTime(baseFreq*1.5, time);
    osc.frequency.exponentialRampToValueAtTime(baseFreq, time + 0.15);
    const g = ctx.createGain(); g.gain.setValueAtTime(vel, time); g.gain.exponentialRampToValueAtTime(0.001, time + 0.35);
    osc.connect(g); g.connect(out);
    osc.start(time); osc.stop(time + 0.4);
  }
  function playRim(out, time, vel = 1) {
    const ctx = Ctx();
    const osc = ctx.createOscillator(); osc.type='square'; osc.frequency.value = 800;
    const g = ctx.createGain(); g.gain.setValueAtTime(vel*0.3, time); g.gain.exponentialRampToValueAtTime(0.001, time + 0.04);
    osc.connect(g); g.connect(out);
    osc.start(time); osc.stop(time + 0.05);
  }
  function playCrash(out, time, vel = 1) {
    const ctx = Ctx();
    const noise = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i<d.length; i++) d[i]=Math.random()*2-1;
    noise.buffer = buf;
    const hp = ctx.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=4000;
    const g = ctx.createGain(); g.gain.setValueAtTime(vel*0.35, time); g.gain.exponentialRampToValueAtTime(0.001, time + 1.6);
    noise.connect(hp); hp.connect(g); g.connect(out);
    noise.start(time); noise.stop(time + 1.7);
  }

  const PAD_DEFS = [
    { name: 'Kick',     fn: playKick },
    { name: 'Snare',    fn: playSnare },
    { name: 'Hat Closed', fn: (o,t,v) => playHat(o,t,v,false) },
    { name: 'Hat Open', fn: (o,t,v) => playHat(o,t,v,true) },
    { name: 'Clap',     fn: playClap },
    { name: 'Tom Low',  fn: (o,t,v) => playTom(o,t,v,90) },
    { name: 'Tom Mid',  fn: (o,t,v) => playTom(o,t,v,140) },
    { name: 'Tom Hi',   fn: (o,t,v) => playTom(o,t,v,200) },
    { name: 'Rim',      fn: playRim },
    { name: 'Crash',    fn: playCrash },
    { name: 'Ride',     fn: (o,t,v) => playCrash(o,t,v*0.5) },
    { name: 'Kick 2',   fn: playKick },
    { name: 'Snare 2',  fn: playSnare },
    { name: 'Clap 2',   fn: playClap },
    { name: 'Rim 2',    fn: playRim },
    { name: 'Hat Trip', fn: (o,t,v) => playHat(o,t,v,false) }
  ];

  class SpiralDrums {
    constructor() {
      const ctx = Ctx();
      this.output = ctx.createGain(); this.output.gain.value = 0.9; if (window.Orriphael && window.Orriphael.master) this.output.connect(window.Orriphael.master);
      this.padLevels = new Array(16).fill(0.9);
      this.padMutes = new Array(16).fill(false);
    }
    hit(padIndex, velocity = 1, when = null) {
      if (this.padMutes[padIndex]) return;
      const ctx = Ctx();
      const t = when ?? ctx.currentTime;
      const def = PAD_DEFS[padIndex]; if (!def) return;
      def.fn(this.output, t, velocity * this.padLevels[padIndex]);
    }
    setPadLevel(i, v) { this.padLevels[i] = v; }
    setPadMute(i, m) { this.padMutes[i] = m; }
    get pads() { return PAD_DEFS; }
  }
  window.SpiralDrums = { SpiralDrums, PAD_DEFS };
})();
