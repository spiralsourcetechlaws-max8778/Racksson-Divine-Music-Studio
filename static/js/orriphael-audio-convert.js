/**
 * Orriphael Audio Convert
 * =======================
 * Convert between audio formats client-side:
 *   - WAV  — lossless PCM, instant
 *   - MP3  — via lamejs (needs CDN script), instant
 *   - M4A  — via MediaRecorder (real-time, browser-dependent)
 *
 * Public API:
 *   OrriphaelAudioConvert.convert(blob, 'wav'|'mp3'|'m4a') → Promise<Blob>
 *   OrriphaelAudioConvert.decode(blob)                     → Promise<AudioBuffer>
 *   OrriphaelAudioConvert.supportedFormats()               → { wav, mp3, m4a }
 *   OrriphaelAudioConvert.download(blob, filename)
 */
(function(){
'use strict';

const LOG = '[Orriphael·Convert]';

// ============================================================
// Decode any audio blob → AudioBuffer
// ============================================================
async function decode(blob){
  let ctx = window.Orriphael && window.Orriphael.ctx;
  if (!ctx){
    // Ensure engine ctx exists
    if (window.Orriphael && typeof window.Orriphael.init === 'function'){
      try { await window.Orriphael.init(); ctx = window.Orriphael.ctx; } catch(e){}
    }
  }
  if (!ctx){
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('Web Audio API not supported');
    ctx = new AC();
  }
  const arr = await blob.arrayBuffer();
  return await ctx.decodeAudioData(arr);
}

// ============================================================
// WAV encoder (inline 16-bit PCM — small, self-contained)
// ============================================================
function toWav(buffer, bitDepth){
  bitDepth = bitDepth || 16;
  // Prefer OrriphaelExportPro if it supports the requested bit depth
  if (window.OrriphaelExportPro && typeof window.OrriphaelExportPro.toWav === 'function'){
    try { return window.OrriphaelExportPro.toWav(buffer, bitDepth, true); } catch(e){}
  }
  return _inlineWav16(buffer);
}

function _inlineWav16(buffer){
  const numCh = buffer.numberOfChannels, sr = buffer.sampleRate, len = buffer.length;
  const bytesPerSample = 2, blockAlign = numCh * bytesPerSample, dataSize = len * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); view.setUint32(4, 36 + dataSize, true); ws(8, 'WAVE'); ws(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, numCh, true);
  view.setUint32(24, sr, true); view.setUint32(28, sr * blockAlign, true);
  view.setUint16(32, blockAlign, true); view.setUint16(34, 16, true);
  ws(36, 'data'); view.setUint32(40, dataSize, true);
  const chans = [];
  for (let c = 0; c < numCh; c++) chans.push(buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < len; i++){
    for (let c = 0; c < numCh; c++){
      let s = chans[c][i];
      s = s < 0 ? s * 0x8000 : s * 0x7FFF;
      view.setInt16(offset, Math.max(-32768, Math.min(32767, s)), true);
      offset += 2;
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}

// ============================================================
// MP3 encoder (via lamejs)
// ============================================================
function toMp3(buffer, kbps){
  kbps = kbps || 192;
  if (typeof lamejs === 'undefined'){
    throw new Error('MP3 encoder (lamejs) not loaded — include the CDN script on this page');
  }
  if (window.OrriphaelExportPro && typeof window.OrriphaelExportPro.toMp3 === 'function'){
    try { return window.OrriphaelExportPro.toMp3(buffer, kbps, {}); } catch(e){}
  }
  return _inlineMp3(buffer, kbps);
}

function _inlineMp3(buffer, kbps){
  const numCh = Math.min(2, buffer.numberOfChannels);
  const sr = buffer.sampleRate;
  const enc = new lamejs.Mp3Encoder(numCh, sr, kbps);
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
    const buf = numCh > 1 ? enc.encodeBuffer(l, r) : enc.encodeBuffer(l);
    if (buf.length > 0) chunks.push(buf);
  }
  const final = enc.flush();
  if (final.length > 0) chunks.push(final);
  return new Blob(chunks, { type: 'audio/mp3' });
}

// ============================================================
// M4A encoder (via MediaRecorder — REAL TIME)
// ============================================================
async function toM4a(buffer){
  if (typeof MediaRecorder === 'undefined'){
    throw new Error('MediaRecorder not supported in this browser');
  }
  if (!MediaRecorder.isTypeSupported('audio/mp4')){
    throw new Error('M4A/MP4 audio not supported in this browser (try Chrome or Safari)');
  }
  const ctx = window.Orriphael && window.Orriphael.ctx;
  if (!ctx) throw new Error('AudioContext not initialised');

  const dest = ctx.createMediaStreamDestination();
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(dest);

  return new Promise((resolve, reject) => {
    const chunks = [];
    let rec;
    try {
      rec = new MediaRecorder(dest.stream, { mimeType: 'audio/mp4' });
    } catch(e){ reject(e); return; }
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => resolve(new Blob(chunks, { type: 'audio/mp4' }));
    rec.onerror = (e) => reject(new Error('MediaRecorder: ' + (e.error ? e.error.message : 'error')));
    rec.start();
    src.start();
    src.onended = () => { setTimeout(() => { try { rec.stop(); } catch(e){} }, 120); };
  });
}

// ============================================================
// Convert — dispatch by format
// ============================================================
async function convert(blob, targetFormat){
  if (!blob) throw new Error('No input blob');
  const buf = await decode(blob);
  if (targetFormat === 'wav') return toWav(buf, 16);
  if (targetFormat === 'mp3') return toMp3(buf, 192);
  if (targetFormat === 'm4a') return await toM4a(buf);
  throw new Error('Unsupported format: ' + targetFormat);
}

// ============================================================
// Support detection
// ============================================================
function supportedFormats(){
  return {
    wav: true,
    mp3: typeof lamejs !== 'undefined',
    m4a: typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/mp4'),
  };
}

// ============================================================
// Download helper
// ============================================================
function download(blob, filename){
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'download';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

window.OrriphaelAudioConvert = { decode, toWav, toMp3, toM4a, convert, supportedFormats, download };
console.log(LOG, 'loaded');
})();
