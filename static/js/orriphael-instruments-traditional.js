/**
 * Orriphael Traditional Instruments — Kikuyu / Kenyan heritage suite
 * ==================================================================
 * Six traditional African instruments, synthesized from scratch:
 *   • Kihembe   — Kikuyu horn (deep buzzing animal-horn tone)
 *   • Njingiri  — gourd rattle / shaker (bandpass noise burst)
 *   • Kigamba   — metal ring / bell (inharmonic partials)
 *   • Coro      — mid-range horn (brighter than kihembe)
 *   • Muturiru  — bamboo flute (breathy triangle + vibrato)
 *   • Wandindi  — single-string bowed instrument (warm detuned saws)
 *
 * Public API: matches existing instruments — setVolume, noteOn(freq, vel),
 * noteOff(voice), dispose().
 *
 * Chain pattern: this file WRAPS OrriphaelInstruments.create (same as
 * orriphael-instruments-extra.js). Loaded after extra.js in base.html.
 */
(function(){
'use strict';
const Ctx = () => window.Orriphael.ctx;
const Out = () => window.Orriphael.master;

// ---- shared envelope helper ----
function env(amp, vel, a, d, s, r){
  const c = Ctx(), t = c.currentTime;
  amp.gain.cancelScheduledValues(t);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.linearRampToValueAtTime(vel, t + a);
  amp.gain.linearRampToValueAtTime(vel * s, t + a + d);
}
function release(amp, r){
  const c = Ctx(), t = c.currentTime;
  amp.gain.cancelScheduledValues(t);
  amp.gain.setValueAtTime(amp.gain.value, t);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + (r || 0.3));
}

// ============================================================
// KIHEMBE — Kikuyu horn (deep buzzing, low formant)
// ============================================================
class KihembeInstrument {
  constructor(){
    const c = Ctx();
    this.name = 'Kihembe';
    this.output = c.createGain();
    this.output.gain.value = 0.55;
    this.output.connect(Out());
    this.voices = new Set();
  }
  setVolume(v){ this.output.gain.value = Math.max(0, Math.min(1.5, v)); }

  noteOn(freq, vel = 0.85){
    const c = Ctx(), t = c.currentTime;
    const amp = c.createGain();
    amp.gain.value = 0.0001;

    // Three slightly detuned sawtooths — buzzy brass
    const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = freq;
    const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = freq; o2.detune.value = 6;
    const o3 = c.createOscillator(); o3.type = 'sawtooth'; o3.frequency.value = freq * 2; o3.detune.value = -4;

    // Horn formants — low-mid emphasis
    const form1 = c.createBiquadFilter();
    form1.type = 'peaking'; form1.frequency.value = 500; form1.Q.value = 3; form1.gain.value = 8;
    const form2 = c.createBiquadFilter();
    form2.type = 'peaking'; form2.frequency.value = 1200; form2.Q.value = 2; form2.gain.value = 4;

    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.min(3000, freq * 6 + 800);

    // Breath noise — the "air through horn" character
    const nb = c.createBufferSource();
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    nb.buffer = buf; nb.loop = true;
    const nbp = c.createBiquadFilter();
    nbp.type = 'bandpass'; nbp.frequency.value = freq * 2; nbp.Q.value = 3;
    const ng = c.createGain(); ng.gain.value = 0.08;

    // Wiring
    o1.connect(form1); o2.connect(form1); o3.connect(form1);
    form1.connect(form2); form2.connect(lp);
    nb.connect(nbp); nbp.connect(ng); ng.connect(lp);
    lp.connect(amp); amp.connect(this.output);

    // Envelope — horn has a slow-ish attack
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(vel * 0.85, t + 0.05);
    amp.gain.linearRampToValueAtTime(vel * 0.75, t + 0.15);

    o1.start(); o2.start(); o3.start(); nb.start();

    const voice = {
      amp, oscs: [o1, o2, o3], noise: nb, freq,
      release: () => {
        release(amp, 0.35);
        setTimeout(() => { try { o1.stop(); o2.stop(); o3.stop(); nb.stop(); } catch(e){} }, 400);
      }
    };
    this.voices.add(voice);
    return voice;
  }
  noteOff(v){ if (!v) return; if (v.release) v.release(); this.voices.delete(v); }
  dispose(){ this.voices.forEach(v => this.noteOff(v)); }
}

// ============================================================
// NJINGIRI — gourd rattle / shaker
// ============================================================
class NjingiriInstrument {
  constructor(){
    const c = Ctx();
    this.name = 'Njingiri';
    this.output = c.createGain();
    this.output.gain.value = 0.75;
    this.output.connect(Out());
  }
  setVolume(v){ this.output.gain.value = Math.max(0, Math.min(1.5, v)); }

  noteOn(freq, vel = 0.9){
    const c = Ctx(), t = c.currentTime;

    // Two-stage noise burst — the rattle + short tail
    const nb = c.createBufferSource();
    const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * 0.3)), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++){
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.15));
    }
    nb.buffer = buf;

    const bp = c.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 2800; bp.Q.value = 1.5;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 1500;

    const g = c.createGain();
    g.gain.setValueAtTime(vel * 0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

    nb.connect(bp); bp.connect(hp); hp.connect(g); g.connect(this.output);
    nb.start(t);
    nb.stop(t + 0.25);

    return { freq, release: () => {} };
  }
  noteOff(v){ /* short percussive — nothing to release */ }
  dispose(){}
}

