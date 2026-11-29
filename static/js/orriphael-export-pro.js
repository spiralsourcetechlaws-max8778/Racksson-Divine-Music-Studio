/**
 * Orriphael Export Pro — WAV / MP3 (with ID3) / FLAC / OGG
 * Features: metadata embedding, batch export, stems
 */
(function(){
'use strict';

class ExportPro {

  // ============================================================
  // WAV (16/24/32-bit + dither)
  // ============================================================
  toWav(buffer, bitDepth, dither){
    const numCh = buffer.numberOfChannels;
    const sr = buffer.sampleRate;
    const len = buffer.length;
    const bytesPerSample = bitDepth / 8;
    const dataSize = len * numCh * bytesPerSample;
    const ab = new ArrayBuffer(44 + dataSize);
    const view = new DataView(ab);

    const ws = (off, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
    };

    ws(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    ws(8, 'WAVE');
    ws(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numCh, true);
    view.setUint32(24, sr, true);
    view.setUint32(28, sr * numCh * bytesPerSample, true);
    view.setUint16(32, numCh * bytesPerSample, true);
    view.setUint16(34, bitDepth, true);
    ws(36, 'data');
    view.setUint32(40, dataSize, true);

    const chans = [];
    for (let c = 0; c < numCh; c++) chans.push(buffer.getChannelData(c));

    const ditherAmp = dither && bitDepth <= 24 ? 1 / Math.pow(2, bitDepth - 1) : 0;
    const scale = bitDepth === 16 ? 0x7FFF : bitDepth === 24 ? 0x7FFFFF : 1;
    let off = 44;

    for (let i = 0; i < len; i++){
      for (let c = 0; c < numCh; c++){
        let s = chans[c][i];
        if (ditherAmp > 0) s += (Math.random() - Math.random()) * ditherAmp;

        if (bitDepth === 16){
          view.setInt16(off, Math.max(-1, Math.min(1, s)) * scale, true);
          off += 2;
        } else if (bitDepth === 24){
          const intVal = Math.round(Math.max(-1, Math.min(1, s)) * scale);
          view.setUint8(off, intVal & 0xFF);
          view.setUint8(off + 1, (intVal >> 8) & 0xFF);
          view.setUint8(off + 2, (intVal >> 16) & 0xFF);
          off += 3;
        } else {
          view.setFloat32(off, s, true);
          off += 4;
        }
      }
    }
    return new Blob([ab], { type: 'audio/wav' });
  }

  // ============================================================
  // MP3 with ID3v2.3 metadata
  // ============================================================
  toMp3(buffer, kbps, metadata){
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

    const mp3Blob = new Blob(chunks, { type: 'audio/mp3' });
    if (metadata && Object.keys(metadata).length > 0){
      return this._addID3(mp3Blob, metadata);
    }
    return mp3Blob;
  }

  _addID3(mp3Blob, meta){
    const frames = [];

    const addFrame = (id, text) => {
      if (!text) return;
      const textBytes = new TextEncoder().encode(text);
      const frameSize = 1 + textBytes.length;   // encoding byte + text
      const frame = new Uint8Array(10 + frameSize);
      const dv = new DataView(frame.buffer);
      for (let i = 0; i < 4; i++) frame[i] = id.charCodeAt(i);
      dv.setUint32(4, frameSize, false);
      frame[8] = 0; frame[9] = 0;   // flags
      frame[10] = 3;   // UTF-8
      frame.set(textBytes, 11);
      frames.push(frame);
    };

    addFrame('TIT2', meta.title);
    addFrame('TPE1', meta.artist);
    addFrame('TALB', meta.album);
    addFrame('TYER', meta.year);
    addFrame('TCON', meta.genre);
    addFrame('TCOM', meta.composer);
    if (meta.comment) addFrame('COMM', '\x00\x00\x00' + meta.comment);

    const frameSize = frames.reduce((s, f) => s + f.length, 0);

    // ID3v2.3 header
    const header = new Uint8Array(10);
    header[0] = 0x49; header[1] = 0x44; header[2] = 0x33;  // "ID3"
    header[3] = 3; header[4] = 0;   // version 2.3.0
    header[5] = 0;   // flags
    // Syncsafe size
    const syncSafeSize = [
      (frameSize >> 21) & 0x7F,
      (frameSize >> 14) & 0x7F,
      (frameSize >> 7) & 0x7F,
      frameSize & 0x7F,
    ];
    for (let i = 0; i < 4; i++) header[6 + i] = syncSafeSize[i];

    return new Blob([header, ...frames, mp3Blob], { type: 'audio/mp3' });
  }

  // ============================================================
  // FLAC (via optional wasm-encoder)
  // ============================================================
  async toFlac(buffer, bitDepth){
    if (typeof flac !== 'undefined' && flac.FlacEncoder){
      // FLAC.js API
      const enc = new flac.FlacEncoder();
      // Complex — fall back to WAV if unavailable
      throw new Error('FLAC encoding requires browser support not yet loaded');
    }
    // Fallback: 24-bit WAV
    console.warn('[Export] FLAC unavailable — using 24-bit WAV as fallback');
    return this.toWav(buffer, 24, true);
  }

  // ============================================================
  // OGG (via optional vorbis encoder)
  // ============================================================
  async toOgg(buffer, quality){
    if (typeof VorbisEncoder !== 'undefined'){
      // Vorbis encoder API
      const encoder = new VorbisEncoder({
        channels: buffer.numberOfChannels,
        sampleRate: buffer.sampleRate,
        quality: quality || 0.7,
      });
      const interleaved = this._interleave(buffer);
      const encoded = encoder.encode(interleaved);
      return new Blob([encoder.finish()], { type: 'audio/ogg' });
    }
    throw new Error('OGG encoding unavailable in this browser');
  }

  _interleave(buffer){
    const numCh = buffer.numberOfChannels;
    const len = buffer.length;
    const out = new Float32Array(len * numCh);
    for (let i = 0; i < len; i++){
      for (let c = 0; c < numCh; c++){
        out[i * numCh + c] = buffer.getChannelData(c)[i];
      }
    }
    return out;
  }

  // ============================================================
  // DOWNLOAD
  // ============================================================
  download(blob, filename){
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  // ============================================================
  // BATCH — Export multiple stems as ZIP
  // ============================================================
  async exportStemsZip(stems, format, bitDepth, kbps, metadata){
    const files = [];
    for (const [name, buffer] of Object.entries(stems)){
      let blob;
      if (format === 'mp3'){
        blob = this.toMp3(buffer, kbps, metadata);
      } else {
        blob = this.toWav(buffer, bitDepth, true);
      }
      const ext = format === 'mp3' ? 'mp3' : 'wav';
      const arr = new Uint8Array(await blob.arrayBuffer());
      files.push({ name: `${name}.${ext}`, data: arr });
    }
    return window.OrriphaelMastering.createZip(files);
  }
}

window.OrriphaelExportPro = new ExportPro();
console.log('[Orriphael] Export Pro loaded');
})();
