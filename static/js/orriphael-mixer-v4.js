/* ============================================================
   Orriphael Mixer V4 — Take Mixer · Shared Transport
   ============================================================
   Each of the 16 channels can load a take from TakeStore.
   Audio: BufferSource (loop) → engine track.nodes.input
          → engine chain (EQ → comp → fader → pan → analyser → master)
   Master: fader + meter + LUFS/TP/LRA/Corr (MeterBank on limiter)
   Transport: Play/Pause/Stop driven by engine clock
   ============================================================ */
(function(){
'use strict';

const VERSION = '4.0';
const LOG_PREFIX = '[Orriphael·MixV4]';
const CHANNEL_LABELS = [
  'Drums','Bass','Lead','Chords','Pad','Arp','Pluck','Bell',
  'Strings','Brass','Wood','Vox','FX1','FX2','Aux1','Aux2'
];

class MixerV4 {
  constructor(opts = {}){
    this.opts = Object.assign({
      channelCount: 16,
      channelLabels: CHANNEL_LABELS,
      masterMetering: true,
    }, opts);

    this.channels = new Map();
    this.isPlaying = false;
    this.isPaused = false;
    this.pausedAtBeats = 0;
    this.playStartCtxTime = 0;
    this.meterBank = null;
    this._destroyed = false;
  }

  init(){
    const Orr = window.Orriphael;
    if (!Orr || !Orr.ctx) throw new Error('Engine not initialised');
    const ctx = Orr.ctx;

    for (let i = 0; i < this.opts.channelCount; i++){
      const id = 'ch' + (i + 1);
      const track = Orr.createTrack(id, { label: this.opts.channelLabels[i] });
      this.channels.set(id, {
        track,
        source: null,
        takeId: null,
        buffer: null,
        takeMeta: null,
      });
    }

    if (this.opts.masterMetering && window.OrriphaelMetering){
      const src = Orr.limiter || Orr.analyser || Orr.master;
      if (src){
        try {
          this.meterBank = new window.OrriphaelMetering.MeterBank(ctx, src);
        } catch(e){
          console.warn(LOG_PREFIX, 'MeterBank failed:', e);
        }
      }
    }
    return this;
  }

  // ----------------------------------------------------------
  // Take loading
  // ----------------------------------------------------------
  async loadTake(chId, takeId){
    const ch = this.channels.get(chId);
    if (!ch) throw new Error('No channel ' + chId);
    if (!window.TakeStore) throw new Error('TakeStore not available');

    const takeMeta = await window.TakeStore.get(takeId);
    if (!takeMeta) throw new Error('Take not found (id ' + takeId + ')');

    const buffer = await window.TakeStore.toBuffer(takeId);
    if (!buffer) throw new Error('Take could not be decoded');

    // If already playing, swap the source mid-flight at aligned offset
    if (ch.source){
      try { ch.source.stop(); } catch(e){}
      try { ch.source.disconnect(); } catch(e){}
      ch.source = null;
    }

    ch.takeId = takeId;
    ch.buffer = buffer;
    ch.takeMeta = takeMeta;

    if (this.isPlaying && !this.isPaused){
      const Orr = window.Orriphael;
      const posBeats = Orr.position || 0;
      const posSec = posBeats * (60 / Orr.bpm);
      const offset = buffer.duration > 0 ? (posSec % buffer.duration) : 0;
      const ctx = Orr.ctx;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(ch.track.nodes.input);
      src.start(ctx.currentTime + 0.05, offset);
      ch.source = src;
    }

    return { takeMeta, buffer };
  }

  unloadTake(chId){
    const ch = this.channels.get(chId);
    if (!ch) return false;
    if (ch.source){
      try { ch.source.stop(); } catch(e){}
      try { ch.source.disconnect(); } catch(e){}
      ch.source = null;
    }
    ch.takeId = null;
    ch.buffer = null;
    ch.takeMeta = null;
    return true;
  }

  // ----------------------------------------------------------
  // Transport (mode ii: all sources start at same ctx.currentTime)
  // ----------------------------------------------------------
  async play(){
    if (this.isPlaying && !this.isPaused) return;
    const Orr = window.Orriphael;
    const ctx = Orr.ctx;
    if (ctx.state === 'suspended') await ctx.resume();

    // Engine clock starts/resumes; position is in BEATS
    Orr.play();

    const startAt = ctx.currentTime + 0.05;
    const posBeats = Orr.position || 0;
    const posSec = posBeats * (60 / Orr.bpm);

    this.channels.forEach(ch => {
      if (!ch.buffer) return;
      const src = ctx.createBufferSource();
      src.buffer = ch.buffer;
      src.loop = true;
      src.connect(ch.track.nodes.input);
      const offset = ch.buffer.duration > 0 ? (posSec % ch.buffer.duration) : 0;
      src.start(startAt, offset);
      ch.source = src;
    });

    this.isPlaying = true;
    this.isPaused = false;
    this.playStartCtxTime = startAt;
  }

  pause(){
    if (!this.isPlaying || this.isPaused) return;
    const Orr = window.Orriphael;
    this.pausedAtBeats = Orr.getPosition();
    Orr.pause();
    this.channels.forEach(ch => {
      if (ch.source){
        try { ch.source.stop(); } catch(e){}
        try { ch.source.disconnect(); } catch(e){}
        ch.source = null;
      }
    });
    this.isPaused = true;
  }

  stop(){
    if (!this.isPlaying) return;
    const Orr = window.Orriphael;
    Orr.stop();
    this.channels.forEach(ch => {
      if (ch.source){
        try { ch.source.stop(); } catch(e){}
        try { ch.source.disconnect(); } catch(e){}
        ch.source = null;
      }
    });
    this.isPlaying = false;
    this.isPaused = false;
    this.pausedAtBeats = 0;
  }

  getPositionBeats(){
    if (!this.isPlaying) return 0;
    if (this.isPaused) return this.pausedAtBeats;
    return window.Orriphael.getPosition();
  }

  // ----------------------------------------------------------
  // Master
  // ----------------------------------------------------------
  setMasterGainDb(db){
    const Orr = window.Orriphael;
    const g = Math.pow(10, db / 20);
    Orr.master.gain.setTargetAtTime(g, Orr.ctx.currentTime, 0.01);
  }
  getMasterGainDb(){
    const Orr = window.Orriphael;
    const g = Orr.master.gain.value;
    return 20 * Math.log10(Math.max(g, 1e-6));
  }

  setLimiterThresholdDb(db){
    const Orr = window.Orriphael;
    if (!Orr.limiter) return;
    Orr.limiter.threshold.setTargetAtTime(db, Orr.ctx.currentTime, 0.02);
  }
  getLimiterThresholdDb(){
    const Orr = window.Orriphael;
    return Orr.limiter ? Orr.limiter.threshold.value : -1.5;
  }

  getMasterSnapshot(){
    if (!this.meterBank){
      return { lufs:-Infinity, st:-Infinity, mo:-Infinity, lra:0,
               tp:-Infinity, sp:-Infinity, corr:0, width:0 };
    }
    try { return this.meterBank.getSnapshot(); }
    catch(e){ return { lufs:-Infinity, st:-Infinity, mo:-Infinity, lra:0,
                       tp:-Infinity, sp:-Infinity, corr:0, width:0 }; }
  }
  resetMasterMeters(){
    if (this.meterBank) try { this.meterBank.reset(); } catch(e){}
  }

  // ----------------------------------------------------------
  // Per-channel delegation
  // ----------------------------------------------------------
  setVolume(chId, v){ window.Orriphael.setVolume(chId, v); }
  setPan(chId, v){ window.Orriphael.setPan(chId, v); }
  setMute(chId, m){ window.Orriphael.setMute(chId, m); }
  setSolo(chId, s){ window.Orriphael.setSolo(chId, s); }
  setEQ(chId, band, db){ window.Orriphael.setEQ(chId, band, db); }
  setSend(chId, bus, v){ window.Orriphael.setSend(chId, bus, v); }
  getTrackLevel(chId){ return window.Orriphael.trackLevel(chId); }
  getMasterLevel(){ return window.Orriphael.masterLevel(); }

  destroy(){
    this.stop();
    if (this.meterBank){
      try { this.meterBank.dispose(); } catch(e){}
      this.meterBank = null;
    }
    this._destroyed = true;
  }
}

MixerV4.VERSION = VERSION;
MixerV4.CHANNEL_LABELS = CHANNEL_LABELS;
window.OrriphaelMixerV4 = MixerV4;

console.log(LOG_PREFIX, 'loaded — schema', VERSION);
})();