// ============================================================
// KIGAMBA — metal ring / bell
// ============================================================
class KigambaInstrument {
  constructor(){
    const c = Ctx();
    this.name = 'Kigamba';
    this.output = c.createGain();
    this.output.gain.value = 0.7;
    this.output.connect(Out());
    this.voices = new Set();
  }
  setVolume(v){ this.output.gain.value = Math.max(0, Math.min(1.5, v)); }

  noteOn(freq, vel = 0.9){
    const c = Ctx(), t = c.currentTime;
    // Inharmonic bell partials — small metal ring signature
    const ratios = [1, 2.4, 3.8, 5.9, 8.6];
    const gains  = [0.55, 0.35, 0.25, 0.15, 0.08];
    const amp = c.createGain();
    amp.gain.value = vel * 0.4;

    const oscs = [];
    ratios.forEach((r, i) => {
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * r;
      const g = c.createGain();
      const dec = 1.6 / (i + 1);
      g.gain.setValueAtTime(vel * gains[i], t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g); g.connect(amp);
      o.start(t); o.stop(t + dec + 0.05);
      oscs.push(o);
    });

    // Sharp metallic attack click
    const click = c.createBufferSource();
    const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * 0.02)), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++){
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.05));
    }
    click.buffer = buf;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 4000;
    const cg = c.createGain();
    cg.gain.value = vel * 0.3;
    click.connect(hp); hp.connect(cg); cg.connect(amp);
    click.start(t);

    amp.connect(this.output);

    return {
      freq,
      release: () => {
        setTimeout(() => { try { click.stop(); } catch(e){} }, 50);
      }
    };
  }
  noteOff(v){ if (v && v.release) v.release(); }
  dispose(){}
}

// ============================================================
// CORO — mid-range horn (brighter than kihembe)
// ============================================================
class CoroInstrument {
  constructor(){
    const c = Ctx();
    this.name = 'Coro';
    this.output = c.createGain();
    this.output.gain.value = 0.55;
    this.output.connect(Out());
    this.voices = new Set();
  }
  setVolume(v){ this.output.gain.value = Math.max(0, Math.min(1.5, v)); }

