/**
 * Orriphael Analysis — Spectrum, BPM, Key, Goniometer, Reference A/B
 * All analysis runs on the master bus in real time.
 */
(function(){
'use strict';

// ============================================================
// SPECTRUM ANALYZER
// ============================================================
class SpectrumAnalyzer {
  constructor(ctx, sourceNode, canvas){
    this.ctx = ctx;
    this.source = sourceNode;
    this.canvas = canvas;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 4096;
    this.analyser.smoothingTimeConstant = 0.8;
    sourceNode.connect(this.analyser);

    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    this.running = true;
    this.peakHold = new Float32Array(256);
    this._tick();
  }

  _tick(){
    if (!this.running) return;
    this.analyser.getByteFrequencyData(this.freqData);
    this._render();
    requestAnimationFrame(() => this._tick());
  }

  _render(){
    if (!this.canvas) return;
    const c = this.canvas.getContext('2d');
    const W = this.canvas.width, H = this.canvas.height;

    // Background
    c.fillStyle = '#050510';
    c.fillRect(0, 0, W, H);

    // Frequency grid (log scale, 20 Hz - 20 kHz)
    c.strokeStyle = 'rgba(212,175,55,0.12)';
    c.lineWidth = 1;
    c.font = '9px monospace';
    c.fillStyle = 'rgba(212,175,55,0.4)';
    const freqs = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
    freqs.forEach(f => {
      const x = this._logX(f, W);
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, H);
      c.stroke();
      c.fillText(f >= 1000 ? (f/1000) + 'k' : f, x + 2, H - 4);
    });

    // dB lines
    for (let db = -60; db <= 0; db += 12){
      const y = ((0 - db) / 60) * H;
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(W, y);
      c.stroke();
    }

    // Spectrum bars
    const numBars = 256;
    const barW = W / numBars;
    const peakHold = this.peakHold;

    for (let i = 0; i < numBars; i++){
      // Map bar index to log-frequency bin
      const freq = 20 * Math.pow(1000, i / numBars);   // 20 Hz → 20 kHz
      const bin = Math.round((freq / (this.ctx.sampleRate / 2)) * this.freqData.length);
      const v = (this.freqData[Math.min(bin, this.freqData.length - 1)] || 0) / 255;
      const h = v * H;

      // Peak hold
      if (h > peakHold[i]) peakHold[i] = h;
      else peakHold[i] = Math.max(h, peakHold[i] - 2);

      // Color gradient by frequency
      const hue = 45 + (i / numBars) * 180;   // gold → cyan
      const grad = c.createLinearGradient(0, H - h, 0, H);
      grad.addColorStop(0, `hsl(${hue}, 80%, 60%)`);
      grad.addColorStop(1, `hsl(${hue}, 60%, 30%)`);
      c.fillStyle = grad;
      c.fillRect(i * barW, H - h, barW - 1, h);

      // Peak
      c.fillStyle = `hsla(${hue}, 90%, 75%, 0.7)`;
      c.fillRect(i * barW, H - peakHold[i], barW - 1, 2);
    }
  }

  _logX(freq, W){
    const minF = 20, maxF = 20000;
    return W * Math.log10(freq / minF) / Math.log10(maxF / minF);
  }

  dispose(){
    this.running = false;
    try { this.source.disconnect(this.analyser); } catch(e){}
  }
}

// ============================================================
// BPM DETECTOR
// ============================================================
class BPMDetector {
  constructor(ctx, sourceNode){
    this.ctx = ctx;
    this.source = sourceNode;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0;
    sourceNode.connect(this.analyser);

    this.prevSpec = new Float32Array(this.analyser.frequencyBinCount);
    this.onsets = [];      // timestamps of detected onsets
    this.bpm = 0;
    this.confidence = 0;
    this.lastOnset = 0;

    this.running = true;
    this._tick();
  }

  _tick(){
    if (!this.running) return;
    const data = new Float32Array(this.analyser.frequencyBinCount);
    this.analyser.getFloatFrequencyData(data);

    // Spectral flux — positive changes only
    let flux = 0;
    for (let i = 0; i < data.length; i++){
      const d = data[i] - this.prevSpec[i];
      if (d > 0) flux += d;
    }
    this.prevSpec.set(data);

    // Onset threshold (adaptive)
    const now = this.ctx.currentTime;
    if (flux > 60 && now - this.lastOnset > 0.1){
      this.onsets.push(now);
      this.lastOnset = now;
      if (this.onsets.length > 40) this.onsets.shift();
      this._estimate();
    }

    requestAnimationFrame(() => this._tick());
  }

  _estimate(){
    const n = this.onsets.length;
    if (n < 4) return;
    const intervals = [];
    for (let i = 1; i < n; i++){
      const dt = this.onsets[i] - this.onsets[i-1];
      if (dt > 0.2 && dt < 2) intervals.push(dt);
    }
    if (intervals.length < 3) return;

    // Autocorrelation over plausible BPM range 60-180
    const minBPM = 60, maxBPM = 180;
    let bestBPM = 0, bestScore = 0;
    for (let bpm = minBPM; bpm <= maxBPM; bpm += 0.5){
      const period = 60 / bpm;
      let score = 0;
      intervals.forEach(iv => {
        const ratio = iv / period;
        const frac = ratio - Math.floor(ratio);
        if (frac < 0.1 || frac > 0.9) score += 1;
      });
      // Also check half/double
      const halfPeriod = 60 / (bpm / 2);
      let halfScore = 0;
      intervals.forEach(iv => {
        const ratio = iv / halfPeriod;
        const frac = ratio - Math.floor(ratio);
        if (frac < 0.1 || frac > 0.9) halfScore += 1;
      });
      if (score > bestScore){ bestScore = score; bestBPM = bpm; }
      if (halfScore > bestScore){ bestScore = halfScore; bestBPM = bpm / 2; }
    }

    if (bestScore > 0){
      this.bpm = bestBPM;
      this.confidence = bestScore / intervals.length;
    }
  }

  getBPM(){ return this.bpm; }
  getConfidence(){ return this.confidence; }
  reset(){ this.onsets = []; this.bpm = 0; this.confidence = 0; }
  dispose(){ this.running = false; try { this.source.disconnect(this.analyser); } catch(e){} }
}

// ============================================================
// KEY DETECTOR (Krumhansl-Schmuckler)
// ============================================================
class KeyDetector {
  constructor(ctx, sourceNode){
    this.ctx = ctx;
    this.source = sourceNode;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 8192;
    sourceNode.connect(this.analyser);

    this.chroma = new Float32Array(12);  // pitch class energy
    this.chromaHistory = [];
    this.running = true;
    this.keyName = '—';
    this.keyScore = 0;

    this._tick();
  }

  _tick(){
    if (!this.running) return;
    const freqData = new Float32Array(this.analyser.frequencyBinCount);
    this.analyser.getFloatFrequencyData(freqData);

    // Accumulate chroma
    const binHz = this.ctx.sampleRate / 2 / freqData.length;
    for (let i = 1; i < freqData.length; i++){
      const hz = i * binHz;
      if (hz < 65 || hz > 4000) continue;
      const db = freqData[i];
      if (db < -80) continue;
      // Convert Hz to pitch class
      const midi = 69 + 12 * Math.log2(hz / 440);
      const pc = ((Math.round(midi) % 12) + 12) % 12;
      const linear = Math.pow(10, db / 20);
      this.chroma[pc] += linear;
    }

    this.chromaHistory.push(Array.from(this.chroma));
    if (this.chromaHistory.length > 30) this.chromaHistory.shift();

    // Decay chroma slowly so old energy fades
    for (let i = 0; i < 12; i++) this.chroma[i] *= 0.98;

    this._analyze();
    requestAnimationFrame(() => this._tick());
  }

  _analyze(){
    if (this.chromaHistory.length < 10) return;

    // Average chroma
    const avg = new Float32Array(12);
    this.chromaHistory.forEach(c => c.forEach((v, i) => avg[i] += v));
    avg.forEach((v, i) => avg[i] /= this.chromaHistory.length);

    // Normalize
    const sum = avg.reduce((a, b) => a + b, 0);
    if (sum < 1e-9) return;
    const norm = Array.from(avg).map(v => v / sum);

    // Krumhansl-Schmuckler profiles
    const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
    const MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

    const NOTES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

    let bestScore = -2, bestKey = '—';

    for (let root = 0; root < 12; root++){
      for (let mode = 0; mode < 2; mode++){
        const profile = mode === 0 ? MAJOR : MINOR;
        // Rotate profile to root
        const rotated = [];
        for (let i = 0; i < 12; i++) rotated.push(profile[(i - root + 12) % 12]);

        // Pearson correlation
        const corr = this._pearson(norm, rotated);
        if (corr > bestScore){
          bestScore = corr;
          bestKey = NOTES[root] + (mode === 0 ? ' Major' : ' Minor');
        }
      }
    }

    this.keyName = bestKey;
    this.keyScore = bestScore;
  }

  _pearson(a, b){
    const n = a.length;
    const ma = a.reduce((s, v) => s + v, 0) / n;
    const mb = b.reduce((s, v) => s + v, 0) / n;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++){
      const da_i = a[i] - ma;
      const db_i = b[i] - mb;
      num += da_i * db_i;
      da += da_i * da_i;
      db += db_i * db_i;
    }
    const den = Math.sqrt(da * db);
    return den > 1e-9 ? num / den : 0;
  }

  getKey(){ return this.keyName; }
  getScore(){ return this.keyScore; }
  getChroma(){ return Array.from(this.chroma); }
  reset(){ this.chroma.fill(0); this.chromaHistory = []; this.keyName = '—'; }
  dispose(){ this.running = false; try { this.source.disconnect(this.analyser); } catch(e){} }
}

