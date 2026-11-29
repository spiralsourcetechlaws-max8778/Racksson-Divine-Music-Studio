/**
 * Orriphael Automation — Keyframe automation lanes
 * Supports: volume, pan, filter cutoff, FX wet, EQ gains, master gain
 * Shapes: linear, exponential, S-curve, stair, random
 */
(function(){
'use strict';

const AUTO_STORAGE_KEY = 'orriphael-automation-v1';

class AutomationLane {
  constructor(paramName, min, max, unit, defaultValue){
    this.paramName = paramName;
    this.min = min;
    this.max = max;
    this.unit = unit || '';
    this.defaultValue = defaultValue != null ? defaultValue : min;
    this.points = [];        // [{ time, value, shape }]
    this.enabled = true;
  }

  addPoint(time, value, shape = 'linear'){
    this.points.push({
      time: Math.max(0, time),
      value: Math.max(this.min, Math.min(this.max, value)),
      shape: shape,
    });
    this.points.sort((a, b) => a.time - b.time);
  }

  removePoint(index){
    if (index >= 0 && index < this.points.length) this.points.splice(index, 1);
  }

  clear(){ this.points = []; }

  /** Normalized value [0..1] at given time */
  valueAt(time){
    if (!this.points.length) return (this.defaultValue - this.min) / (this.max - this.min);
    if (time <= this.points[0].time) return (this.points[0].value - this.min) / (this.max - this.min);
    const last = this.points[this.points.length - 1];
    if (time >= last.time) return (last.value - this.min) / (this.max - this.min);

    for (let i = 0; i < this.points.length - 1; i++){
      const a = this.points[i];
      const b = this.points[i + 1];
      if (time >= a.time && time <= b.time){
        const t = (time - a.time) / (b.time - a.time);
        let v;
        switch (b.shape || a.shape || 'linear'){
          case 'exponential':
            v = a.value + (b.value - a.value) * (Math.pow(t, 2));
            break;
          case 'logarithmic':
            v = a.value + (b.value - a.value) * Math.sqrt(t);
            break;
          case 'scurve':
            v = a.value + (b.value - a.value) * (0.5 - 0.5 * Math.cos(Math.PI * t));
            break;
          case 'stair':
            v = t < 1 ? a.value : b.value;
            break;
          case 'linear':
          default:
            v = a.value + (b.value - a.value) * t;
        }
        return (v - this.min) / (this.max - this.min);
      }
    }
    return (this.defaultValue - this.min) / (this.max - this.min);
  }

  /** Raw value at given time */
  rawValueAt(time){
    const n = this.valueAt(time);
    return this.min + n * (this.max - this.min);
  }

  /** Apply to an AudioParam at the given AudioContext time. */
  scheduleOn(param, startSec, durationSec, offsetSec = 0){
    if (!this.points.length || !this.enabled) return;

    const ctx = param.context || (window.Orriphael && window.Orriphael.ctx);
    if (!ctx) return;

    param.cancelScheduledValues(ctx.currentTime);
    // Set initial value
    param.setValueAtTime(this.rawValueAt(offsetSec), ctx.currentTime);

    // Schedule each subsequent point
    this.points.forEach(pt => {
      const targetTime = ctx.currentTime + (pt.time - offsetSec);
      if (pt.time >= offsetSec && pt.time <= offsetSec + durationSec){
        param.linearRampToValueAtTime(pt.value, Math.max(ctx.currentTime + 0.001, targetTime));
      }
    });
  }
}

// ============================================================
// AUTOMATION MANAGER
// ============================================================
class AutomationManager {
  constructor(){
    this.lanes = new Map();
    this.isPlaying = false;
    this.startTime = 0;
    this.durationSec = 60;
    this.raf = null;
    this.onTick = null;       // callback(laneId, value, t)
    this.bindings = new Map(); // laneId -> AudioParam or function

    this._initDefaultLanes();
    this._loadFromStorage();
  }

  _initDefaultLanes(){
    const defaults = [
      { id: 'volume',       name: 'Master Volume',      min: 0,    max: 1.2,  unit: '',    def: 0.85 },
      { id: 'pan',          name: 'Master Pan',         min: -1,   max: 1,    unit: '',    def: 0 },
      { id: 'filterCutoff', name: 'Filter Cutoff',      min: 80,   max: 18000, unit: 'Hz', def: 18000 },
      { id: 'filterReso',   name: 'Filter Resonance',   min: 0.1,  max: 20,   unit: 'Q',  def: 0.7 },
      { id: 'reverbWet',    name: 'Reverb Wet',         min: 0,    max: 1,    unit: '',    def: 0.5 },
      { id: 'delayWet',     name: 'Delay Wet',          min: 0,    max: 1,    unit: '',    def: 0.3 },
      { id: 'eqLow',        name: 'EQ Low Gain',        min: -12,  max: 12,   unit: 'dB',  def: 0 },
      { id: 'eqMid',        name: 'EQ Mid Gain',        min: -12,  max: 12,   unit: 'dB',  def: 0 },
      { id: 'eqHigh',       name: 'EQ High Gain',       min: -12,  max: 12,   unit: 'dB',  def: 0 },
      { id: 'compThreshold',name: 'Comp Threshold',     min: -60,  max: 0,    unit: 'dB',  def: -18 },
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

  bind(id, target){
    this.bindings.set(id, target);
  }

  unbind(id){
    this.bindings.delete(id);
  }

  /** Bind lane to actual audio node params. */
  autoBindToEngine(engine, masteringChain){
    if (engine){
      this.bind('volume', engine.master ? engine.master.gain : null);
    }
    if (masteringChain){
      if (masteringChain.eqLow)   this.bind('eqLow',        masteringChain.eqLow.gain);
      if (masteringChain.eqMid)   this.bind('eqMid',        masteringChain.eqMid.gain);
      if (masteringChain.eqHigh)  this.bind('eqHigh',       masteringChain.eqHigh.gain);
      if (masteringChain.compLow) this.bind('compThreshold', masteringChain.compLow.threshold);
    }
  }

  /** Apply all lane values at a specific position to bindings. */
  applyAt(positionSec){
    this.lanes.forEach((lane, id) => {
      if (!lane.lane.enabled) return;
      const target = this.bindings.get(id);
      if (!target) return;

      const value = lane.lane.rawValueAt(positionSec);
      if (target instanceof AudioParam){
        target.setTargetAtTime(value, target.context.currentTime, 0.02);
      } else if (typeof target === 'function'){
        target(value);
      }

      if (this.onTick) this.onTick(id, value, positionSec);
    });
  }

  start(durationSec){
    this.durationSec = durationSec || 60;
    this.isPlaying = true;
    this.startTime = performance.now();

    const tick = () => {
      if (!this.isPlaying) return;
      const elapsed = (performance.now() - this.startTime) / 1000;
      this.applyAt(elapsed);
      if (elapsed >= this.durationSec){
        this.isPlaying = false;
        return;
      }
      this.raf = requestAnimationFrame(tick);
    };
    tick();
  }

  stop(){
    this.isPlaying = false;
    if (this.raf) cancelAnimationFrame(this.raf);
  }

  /** Serialize to JSON. */
  serialize(){
    const out = {};
    this.lanes.forEach((lane, id) => {
      out[id] = {
        name: lane.name,
        min: lane.min,
        max: lane.max,
        unit: lane.unit,
        enabled: lane.lane.enabled,
        points: lane.lane.points,
      };
    });
    return out;
  }

  /** Load from JSON. */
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
    try {
      localStorage.setItem(AUTO_STORAGE_KEY, JSON.stringify(this.serialize()));
    } catch(e){}
  }

  _loadFromStorage(){
    try {
      const raw = localStorage.getItem(AUTO_STORAGE_KEY);
      if (raw) this.deserialize(JSON.parse(raw));
    } catch(e){}
  }

  clearAll(){
    this.lanes.forEach(lane => lane.lane.clear());
    this.saveToStorage();
  }
}

// ============================================================
// PRESET SHAPES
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

window.OrriphaelAutomation = {
  AutomationLane,
  AutomationManager,
  ShapePresets,
  AUTO_STORAGE_KEY,
};

// Global singleton for cross-page use
if (!window.Automation) {
  window.Automation = new AutomationManager();
}
console.log('[Orriphael] Automation loaded');
})();