  noteOn(freq, vel = 0.85){
    const c = Ctx(), t = c.currentTime;
    const amp = c.createGain();
    amp.gain.value = 0.0001;

    // Warmer core with less buzz than kihembe
    const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = freq;
    const o2 = c.createOscillator(); o2.type = 'triangle'; o2.frequency.value = freq; o2.detune.value = 5;
    const o3 = c.createOscillator(); o3.type = 'sawtooth'; o3.frequency.value = freq; o3.detune.value = -5;

    // Mid-range formant emphasis — brass-like
    const form1 = c.createBiquadFilter();
    form1.type = 'peaking'; form1.frequency.value = 800; form1.Q.value = 2.5; form1.gain.value = 6;
    const form2 = c.createBiquadFilter();
    form2.type = 'peaking'; form2.frequency.value = 1800; form2.Q.value = 2; form2.gain.value = 3;

    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.min(4500, freq * 8 + 1200);

    // Slight breath
    const nb = c.createBufferSource();
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    nb.buffer = buf; nb.loop = true;
    const nbp = c.createBiquadFilter();
    nbp.type = 'bandpass'; nbp.frequency.value = freq * 3; nbp.Q.value = 4;
    const ng = c.createGain(); ng.gain.value = 0.06;

    o1.connect(form1); o2.connect(form1); o3.connect(form1);
    form1.connect(form2); form2.connect(lp);
    nb.connect(nbp); nbp.connect(ng); ng.connect(lp);
    lp.connect(amp); amp.connect(this.output);

    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(vel * 0.85, t + 0.06);
    amp.gain.linearRampToValueAtTime(vel * 0.72, t + 0.18);

    o1.start(); o2.start(); o3.start(); nb.start();

    const voice = {
      amp, oscs: [o1, o2, o3], noise: nb, freq,
      release: () => {
        release(amp, 0.3);
        setTimeout(() => { try { o1.stop(); o2.stop(); o3.stop(); nb.stop(); } catch(e){} }, 350);
      }
    };
    this.voices.add(voice);
    return voice;
  }
  noteOff(v){ if (!v) return; if (v.release) v.release(); this.voices.delete(v); }
  dispose(){ this.voices.forEach(v => this.noteOff(v)); }
}

// ============================================================
// MUTURIRU — bamboo flute
// ============================================================
class MuturiruInstrument {
  constructor(){
    const c = Ctx();
    this.name = 'Muturiru';
    this.output = c.createGain();
    this.output.gain.value = 0.6;
    this.output.connect(Out());
    this.voices = new Set();
  }
  setVolume(v){ this.output.gain.value = Math.max(0, Math.min(1.5, v)); }

  noteOn(freq, vel = 0.8){
    const c = Ctx(), t = c.currentTime;
    const amp = c.createGain();
    amp.gain.value = 0.0001;

    // Fundamental + soft 2nd harmonic
    const o1 = c.createOscillator(); o1.type = 'triangle'; o1.frequency.value = freq;
    const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 2;
    const g2 = c.createGain(); g2.gain.value = 0.25;

    // Airy breath — bamboo character
    const nb = c.createBufferSource();
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    nb.buffer = buf; nb.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = freq * 4; bp.Q.value = 6;
    const ng = c.createGain(); ng.gain.value = 0.15;

    // Vibrato — flute natural
    const vib = c.createOscillator(); vib.frequency.value = 4.5;
    const vg = c.createGain(); vg.gain.value = freq * 0.004;
    vib.connect(vg); vg.connect(o1.detune);

    // Bamboo resonance ~3x fundamental
    const form = c.createBiquadFilter();
    form.type = 'peaking'; form.frequency.value = freq * 3;
    form.Q.value = 2; form.gain.value = 3;

    o1.connect(form); o2.connect(g2); g2.connect(form);
    nb.connect(bp); bp.connect(ng); ng.connect(form);
    form.connect(amp); amp.connect(this.output);

    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(vel * 0.75, t + 0.08);
    amp.gain.linearRampToValueAtTime(vel * 0.85, t + 0.2);

    o1.start(); o2.start(); nb.start(); vib.start();

    const voice = {
      amp, oscs: [o1, o2], noise: nb, vib, freq,
      release: () => {
        release(amp, 0.4);
        setTimeout(() => { try { o1.stop(); o2.stop(); nb.stop(); vib.stop(); } catch(e){} }, 450);
      }
    };
    this.voices.add(voice);
    return voice;
  }
  noteOff(v){ if (!v) return; if (v.release) v.release(); this.voices.delete(v); }
  dispose(){ this.voices.forEach(v => this.noteOff(v)); }
}

