/**
 * OrriphaelCore — Unified engine, autoplay unlock, master bus routing, legacy bridge.
 */
(function () {
  'use strict';

  const Orriphael = {
    version: '3.2.0',
    ctx: null, master: null, limiter: null,
    masterAnalyser: null, recorderDest: null,
    tracks: new Map(), buses: {},
    isPlaying: false, bpm: 90, position: 0, startTime: 0,
    loop: { enabled: false, start: 0, end: 16 },
    metronomeEnabled: false, metronomeGain: null,
    listeners: {}, schedulerId: null,
    scheduleAheadTime: 0.1, lookaheadMs: 25,
    nextNoteTime: 0, current16th: 0,
    MAX_TRACKS: 16, busNames: ['A','B','C','D']
  };

  Orriphael.on  = function (e, fn) { (this.listeners[e] = this.listeners[e] || []).push(fn); };
  Orriphael.emit = function (e, d) { (this.listeners[e] || []).forEach(f => { try { f(d); } catch (err) { console.warn(err); } }); };

  Orriphael.init = async function () {
    if (this.ctx) return this;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC({ latencyHint: 'interactive' });

    this.master = this.ctx.createGain(); this.master.gain.value = 0.9;
    const eqLow = this.ctx.createBiquadFilter();  eqLow.type = 'lowshelf';  eqLow.frequency.value = 200;
    const eqMid = this.ctx.createBiquadFilter();  eqMid.type = 'peaking';   eqMid.frequency.value = 1000; eqMid.Q.value = 1;
    const eqHigh = this.ctx.createBiquadFilter(); eqHigh.type = 'highshelf'; eqHigh.frequency.value = 4000;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 6; comp.ratio.value = 3;
    comp.attack.value = 0.01; comp.release.value = 0.25;

    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -1.5; this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20; this.limiter.attack.value = 0.001;
    this.limiter.release.value = 0.08;

    this.masterAnalyser = this.ctx.createAnalyser();
    this.masterAnalyser.fftSize = 2048;

    this.master.connect(eqLow); eqLow.connect(eqMid); eqMid.connect(eqHigh);
    eqHigh.connect(comp); comp.connect(this.limiter);
    this.limiter.connect(this.masterAnalyser);
    this.masterAnalyser.connect(this.ctx.destination);

    this.recorderDest = this.ctx.createMediaStreamDestination();
    this.limiter.connect(this.recorderDest);

    this.metronomeGain = this.ctx.createGain(); this.metronomeGain.gain.value = 0.6;
    this.metronomeGain.connect(this.master);

    this.busNames.forEach(name => {
      const input = this.ctx.createGain();
      const output = this.ctx.createGain();
      input.connect(output); output.connect(this.master);
      this.buses[name] = { input, output, effects: [] };
    });
    this._buildReverbBus(this.buses.A);
    this._buildDelayBus(this.buses.B);

    // Auto-resume on first gesture
    const resume = () => { if (this.ctx.state === 'suspended') this.ctx.resume(); };
    ['click','keydown','touchstart','mousedown','pointerdown'].forEach(evt =>
      document.addEventListener(evt, resume, { passive: true }));

    // Global MASTER() helper for every instrument
    window.Master = () => (Orriphael.master || Orriphael.ctx.destination);
    window.OrriphaelEnsureAudio = async () => {
      await Orriphael.init();
      if (Orriphael.ctx.state === 'suspended') await Orriphael.ctx.resume();
      return Orriphael;
    };

    this.emit('engine:ready', this);
    console.log('[Orriphael] Engine ready · master bus wired · autoplay unlock active');
    return this;
  };

  Orriphael._buildReverbBus = function (bus) {
    const ctx = this.ctx;
    const pre = ctx.createDelay(0.2); pre.delayTime.value = 0.03;
    const combs = [0.0297, 0.0371, 0.0411, 0.0437].map(t => {
      const d = ctx.createDelay(1); d.delayTime.value = t;
      const fb = ctx.createGain(); fb.gain.value = 0.72;
      d.connect(fb); fb.connect(d);
      pre.connect(d);
      return d;
    });
    const damp = ctx.createBiquadFilter(); damp.type='lowpass'; damp.frequency.value = 4500;
    combs.forEach(c => c.connect(damp));
    const wet = ctx.createGain(); wet.gain.value = 0.9;
    damp.connect(wet); wet.connect(bus.output);
    bus.effects.push({ name: 'reverb', node: wet });
  };

  Orriphael._buildDelayBus = function (bus) {
    const ctx = this.ctx;
    const dL = ctx.createDelay(2); dL.delayTime.value = 0.333;
    const dR = ctx.createDelay(2); dR.delayTime.value = 0.333;
    const fb = ctx.createGain(); fb.gain.value = 0.45;
    const damp = ctx.createBiquadFilter(); damp.type='lowpass'; damp.frequency.value = 3500;
    const merge = ctx.createChannelMerger(2);
    const wet = ctx.createGain(); wet.gain.value = 0.9;
    bus.input.connect(dL); bus.input.connect(dR);
    dL.connect(damp); dR.connect(damp);
    damp.connect(fb); fb.connect(dL); fb.connect(dR);
    dL.connect(merge, 0, 0); dR.connect(merge, 0, 1);
    merge.connect(wet); wet.connect(bus.output);
    bus.effects.push({ name: 'delay', node: wet });
  };

  Orriphael.createTrack = function (id, opts = {}) {
    if (this.tracks.has(id)) return this.tracks.get(id);
    const ctx = this.ctx;
    const input = ctx.createGain(), fader = ctx.createGain();
    const pan = ctx.createStereoPanner(), analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    const eqLow = ctx.createBiquadFilter(); eqLow.type='lowshelf'; eqLow.frequency.value=200;
    const eqMid = ctx.createBiquadFilter(); eqMid.type='peaking'; eqMid.frequency.value=1000; eqMid.Q.value=1;
    const eqHigh = ctx.createBiquadFilter(); eqHigh.type='highshelf'; eqHigh.frequency.value=4000;
    const comp = ctx.createDynamicsCompressor();
    const sends = {};
    this.busNames.forEach(n => { sends[n] = ctx.createGain(); sends[n].gain.value = 0; });
    input.connect(eqLow); eqLow.connect(eqMid); eqMid.connect(eqHigh); eqHigh.connect(comp);
    comp.connect(fader); fader.connect(pan); pan.connect(analyser); analyser.connect(this.master);
    this.busNames.forEach(n => { fader.connect(sends[n]); sends[n].connect(this.buses[n].input); });
    const track = {
      id, label: opts.label || id, nodes: { input, fader, pan, analyser, eqLow, eqMid, eqHigh, comp, sends },
      state: { volume: 0.8, pan: 0, muted: false, soloed: false,
               eq: { low: 0, mid: 0, high: 0 }, sends: { A:0,B:0,C:0,D:0 } }
    };
    this.tracks.set(id, track);
    return track;
  };

  Orriphael.setBpm = function (bpm) { this.bpm = Math.max(40, Math.min(240, bpm)); };
  Orriphael.play = function () {
    if (this.isPlaying) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.isPlaying = true;
    this.startTime = this.ctx.currentTime - (this.position * (60 / this.bpm));
    this.nextNoteTime = this.ctx.currentTime;
    this._scheduler();
    this.schedulerId = setInterval(() => this._scheduler(), this.lookaheadMs);
  };
  Orriphael.stop = function () {
    this.isPlaying = false;
    if (this.schedulerId) { clearInterval(this.schedulerId); this.schedulerId = null; }
    this.position = 0;
  };
  Orriphael.getPosition = function () {
    if (!this.isPlaying) return this.position;
    return (this.ctx.currentTime - this.startTime) * (this.bpm / 60);
  };
  Orriphael._scheduler = function () {
    while (this.nextNoteTime < this.ctx.currentTime + this.scheduleAheadTime) {
      this.emit('clock:16th', { step: this.current16th, time: this.nextNoteTime });
      this.nextNoteTime += (60 / this.bpm) / 4;
      this.current16th = (this.current16th + 1) % 16;
    }
  };
  Orriphael.getTrackLevel = function (id) {
    const t = this.tracks.get(id); if (!t) return 0;
    const b = new Uint8Array(t.nodes.analyser.fftSize);
    t.nodes.analyser.getByteTimeDomainData(b);
    let p = 0; for (let i=0; i<b.length; i++) { const v = Math.abs(b[i]-128)/128; if (v>p) p=v; }
    return p;
  };
  Orriphael.getMasterLevel = function () {
    const b = new Uint8Array(this.masterAnalyser.fftSize);
    this.masterAnalyser.getByteTimeDomainData(b);
    let p = 0; for (let i=0; i<b.length; i++) { const v = Math.abs(b[i]-128)/128; if (v>p) p=v; }
    return p;
  };
  Orriphael.getRecordStream = function () { return this.recorderDest?.stream || null; };

  window.Orriphael = Orriphael;

  // Legacy bridge
  if (!window.rackEngine) {
    window.rackEngine = {
      get ctx() { return Orriphael.ctx; },
      get master() { return Orriphael.master; },
      get isInitialized() { return !!Orriphael.ctx; },
      async init() { return Orriphael.init(); },
      setMasterVolume(v) { if (Orriphael.master) Orriphael.master.gain.value = v; },
      getMediaStream() { return Orriphael.getRecordStream(); },
      _buffers: {},
      async loadSample(k, u) {
        try { const r = await fetch(u); const a = await r.arrayBuffer();
          this._buffers[k] = await Orriphael.ctx.decodeAudioData(a); return this._buffers[k]; }
        catch(e){ return null; }
      },
      playSample(k, when=0, gain=1) {
        const b = this._buffers[k]; if (!b) return;
        const c = Orriphael.ctx; const s = c.createBufferSource(); s.buffer = b;
        const g = c.createGain(); g.gain.value = gain;
        s.connect(g); g.connect(Orriphael.master); s.start(c.currentTime + when);
      },
      _chakras: {},
      startChakra(id, f) {
        if (this._chakras[id]) return;
        const c = Orriphael.ctx;
        const o = c.createOscillator(); o.type='sine'; o.frequency.value = f;
        const g = c.createGain(); g.gain.value = 0.0001;
        o.connect(g); g.connect(Orriphael.master); o.start();
        g.gain.linearRampToValueAtTime(0.18, c.currentTime + 0.25);
        this._chakras[id] = { o, g };
      },
      stopChakra(id) {
        const n = this._chakras[id]; if (!n) return;
        const c = Orriphael.ctx;
        n.g.gain.linearRampToValueAtTime(0.0001, c.currentTime + 0.35);
        setTimeout(() => { try { n.o.stop(); } catch(e){} delete this._chakras[id]; }, 450);
      }
    };
  }
  console.log('[Orriphael] Core loaded · master routing ready');
})();