// ============================================================
// GONIOMETER
// ============================================================
class Goniometer {
  constructor(ctx, sourceNode, canvas){
    this.ctx = ctx;
    this.source = sourceNode;
    this.canvas = canvas;
    this.splitter = ctx.createChannelSplitter(2);
    this.analyserL = ctx.createAnalyser();
    this.analyserR = ctx.createAnalyser();
    this.analyserL.fftSize = 1024;
    this.analyserR.fftSize = 1024;
    sourceNode.connect(this.splitter);
    this.splitter.connect(this.analyserL, 0);
    this.splitter.connect(this.analyserR, 1);
    this.running = true;
    this._tick();
  }

  _tick(){
    if (!this.running) return;
    const L = new Float32Array(this.analyserL.fftSize);
    const R = new Float32Array(this.analyserR.fftSize);
    this.analyserL.getFloatTimeDomainData(L);
    this.analyserR.getFloatTimeDomainData(R);
    this._render(L, R);
    requestAnimationFrame(() => this._tick());
  }

  _render(L, R){
    if (!this.canvas) return;
    const c = this.canvas.getContext('2d');
    const W = this.canvas.width, H = this.canvas.height;
    const cx = W / 2, cy = H / 2;
    const R_MAX = Math.min(W, H) * 0.45;

    // Fade background
    c.fillStyle = 'rgba(5,5,16,0.35)';
    c.fillRect(0, 0, W, H);

    // Guides
    c.strokeStyle = 'rgba(212,175,55,0.15)';
    c.lineWidth = 1;
    [0.25, 0.5, 0.75, 1.0].forEach(r => {
      c.beginPath();
      c.arc(cx, cy, R_MAX * r, 0, Math.PI * 2);
      c.stroke();
    });
    // Cross
    c.beginPath();
    c.moveTo(cx - R_MAX, cy); c.lineTo(cx + R_MAX, cy);
    c.moveTo(cx, cy - R_MAX); c.lineTo(cx, cy + R_MAX);
    c.stroke();

    // Labels
    c.fillStyle = 'rgba(212,175,55,0.5)';
    c.font = '10px monospace';
    c.fillText('L', cx - R_MAX - 12, cy + 3);
    c.fillText('R', cx + R_MAX + 4, cy + 3);
    c.fillText('+M', cx - 8, 14);
    c.fillText('-M', cx - 8, H - 6);

    // Points — L on X (rotated 45°), R on Y
    c.fillStyle = 'rgba(255,217,102,0.7)';
    for (let i = 0; i < L.length; i += 4){
      const l = L[i], r = R[i];
      // 45° rotation for Lissajous display
      const x = (l - r) * R_MAX;
      const y = -(l + r) * R_MAX * 0.5;
      c.fillRect(cx + x, cy + y, 1.5, 1.5);
    }
  }

