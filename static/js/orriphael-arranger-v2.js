/**
 * Orriphael Arranger V2 — Enterprise Edition
 * ==========================================
 * Timeline with clip fades & crossfades.
 *
 * Features:
 *  - Event-driven architecture (EventEmitter) for UI/observability
 *  - Undo/redo stack with snapshot diffing
 *  - Track: gain, pan, mute, solo, color
 *  - Clip: gain, mute, fade in/out, offset, split, duplicate, crossfade
 *  - Transport: play / pause / stop / seek / loop region
 *  - Grid snapping for quantized edits
 *  - Buffer caching to avoid re-decoding TakeStore content
 *  - Offline render (master bus) + per-track stems
 *  - WAV encoding with progress callbacks
 *  - IndexedDB persistence (localStorage fallback)
 *  - Schema versioning + forward-compatible loader
 *  - Proper teardown (destroy)
 *
 * Version: 3.0.0
 */
(function(){
'use strict';

const SCHEMA_VERSION = '3.0';
const LOG_PREFIX = '[Orriphael]';

// ============================================================
// Utilities
// ============================================================

/** Minimal event emitter (on/off/once/emit) — no external deps. */
class EventEmitter {
  constructor(){ this._events = new Map(); }
  on(evt, fn){
    if (!this._events.has(evt)) this._events.set(evt, new Set());
    this._events.get(evt).add(fn);
    return () => this.off(evt, fn);
  }
  off(evt, fn){
    const s = this._events.get(evt);
    if (s) s.delete(fn);
  }
  once(evt, fn){
    const off = this.on(evt, (...args) => { off(); fn(...args); });
    return off;
  }
  emit(evt, ...args){
    const s = this._events.get(evt);
    if (!s) return;
    for (const fn of s){
      try { fn(...args); }
      catch(e){ console.error(`${LOG_PREFIX} handler error on "${evt}":`, e); }
    }
  }
  removeAll(){
    this._events.clear();
  }
}

/** Scoped logger. */
class Logger {
  constructor(ns){ this.ns = ns; this.level = 'info'; }
  _log(level, ...args){
    const order = ['debug','info','warn','error'];
    if (order.indexOf(level) < order.indexOf(this.level)) return;
    const fn = level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log';
    console[fn](`${LOG_PREFIX}[${this.ns}]`, ...args);
  }
  debug(...a){ this._log('debug', ...a); }
  info(...a){ this._log('info', ...a); }
  warn(...a){ this._log('warn', ...a); }
  error(...a){ this._log('error', ...a); }
}

/** Collision-resistant ID (sortable by time). */
function makeId(prefix = ''){
  return prefix + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function clamp(v, lo, hi){ return v < lo ? lo : v > hi ? hi : v; }

// ============================================================
// WAV Encoder (16-bit PCM)
// ============================================================
function encodeWavBlob(buffer){
  const numCh = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numCh * bytesPerSample;
  const dataSize = length * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  const chans = [];
  for (let c = 0; c < numCh; c++) chans.push(buffer.getChannelData(c));
  for (let i = 0; i < length; i++){
    for (let c = 0; c < numCh; c++){
      let s = clamp(chans[c][i], -1, 1);
      s = s < 0 ? s * 0x8000 : s * 0x7FFF;
      view.setInt16(offset, s, true);
      offset += 2;
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}

// ============================================================
// IndexedDB helper
// ============================================================
const IDB_DB = 'orriphael-arranger';
const IDB_STORE = 'projects';

function idbOpen(){
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE))
        req.result.createObjectStore(IDB_STORE);
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}

async function idbPut(key, value){
  const db = await idbOpen();
  try {
    await new Promise((res, rej) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  } finally { db.close(); }
}

async function idbGet(key){
  const db = await idbOpen();
  try {
    return await new Promise((res, rej) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const g = tx.objectStore(IDB_STORE).get(key);
      g.onsuccess = () => res(g.result);
      g.onerror = () => rej(g.error);
    });
  } finally { db.close(); }
}

// ============================================================
// ArrangerV2
// ============================================================
class ArrangerV2 extends EventEmitter {
  constructor(opts = {}){
    super();
    this.opts = Object.assign({
      maxUndo: 100,
      autoPersist: false,
      persistKey: 'orriphael.arranger.v2',
      crossfadeDefaultSec: 0.03,
    }, opts);

    this.log = new Logger('ArrangerV2');

    // Data model
    this.tracks = [];
    this.durationSec = 60;
    this.masterGain = 0.9;
    this.gridSec = 0.25;
    this.loop = { enabled: false, startSec: 0, endSec: 0 };
    this.selection = { trackId: null, clipIndex: null };

    // Transport
    this.isPlaying = false;
    this.startPosSec = 0;
    this.startCtxTime = 0;
    this.pixelsPerSec = 60;

    // Runtime
    this.activeNodes = new Set();
    this.playheadRAF = null;
    this._bufferCache = new Map();

    // History
    this._undoStack = [];
    this._redoStack = [];
    this._lastSnapshot = null;

    this._destroyed = false;
  }

  // ----------------------------------------------------------
  // Context / master node access
  // ----------------------------------------------------------
  _ctx(){
    if (this._destroyed) throw new Error(`${LOG_PREFIX} Arranger destroyed`);
    const ctx = window.Orriphael && window.Orriphael.ctx;
    if (!ctx) throw new Error(`${LOG_PREFIX} window.Orriphael.ctx not available`);
    return ctx;
  }
  _master(){
    const m = window.Orriphael && window.Orriphael.master;
    if (!m) throw new Error(`${LOG_PREFIX} window.Orriphael.master not available`);
    return m;
  }

  // ----------------------------------------------------------
  // Buffer cache
  // ----------------------------------------------------------
  async _loadBuffer(takeId){
    if (!takeId) return null;
    if (this._bufferCache.has(takeId)) return this._bufferCache.get(takeId);
    if (!window.TakeStore || typeof window.TakeStore.toBuffer !== 'function'){
      this.log.warn('TakeStore.toBuffer unavailable');
      return null;
    }
    try {
      const buf = await window.TakeStore.toBuffer(takeId);
      if (buf) this._bufferCache.set(takeId, buf);
      return buf;
    } catch(e){
      this.log.warn('buffer load failed', takeId, e);
      return null;
    }
  }
  clearBufferCache(){ this._bufferCache.clear(); }

  // ----------------------------------------------------------
  // History / snapshots
  // ----------------------------------------------------------
  _snapshot(){
    return JSON.stringify({
      tracks: this.tracks,
      durationSec: this.durationSec,
      masterGain: this.masterGain,
      gridSec: this.gridSec,
      loop: this.loop,
    });
  }
  _applySnapshot(json){
    const d = JSON.parse(json);
    this.tracks = d.tracks || [];
    this.durationSec = d.durationSec || 60;
    this.masterGain = d.masterGain != null ? d.masterGain : 0.9;
    this.gridSec = d.gridSec || 0.25;
    this.loop = d.loop || { enabled: false, startSec: 0, endSec: 0 };
    // Rebuild buffer cache mappings (buffers are attached at playback time)
    this._bufferCache.clear();
  }
  _pushUndo(){
    const snap = this._snapshot();
    if (snap === this._lastSnapshot) return;
    this._undoStack.push(snap);
    while (this._undoStack.length > this.opts.maxUndo) this._undoStack.shift();
    this._redoStack.length = 0;
    this._lastSnapshot = snap;
    this.emit('change');
    this._autopersist();
  }
  undo(){
    if (!this._undoStack.length) return false;
    const prev = this._undoStack.pop();
    this._redoStack.push(this._snapshot());
    this._applySnapshot(prev);
    this._lastSnapshot = prev;
    this.emit('change');
    this.emit('undo');
    this._autopersist();
    return true;
  }
  redo(){
    if (!this._redoStack.length) return false;
    const next = this._redoStack.pop();
    this._undoStack.push(this._snapshot());
    this._applySnapshot(next);
    this._lastSnapshot = next;
    this.emit('change');
    this.emit('redo');
    this._autopersist();
    return true;
  }
  async _autopersist(){
    if (!this.opts.autoPersist) return;
    try { await this.persist(); }
    catch(e){ this.log.warn('auto-persist failed', e); }
  }

  // ----------------------------------------------------------
  // Track management
  // ----------------------------------------------------------
  addTrack(opts = {}){
    const t = Object.assign({
      id: makeId('trk_'),
      name: `Track ${this.tracks.length + 1}`,
      gain: 0.9,
      pan: 0,
      muted: false,
      soloed: false,
      color: '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0'),
      clips: [],
    }, opts);
    this.tracks.push(t);
    this._pushUndo();
    this.emit('trackAdded', t);
    return t.id;
  }
  removeTrack(id){
    const i = this.tracks.findIndex(t => t.id === id);
    if (i < 0) return false;
    const [removed] = this.tracks.splice(i, 1);
    this._pushUndo();
    this.emit('trackRemoved', removed);
    return true;
  }
  updateTrack(id, patch){
    const t = this.tracks.find(x => x.id === id);
    if (!t) return false;
    Object.assign(t, patch);
    this._pushUndo();
    this.emit('trackUpdated', t);
    return true;
  }
  duplicateTrack(id){
    const t = this.tracks.find(x => x.id === id);
    if (!t) return null;
    const copy = JSON.parse(JSON.stringify(t));
    copy.id = makeId('trk_');
    copy.name = `${t.name} copy`;
    copy.clips = copy.clips.map(c => ({ ...c, id: makeId('clip_') }));
    this.tracks.push(copy);
    this._pushUndo();
    this.emit('trackAdded', copy);
    return copy.id;
  }
  _anySolo(){ return this.tracks.some(t => t.soloed); }
  _isAudible(t){
    if (t.muted) return false;
    if (this._anySolo()) return t.soloed;
    return true;
  }
  _audibleGain(t){
    return this._isAudible(t) ? (t.gain != null ? t.gain : 0.9) : 0;
  }

  // ----------------------------------------------------------
  // Clip management
  // ----------------------------------------------------------
  addClip(trackId, clip = {}){
    const t = this.tracks.find(x => x.id === trackId);
    if (!t) return null;
    const c = Object.assign({
      id: makeId('clip_'),
      takeId: null,
      startSec: 0,
      offsetSec: 0,
      durationSec: 2,
      fadeInSec: 0,
      fadeOutSec: 0,
      gain: 1,
      muted: false,
    }, clip);
    t.clips.push(c);
    this._pushUndo();
    this.emit('clipAdded', { trackId, clip: c });
    return c;
  }
  removeClip(trackId, index){
    const t = this.tracks.find(x => x.id === trackId);
    if (!t || index < 0 || index >= t.clips.length) return false;
    const [removed] = t.clips.splice(index, 1);
    this._pushUndo();
    this.emit('clipRemoved', { trackId, clip: removed });
    return true;
  }
  updateClip(trackId, index, patch){
    const t = this.tracks.find(x => x.id === trackId);
    if (!t) return false;
    const c = t.clips[index];
    if (!c) return false;
    Object.assign(c, patch);
    this._pushUndo();
    this.emit('clipUpdated', { trackId, clip: c });
    return true;
  }
  moveClip(trackId, fromIndex, toTrackId, toIndex, newStartSec){
    const src = this.tracks.find(x => x.id === trackId);
    const dst = this.tracks.find(x => x.id === toTrackId);
    if (!src || !dst || !src.clips[fromIndex]) return false;
    const [clip] = src.clips.splice(fromIndex, 1);
    if (newStartSec != null) clip.startSec = Math.max(0, newStartSec);
    const insertAt = clamp(toIndex != null ? toIndex : dst.clips.length, 0, dst.clips.length);
    dst.clips.splice(insertAt, 0, clip);
    this._pushUndo();
    this.emit('clipMoved', { fromTrack: trackId, toTrack: toTrackId, clip });
    return true;
  }
  duplicateClip(trackId, index){
    const t = this.tracks.find(x => x.id === trackId);
    if (!t || !t.clips[index]) return null;
    const src = t.clips[index];
    const copy = Object.assign({}, src, {
      id: makeId('clip_'),
      startSec: src.startSec + src.durationSec,
    });
    t.clips.splice(index + 1, 0, copy);
    this._pushUndo();
    this.emit('clipAdded', { trackId, clip: copy });
    return copy;
  }
  splitClip(trackId, index, atSec){
    const t = this.tracks.find(x => x.id === trackId);
    const c = t && t.clips[index];
    if (!c) return null;
    const end = c.startSec + c.durationSec;
    if (atSec <= c.startSec || atSec >= end) return null;
    const leftDur = atSec - c.startSec;
    const rightDur = c.durationSec - leftDur;
    const right = Object.assign({}, c, {
      id: makeId('clip_'),
      startSec: atSec,
      offsetSec: (c.offsetSec || 0) + leftDur,
      durationSec: rightDur,
      fadeInSec: 0,
    });
    c.durationSec = leftDur;
    c.fadeOutSec = 0;
    t.clips.splice(index + 1, 0, right);
    this._pushUndo();
    this.emit('clipSplit', { trackId, left: c, right });
    return { left: c, right };
  }
  crossfade(trackId, indexA, indexB, durationSec){
    const t = this.tracks.find(x => x.id === trackId);
    if (!t) return false;
    const a = t.clips[indexA], b = t.clips[indexB];
    if (!a || !b) return false;
    const dur = durationSec != null ? durationSec : this.opts.crossfadeDefaultSec;
    a.fadeOutSec = Math.min(dur, a.durationSec);
    b.fadeInSec = Math.min(dur, b.durationSec);
    this._pushUndo();
    this.emit('crossfade', { trackId, aId: a.id, bId: b.id, durationSec: dur });
    return true;
  }

  // ----------------------------------------------------------
  // Grid
  // ----------------------------------------------------------
  snap(sec){ return Math.round(sec / this.gridSec) * this.gridSec; }
  setGrid(sec){ this.gridSec = Math.max(0.001, sec); this._pushUndo(); }

  // ----------------------------------------------------------
  // Duration
  // ----------------------------------------------------------
  computeDuration(){
    let max = 0;
    for (const t of this.tracks) for (const c of t.clips){
      const end = c.startSec + c.durationSec;
      if (end > max) max = end;
    }
    this.durationSec = Math.max(20, max + 2);
    return this.durationSec;
  }

  // ----------------------------------------------------------
  // Transport
  // ----------------------------------------------------------
  async play(fromSec){
    if (this._destroyed) throw new Error('Arranger destroyed');
    if (this.isPlaying) return;
    const ctx = this._ctx();
    if (ctx.state === 'suspended') await ctx.resume();

    const startPos = Math.max(0, fromSec != null ? fromSec : this.startPosSec);
    this.startPosSec = startPos;
    this.startCtxTime = ctx.currentTime;
    this.isPlaying = true;
    this.activeNodes.clear();

    try {
      await this._scheduleAll(ctx, startPos);
    } catch(e){
      this.log.error('scheduling failed', e);
      this.isPlaying = false;
      throw e;
    }
    this._startPlayheadLoop();
    this.emit('play', { fromSec: startPos });
  }

  async _scheduleAll(ctx, startPos){
    const master = this._master();
    for (const track of this.tracks){
      // Per-track gain
      const trackGain = ctx.createGain();
      trackGain.gain.value = this._audibleGain(track);
      this.activeNodes.add(trackGain);

      // Per-track pan
      let panNode = null;
      if (typeof ctx.createStereoPanner === 'function'){
        panNode = ctx.createStereoPanner();
        panNode.pan.value = track.pan || 0;
        trackGain.connect(panNode);
        panNode.connect(master);
        this.activeNodes.add(panNode);
      } else {
        trackGain.connect(master);
      }

      for (const clip of track.clips){
        if (clip.muted) continue;
        const clipEnd = clip.startSec + clip.durationSec;
        if (clipEnd <= startPos) continue;

        const buffer = await this._loadBuffer(clip.takeId);
        if (!buffer) continue;
        clip._buffer = buffer;

        const when = ctx.currentTime + Math.max(0, clip.startSec - startPos);
        const skipSec = Math.max(0, startPos - clip.startSec);
        const offsetInBuffer = skipSec + (clip.offsetSec || 0);
        const remainingDur = clip.durationSec - skipSec;
        if (remainingDur <= 0) continue;

        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const clipGain = ctx.createGain();
        clipGain.gain.value = clip.gain || 1;

        const fadeIn = Math.max(0, clip.fadeInSec || 0);
        const fadeOut = Math.max(0, clip.fadeOutSec || 0);

        // Fade-in (partial if we're seeking into the middle of it)
        if (fadeIn > 0 && offsetInBuffer < fadeIn){
          const startVol = (clip.gain || 1) * (offsetInBuffer / fadeIn);
          clipGain.gain.setValueAtTime(startVol, when);
          clipGain.gain.linearRampToValueAtTime(
            clip.gain || 1,
            when + Math.min(fadeIn - offsetInBuffer, remainingDur)
          );
        }
        // Fade-out
        if (fadeOut > 0 && remainingDur >= fadeOut){
          const fadeStart = when + remainingDur - fadeOut;
          clipGain.gain.setValueAtTime(clip.gain || 1, fadeStart);
          clipGain.gain.linearRampToValueAtTime(0, when + remainingDur);
        }

        src.connect(clipGain);
        clipGain.connect(trackGain);
        src.start(when, offsetInBuffer, remainingDur);

        this.activeNodes.add(src);
        this.activeNodes.add(clipGain);
        src.onended = () => {
          this.activeNodes.delete(src);
          this.activeNodes.delete(clipGain);
        };
      }
    }
  }

  stop(){
    if (!this.isPlaying && this.activeNodes.size === 0) return;
    this.isPlaying = false;
    for (const n of this.activeNodes){
      try { if (typeof n.stop === 'function') n.stop(); } catch(e){}
      try { n.disconnect(); } catch(e){}
    }
    this.activeNodes.clear();
    if (this.playheadRAF) cancelAnimationFrame(this.playheadRAF);
    this.playheadRAF = null;
    this.startPosSec = 0;
    this.emit('stop');
    this.emit('playhead', 0);
  }

  pause(){
    if (!this.isPlaying) return;
    const pos = this.getPosition();
    this.stop();
    this.startPosSec = pos;
    this.emit('pause', { atSec: pos });
  }

  seek(toSec){
    const pos = clamp(toSec, 0, this.durationSec);
    const wasPlaying = this.isPlaying;
    if (wasPlaying) this.stop();
    this.startPosSec = pos;
    this.emit('playhead', pos);
    this.emit('seek', { atSec: pos });
    if (wasPlaying) this.play(pos);
  }

  getPosition(){
    if (!this.isPlaying) return this.startPosSec;
    return this.startPosSec + (this._ctx().currentTime - this.startCtxTime);
  }

  setLoop(startSec, endSec){
    this.loop = { enabled: true, startSec: Math.max(0, startSec), endSec: Math.max(startSec, endSec) };
    this._pushUndo();
    this.emit('loopChanged', this.loop);
  }
  clearLoop(){
    this.loop.enabled = false;
    this._pushUndo();
    this.emit('loopChanged', this.loop);
  }

  _startPlayheadLoop(){
    const tick = () => {
      if (!this.isPlaying) return;
      let pos = this.getPosition();
      this.emit('playhead', pos);

      if (this.loop.enabled && this.loop.endSec > this.loop.startSec && pos >= this.loop.endSec){
        this.stop();
        this.play(this.loop.startSec);
        return;
      }
      if (pos >= this.durationSec){ this.stop(); return; }
      this.playheadRAF = requestAnimationFrame(tick);
    };
    tick();
  }

  // ----------------------------------------------------------
  // Rendering
  // ----------------------------------------------------------
  async renderWAV(opts = {}){
    const duration = opts.durationSec || this.computeDuration();
    const sampleRate = opts.sampleRate || this._ctx().sampleRate;
    const channels = opts.channels || 2;
    const offline = new OfflineAudioContext(channels, Math.ceil(duration * sampleRate), sampleRate);

    // Master bus with gain
    const master = offline.createGain();
    master.gain.value = this.masterGain;
    master.connect(offline.destination);

    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};
    const total = this.tracks.length || 1;
    let done = 0;

    for (const track of this.tracks){
      done++;
      onProgress({ phase: 'tracks', current: done, total, trackId: track.id });

      const trackGain = offline.createGain();
      trackGain.gain.value = this._audibleGain(track);

      let panNode = null;
      if (typeof offline.createStereoPanner === 'function'){
        panNode = offline.createStereoPanner();
        panNode.pan.value = track.pan || 0;
        trackGain.connect(panNode);
        panNode.connect(master);
      } else {
        trackGain.connect(master);
      }

      for (const clip of track.clips){
        if (clip.muted) continue;
        const buffer = clip._buffer || await this._loadBuffer(clip.takeId);
        if (!buffer) continue;

        const src = offline.createBufferSource();
        src.buffer = buffer;
        const g = offline.createGain();
        g.gain.value = clip.gain || 1;

        const when = clip.startSec;
        const fadeIn = clip.fadeInSec || 0;
        const fadeOut = clip.fadeOutSec || 0;

        if (fadeIn > 0){
          g.gain.setValueAtTime(0, when);
          g.gain.linearRampToValueAtTime(clip.gain || 1, when + fadeIn);
        }
        if (fadeOut > 0 && clip.durationSec >= fadeOut){
          const fadeStart = when + clip.durationSec - fadeOut;
          g.gain.setValueAtTime(clip.gain || 1, fadeStart);
          g.gain.linearRampToValueAtTime(0, when + clip.durationSec);
        }

        src.connect(g);
        g.connect(trackGain);
        src.start(when, clip.offsetSec || 0, clip.durationSec);
      }
    }

    onProgress({ phase: 'rendering', current: 0, total: 1 });
    const rendered = await offline.startRendering();
    onProgress({ phase: 'rendering', current: 1, total: 1 });
    return rendered;
  }

  /** Render each track to its own AudioBuffer (stems). */
  async renderStems(opts = {}){
    const stems = [];
    const total = this.tracks.length;
    let i = 0;
    for (const track of this.tracks){
      i++;
      if (typeof opts.onProgress === 'function')
        opts.onProgress({ phase: 'stem', current: i, total, trackId: track.id });

      const stemArranger = new ArrangerV2({ autoPersist: false });
      stemArranger.tracks = [ JSON.parse(JSON.stringify(track)) ];
      stemArranger.tracks[0].soloed = false;
      stemArranger.tracks[0].muted = false;
      stemArranger.durationSec = this.durationSec;
      stemArranger.masterGain = this.masterGain;

      // Re-attach cached buffers
      const cloneTrack = stemArranger.tracks[0];
      for (const c of cloneTrack.clips){
        const orig = track.clips.find(x => x.id === c.id);
        if (orig && orig._buffer) c._buffer = orig._buffer;
        else if (c.takeId && this._bufferCache.has(c.takeId))
          c._buffer = this._bufferCache.get(c.takeId);
      }

      const buf = await stemArranger.renderWAV(opts);
      stems.push({ trackId: track.id, name: track.name, buffer: buf });
    }
    return stems;
  }

  /** Convenience: render → WAV → Blob. */
  async exportWAVBlob(opts = {}){
    const buf = await this.renderWAV(opts);
    if (typeof opts.onProgress === 'function')
      opts.onProgress({ phase: 'encoding', current: 0, total: 1 });
    const blob = encodeWavBlob(buf);
    if (typeof opts.onProgress === 'function')
      opts.onProgress({ phase: 'encoded', current: 1, total: 1 });
    return blob;
  }

  // ----------------------------------------------------------
  // Serialize / deserialize
  // ----------------------------------------------------------
  serialize(){
    return JSON.stringify({
      version: SCHEMA_VERSION,
      tracks: this.tracks.map(t => ({
        ...t,
        clips: t.clips.map(c => {
          const out = { ...c };
          delete out._buffer; // AudioBuffer is not serializable
          return out;
        }),
      })),
      durationSec: this.durationSec,
      masterGain: this.masterGain,
      gridSec: this.gridSec,
      loop: this.loop,
      created: Date.now(),
    }, null, 2);
  }

  /** Loads from any prior version (1.x, 2.x, 3.x) with forward migration. */
  loadFromJSON(text){
    const d = JSON.parse(text);
    const version = d.version || '1.0';

    // Normalize tracks / clips (v2→v3 added: id, pan, muted, soloed, color, clip.id)
    const tracks = (d.tracks || []).map(t => {
      const track = {
        id: t.id || makeId('trk_'),
        name: t.name || 'Track',
        gain: t.gain != null ? t.gain : 0.9,
        pan: t.pan != null ? t.pan : 0,
        muted: !!t.muted,
        soloed: !!t.soloed,
        color: t.color || '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0'),
        clips: (t.clips || []).map(c => ({
          id: c.id || makeId('clip_'),
          takeId: c.takeId != null ? c.takeId : null,
          startSec: c.startSec != null ? c.startSec : 0,
          offsetSec: c.offsetSec != null ? c.offsetSec : 0,
          durationSec: c.durationSec != null ? c.durationSec : 2,
          fadeInSec: c.fadeInSec != null ? c.fadeInSec : 0,
          fadeOutSec: c.fadeOutSec != null ? c.fadeOutSec : 0,
          gain: c.gain != null ? c.gain : 1,
          muted: !!c.muted,
        })),
      };
      return track;
    });

    this.tracks = tracks;
    this.durationSec = d.durationSec || 60;
    this.masterGain = d.masterGain != null ? d.masterGain : 0.9;
    this.gridSec = d.gridSec || 0.25;
    this.loop = d.loop || { enabled: false, startSec: 0, endSec: 0 };

    this._undoStack.length = 0;
    this._redoStack.length = 0;
    this._lastSnapshot = this._snapshot();
    this._bufferCache.clear();

    this.emit('loaded', { version });
    this.emit('change');
    return true;
  }

  // ----------------------------------------------------------
  // Persistence
  // ----------------------------------------------------------
  async persist(){
    const data = this.serialize();
    try {
      await idbPut(this.opts.persistKey, data);
      this.emit('persisted', { backend: 'indexeddb' });
      return true;
    } catch(e){
      this.log.warn('IndexedDB persist failed, falling back to localStorage', e);
      try {
        localStorage.setItem(this.opts.persistKey, data);
        this.emit('persisted', { backend: 'localstorage' });
        return true;
      } catch(err){
        this.log.error('persist failed', err);
        throw err;
      }
    }
  }

  async restore(){
    let data = null;
    try { data = await idbGet(this.opts.persistKey); }
    catch(e){ this.log.warn('IndexedDB restore failed', e); }
    if (!data){
      try { data = localStorage.getItem(this.opts.persistKey); }
      catch(e){ this.log.warn('localStorage restore failed', e); }
    }
    if (!data) return false;
    this.loadFromJSON(data);
    this.emit('restored');
    return true;
  }

  // ----------------------------------------------------------
  // Teardown
  // ----------------------------------------------------------
  destroy(){
    if (this._destroyed) return;
    this._destroyed = true;
    this.stop();
    this._bufferCache.clear();
    this._undoStack.length = 0;
    this._redoStack.length = 0;
    this.tracks.length = 0;
    this.removeAll();
  }
}

// ============================================================
// Public surface
// ============================================================
ArrangerV2.VERSION = SCHEMA_VERSION;
ArrangerV2.encodeWavBlob = encodeWavBlob;
window.OrriphaelArrangerV2 = ArrangerV2;
console.log(`${LOG_PREFIX} Arranger V2 (Enterprise) loaded — v${SCHEMA_VERSION}`);
})();
