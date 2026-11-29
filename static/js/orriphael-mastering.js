/**
 * Orriphael Mastering — Multiband Comp + Master EQ + Limiter + Dither
 * Plus multi-format export (WAV 16/24/32-bit + MP3) and stem rendering.
 */
(function(){
'use strict';

// ============================================================
// MASTERING CHAIN
// ============================================================
class MasteringChain {
  constructor(ctx, inputNode, outputNode){
    this.ctx = ctx;
    this.input = inputNode;
    this.output = outputNode || ctx.destination;

    // Order: Input → EQ → Multiband → Limiter → Output
    this.buildChain();
  }

  buildChain(){
    const ctx = this.ctx;

    // --- Master EQ (3-band) ---
    this.eqLow = ctx.createBiquadFilter();
    this.eqLow.type = 'lowshelf';
    this.eqLow.frequency.value = 200;
    this.eqLow.gain.value = 0;

    this.eqMid = ctx.createBiquadFilter();
    this.eqMid.type = 'peaking';
    this.eqMid.frequency.value = 1000;
    this.eqMid.Q.value = 1;
    this.eqMid.gain.value = 0;

    this.eqHigh = ctx.createBiquadFilter();
    this.eqHigh.type = 'highshelf';
    this.eqHigh.frequency.value = 4000;
    this.eqHigh.gain.value = 0;

    // --- Multiband Compressor (3-band) ---
    // Split into low/mid/high
    this.splitLow = ctx.createBiquadFilter();
    this.splitLow.type = 'lowpass';
    this.splitLow.frequency.value = 200;
    this.splitLow.Q.value = 0.707;

    this.splitHigh = ctx.createBiquadFilter();
    this.splitHigh.type = 'highpass';
    this.splitHigh.frequency.value = 4000;
    this.splitHigh.Q.value = 0.707;

    // Mid = input - low - high (using inverted-phase low+high summed into mid)
    // Simpler: bandpass 200-4000
    this.splitMid = ctx.createBiquadFilter();
    this.splitMid.type = 'bandpass';
    this.splitMid.frequency.value = 1000;
    this.splitMid.Q.value = 0.5;

    // Per-band compressors
    this.compLow = ctx.createDynamicsCompressor();
    this.compLow.threshold.value = -20;
    this.compLow.knee.value = 6;
    this.compLow.ratio.value = 3;
    this.compLow.attack.value = 0.02;
    this.compLow.release.value = 0.25;

    this.compMid = ctx.createDynamicsCompressor();
    this.compMid.threshold.value = -18;
    this.compMid.knee.value = 6;
    this.compMid.ratio.value = 3;
    this.compMid.attack.value = 0.01;
    this.compMid.release.value = 0.2;

    this.compHigh = ctx.createDynamicsCompressor();
    this.compHigh.threshold.value = -18;
    this.compHigh.knee.value = 6;
    this.compHigh.ratio.value = 3;
    this.compHigh.attack.value = 0.005;
    this.compHigh.release.value = 0.15;

    // Per-band make-up gains
    this.gainLow = ctx.createGain();
    this.gainLow.gain.value = 1;
    this.gainMid = ctx.createGain();
    this.gainMid.gain.value = 1;
    this.gainHigh = ctx.createGain();
    this.gainHigh.gain.value = 1;

    // Sum bus
    this.sumBus = ctx.createGain();
    this.sumBus.gain.value = 1;

    // --- Limiter (brickwall) ---
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -1;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.001;
    this.limiter.release.value = 0.05;

    // --- Master gain (post-mastering) ---
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 1;

    // ---- Wire ----
    // Input → EQ
    this.input.connect(this.eqLow);
    this.eqLow.connect(this.eqMid);
    this.eqMid.connect(this.eqHigh);

    // EQ → 3 splits
    this.eqHigh.connect(this.splitLow);
    this.eqHigh.connect(this.splitMid);
    this.eqHigh.connect(this.splitHigh);

    // Splits → their compressors → their gains → sum
    this.splitLow.connect(this.compLow);
    this.compLow.connect(this.gainLow);
    this.gainLow.connect(this.sumBus);

    this.splitMid.connect(this.compMid);
    this.compMid.connect(this.gainMid);
    this.gainMid.connect(this.sumBus);

    this.splitHigh.connect(this.compHigh);
    this.compHigh.connect(this.gainHigh);
    this.gainHigh.connect(this.sumBus);

    // Sum → Limiter → Master → Output
    this.sumBus.connect(this.limiter);
    this.limiter.connect(this.masterGain);
    this.masterGain.connect(this.output);
  }

  // ---- EQ setters ----
  setEqLow(db){ this.eqLow.gain.setTargetAtTime(db, this.ctx.currentTime, 0.05); }
  setEqMid(db){ this.eqMid.gain.setTargetAtTime(db, this.ctx.currentTime, 0.05); }
  setEqHigh(db){ this.eqHigh.gain.setTargetAtTime(db, this.ctx.currentTime, 0.05); }

  // ---- Multiband setters ----
  setCompLow(thresh, ratio){ this.compLow.threshold.value = thresh; this.compLow.ratio.value = ratio; }
  setCompMid(thresh, ratio){ this.compMid.threshold.value = thresh; this.compMid.ratio.value = ratio; }
  setCompHigh(thresh, ratio){ this.compHigh.threshold.value = thresh; this.compHigh.ratio.value = ratio; }

  setMakeupLow(db){ this.gainLow.gain.value = Math.pow(10, db / 20); }
  setMakeupMid(db){ this.gainMid.gain.value = Math.pow(10, db / 20); }
  setMakeupHigh(db){ this.gainHigh.gain.value = Math.pow(10, db / 20); }

  // ---- Limiter setters ----
  setLimiterThreshold(db){ this.limiter.threshold.setTargetAtTime(db, this.ctx.currentTime, 0.02); }
  setMasterGain(db){ this.masterGain.gain.setTargetAtTime(Math.pow(10, db/20), this.ctx.currentTime, 0.02); }

  // ---- Get current reduction values ----
  getReduction(){
    return {
      low: this.compLow.reduction || 0,
      mid: this.compMid.reduction || 0,
      high: this.compHigh.reduction || 0,
      limiter: this.limiter.reduction || 0,
    };
  }

  dispose(){
    try { this.input.disconnect(); } catch(e){}
    try { this.masterGain.disconnect(); } catch(e){}
  }
}

// ============================================================
// OFFLINE MASTERING CHAIN (for export)
// ============================================================
function buildOfflineMastering(offlineCtx, params){
  const c = offlineCtx;

  const eqLow = c.createBiquadFilter();
  eqLow.type = 'lowshelf'; eqLow.frequency.value = 200;
  eqLow.gain.value = params.eqLow || 0;

  const eqMid = c.createBiquadFilter();
  eqMid.type = 'peaking'; eqMid.frequency.value = 1000; eqMid.Q.value = 1;
  eqMid.gain.value = params.eqMid || 0;

  const eqHigh = c.createBiquadFilter();
  eqHigh.type = 'highshelf'; eqHigh.frequency.value = 4000;
  eqHigh.gain.value = params.eqHigh || 0;

  const splitLow = c.createBiquadFilter();
  splitLow.type = 'lowpass'; splitLow.frequency.value = 200; splitLow.Q.value = 0.707;
  const splitMid = c.createBiquadFilter();
  splitMid.type = 'bandpass'; splitMid.frequency.value = 1000; splitMid.Q.value = 0.5;
  const splitHigh = c.createBiquadFilter();
  splitHigh.type = 'highpass'; splitHigh.frequency.value = 4000; splitHigh.Q.value = 0.707;

  const mkComp = (thresh, ratio, attack, release) => {
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = thresh;
    comp.knee.value = 6;
    comp.ratio.value = ratio;
    comp.attack.value = attack;
    comp.release.value = release;
    return comp;
  };

  const compLow = mkComp(params.compLowThresh ?? -20, params.compLowRatio ?? 3, 0.02, 0.25);
  const compMid = mkComp(params.compMidThresh ?? -18, params.compMidRatio ?? 3, 0.01, 0.2);
  const compHigh = mkComp(params.compHighThresh ?? -18, params.compHighRatio ?? 3, 0.005, 0.15);

  const gainLow = c.createGain();
  gainLow.gain.value = Math.pow(10, (params.makeupLow || 0) / 20);
  const gainMid = c.createGain();
  gainMid.gain.value = Math.pow(10, (params.makeupMid || 0) / 20);
  const gainHigh = c.createGain();
  gainHigh.gain.value = Math.pow(10, (params.makeupHigh || 0) / 20);

  const sum = c.createGain();

  const limiter = c.createDynamicsCompressor();
  limiter.threshold.value = params.limiterThresh ?? -1;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.05;

  const masterGain = c.createGain();
  masterGain.gain.value = Math.pow(10, (params.masterGain || 0) / 20);

  // Wire
  eqLow.connect(eqMid); eqMid.connect(eqHigh);
  eqHigh.connect(splitLow); eqHigh.connect(splitMid); eqHigh.connect(splitHigh);

  splitLow.connect(compLow); compLow.connect(gainLow); gainLow.connect(sum);
  splitMid.connect(compMid); compMid.connect(gainMid); gainMid.connect(sum);
  splitHigh.connect(compHigh); compHigh.connect(gainHigh); gainHigh.connect(sum);

  sum.connect(limiter); limiter.connect(masterGain);

  return { input: eqLow, output: masterGain };
}

// ============================================================
// EXPORT — WAV (16 / 24 / 32-bit) + MP3 + Stems
// ============================================================
const Export = {

  /** Convert AudioBuffer to WAV with dithering for 16/24-bit. */
  toWav(buffer, bitDepth = 16, dither = true){
    const numCh = buffer.numberOfChannels;
    const sr = buffer.sampleRate;
    const len = buffer.length;
    const bytesPerSample = bitDepth / 8;
    const dataSize = len * numCh * bytesPerSample;
    const bufferSize = 44 + dataSize;
    const arrayBuffer = new ArrayBuffer(bufferSize);
    const view = new DataView(arrayBuffer);

    const writeString = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    // RIFF header
    writeString(0, 'RIFF');
    view.setUint32(4, bufferSize - 8, true);
    writeString(8, 'WAVE');

    // fmt chunk
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);       // PCM
    view.setUint16(22, numCh, true);
    view.setUint32(24, sr, true);
    view.setUint32(28, sr * numCh * bytesPerSample, true);
    view.setUint16(32, numCh * bytesPerSample, true);
    view.setUint16(34, bitDepth, true);

    // data chunk
    writeString(36, 'data');
    view.setUint32(40, dataSize, true);

    const channels = [];
    for (let c = 0; c < numCh; c++) channels.push(buffer.getChannelData(c));

    // TPDF dither for 16/24-bit
    const ditherAmp = dither && bitDepth <= 24 ? 1 / Math.pow(2, bitDepth - 1) : 0;

    let offset = 44;
    const scale = bitDepth === 16 ? 0x7FFF
                : bitDepth === 24 ? 0x7FFFFF
                : 1;   // 32-bit float uses direct value

    for (let i = 0; i < len; i++){
      for (let c = 0; c < numCh; c++){
        let sample = channels[c][i];
        if (ditherAmp > 0){
          sample += (Math.random() - Math.random()) * ditherAmp;
        }

        if (bitDepth === 16){
          const s = Math.max(-1, Math.min(1, sample));
          view.setInt16(offset, s * scale, true);
          offset += 2;
        } else if (bitDepth === 24){
          const s = Math.max(-1, Math.min(1, sample));
          const intVal = Math.round(s * scale);
          // 24-bit little-endian (3 bytes)
          view.setUint8(offset, intVal & 0xFF);
          view.setUint8(offset + 1, (intVal >> 8) & 0xFF);
          view.setUint8(offset + 2, (intVal >> 16) & 0xFF);
          offset += 3;
        } else if (bitDepth === 32){
          // 32-bit float (full precision)
          view.setFloat32(offset, sample, true);
          offset += 4;
        }
      }
    }

    return new Blob([arrayBuffer], { type: 'audio/wav' });
  },

  /** Convert AudioBuffer to MP3 via lamejs. */
  toMp3(buffer, kbps = 320){
    if (typeof lamejs === 'undefined') throw new Error('MP3 encoder not loaded');
    const numCh = Math.min(2, buffer.numberOfChannels);
    const sr = buffer.sampleRate;
    const encoder = new lamejs.Mp3Encoder(numCh, sr, kbps);

    const f32To16 = (f32) => {
      const out = new Int16Array(f32.length);
      for (let i = 0; i < f32.length; i++){
        const s = Math.max(-1, Math.min(1, f32[i]));
        out[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
      }
      return out;
    };

    const left = f32To16(buffer.getChannelData(0));
    const right = numCh > 1 ? f32To16(buffer.getChannelData(1)) : left;
    const blockSize = 1152;
    const chunks = [];

    for (let i = 0; i < left.length; i += blockSize){
      const l = left.subarray(i, i + blockSize);
      const r = right.subarray(i, i + blockSize);
      const buf = numCh > 1 ? encoder.encodeBuffer(l, r) : encoder.encodeBuffer(l);
      if (buf.length > 0) chunks.push(buf);
    }
    const final = encoder.flush();
    if (final.length > 0) chunks.push(final);

    return new Blob(chunks, { type: 'audio/mp3' });
  },

  /** Download a blob with a filename. */
  download(blob, filename){
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  },

  /**
   * Render a song preset through the mastering chain.
   * @param preset - Studio Pro preset object
   * @param masteringParams - mastering chain settings
   * @param durationSec - render duration
   * @returns AudioBuffer
   */
  async renderMastered(preset, masteringParams, durationSec){
    const onlineCtx = window.Orriphael.ctx;
    const sampleRate = onlineCtx.sampleRate;
    const totalSamples = Math.ceil(durationSec * sampleRate);
    const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

    // Build mastering chain in offline context
    const chain = buildOfflineMastering(offline, masteringParams);
    chain.output.connect(offline.destination);

    // Render the preset through the chain
    const rawRendered = await window.OrriphaelRenderPreset(preset, durationSec, offline, chain.input);

    return rawRendered;
  },

  /**
   * Render each track of a preset as an individual stem.
   * @returns { [trackId]: AudioBuffer }
   */
  async renderStems(preset, masteringParams, durationSec){
    const stems = {};
    const trackIds = (preset.tracks || []).map(t => t.id);
    for (const tid of trackIds){
      const stemPreset = {
        ...preset,
        tracks: preset.tracks.filter(t => t.id === tid),
        scenes: Object.keys(preset.scenes).reduce((acc, sc) => {
          acc[sc] = { [tid]: preset.scenes[sc][tid] || [] };
          return acc;
        }, {}),
      };
      try {
        stems[tid] = await this.renderMastered(stemPreset, masteringParams, durationSec);
      } catch(e){
        console.warn('Stem failed:', tid, e.message);
      }
    }
    return stems;
  },
};

// ============================================================
// ZIP helper (minimal, no external dependency)
// ============================================================
function createZip(files){
  // files: [{ name, data: Uint8Array }]
  const chunks = [];
  const centralDir = [];
  let offset = 0;

  const encoder = new TextEncoder();

  for (const file of files){
    const nameBytes = encoder.encode(file.name);
    const data = file.data;
    const crc = crc32(data);
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);       // local file header signature
    lv.setUint16(4, 20, true);               // version needed
    lv.setUint16(6, 0, true);                // flags
    lv.setUint16(8, 0, true);                // compression (0 = stored)
    lv.setUint16(10, 0, true);               // mod time
    lv.setUint16(12, 0, true);               // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);               // extra length
    localHeader.set(nameBytes, 30);

    chunks.push(localHeader);
    chunks.push(data);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);       // central dir signature
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    centralDir.push(cd);

    offset += localHeader.length + data.length;
  }

  const cdSize = centralDir.reduce((s, cd) => s + cd.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, centralDir.length, true);
  ev.setUint16(10, centralDir.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...chunks, ...centralDir, eocd], { type: 'application/zip' });
}

function crc32(data){
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++){
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ data[i]) & 0xFF];
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++){
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

window.OrriphaelMastering = { MasteringChain, Export, createZip };
console.log('[Orriphael] Mastering loaded');
})();