// ============================================================
// WANDINDI — single-string bowed instrument
// ============================================================
class WandindiInstrument {
  constructor(){
    const c = Ctx();
    this.name = 'Wandindi';
    this.output = c.createGain();
    this.output.gain.value = 0.65;
    this.output.connect(Out());
    this.voices = new Set();
  }
  setVolume(v){ this.output.gain.value = Math.max(0, Math.min(1.5, v)); }

  noteOn(freq, vel = 0.85){
    const c = Ctx(), t = c.currentTime;
    const amp = c.createGain();
    amp.gain.value = 0.0001;

    // Bowed string — three slightly detuned saws
    const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = freq;
    const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = freq; o2.detune.value = 8;
    const o3 = c.createOscillator(); o3.type = 'sawtooth'; o3.frequency.value = freq; o3.detune.value = -8;
    const g1 = c.createGain(); g1.gain.value = 0.45;
    const g2 = c.createGain(); g2.gain.value = 0.35;
    const g3 = c.createGain(); g3.gain.value = 0.35;

    // Warm bowed-string lowpass
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = freq * 7 + 900;
    lp.Q.value = 3;

    // Wood-body resonance
    const body = c.createBiquadFilter();
    body.type = 'peaking'; body.frequency.value = 450;
    body.Q.value = 2; body.gain.value = 5;

    // Bowing vibrato
    const vib = c.createOscillator(); vib.frequency.value = 5;
    const vg = c.createGain(); vg.gain.value = freq * 0.006;
    vib.connect(vg); vg.connect(o1.detune); vg.connect(o2.detune); vg.connect(o3.detune);

    o1.connect(g1); o2.connect(g2); o3.connect(g3);
    g1.connect(lp); g2.connect(lp); g3.connect(lp);
    lp.connect(body); body.connect(amp); amp.connect(this.output);

    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(vel * 0.7, t + 0.1);
    amp.gain.linearRampToValueAtTime(vel * 0.75, t + 0.25);

    o1.start(); o2.start(); o3.start(); vib.start();

    const voice = {
      amp, oscs: [o1, o2, o3], vib, freq,
      release: () => {
        release(amp, 0.5);
        setTimeout(() => { try { o1.stop(); o2.stop(); o3.stop(); vib.stop(); } catch(e){} }, 550);
      }
    };
    this.voices.add(voice);
    return voice;
  }
  noteOff(v){ if (!v) return; if (v.release) v.release(); this.voices.delete(v); }
  dispose(){ this.voices.forEach(v => this.noteOff(v)); }
}

// ============================================================
// Register — wrap the existing create() chain
// ============================================================
const I = window.OrriphaelInstruments;
if (!I){ console.warn('[Traditional] core missing — cannot register'); return; }

I.KihembeInstrument   = KihembeInstrument;
I.NjingiriInstrument  = NjingiriInstrument;
I.KigambaInstrument   = KigambaInstrument;
I.CoroInstrument      = CoroInstrument;
I.MuturiruInstrument  = MuturiruInstrument;
I.WandindiInstrument  = WandindiInstrument;

I.TRADITIONAL = ['Kihembe','Njingiri','Kigamba','Coro','Muturiru','Wandindi'];

const _create = I.create.bind(I);
I.create = function(cat, name){
  if (cat === 'traditional'){
    switch(name){
      case 'Kihembe':  return new KihembeInstrument();
      case 'Njingiri': return new NjingiriInstrument();
      case 'Kigamba':  return new KigambaInstrument();
      case 'Coro':     return new CoroInstrument();
      case 'Muturiru': return new MuturiruInstrument();
      case 'Wandindi': return new WandindiInstrument();
      default:         return new KihembeInstrument();
    }
  }
  return _create(cat, name);
};

console.log('[Orriphael] Traditional instruments loaded (6 engines)');
})();