  dispose(){
    this.running = false;
    try { this.source.disconnect(this.splitter); } catch(e){}
  }
}

// ============================================================
// REFERENCE A/B COMPARISON
// ============================================================
class ReferenceComparison {
  constructor(ctx){
    this.ctx = ctx;
    this.references = new Map();  // name → { buffer, lufs, truePeak }
  }

  async loadReference(name, fileOrUrl){
    let buffer;
    if (typeof fileOrUrl === 'string'){
      const resp = await fetch(fileOrUrl);
      const arr = await resp.arrayBuffer();
      buffer = await this.ctx.decodeAudioData(arr);
    } else {
      const arr = await fileOrUrl.arrayBuffer();
      buffer = await this.ctx.decodeAudioData(arr);
    }
    const lufs = this.computeLUFS(buffer);
    const tp = this.computeTruePeak(buffer);
    this.references.set(name, { buffer, lufs, tp });
    return { name, lufs, tp, duration: buffer.duration };
  }

  computeLUFS(buffer){
    const numCh = buffer.numberOfChannels;
    const sr = buffer.sampleRate;
    const blockSize = Math.floor(0.4 * sr);
    const totalBlocks = Math.floor(buffer.length / blockSize);
    const blocks = [];
    for (let b = 0; b < totalBlocks; b++){
      let sum = 0;
      for (let ch = 0; ch < numCh; ch++){
        const data = buffer.getChannelData(ch);
        for (let i = 0; i < blockSize; i++){
          const s = data[b * blockSize + i];
          sum += s * s;
        }
      }
      const ms = sum / (blockSize * numCh);
      blocks.push({ lufs: -0.691 + 10 * Math.log10(ms + 1e-12), ms });
    }
    const above = blocks.filter(b => b.lufs > -70);
    if (!above.length) return -Infinity;
    const absMs = above.reduce((s, b) => s + b.ms, 0) / above.length;
    const absLufs = -0.691 + 10 * Math.log10(absMs + 1e-12);
    const valid = above.filter(b => b.lufs > absLufs - 10);
    if (!valid.length) return absLufs;
    const ms = valid.reduce((s, b) => s + b.ms, 0) / valid.length;
    return -0.691 + 10 * Math.log10(ms + 1e-12);
  }

  computeTruePeak(buffer){
    let peak = 0;
    for (let ch = 0; ch < buffer.numberOfChannels; ch++){
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < data.length; i++){
        const a = Math.abs(data[i]);
        if (a > peak) peak = a;
      }
    }
    return peak > 0 ? 20 * Math.log10(peak) : -Infinity;
  }

  /** Gain needed to match reference loudness. */
  gainToMatch(currentLufs, refName){
    const ref = this.references.get(refName);
    if (!ref) return 0;
    return ref.lufs - currentLufs;
  }

  /** Play reference A/B toggle. */
  async playReference(name){
    const ref = this.references.get(name);
    if (!ref) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = ref.buffer;
    src.connect(window.Orriphael.master);
    src.start();
    return src;
  }

  listReferences(){
    return Array.from(this.references.entries()).map(([name, data]) => ({
      name, lufs: data.lufs, tp: data.tp, duration: data.buffer.duration
    }));
  }

  removeReference(name){ this.references.delete(name); }
}

window.OrriphaelAnalysis = {
  SpectrumAnalyzer,
  BPMDetector,
  KeyDetector,
  Goniometer,
  ReferenceComparison,
};

console.log('[Orriphael] Analysis suite loaded');
})();
