/**
 * Orriphael Arranger V3 — Cosmic Enterprise Edition
 * ==================================================
 * Schema 4.0 · accepts 1.0 / 2.0 / 3.0 / 4.0 on load
 * Public: window.OrriphaelArrangerV3
 */
(function(){
'use strict';

const SCHEMA_VERSION = '4.0';
const LOG_PREFIX = '[Orriphael·ArrV3]';

class EventEmitter {
  constructor(){ this._events = new Map(); }
  on(evt, fn){
    if (!this._events.has(evt)) this._events.set(evt, new Set());
    this._events.get(evt).add(fn);
    return () => this.off(evt, fn);
  }
  off(evt, fn){ const s = this._events.get(evt); if (s) s.delete(fn); }
  once(evt, fn){ const off = this.on(evt, (...a) => { off(); fn(...a); }); return off; }
  emit(evt, ...args){
    const s = this._events.get(evt); if (!s) return;
    for (const fn of s){ try { fn(...args); } catch(e){ console.error(`${LOG_PREFIX} "${evt}":`, e); } }
  }
  removeAll(){ this._events.clear(); }
}

function makeId(p = ''){ return p + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); }
function clamp(v, lo, hi){ return v < lo ? lo : v > hi ? hi : v; }

function encodeWavBlob(buffer){
  const numCh = buffer.numberOfChannels, sr = buffer.sampleRate, length = buffer.length;
  const bps = 2, blockAlign = numCh * bps, dataSize = length * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize), view = new DataView(ab);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  ws(0,'RIFF'); view.setUint32(4, 36 + dataSize, true); ws(8,'WAVE'); ws(12,'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, numCh, true);
  view.setUint32(24, sr, true); view.setUint32(28, sr * blockAlign, true);
  view.setUint16(32, blockAlign, true); view.setUint16(34, 16, true);
  ws(36,'data'); view.setUint32(40, dataSize, true);
  let offset = 44;
  const chans = []; for (let c = 0; c < numCh; c++) chans.push(buffer.getChannelData(c));
  for (let i = 0; i < length; i++){
    for (let c = 0; c < numCh; c++){
      let s = clamp(chans[c][i], -1, 1);
      s = s < 0 ? s * 0x8000 : s * 0x7FFF;
      view.setInt16(offset, s, true); offset += 2;
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}

const IDB_DB = 'orriphael-arranger', IDB_STORE = 'projects';
function idbOpen(){
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE);
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}
async function idbPut(key, value){
  const db = await idbOpen();
  try { await new Promise((res, rej) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
  }); } finally { db.close(); }
}
async function idbGet(key){
  const db = await idbOpen();
  try { return await new Promise((res, rej) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const g = tx.objectStore(IDB_STORE).get(key);
    g.onsuccess = () => res(g.result); g.onerror = () => rej(g.error);
  }); } finally { db.close(); }
}

class ArrangerV3 extends EventEmitter {
  constructor(opts = {}){
    super();
    this.opts = Object.assign({
      maxUndo: 100,
      autoPersist: false,
      persistKey: 'orriphael.arranger.v3',
      crossfadeDefaultSec: 0.03,
    }, opts);

    this.tracks = [];
    this.durationSec = 60;
    this.masterGain = 0.9;
    this.gridSec = 0.25;
    this.snapEnabled = true;
    this.loop = { enabled: false, startSec: 0, endSec: 0 };
    this.selection = { trackId: null, clipIndex: null };

    this.isPlaying = false;
    this.startPosSec = 0;
    this.startCtxTime = 0;
    this.pixelsPerSec = 60;

    this.activeNodes = new Set();
    this.playheadRAF = null;
    this._bufferCache = new Map();
    this._undoStack = [];
    this._redoStack = [];
    this._lastSnapshot = null;
    this._suspendUndo = false;
    this._destroyed = false;
  }

