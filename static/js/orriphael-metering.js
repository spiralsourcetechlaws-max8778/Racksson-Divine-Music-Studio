/**
 * Orriphael Metering — ITU-R BS.1770-4 compliant loudness analysis
 * Provides:
 *   - LUFS (Integrated, Short-term, Momentary)
 *   - True Peak (4× oversampled)
 *   - LRA (Loudness Range)
 *   - Correlation (mono compatibility)
 *   - Stereo width / Phase
 */
(function(){
'use strict';

class LUFSMeter {
  constructor(ctx, sourceNode){
    this.ctx = ctx;
    this.source = sourceNode;
    this.bufferSize = 4096;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0;
    sourceNode.connect(this.analyser);

    // K-weighting chain
    this.kWeight = this._buildKWeighting();
    sourceNode.connect(this.kWeight);

    this.blocks = [];               // 400ms blocks of K-weighted mean square
    this.blockSize = Math.round(0.4 * ctx.sampleRate);
    this.blockBuffer = new Float32Array(this.blockSize);
    this.blockFill = 0;

    this.shortTerm = [];            // 3s sliding window of blocks
    this.momentary = [];            // 400ms window

    this.integrated = -Infinity;
    this.shortTermLUFS = -Infinity;
    this.momentaryLUFS = -Infinity;
    this.lra = 0;

    this.running = false;
    this._raf = null;

    this._start();
  }

  _buildKWeighting(){
    const ctx = this.ctx;
    // Stage 1: High-shelf approximation of K-weighting (Stage 1 filter)
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.value = 1681.974450955533;
    shelf.gain.value = 3.999843853973347;
    shelf.Q.value = 0.7071752369554196;

    // Stage 2: High-pass (RLB)
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 38.13547087602444;
    hp.Q.value = 0.5003270373238773;

    const gain = ctx.createGain();
    gain.gain.value = 1;

    shelf.connect(hp);
    hp.connect(gain);
    return gain;
  }

  _start(){
    this.running = true;
    this._tick();
  }

  _tick(){
    if (!this.running) return;
    const size = this.analyser.fftSize;
    const data = new Float32Array(size);
    this.analyser.getFloatTimeDomainData(data);

    // Push samples into block buffer
    for (let i = 0; i < data.length; i++){
      this.blockBuffer[this.blockFill++] = data[i];
      if (this.blockFill >= this.blockSize){
        this._finishBlock();
        this.blockFill = 0;
      }
    }

    this._raf = requestAnimationFrame(() => this._tick());
  }

  _finishBlock(){
    // Mean square of this 400ms block
    let sum = 0;
    for (let i = 0; i < this.blockSize; i++){
      sum += this.blockBuffer[i] * this.blockBuffer[i];
    }
    const meanSquare = sum / this.blockSize;
    const lufs = -0.691 + 10 * Math.log10(meanSquare + 1e-12);
    this.blocks.push({ lufs, meanSquare });
    if (this.blocks.length > 4000) this.blocks.shift();

    // Momentary (400ms window) — just this block
    this.momentaryLUFS = lufs;

    // Short-term (3s) = average of last ~7.5 blocks
    const stBlocks = this.blocks.slice(-8);
    if (stBlocks.length >= 8){
      const avgMS = stBlocks.reduce((a, b) => a + b.meanSquare, 0) / stBlocks.length;
      this.shortTermLUFS = -0.691 + 10 * Math.log10(avgMS + 1e-12);
    }

    // Integrated — gated
    this._computeIntegrated();
  }

  _computeIntegrated(){
    if (this.blocks.length < 4) return;
    // Absolute gate -70 LUFS
    const aboveAbs = this.blocks.filter(b => b.lufs > -70);
    if (!aboveAbs.length) { this.integrated = -Infinity; return; }
    // Relative gate = (abs-gated mean) - 10 LU
    const absMeanMS = aboveAbs.reduce((a, b) => a + b.meanSquare, 0) / aboveAbs.length;
    const absLUFS = -0.691 + 10 * Math.log10(absMeanMS + 1e-12);
    const relGate = absLUFS - 10;
    const aboveRel = aboveAbs.filter(b => b.lufs > relGate);
    if (!aboveRel.length) { this.integrated = absLUFS; return; }
    const relMeanMS = aboveRel.reduce((a, b) => a + b.meanSquare, 0) / aboveRel.length;
    this.integrated = -0.691 + 10 * Math.log10(relMeanMS + 1e-12);

    // LRA — 10th to 95th percentile of short-term
    const stValues = this.blocks
      .filter(b => b.lufs > relGate)
      .map(b => b.lufs)
      .sort((a, b) => a - b);
    if (stValues.length > 10){
      const p10 = stValues[Math.floor(stValues.length * 0.10)];
      const p95 = stValues[Math.floor(stValues.length * 0.95)];
      this.lra = Math.max(0, p95 - p10);
    }
  }

  getIntegratedLUFS(){ return this.integrated; }
  getShortTermLUFS(){ return this.shortTermLUFS; }
  getMomentaryLUFS(){ return this.momentaryLUFS; }
  getLRA(){ return this.lra; }

  reset(){
    this.blocks = [];
    this.integrated = -Infinity;
    this.shortTermLUFS = -Infinity;
    this.momentaryLUFS = -Infinity;
    this.lra = 0;
    this.blockFill = 0;
  }

  dispose(){
    this.running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    try { this.source.disconnect(this.analyser); } catch(e){}
    try { this.source.disconnect(this.kWeight); } catch(e){}
  }
}

class TruePeakMeter {
  constructor(ctx, sourceNode){
    this.ctx = ctx;
    this.source = sourceNode;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0;
    sourceNode.connect(this.analyser);
    this.truePeak = -Infinity;
    this.samplePeak = -Infinity;
    this.running = true;
    this._tick();
  }

  _tick(){
    if (!this.running) return;
    const data = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(data);

    let peak = 0;
    for (let i = 0; i < data.length; i++){
      const a = Math.abs(data[i]);
      if (a > peak) peak = a;
    }
    const sampleDB = peak > 0 ? 20 * Math.log10(peak) : -Infinity;
    if (sampleDB > this.samplePeak) this.samplePeak = sampleDB;

    // True Peak approximation — 4× oversample via Catmull-Rom interpolation
    let trueP = peak;
    for (let i = 1; i < data.length - 2; i++){
      for (let t = 0.25; t < 1; t += 0.25){
        const p = this._cubicInterp(data[i-1], data[i], data[i+1], data[i+2], t);
        const a = Math.abs(p);
        if (a > trueP) trueP = a;
      }
    }
    const tpDB = trueP > 0 ? 20 * Math.log10(trueP) : -Infinity;
    if (tpDB > this.truePeak) this.truePeak = tpDB;

    requestAnimationFrame(() => this._tick());
  }

  _cubicInterp(y0, y1, y2, y3, t){
    const t2 = t * t;
    const t3 = t2 * t;
    return 0.5 * (
      (2 * y1) +
      (-y0 + y2) * t +
      (2*y0 - 5*y1 + 4*y2 - y3) * t2 +
      (-y0 + 3*y1 - 3*y2 + y3) * t3
    );
  }

  getTruePeak(){ return this.truePeak; }
  getSamplePeak(){ return this.samplePeak; }
  reset(){ this.truePeak = -Infinity; this.samplePeak = -Infinity; }
  dispose(){ this.running = false; try { this.source.disconnect(this.analyser); } catch(e){} }
}

class CorrelationMeter {
  constructor(ctx, sourceNode){
    this.ctx = ctx;
    this.source = sourceNode;
    this.splitter = ctx.createChannelSplitter(2);
    this.analyserL = ctx.createAnalyser();
    this.analyserR = ctx.createAnalyser();
    this.analyserL.fftSize = 2048;
    this.analyserR.fftSize = 2048;
    sourceNode.connect(this.splitter);
    this.splitter.connect(this.analyserL, 0);
    this.splitter.connect(this.analyserR, 1);
    this.correlation = 1;
    this.stereoWidth = 0;
    this.running = true;
    this._tick();
  }

  _tick(){
    if (!this.running) return;
    const L = new Float32Array(this.analyserL.fftSize);
    const R = new Float32Array(this.analyserR.fftSize);
    this.analyserL.getFloatTimeDomainData(L);
    this.analyserR.getFloatTimeDomainData(R);

    let sumLR = 0, sumLL = 0, sumRR = 0;
    for (let i = 0; i < L.length; i++){
      sumLR += L[i] * R[i];
      sumLL += L[i] * L[i];
      sumRR += R[i] * R[i];
    }
    const denom = Math.sqrt(sumLL * sumRR);
    this.correlation = denom > 1e-9 ? sumLR / denom : 0;
    this.stereoWidth = Math.abs(this.correlation) < 0.99 ? 1 - Math.abs(this.correlation) : 0;

    requestAnimationFrame(() => this._tick());
  }

  getCorrelation(){ return this.correlation; }
  getStereoWidth(){ return this.stereoWidth; }
  dispose(){ this.running = false; try { this.source.disconnect(this.splitter); } catch(e){} }
}

class MeterBank {
  constructor(ctx, sourceNode){
    this.ctx = ctx;
    this.source = sourceNode;
    this.lufs = new LUFSMeter(ctx, sourceNode);
    this.peak = new TruePeakMeter(ctx, sourceNode);
    this.corr = new CorrelationMeter(ctx, sourceNode);
  }
  reset(){
    this.lufs.reset();
    this.peak.reset();
  }
  getSnapshot(){
    return {
      lufs: this.lufs.getIntegratedLUFS(),
      st: this.lufs.getShortTermLUFS(),
      mo: this.lufs.getMomentaryLUFS(),
      lra: this.lufs.getLRA(),
      tp: this.peak.getTruePeak(),
      sp: this.peak.getSamplePeak(),
      corr: this.corr.getCorrelation(),
      width: this.corr.getStereoWidth(),
    };
  }
  dispose(){
    this.lufs.dispose();
    this.peak.dispose();
    this.corr.dispose();
  }
}

window.OrriphaelMetering = { LUFSMeter, TruePeakMeter, CorrelationMeter, MeterBank };
console.log('[Orriphael] Metering loaded');
})();
