/**
 * OrriphaelMod — LFOs, ADSR envelopes, modulation matrix, automation lanes.
 */
(function () {
  'use strict';
  const Ctx = () => window.Orriphael.ctx;

  // ---------- LFO ----------
  class LFO {
    constructor(opts = {}) {
      const ctx = Ctx();
      this.osc = ctx.createOscillator();
      this.osc.type = opts.shape || 'sine';
      this.osc.frequency.value = opts.rate || 1;
      this.gain = ctx.createGain();
      this.gain.gain.value = opts.depth || 1;
      this.osc.connect(this.gain);
      this.osc.start();
      this.targets = [];
      this.sync = opts.sync !== false;
    }
    connectParam(audioParam, scale = 1) {
      const ctx = Ctx();
      const scaleNode = ctx.createGain();
      scaleNode.gain.value = scale;
      this.gain.connect(scaleNode);
      scaleNode.connect(audioParam);
      this.targets.push({ audioParam, scaleNode });
    }
    setRate(v) { this.osc.frequency.value = v; }
    setDepth(v) { this.gain.gain.value = v; }
    setShape(s) { this.osc.type = s; }
    dispose() { try { this.osc.stop(); } catch(e){} this.gain.disconnect(); this.targets.forEach(t => t.scaleNode.disconnect()); }
  }

  // ---------- ADSR ----------
  class ADSR {
    constructor(opts = {}) {
      this.a = opts.a ?? 0.01;
      this.d = opts.d ?? 0.15;
      this.s = opts.s ?? 0.7;
      this.r = opts.r ?? 0.4;
    }
    /** Trigger env on a gain param (assumes starting from 0). */
    trigger(gainParam, velocity = 1) {
      const ctx = Ctx(); const t = ctx.currentTime;
      const peak = velocity;
      gainParam.cancelScheduledValues(t);
      gainParam.setValueAtTime(0.0001, t);
      gainParam.linearRampToValueAtTime(peak, t + this.a);
      gainParam.linearRampToValueAtTime(peak * this.s, t + this.a + this.d);
    }
    release(gainParam) {
      const ctx = Ctx(); const t = ctx.currentTime;
      gainParam.cancelScheduledValues(t);
      gainParam.setValueAtTime(gainParam.value, t);
      gainParam.linearRampToValueAtTime(0.0001, t + this.r);
    }
  }

  // ---------- MOD MATRIX ----------
  class ModMatrix {
    constructor() { this.routes = []; }
    add(source, dest, amount = 1) {
      const route = { source, dest, amount };
      if (source instanceof LFO && dest instanceof AudioParam) source.connectParam(dest, amount);
      this.routes.push(route);
      return route;
    }
    clear() { this.routes.forEach(r => { if (r.source instanceof LFO) r.source.dispose(); }); this.routes = []; }
  }

  // ---------- AUTOMATION LANE ----------
  class AutomationLane {
    constructor(param, opts = {}) {
      this.param = param;
      this.min = opts.min ?? 0;
      this.max = opts.max ?? 1;
      this.points = [];  // [{beat, value, curve}]
      this.id = 'auto_' + Math.random().toString(36).slice(2, 8);
    }
    addPoint(beat, value, curve = 'linear') {
      this.points.push({ beat, value, curve });
      this.points.sort((a, b) => a.beat - b.beat);
    }
    clear() { this.points = []; }
    /** Schedule to param from startBeat for lengthBeats. */
    schedule(startBeat, startTime, bpm) {
      const spb = 60 / bpm;
      this.param.cancelScheduledValues(startTime);
      if (this.points.length === 0) return;
      this.points.forEach((pt, i) => {
        const time = startTime + (pt.beat - startBeat) * spb;
        const value = this.min + pt.value * (this.max - this.min);
        if (i === 0) this.param.setValueAtTime(value, Math.max(time, startTime));
        else this.param.linearRampToValueAtTime(value, time);
      });
    }
    /** Simple linear interpolation for UI drawing. */
    valueAt(beat) {
      if (!this.points.length) return 0;
      const pts = this.points;
      if (beat <= pts[0].beat) return pts[0].value;
      if (beat >= pts[pts.length - 1].beat) return pts[pts.length - 1].value;
      for (let i = 1; i < pts.length; i++) {
        if (beat <= pts[i].beat) {
          const a = pts[i - 1], b = pts[i];
          const t = (beat - a.beat) / (b.beat - a.beat);
          return a.value + (b.value - a.value) * t;
        }
      }
      return 0;
    }
  }

  // ---------- MACRO ----------
  class Macro {
    constructor(name = 'Macro') {
      this.name = name;
      this.value = 0.5;
      this.targets = [];
    }
    map(param, scale = 1, offset = 0) { this.targets.push({ param, scale, offset }); }
    set(v) {
      this.value = Math.max(0, Math.min(1, v));
      this.targets.forEach(t => { t.param.value = t.offset + t.value * t.scale; });
    }
  }

  window.OrriphaelMod = { LFO, ADSR, ModMatrix, AutomationLane, Macro };
})();