  _ctx(){
    if (this._destroyed) throw new Error(`${LOG_PREFIX} destroyed`);
    const ctx = window.Orriphael && window.Orriphael.ctx;
    if (!ctx) throw new Error(`${LOG_PREFIX} window.Orriphael.ctx missing`);
    return ctx;
  }
  _master(){
    const m = window.Orriphael && window.Orriphael.master;
    if (!m) throw new Error(`${LOG_PREFIX} window.Orriphael.master missing`);
    return m;
  }

  async _loadBuffer(takeId){
    if (!takeId) return null;
    if (this._bufferCache.has(takeId)) return this._bufferCache.get(takeId);
    if (!window.TakeStore || typeof window.TakeStore.toBuffer !== 'function') return null;
    try {
      const buf = await window.TakeStore.toBuffer(takeId);
      if (buf) this._bufferCache.set(takeId, buf);
      return buf;
    } catch(e){ return null; }
  }
  clearBufferCache(){ this._bufferCache.clear(); }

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
    this._bufferCache.clear();
  }
  _pushUndo(){
    if (this._suspendUndo) return;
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
    this.emit('change'); this.emit('undo'); this._autopersist();
    return true;
  }
  redo(){
    if (!this._redoStack.length) return false;
    const next = this._redoStack.pop();
    this._undoStack.push(this._snapshot());
    this._applySnapshot(next);
    this._lastSnapshot = next;
    this.emit('change'); this.emit('redo'); this._autopersist();
    return true;
  }
  async _autopersist(){
    if (!this.opts.autoPersist) return;
    try { await this.persist(); } catch(e){}
  }

  addTrack(nameOrOpts = {}){
    const opts = typeof nameOrOpts === 'string' ? { name: nameOrOpts } : nameOrOpts;
    const t = Object.assign({
      id: makeId('trk_'),
      name: `Track ${this.tracks.length + 1}`,
      gain: 0.9, pan: 0, muted: false, soloed: false,
      color: '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0'),
      clips: [],
    }, opts);
    this.tracks.push(t);
    this._pushUndo();
    this.emit('trackAdded', t);
    return t.id;
  }
  addTracksBulk(names){
    this._suspendUndo = true;
    const ids = [];
    try { for (const n of names) ids.push(this.addTrack(n)); }
    finally { this._suspendUndo = false; }
    this._pushUndo();
    this.emit('change');
    return ids;
  }
  removeTrack(id){
    const i = this.tracks.findIndex(t => t.id === id);
    if (i < 0) return false;
    const [removed] = this.tracks.splice(i, 1);
    this._pushUndo(); this.emit('trackRemoved', removed);
    return true;
  }
  updateTrack(id, patch){
    const t = this.tracks.find(x => x.id === id);
    if (!t) return false;
    Object.assign(t, patch);
    this._pushUndo(); this.emit('trackUpdated', t);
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
    this._pushUndo(); this.emit('trackAdded', copy);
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

  addClip(trackId, clip = {}){
    const t = this.tracks.find(x => x.id === trackId);
    if (!t) return null;
    const c = Object.assign({
      id: makeId('clip_'),
      takeId: null,
      startSec: 0, offsetSec: 0, durationSec: 2,
      fadeInSec: 0, fadeOutSec: 0, gain: 1, muted: false,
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
    const c = t.clips[index]; if (!c) return false;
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
    const leftDur = atSec - c.startSec, rightDur = c.durationSec - leftDur;
    const right = Object.assign({}, c, {
      id: makeId('clip_'), startSec: atSec,
      offsetSec: (c.offsetSec || 0) + leftDur,
      durationSec: rightDur, fadeInSec: 0,
    });
    c.durationSec = leftDur; c.fadeOutSec = 0;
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

  snap(sec){
    if (!this.snapEnabled) return Math.max(0, sec);
    return Math.round(sec / this.gridSec) * this.gridSec;
  }
  setGrid(sec){ this.gridSec = Math.max(0.001, sec); this._pushUndo(); }
  setSnapEnabled(enabled){ this.snapEnabled = !!enabled; }

  computeDuration(){
    let max = 0;
    for (const t of this.tracks) for (const c of t.clips){
      const end = c.startSec + c.durationSec;
      if (end > max) max = end;
    }
    this.durationSec = Math.max(20, max + 2);
    return this.durationSec;
  }

  async play(fromSec){
    if (this._destroyed) throw new Error('destroyed');
    if (this.isPlaying) return;
    const ctx = this._ctx();
    if (ctx.state === 'suspended') await ctx.resume();

    const startPos = Math.max(0, fromSec != null ? fromSec : this.startPosSec);
    this.startPosSec = startPos;
    this.startCtxTime = ctx.currentTime;
    this.isPlaying = true;
    this.activeNodes.clear();

    try { await this._scheduleAll(ctx, startPos); }
    catch(e){ this.isPlaying = false; throw e; }

    this._startPlayheadLoop();
    this.emit('play', { fromSec: startPos });
  }

  async _scheduleAll(ctx, startPos){
    const master = this._master();
    for (const track of this.tracks){
      const trackGain = ctx.createGain();
      trackGain.gain.value = this._audibleGain(track);
      this.activeNodes.add(trackGain);

      let panNode = null;
      if (typeof ctx.createStereoPanner === 'function'){
        panNode = ctx.createStereoPanner();
        panNode.pan.value = track.pan || 0;
        trackGain.connect(panNode); panNode.connect(master);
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

        if (fadeIn > 0 && offsetInBuffer < fadeIn){
          const startVol = (clip.gain || 1) * (offsetInBuffer / fadeIn);
          clipGain.gain.setValueAtTime(startVol, when);
          clipGain.gain.linearRampToValueAtTime(
            clip.gain || 1, when + Math.min(fadeIn - offsetInBuffer, remainingDur));
        }
        if (fadeOut > 0 && remainingDur >= fadeOut){
          const fadeStart = when + remainingDur - fadeOut;
          clipGain.gain.setValueAtTime(clip.gain || 1, fadeStart);
          clipGain.gain.linearRampToValueAtTime(0, when + remainingDur);
        }

        src.connect(clipGain); clipGain.connect(trackGain);
        src.start(when, offsetInBuffer, remainingDur);

        this.activeNodes.add(src);
        this.activeNodes.add(clipGain);
        src.onended = () => { this.activeNodes.delete(src); this.activeNodes.delete(clipGain); };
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
    this.emit('playhead', pos); this.emit('seek', { atSec: pos });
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
        this.stop(); this.play(this.loop.startSec); return;
      }
      if (pos >= this.durationSec){ this.stop(); return; }
      this.playheadRAF = requestAnimationFrame(tick);
    };
    tick();
  }

  async renderWAV(opts = {}){
    const duration = opts.durationSec || this.computeDuration();
    const sampleRate = opts.sampleRate || this._ctx().sampleRate;
    const channels = opts.channels || 2;
    const offline = new OfflineAudioContext(channels, Math.ceil(duration * sampleRate), sampleRate);
    const master = offline.createGain();
    master.gain.value = this.masterGain;
    master.connect(offline.destination);

    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};
    const total = this.tracks.length || 1; let done = 0;

    for (const track of this.tracks){
      done++;
      onProgress({ phase: 'tracks', current: done, total, trackId: track.id });

      const trackGain = offline.createGain();
      trackGain.gain.value = this._audibleGain(track);

      let panNode = null;
      if (typeof offline.createStereoPanner === 'function'){
        panNode = offline.createStereoPanner();
        panNode.pan.value = track.pan || 0;
        trackGain.connect(panNode); panNode.connect(master);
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
        const fadeIn = clip.fadeInSec || 0, fadeOut = clip.fadeOutSec || 0;

        if (fadeIn > 0){
          g.gain.setValueAtTime(0, when);
          g.gain.linearRampToValueAtTime(clip.gain || 1, when + fadeIn);
        }
        if (fadeOut > 0 && clip.durationSec >= fadeOut){
          const fadeStart = when + clip.durationSec - fadeOut;
          g.gain.setValueAtTime(clip.gain || 1, fadeStart);
          g.gain.linearRampToValueAtTime(0, when + clip.durationSec);
        }

        src.connect(g); g.connect(trackGain);
        src.start(when, clip.offsetSec || 0, clip.durationSec);
      }
    }

    onProgress({ phase: 'rendering', current: 0, total: 1 });
    const rendered = await offline.startRendering();
    onProgress({ phase: 'rendering', current: 1, total: 1 });
    return rendered;
  }

  async renderStems(opts = {}){
    const stems = [];
    const total = this.tracks.length; let i = 0;
    for (const track of this.tracks){
      i++;
      if (typeof opts.onProgress === 'function')
        opts.onProgress({ phase: 'stem', current: i, total, trackId: track.id });

      const stem = new ArrangerV3({ autoPersist: false });
      stem.tracks = [ JSON.parse(JSON.stringify(track)) ];
      stem.tracks[0].soloed = false;
      stem.tracks[0].muted = false;
      stem.durationSec = this.durationSec;
      stem.masterGain = this.masterGain;

      const cloneTrack = stem.tracks[0];
      for (const c of cloneTrack.clips){
        const orig = track.clips.find(x => x.id === c.id);
        if (orig && orig._buffer) c._buffer = orig._buffer;
        else if (c.takeId && this._bufferCache.has(c.takeId)) c._buffer = this._bufferCache.get(c.takeId);
      }
      const buf = await stem.renderWAV(opts);
      stems.push({ trackId: track.id, name: track.name, buffer: buf });
    }
    return stems;
  }

  async exportWAVBlob(opts = {}){
    const buf = await this.renderWAV(opts);
    if (typeof opts.onProgress === 'function')
      opts.onProgress({ phase: 'encoding', current: 0, total: 1 });
    const blob = encodeWavBlob(buf);
    if (typeof opts.onProgress === 'function')
      opts.onProgress({ phase: 'encoded', current: 1, total: 1 });
    return blob;
  }

  serialize(){
    return JSON.stringify({
      version: SCHEMA_VERSION,
      tracks: this.tracks.map(t => ({
        ...t,
        clips: t.clips.map(c => { const out = { ...c }; delete out._buffer; return out; }),
      })),
      durationSec: this.durationSec,
      masterGain: this.masterGain,
      gridSec: this.gridSec,
      loop: this.loop,
      created: Date.now(),
    }, null, 2);
  }

  loadFromJSON(text){
    const d = JSON.parse(text);
    const version = d.version || '1.0';
    const tracks = (d.tracks || []).map(t => ({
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
    }));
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

  async persist(){
    const data = this.serialize();
    try { await idbPut(this.opts.persistKey, data); this.emit('persisted', { backend: 'indexeddb' }); return true; }
    catch(e){
      try { localStorage.setItem(this.opts.persistKey, data); this.emit('persisted', { backend: 'localstorage' }); return true; }
      catch(err){ throw err; }
    }
  }
  async restore(){
    let data = null;
    try { data = await idbGet(this.opts.persistKey); } catch(e){}
    if (!data) { try { data = localStorage.getItem(this.opts.persistKey); } catch(e){} }
    if (!data) return false;
    this.loadFromJSON(data);
    this.emit('restored');
    return true;
  }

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

ArrangerV3.VERSION = SCHEMA_VERSION;
ArrangerV3.encodeWavBlob = encodeWavBlob;
window.OrriphaelArrangerV3 = ArrangerV3;
console.log(`${LOG_PREFIX} loaded · schema ${SCHEMA_VERSION}`);
})();
