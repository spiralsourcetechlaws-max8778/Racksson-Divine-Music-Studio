/**
 * Sacred Percussion — Ring-modulated bowls, gongs, chimes, crystal.
 */
(function () {
  'use strict';
  const Ctx = () => window.Orriphael.ctx;

  function bowl(out, time, vel, freq = 528) {
    const ctx = Ctx();
    const partials = [1, 2.7, 5.4, 8.9];
    partials.forEach((p, i) => {
      const o = ctx.createOscillator(); o.type='sine'; o.frequency.value = freq * p;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vel * (0.6 / (i+1)), time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 4 - i*0.4);
      o.connect(g); g.connect(out);
      o.start(time); o.stop(time + 4.5);
    });
  }
  function gong(out, time, vel, freq = 139) {
    const ctx = Ctx();
    const mod = ctx.createOscillator(); mod.frequency.value = freq * 1.4;
    const modGain = ctx.createGain(); modGain.gain.value = freq * 3.7;
    mod.connect(modGain);
    const carrier = ctx.createOscillator(); carrier.frequency.value = freq;
    modGain.connect(carrier.frequency);
    const g = ctx.createGain(); g.gain.setValueAtTime(vel, time); g.gain.exponentialRampToValueAtTime(0.001, time + 5);
    carrier.connect(g); g.connect(out);
    mod.start(time); carrier.start(time);
    mod.stop(time + 5.1); carrier.stop(time + 5.1);
  }
  function chime(out, time, vel, freq = 963) {
    const ctx = Ctx();
    const o1 = ctx.createOscillator(); o1.type='sine'; o1.frequency.value = freq;
    const o2 = ctx.createOscillator(); o2.type='sine'; o2.frequency.value = freq * 2.01;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel*0.5, time); g.gain.exponentialRampToValueAtTime(0.001, time + 1.5);
    o1.connect(g); o2.connect(g); g.connect(out);
    o1.start(time); o2.start(time); o1.stop(time+1.6); o2.stop(time+1.6);
  }
  function crystal(out, time, vel, freq = 852) {
    const ctx = Ctx();
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator(); o.type='triangle'; o.frequency.value = freq * (i+1);
      const g = ctx.createGain();
      g.gain.setValueAtTime(vel*0.3, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 2);
      o.connect(g); g.connect(out);
      o.start(time); o.stop(time + 2.1);
    }
  }
  function handpan(out, time, vel, freq = 432) {
    const ctx = Ctx();
    const partials = [1, 2.3, 3.9];
    partials.forEach((p,i) => {
      const o = ctx.createOscillator(); o.type='sine'; o.frequency.value = freq*p;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vel*(0.5/(i+1)), time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 2.5);
      o.connect(g); g.connect(out);
      o.start(time); o.stop(time + 2.6);
    });
  }

  const PADS = [
    { name: 'Root Bowl 139',    fn: (o,t,v) => bowl(o,t,v,139) },
    { name: 'Sacral Bowl 417',  fn: (o,t,v) => bowl(o,t,v,417) },
    { name: 'Solar Bowl 528',   fn: (o,t,v) => bowl(o,t,v,528) },
    { name: 'Heart Bowl 639',   fn: (o,t,v) => bowl(o,t,v,639) },
    { name: 'Throat Bowl 741',  fn: (o,t,v) => bowl(o,t,v,741) },
    { name: 'Third Eye 852',    fn: (o,t,v) => bowl(o,t,v,852) },
    { name: 'Crown Bowl 963',   fn: (o,t,v) => bowl(o,t,v,963) },
    { name: 'Om Gong',          fn: (o,t,v) => gong(o,t,v,136.1) },
    { name: 'Earth Gong',       fn: (o,t,v) => gong(o,t,v,194.18) },
    { name: 'Koshi High',       fn: (o,t,v) => chime(o,t,v,963) },
    { name: 'Koshi Mid',        fn: (o,t,v) => chime(o,t,v,639) },
    { name: 'Crystal Bowl',     fn: (o,t,v) => crystal(o,t,v,852) },
    { name: 'Handpan 432',      fn: (o,t,v) => handpan(o,t,v,432) },
    { name: 'Handpan 528',      fn: (o,t,v) => handpan(o,t,v,528) },
    { name: 'Sacred Bell',      fn: (o,t,v) => chime(o,t,v,528) },
    { name: 'Violet Bowl',      fn: (o,t,v) => bowl(o,t,v,741) }
  ];

  class SacredPercussion {
    constructor() { const ctx = Ctx(); this.output = ctx.createGain(); this.output.gain.value = 0.85; if (window.Orriphael && window.Orriphael.master) this.output.connect(window.Orriphael.master); }
    hit(i, vel = 1, when = null) {
      const t = when ?? Ctx().currentTime;
      const p = PADS[i]; if (p) p.fn(this.output, t, vel);
    }
    get pads() { return PADS; }
  }
  window.SacredPercussion = { SacredPercussion, PADS };
})();
