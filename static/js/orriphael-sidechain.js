/**
 * Orriphael Sidechain — Kick-triggers-bass / ducking compressor
 * Uses an envelope follower on a trigger signal → gain reduction on target
 */
(function(){
'use strict';

class SidechainCompressor {
  constructor(ctx, targetNode, opts){
    this.ctx = ctx;
    this.target = targetNode;
    this.opts = Object.assign({
      threshold: -18,
      ratio: 4,
      attack: 0.005,
      release: 0.15,
      makeup: 0,
    }, opts || {});

    this.triggerInput = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.3;

    this.duckGain = ctx.createGain();
    this.duckGain.gain.value = 1;
    this.target.connect(this.duckGain);
    this.duckGain.connect(ctx.destination);

    this.triggerInput.connect(this.analyser);
    this.envelope = 0;
    this.reduction = 0;
    this.running = true;

    this._tick();
  }

  connectTrigger(sourceNode){
    try { sourceNode.connect(this.triggerInput); } catch(e){}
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

    // Envelope follower
    const peakDB = peak > 0 ? 20 * Math.log10(peak) : -80;
    const targetReduction = peakDB > this.opts.threshold
      ? Math.min(0, (this.opts.threshold - peakDB) / this.opts.ratio)
      : 0;

    const now = this.ctx.currentTime;
    if (targetReduction < this.reduction){
      // Attack
      this.reduction += (targetReduction - this.reduction) * Math.min(1, this.opts.attack * 1000);
    } else {
      // Release
      this.reduction += (targetReduction - this.reduction) * Math.min(1, this.opts.release * 1000);
    }

    // Apply gain
    const gain = Math.pow(10, (this.reduction + this.opts.makeup) / 20);
    this.duckGain.gain.setTargetAtTime(gain, now, 0.01);

    requestAnimationFrame(() => this._tick());
  }

  setThreshold(db){ this.opts.threshold = db; }
  setRatio(r){ this.opts.ratio = r; }
  setAttack(sec){ this.opts.attack = sec; }
  setRelease(sec){ this.opts.release = sec; }
  setMakeup(db){ this.opts.makeup = db; }

  getReduction(){ return this.reduction; }

  dispose(){
    this.running = false;
    try { this.duckGain.disconnect(); } catch(e){}
  }
}

window.OrriphaelSidechain = SidechainCompressor;
console.log('[Orriphael] Sidechain loaded');
})();
