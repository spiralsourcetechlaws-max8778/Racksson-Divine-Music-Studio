/**
 * Orriphael Automation V2 — Engine-synced · Full-node bindings
 * =============================================================
 * Fixes from v1:
 *   AU-C1: 8/10 lanes now bind to real audio nodes (was: only volume)
 *   AU-C2: uses engine.getPosition() not performance.now()
 *   AU-C4: auto-binds via bindToEngine(engine) at boot
 *   AU-M3: active target lane shown in UI
 * v1 storage key still read as fallback for back-compat.
 */
(function(){
'use strict';

const AUTO_STORAGE_KEY_V2 = 'orriphael-automation-v2';
const AUTO_STORAGE_KEY_V1 = 'orriphael-automation-v1';
const SCHEMA_VERSION = '2.0';
const LOG_PREFIX = '[Orriphael·AutoV2]';

// ============================================================
// Lane — unchanged from v1 (clean, correct)
// ============================================================
class AutomationLane {
  constructor(paramName, min, max, unit, defaultValue){
    this.paramName = paramName;
    this.min = min;
    this.max = max;
    this.unit = unit || '';
    this.defaultValue = defaultValue != null ? defaultValue : min;
    this.points = [];
    this.enabled = true;
  }
  addPoint(time, value, shape = 'linear'){
    this.points.push({
      time: Math.max(0, time),
      value: Math.max(this.min, Math.min(this.max, value)),
      shape,
    });
    this.points.sort((a, b) => a.time - b.time);
  }
  removePoint(index){
    if (index >= 0 && index < this.points.length) this.points.splice(index, 1);
  }
  clear(){ this.points = []; }
  valueAt(time){
    if (!this.points.length) return (this.defaultValue - this.min) / (this.max - this.min);
    if (time <= this.points[0].time) return (this.points[0].value - this.min) / (this.max - this.min);
    const last = this.points[this.points.length - 1];
    if (time >= last.time) return (last.value - this.min) / (this.max - this.min);
    for (let i = 0; i < this.points.length - 1; i++){
      const a = this.points[i], b = this.points[i + 1];
      if (time >= a.time && time <= b.time){
        const t = (time - a.time) / (b.time - a.time);
        let v;
        switch (b.shape || a.shape || 'linear'){
          case 'exponential': v = a.value + (b.value - a.value) * Math.pow(t, 2); break;
          case 'logarithmic': v = a.value + (b.value - a.value) * Math.sqrt(t); break;
          case 'scurve':      v = a.value + (b.value - a.value) * (0.5 - 0.5 * Math.cos(Math.PI * t)); break;
          case 'stair':       v = t < 1 ? a.value : b.value; break;
          default:            v = a.value + (b.value - a.value) * t;
        }
        return (v - this.min) / (this.max - this.min);
      }
    }
    return (this.defaultValue - this.min) / (this.max - this.min);
  }
  rawValueAt(time){
    return this.min + this.valueAt(time) * (this.max - this.min);
  }
}

// ============================================================
// Manager
// ============================================================
class AutomationManager {
  constructor(){
    this.lanes = new Map();
    this.isPlaying = false;
    this.durationSec = 60;
    this.raf = null;
    this.onTick = null;
    this.bindings = new Map();
    this._autoChain = null;
    this._engine = null;
    this._initDefaultLanes();
    this._loadFromStorage();
  }

  _initDefaultLanes(){
    const defaults = [
      { id: 'volume',        name: 'Master Volume',    min: 0,   max: 1.2,  unit: '',   def: 0.85 },
      { id: 'pan',           name: 'Master Pan',       min: -1,  max: 1,    unit: '',   def: 0 },
      { id: 'filterCutoff',  name: 'Filter Cutoff',    min: 80,  max: 18000, unit: 'Hz', def: 18000 },
      { id: 'filterReso',    name: 'Filter Resonance', min: 0.1, max: 20,   unit: 'Q',  def: 0.7 },
      { id: 'reverbWet',     name: 'Reverb Wet',       min: 0,   max: 1,    unit: '',   def: 0.5 },
      { id: 'delayWet',      name: 'Delay Wet',        min: 0,   max: 1,    unit: '',   def: 0.3 },
      { id: 'eqLow',         name: 'EQ Low Gain',      min: -12, max: 12,   unit: 'dB', def: 0 },
      { id: 'eqMid',         name: 'EQ Mid Gain',      min: -12, max: 12,   unit: 'dB', def: 0 },
      { id: 'eqHigh',        name: 'EQ High Gain',     min: -12, max: 12,   unit: 'dB', def: 0 },
      { id: 'compThreshold', name: 'Comp Threshold',   min: -60, max: 0,    unit: 'dB', def: -18 },
    ];
    defaults.forEach(d => {
      this.lanes.set(d.id, {
        ...d,
        lane: new AutomationLane(d.name, d.min, d.max, d.unit, d.def),
      });
    });
  }

  getLane(id){ return this.lanes.get(id); }
  getAllLanes(){ return Array.from(this.lanes.values()); }

  // ----------------------------------------------------------
  // Insert automation chain after engine's analyser node
  // ----------------------------------------------------------
  _createAutomationChain(engine){
    const ctx = engine.ctx;

    // Build nodes first — if any fail, do NOT disconnect
    let nodes;
    try {
      nodes = {
        filter: ctx.createBiquadFilter(),
        eqLow:  ctx.createBiquadFilter(),
        eqMid:  ctx.createBiquadFilter(),
        eqHigh: ctx.createBiquadFilter(),
        comp:   ctx.createDynamicsCompressor(),
        pan:    typeof ctx.createStereoPanner === 'function'
                  ? ctx.createStereoPanner() : null,
      };
      nodes.filter.type = 'lowpass'; nodes.filter.frequency.value = 18000; nodes.filter.Q.value = 0.7;
      nodes.eqLow.type  = 'lowshelf'; nodes.eqLow.frequency.value = 200;  nodes.eqLow.gain.value = 0;
      nodes.eqMid.type  = 'peaking';  nodes.eqMid.frequency.value = 1000; nodes.eqMid.Q.value = 1; nodes.eqMid.gain.value = 0;
      nodes.eqHigh.type = 'highshelf'; nodes.eqHigh.frequency.value = 4000; nodes.eqHigh.gain.value = 0;
      nodes.comp.threshold.value = -12; nodes.comp.knee.value = 6; nodes.comp.ratio.value = 3;
      nodes.comp.attack.value = 0.01; nodes.comp.release.value = 0.25;
      if (nodes.pan) nodes.pan.pan.value = 0;
    } catch(e){
      throw new Error('Could not build automation chain: ' + e.message);
    }

    // Safe now — disconnect analyser from destination, wire chain
    try { engine.analyser.disconnect(); } catch(e){}
    engine.analyser.connect(nodes.filter);
    nodes.filter.connect(nodes.eqLow);
    nodes.eqLow.connect(nodes.eqMid);
    nodes.eqMid.connect(nodes.eqHigh);
    nodes.eqHigh.connect(nodes.comp);
    if (nodes.pan){
      nodes.comp.connect(nodes.pan);
      nodes.pan.connect(ctx.destination);
    } else {
      nodes.comp.connect(ctx.destination);
    }

    return nodes;
  }

  // ----------------------------------------------------------
  // Bind all lanes to real audio nodes
  // ----------------------------------------------------------
  bindToEngine(engine){
    this._engine = engine;
    const chain = this._createAutomationChain(engine);
    this._autoChain = chain;

    // Volume → engine's master gain (upstream of our chain — safe)
    this.bind('volume', engine.master ? engine.master.gain : null);

    // Others → automation chain
    this.bind('filterCutoff',  chain.filter.frequency);
    this.bind('filterReso',    chain.filter.Q);
    this.bind('eqLow',         chain.eqLow.gain);
    this.bind('eqMid',         chain.eqMid.gain);
    this.bind('eqHigh',        chain.eqHigh.gain);
    this.bind('compThreshold', chain.comp.threshold);
    if (chain.pan) this.bind('pan', chain.pan.pan);

    // Not exposed by engine (bus wet gains are local vars):
    this.bind('reverbWet', null);
    this.bind('delayWet',  null);

    const bound = [];
    const unbound = [];
    this.lanes.forEach((_, id) => {
      if (this.isBound(id)) bound.push(id); else unbound.push(id);
    });
    return { bound, unbound };
  }

  bind(id, target){ this.bindings.set(id, target); }
  unbind(id){ this.bindings.delete(id); }
  isBound(id){
    const t = this.bindings.get(id);
    return t !== null && t !== undefined;
  }

  /** Apply all lane values at a position to bound nodes. */
  applyAt(positionSec){
    this.lanes.forEach((lane, id) => {
      if (!lane.lane.enabled) return;
      const target = this.bindings.get(id);
      if (!target) return;

      const value = lane.lane.rawValueAt(positionSec);
      try {
        if (target instanceof AudioParam){
          target.setTargetAtTime(value, target.context.currentTime, 0.02);
        } else if (typeof target === 'function'){
          target(value);
        }
      } catch(e){ /* node may be disposed */ }

      if (this.onTick) this.onTick(id, value, positionSec);
    });
  }

  // ----------------------------------------------------------
  // AU-C2 fix: engine-clock timing
  // ----------------------------------------------------------
  start(durationSec){
    if (!this._engine) throw new Error('Engine not bound — call bindToEngine() first');
    this.durationSec = durationSec || 60;
    this.isPlaying = true;

    // Reset and start engine transport
    if (this._engine.isPlaying) this._engine.stop();
    this._engine.play();

    const tick = () => {
      if (!this.isPlaying) return;
      const posBeats = this._engine.getPosition();
      const bpm = this._engine.bpm || 90;
      const posSec = posBeats * (60 / bpm);
      this.applyAt(posSec);

      if (posSec >= this.durationSec){
        this.stop();
        return;
      }
      this.raf = requestAnimationFrame(tick);
    };
    tick();
  }

  stop(){
    this.isPlaying = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    if (this._engine && this._engine.isPlaying){
      try { this._engine.stop(); } catch(e){}
    }
    // Reset all bound nodes back to lane defaults
    this.lanes.forEach((lane, id) => {
      const target = this.bindings.get(id);
      if (!target) return;
      try {
        if (target instanceof AudioParam){
          target.setTargetAtTime(lane.lane.defaultValue, target.context.currentTime, 0.05);
        }
      } catch(e){}
    });
  }

  getPositionSec(){
    if (!this._engine) return 0;
    const bpm = this._engine.bpm || 90;
    return this._engine.getPosition() * (60 / bpm);
  }

  serialize(){
    const out = {};
    this.lanes.forEach((lane, id) => {
      out[id] = {
        name: lane.name, min: lane.min, max: lane.max, unit: lane.unit,
        enabled: lane.lane.enabled, points: lane.lane.points,
      };
    });
    return out;
  }

  deserialize(data){
    if (!data) return;
    Object.keys(data).forEach(id => {
      const cur = this.lanes.get(id);
      if (!cur) return;
      const src = data[id];
      cur.lane.enabled = src.enabled !== false;
      cur.lane.points = src.points || [];
    });
  }

  saveToStorage(){
    try { localStorage.setItem(AUTO_STORAGE_KEY_V2, JSON.stringify(this.serialize())); } catch(e){}
  }

  _loadFromStorage(){
    try {
      let raw = localStorage.getItem(AUTO_STORAGE_KEY_V2);
      // Back-compat: fall back to v1 key
      if (!raw) raw = localStorage.getItem(AUTO_STORAGE_KEY_V1);
      if (raw) this.deserialize(JSON.parse(raw));
    } catch(e){}
  }

  clearAll(){
    this.lanes.forEach(lane => lane.lane.clear());
    this.saveToStorage();
  }
}

// ============================================================
// Shape presets — unchanged from v1
// ============================================================
const ShapePresets = {
  buildUp(lane, durationSec){
    lane.clear();
    lane.addPoint(0, lane.min, 'exponential');
    lane.addPoint(durationSec * 0.75, lane.max, 'scurve');
    lane.addPoint(durationSec, lane.max, 'linear');
  },
  fadeOut(lane, durationSec){
    lane.clear();
    lane.addPoint(0, lane.max, 'linear');
    lane.addPoint(durationSec, lane.min, 'scurve');
  },
  wave(lane, durationSec, cycles = 4){
    lane.clear();
    const steps = cycles * 4;
    for (let i = 0; i <= steps; i++){
      const t = (i / steps) * durationSec;
      const v = lane.min + (lane.max - lane.min) * (0.5 + 0.5 * Math.sin(i * Math.PI / 2));
      lane.addPoint(t, v, 'scurve');
    }
  },
  stepLadder(lane, durationSec, steps = 8){
    lane.clear();
    const stepDur = durationSec / steps;
    for (let i = 0; i <= steps; i++){
      const t = i * stepDur;
      const v = lane.min + (lane.max - lane.min) * (i / steps);
      lane.addPoint(t, v, 'stair');
    }
  },
  random(lane, durationSec, points = 12){
    lane.clear();
    for (let i = 0; i <= points; i++){
      const t = (i / points) * durationSec;
      const v = lane.min + (lane.max - lane.min) * Math.random();
      lane.addPoint(t, v, 'linear');
    }
  },
};

window.OrriphaelAutomationV2 = {
  AutomationLane,
  AutomationManager,
  ShapePresets,
  AUTO_STORAGE_KEY: AUTO_STORAGE_KEY_V2,
  SCHEMA_VERSION,
};
window.AutomationV2 = new AutomationManager();
console.log(LOG_PREFIX, 'loaded — schema', SCHEMA_VERSION);
})();
