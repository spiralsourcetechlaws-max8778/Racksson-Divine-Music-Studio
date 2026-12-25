/**
 * Orriphael Piano Roll V2 — Cosmic Enterprise Edition
 * =====================================================
 * Schema 2.0 · engine-clock playback · proper note duration ·
 * undo on drag end · copy/paste/duplicate · quantize ·
 * zoom buttons · JSON export/import · WAV export ·
 * auto-fit on import · metronome toggle
 */
(function(){
'use strict';

const SCHEMA_VERSION = '2.0';
const LOG_PREFIX = '[Orriphael·PRv2]';
const NOTE_NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

class PianoRollV2 {
  constructor(canvas, opts){
    opts = opts || {};
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    // Grid
    this.bars = opts.bars || 8;
    this.beatsPerBar = 4;
    this.stepsPerBeat = 4;
    this.octaves = opts.octaves || 4;
    this.lowestNote = opts.lowestNote != null ? opts.lowestNote : 36;

    // View
    this.scrollX = 0;
    this.scrollY = 0;
    this.zoom = 1;
    this.snap = 2;  // 2 steps = 1/8 note (fixed from v1's mislabeled default)
    this.romanOverlay = false;  // v2.1 — roman numeral overlay

    // Notes
    this.notes = [];
    this.selected = new Set();
    this.nextId = 1;

    // Playback (engine-clock based)
    this.playing = false;
    this.playhead = 0;
    this._raf = null;
    this._scheduled = new Set();

    // Undo/redo
    this.undoStack = [];
    this.redoStack = [];
    this._dragSnapshot = null;
    this._dragStart = null;

    // Instrument
    this.instrument = null;

    // Layout constants
    this.LANE_W = 60;
    this.RULER_H = 24;
    this.VEL_H = 60;
    this.CELL_W = 16;
    this.ROW_H = 14;

    // Bind
    this._onClockTick = this._onClockTick.bind(this);
    this._onEngineStop = this._onEngineStop.bind(this);

    this._bindEvents();
    // FIX PR-C4: no _startLoop — render is on demand
    this.render();
  }

  get totalSteps(){ return this.bars * this.beatsPerBar * this.stepsPerBeat; }
  get totalRows(){ return this.octaves * 12; }
  get stepDur(){ return 60 / ((window.Orriphael && window.Orriphael.bpm) || 90) / 4; }

  stepToX(step){ return this.LANE_W + (step - this.scrollX) * this.CELL_W * this.zoom; }
  xToStep(x){ return Math.floor((x - this.LANE_W) / (this.CELL_W * this.zoom) + this.scrollX); }
  rowToY(row){ return this.RULER_H + (this.totalRows - 1 - row - this.scrollY) * this.ROW_H * this.zoom; }
  yToRow(y){ return this.totalRows - 1 - Math.floor((y - this.RULER_H) / (this.ROW_H * this.zoom) + this.scrollY); }
  rowToMidi(row){ return this.lowestNote + row; }
  midiToRow(midi){ return midi - this.lowestNote; }

  // ============================================================
  // RENDER
  // ============================================================
  render(){
    const W = this.canvas.width, H = this.canvas.height;
    const c = this.ctx;
    c.fillStyle = '#0a0a12';
    c.fillRect(0, 0, W, H);
    this._renderGrid();
    this._renderNotes();
    this._renderRuler();
    this._renderPianoKeys();
    this._renderVelocity();
    this._renderPlayhead();
  }

  _renderGrid(){
    const c = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const gridTop = this.RULER_H;
    const gridBottom = H - this.VEL_H;

    for (let row = 0; row < this.totalRows; row++){
      const y = this.rowToY(row);
      if (y < gridTop || y > gridBottom) continue;
      const midi = this.rowToMidi(row);
      const noteName = NOTE_NAMES[midi % 12];
      if (noteName.includes('#')){
        c.fillStyle = 'rgba(0,0,0,0.4)';
        c.fillRect(this.LANE_W, y, W - this.LANE_W, this.ROW_H * this.zoom);
      }
      // Scale highlighting (v2.1 — A+C drop)
      if (window.OrriphaelScaleHarmony && window.OrriphaelScaleHarmony.scale){
        if (window.OrriphaelScaleHarmony.scale.contains(midi)){
          c.fillStyle = 'rgba(61,220,132,0.10)';
          c.fillRect(this.LANE_W, y, W - this.LANE_W, this.ROW_H * this.zoom);
        } else {
          c.fillStyle = 'rgba(0,0,0,0.25)';
          c.fillRect(this.LANE_W, y, W - this.LANE_W, this.ROW_H * this.zoom);
        }
      }
      c.strokeStyle = 'rgba(255,255,255,0.03)';
      c.beginPath(); c.moveTo(this.LANE_W, y); c.lineTo(W, y); c.stroke();
    }

    for (let step = 0; step < this.totalSteps; step++){
      const x = this.stepToX(step);
      if (x < this.LANE_W || x > W) continue;
      const isBeat = step % this.stepsPerBeat === 0;
      const isBar = step % (this.stepsPerBeat * this.beatsPerBar) === 0;
      if (isBar) c.strokeStyle = 'rgba(212,175,55,0.3)';
      else if (isBeat) c.strokeStyle = 'rgba(212,175,55,0.1)';
      else c.strokeStyle = 'rgba(255,255,255,0.03)';
      c.beginPath(); c.moveTo(x, gridTop); c.lineTo(x, gridBottom); c.stroke();
    }
  }

  _renderNotes(){
    const c = this.ctx;
    const H = this.canvas.height;
    const gridBottom = H - this.VEL_H;

    this.notes.forEach(note => {
      const x = this.stepToX(note.start);
      const y = this.rowToY(this.midiToRow(note.midi));
      const w = note.duration * this.CELL_W * this.zoom;
      const h = this.ROW_H * this.zoom - 1;

      // PR-M1 fix: clip to grid bounds
      const drawY = Math.max(y, this.RULER_H);
      const drawH = Math.min(y + h, gridBottom) - drawY;
      if (drawH <= 0 || x + w < this.LANE_W || x > this.canvas.width) return;

      const isSelected = this.selected.has(note.id);
      const alpha = 0.4 + note.velocity * 0.6;
      c.fillStyle = isSelected
        ? `rgba(255,217,102,${alpha})`
        : `rgba(212,175,55,${alpha})`;
      c.fillRect(x, drawY, w, drawH);

      c.strokeStyle = isSelected ? '#fff' : '#8a6b1f';
      c.lineWidth = 1;
      c.strokeRect(x + 0.5, drawY + 0.5, w - 1, drawH - 1);
    });
  }

  _renderRuler(){
    const c = this.ctx;
    const W = this.canvas.width;
    c.fillStyle = '#14141e';
    c.fillRect(0, 0, W, this.RULER_H);
    c.fillStyle = '#8a8478';
    c.font = '10px monospace';
    c.textBaseline = 'middle';
    for (let bar = 0; bar < this.bars; bar++){
      const step = bar * this.beatsPerBar * this.stepsPerBeat;
      const x = this.stepToX(step);
      if (x < this.LANE_W - 20 || x > W) continue;
      c.fillText(`${bar + 1}`, x + 4, this.RULER_H / 2);
      c.strokeStyle = 'rgba(212,175,55,0.4)';
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x, this.RULER_H); c.stroke();
    }
    c.strokeStyle = '#2a2a3a';
    c.beginPath(); c.moveTo(0, this.RULER_H); c.lineTo(W, this.RULER_H); c.stroke();
  }

  _renderPianoKeys(){
    const c = this.ctx;
    c.fillStyle = '#1a1a28';
    c.fillRect(0, this.RULER_H, this.LANE_W, this.canvas.height - this.RULER_H - this.VEL_H);
    c.font = '9px monospace';
    c.textBaseline = 'middle';
    c.textAlign = 'right';
    for (let row = 0; row < this.totalRows; row++){
      const y = this.rowToY(row);
      if (y < this.RULER_H || y > this.canvas.height - this.VEL_H) continue;
      const midi = this.rowToMidi(row);
      const pc = midi % 12;
      const isBlack = [1,3,6,8,10].includes(pc);
      c.fillStyle = isBlack ? '#0a0a12' : '#f0f0f0';
      c.fillRect(0, y, this.LANE_W - 1, this.ROW_H * this.zoom - 1);
      c.fillStyle = isBlack ? '#e6e1d5' : '#000';
      c.fillText(NOTE_NAMES[pc] + (Math.floor(midi / 12) - 1), this.LANE_W - 4, y + this.ROW_H * this.zoom / 2);
    }
    c.textAlign = 'left';
    c.strokeStyle = '#2a2a3a';
    c.beginPath(); c.moveTo(this.LANE_W, this.RULER_H); c.lineTo(this.LANE_W, this.canvas.height - this.VEL_H); c.stroke();
  }

  _renderVelocity(){
    const c = this.ctx;
    const H = this.canvas.height;
    const velTop = H - this.VEL_H;
    c.fillStyle = '#0a0a12';
    c.fillRect(0, velTop, this.canvas.width, this.VEL_H);
    c.strokeStyle = '#2a2a3a';
    c.beginPath(); c.moveTo(0, velTop); c.lineTo(this.canvas.width, velTop); c.stroke();
    c.fillStyle = '#8a8478';
    c.font = '9px monospace';
    c.fillText('VELOCITY', 4, velTop + 10);

    this.notes.forEach(note => {
      const x = this.stepToX(note.start);
      if (x < this.LANE_W) return;
      const velH = note.velocity * (this.VEL_H - 16);
      const y = H - 4 - velH;
      const isSelected = this.selected.has(note.id);
      c.fillStyle = isSelected ? '#fff' : '#d4af37';
      c.fillRect(x, y, Math.max(2, this.CELL_W * this.zoom * note.duration - 1), velH);
    });
  }

  _renderPlayhead(){
    if (!this.playing) return;
    const step = this.playhead;
    const x = this.stepToX(step);
    const c = this.ctx;
    c.strokeStyle = '#ff5a5a';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x, this.RULER_H);
    c.lineTo(x, this.canvas.height - this.VEL_H);
    c.stroke();
  }

  // ============================================================
  // EVENTS
  // ============================================================
  _bindEvents(){
    const cv = this.canvas;
    let dragNote = null;
    let dragOffset = 0;
    let dragMode = 'move';

    cv.addEventListener('mousedown', (e) => {
      const rect = cv.getBoundingClientRect();
      const scaleX = cv.width / rect.width;
      const scaleY = cv.height / rect.height;
      const x = (e.clientX - rect.left) * scaleX;
      const y = (e.clientY - rect.top) * scaleY;

      // Ruler click → stop if playing
      if (y < this.RULER_H && x >= this.LANE_W){
        if (this.playing) this.stop();
        return;
      }

      if (y > cv.height - this.VEL_H){
        this._handleVelocityClick(x, y);
        return;
      }

      const hit = this._hitTest(x, y);

      if (e.button === 2){
        if (hit){
          this._pushUndo();
          this.notes = this.notes.filter(n => n.id !== hit.id);
          this.selected.delete(hit.id);
          this.render();
        }
        return;
      }

      if (e.ctrlKey || e.metaKey){
        if (hit){
          if (this.selected.has(hit.id)) this.selected.delete(hit.id);
          else this.selected.add(hit.id);
          this.render();
        }
        return;
      }

      if (hit){
        if (!this.selected.has(hit.id)){
          if (!e.shiftKey) this.selected.clear();
          this.selected.add(hit.id);
        }
        dragNote = hit;
        dragOffset = this.xToStep(x) - hit.start;
        const noteRightX = this.stepToX(hit.start + hit.duration);
        dragMode = (x > noteRightX - 8) ? 'resize' : 'move';

        // FIX PR-H2: capture snapshot but don't push undo yet
        this._dragSnapshot = JSON.stringify({ notes: this.notes, selected: Array.from(this.selected) });
        this._dragStart = { start: hit.start, midi: hit.midi, duration: hit.duration };

        this._playNote(hit.midi, hit.velocity, hit.duration * this.stepDur * 1000);
        this.render();
        return;
      }

      // Empty space: add note
      const step = this.xToStep(x);
      const row = this.yToRow(y);
      if (step >= 0 && step < this.totalSteps && row >= 0 && row < this.totalRows){
        const snappedStep = Math.floor(step / this.snap) * this.snap;
        const midi = this.rowToMidi(row);
        this._pushUndo();
        const newNote = {
          id: this.nextId++,
          midi: midi,
          start: snappedStep,
          duration: this.snap,
          velocity: 0.8,
        };
        this.notes.push(newNote);
        this.selected.clear();
        this.selected.add(newNote.id);
        this._playNote(midi, 0.8, this.snap * this.stepDur * 1000);
        this.render();
      }
    });

    cv.addEventListener('mousemove', (e) => {
      if (!dragNote) return;
      const rect = cv.getBoundingClientRect();
      const scaleX = cv.width / rect.width;
      const scaleY = cv.height / rect.height;
      const x = (e.clientX - rect.left) * scaleX;
      const y = (e.clientY - rect.top) * scaleY;

      if (dragMode === 'move'){
        const newStep = this.xToStep(x) - dragOffset;
        const snappedStep = Math.max(0, Math.floor(newStep / this.snap) * this.snap);
        const newRow = this.yToRow(y);
        const newMidi = Math.max(this.lowestNote, Math.min(this.lowestNote + this.totalRows - 1, this.rowToMidi(newRow)));
        dragNote.start = snappedStep;
        dragNote.midi = newMidi;
      } else if (dragMode === 'resize'){
        const newEnd = this.xToStep(x);
        const snappedEnd = Math.ceil(newEnd / this.snap) * this.snap;
        dragNote.duration = Math.max(this.snap, snappedEnd - dragNote.start);
      }
      this.render();
    });

    document.addEventListener('mouseup', () => {
      if (dragNote){
        // FIX PR-H2: push undo only if state actually changed
        if (this._dragStart && (
            dragNote.start !== this._dragStart.start ||
            dragNote.midi !== this._dragStart.midi ||
            dragNote.duration !== this._dragStart.duration)){
          if (this._dragSnapshot){
            this.undoStack.push(this._dragSnapshot);
            if (this.undoStack.length > 50) this.undoStack.shift();
            this.redoStack = [];
          }
        }
        dragNote = null;
        this._dragSnapshot = null;
        this._dragStart = null;
      }
    });

    cv.addEventListener('contextmenu', (e) => e.preventDefault());

    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.shiftKey){
        this.scrollX += e.deltaY > 0 ? 4 : -4;
        this.scrollX = Math.max(0, this.scrollX);
      } else if (e.ctrlKey || e.metaKey){
        this.zoom = Math.max(0.3, Math.min(3, this.zoom + (e.deltaY > 0 ? -0.1 : 0.1)));
      } else {
        this.scrollY += e.deltaY > 0 ? 1 : -1;
        this.scrollY = Math.max(0, Math.min(this.totalRows - 1, this.scrollY));
      }
      this.render();
    });

    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;

      const ctrl = e.ctrlKey || e.metaKey;

      if (ctrl && e.key === 'z' && !e.shiftKey){ e.preventDefault(); this.undo(); }
      else if (ctrl && (e.key === 'y' || (e.key === 'z' && e.shiftKey))){ e.preventDefault(); this.redo(); }
      else if (ctrl && e.key === 'a'){
        e.preventDefault();
        this.selected.clear();
        this.notes.forEach(n => this.selected.add(n.id));
        this.render();
      }
      else if (ctrl && e.key === 'c'){
        if (this.selected.size){ e.preventDefault(); this._copyToClipboard(); }
      }
      else if (ctrl && e.key === 'v'){
        if (window._prClipboard && window._prClipboard.length){ e.preventDefault(); this._pasteFromClipboard(); }
      }
      else if (ctrl && e.key === 'd'){ e.preventDefault(); this._duplicateSelected(); }
      else if (ctrl && e.key === 'q'){ e.preventDefault(); this._quantizeSelected(); }
      else if (e.key === 'Delete' || e.key === 'Backspace'){
        if (this.selected.size > 0){
          this._pushUndo();
          this.notes = this.notes.filter(n => !this.selected.has(n.id));
          this.selected.clear();
          this.render();
        }
      }
      else if (e.key === ' '){ e.preventDefault(); this.playing ? this.stop() : this.play(); }
      else if (e.key === 'ArrowLeft' && this.selected.size){
        this._pushUndo();
        this.notes.forEach(n => { if (this.selected.has(n.id)) n.start = Math.max(0, n.start - this.snap); });
        this.render();
      }
      else if (e.key === 'ArrowRight' && this.selected.size){
        this._pushUndo();
        this.notes.forEach(n => { if (this.selected.has(n.id)) n.start += this.snap; });
        this.render();
      }
      else if (e.key === 'ArrowUp' && this.selected.size){
        this._pushUndo();
        this.notes.forEach(n => { if (this.selected.has(n.id)) n.midi = Math.min(this.lowestNote + this.totalRows - 1, n.midi + 1); });
        this.render();
      }
      else if (e.key === 'ArrowDown' && this.selected.size){
        this._pushUndo();
        this.notes.forEach(n => { if (this.selected.has(n.id)) n.midi = Math.max(this.lowestNote, n.midi - 1); });
        this.render();
      }
    });
  }

  _hitTest(x, y){
    for (let i = this.notes.length - 1; i >= 0; i--){
      const note = this.notes[i];
      const nx = this.stepToX(note.start);
      const ny = this.rowToY(this.midiToRow(note.midi));
      const nw = note.duration * this.CELL_W * this.zoom;
      const nh = this.ROW_H * this.zoom;
      if (x >= nx && x <= nx + nw && y >= ny && y <= ny + nh) return note;
    }
    return null;
  }

  _handleVelocityClick(x, y){
    const step = this.xToStep(x);
    const H = this.canvas.height;
    const velH = H - 4 - y;
    const vel = Math.max(0.05, Math.min(1, velH / (this.VEL_H - 16)));

    // PR-M2 fix: modify all overlapping notes at this step
    const hits = this.notes.filter(n => step >= n.start && step < n.start + n.duration);
    if (hits.length){
      this._pushUndo();
      hits.forEach(h => h.velocity = vel);
      this.render();
    }
  }

  // FIX PR-C2: duration-aware note playback
  _playNote(midi, velocity, durationMs){
    if (!this.instrument) return;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    try {
      const voice = this.instrument.noteOn(freq, velocity);
      setTimeout(() => {
        if (voice && this.instrument.noteOff) this.instrument.noteOff(voice);
      }, Math.max(50, durationMs || 200));
    } catch(e){}
  }

  // ============================================================
  // PLAYBACK — FIX PR-C3: engine clock
  // ============================================================
  play(){
    if (this.playing) return;
    const Orr = window.Orriphael;
    if (!Orr) throw new Error('Engine not loaded');

    this.playing = true;
    this.playhead = 0;
    this._scheduled = new Set();

    Orr.stop();   // reset engine position
    Orr.on('clock:16th', this._onClockTick);
    Orr.on('stop', this._onEngineStop);
    Orr.play();

    this._tick();
  }

  _onClockTick(data){
    if (!this.playing) return;
    const Orr = window.Orriphael;
    const stepDur = 60000 / (Orr.bpm * 4);
    const absStep = Math.floor(Orr.getPosition() * 4);
    const delayMs = Math.max(0, (data.time - Orr.ctx.currentTime) * 1000);

    this.notes.forEach(n => {
      const key = n.id + '_' + absStep;
      if (n.start === absStep && !this._scheduled.has(key)){
        this._scheduled.add(key);
        const durMs = n.duration * stepDur;
        if (delayMs > 2){
          setTimeout(() => this._playNote(n.midi, n.velocity, durMs), delayMs);
        } else {
          this._playNote(n.midi, n.velocity, durMs);
        }
      }
    });

    if (this._scheduled.size > 5000) this._scheduled.clear();
  }

  _onEngineStop(){
    if (this.playing) this.stop();
  }

  _tick(){
    if (!this.playing) return;
    const Orr = window.Orriphael;
    this.playhead = Orr.getPosition() * 4;
    if (this.playhead >= this.totalSteps){
      this.stop();
      return;
    }
    this.render();
    this._raf = requestAnimationFrame(() => this._tick());
  }

  stop(){
    if (!this.playing) return;
    const Orr = window.Orriphael;
    this.playing = false;
    this.playhead = 0;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
    if (Orr){
      Orr.off('clock:16th', this._onClockTick);
      Orr.off('stop', this._onEngineStop);
      if (Orr.isPlaying) Orr.stop();
    }
    this.render();
  }

  // ============================================================
  // UNDO / REDO
  // ============================================================
  _pushUndo(){
    this.undoStack.push(JSON.stringify({ notes: this.notes, selected: Array.from(this.selected) }));
    if (this.undoStack.length > 50) this.undoStack.shift();
    this.redoStack = [];
  }

  undo(){
    if (!this.undoStack.length) return;
    this.redoStack.push(JSON.stringify({ notes: this.notes, selected: Array.from(this.selected) }));
    const state = JSON.parse(this.undoStack.pop());
    this.notes = state.notes;
    this.selected = new Set(state.selected);
    this.render();
  }

  redo(){
    if (!this.redoStack.length) return;
    this.undoStack.push(JSON.stringify({ notes: this.notes, selected: Array.from(this.selected) }));
    const state = JSON.parse(this.redoStack.pop());
    this.notes = state.notes;
    this.selected = new Set(state.selected);
    this.render();
  }

  // ============================================================
  // IO — FIX PR-H3/H4: auto-fit on import
  // ============================================================
  importNotes(notes){
    if (!notes || !notes.length){ return; }

    // Auto-fit bars
    const maxEnd = notes.reduce((m, n) => Math.max(m, n.start + n.duration), 0);
    const neededBars = Math.ceil(maxEnd / (this.beatsPerBar * this.stepsPerBeat));
    if (neededBars > this.bars){
      this.bars = neededBars;
      if (neededBars > 16) this.zoom = Math.max(0.3, 16 / neededBars);
    }

    // Auto-fit octaves
    const maxMidi = notes.reduce((m, n) => Math.max(m, n.midi), 0);
    const minMidi = notes.reduce((m, n) => Math.min(m, n.midi), Infinity);
    const neededOctaves = Math.ceil((maxMidi - this.lowestNote) / 12) + 1;
    if (neededOctaves > this.octaves) this.octaves = neededOctaves;

    // Shift down if min is below lowestNote
    let adjusted = notes;
    if (minMidi < this.lowestNote){
      const shift = this.lowestNote - minMidi;
      adjusted = notes.map(n => ({ ...n, midi: n.midi + shift }));
    }

    this._pushUndo();
    this.notes = adjusted.map(n => ({
      id: this.nextId++,
      midi: n.midi,
      start: n.start,
      duration: n.duration,
      velocity: n.velocity || 0.8,
    }));
    this.selected.clear();
    this.render();
  }

  exportNotes(){
    return this.notes.map(n => ({
      midi: n.midi,
      start: n.start,
      duration: n.duration,
      velocity: n.velocity,
    }));
  }

  clear(){
    this._pushUndo();
    this.notes = [];
    this.selected.clear();
    this.render();
  }

  // ============================================================
  // FEATURES: copy / paste / duplicate / quantize
  // ============================================================
  _copyToClipboard(){
    if (!this.selected.size) return;
    window._prClipboard = this.notes
      .filter(n => this.selected.has(n.id))
      .map(n => ({ midi: n.midi, start: n.start, duration: n.duration, velocity: n.velocity }));
  }

  _pasteFromClipboard(){
    if (!window._prClipboard || !window._prClipboard.length) return;
    const minStart = Math.min(...window._prClipboard.map(n => n.start));
    const targetStep = Math.max(0, Math.floor(this.playhead / this.snap) * this.snap);
    const offset = targetStep - minStart;

    this._pushUndo();
    this.selected.clear();
    window._prClipboard.forEach(n => {
      const newNote = {
        id: this.nextId++,
        midi: n.midi,
        start: Math.max(0, n.start + offset),
        duration: n.duration,
        velocity: n.velocity,
      };
      this.notes.push(newNote);
      this.selected.add(newNote.id);
    });
    this.render();
  }

  _duplicateSelected(){
    if (!this.selected.size) return;
    const sel = this.notes.filter(n => this.selected.has(n.id));
    const minStart = Math.min(...sel.map(n => n.start));
    const maxEnd = Math.max(...sel.map(n => n.start + n.duration));
    const offset = maxEnd - minStart;

    this._pushUndo();
    this.selected.clear();
    sel.forEach(n => {
      const newNote = {
        id: this.nextId++,
        midi: n.midi,
        start: n.start + offset,
        duration: n.duration,
        velocity: n.velocity,
      };
      this.notes.push(newNote);
      this.selected.add(newNote.id);
    });
    this.render();
  }

  _quantizeSelected(){
    if (!this.selected.size) return;
    this._pushUndo();
    this.notes.forEach(n => {
      if (this.selected.has(n.id)){
        n.start = Math.round(n.start / this.snap) * this.snap;
        n.duration = Math.max(this.snap, Math.round(n.duration / this.snap) * this.snap);
      }
    });
    this.render();
  }

  // ============================================================
  // FEATURES: zoom
  // ============================================================
  setZoom(z){
    this.zoom = Math.max(0.3, Math.min(3, z));
    this.render();
  }

  // ============================================================
  // FEATURES: JSON export / import
  // ============================================================
  exportJSON(){
    return JSON.stringify({
      version: SCHEMA_VERSION,
      bars: this.bars,
      octaves: this.octaves,
      lowestNote: this.lowestNote,
      snap: this.snap,
      bpm: window.Orriphael && window.Orriphael.bpm || 90,
      notes: this.exportNotes(),
      created: Date.now(),
    }, null, 2);
  }

  importJSON(text){
    const data = JSON.parse(text);
    if (data.bars) this.bars = data.bars;
    if (data.octaves) this.octaves = data.octaves;
    if (data.lowestNote != null) this.lowestNote = data.lowestNote;
    if (data.snap) this.snap = data.snap;
    if (data.notes){
      this._pushUndo();
      this.notes = data.notes.map(n => ({
        id: this.nextId++,
        midi: n.midi,
        start: n.start,
        duration: n.duration,
        velocity: n.velocity || 0.8,
      }));
      this.selected.clear();
      this.render();
    }
  }

  // ============================================================
  // FEATURE: WAV export (offline sine render)
  // ============================================================
  async exportWAV(){
    const Orr = window.Orriphael;
    if (!Orr) throw new Error('Engine not loaded');
    const sr = Orr.ctx.sampleRate;
    const totalSec = this.totalSteps * this.stepDur + 1;
    const offline = new OfflineAudioContext(2, Math.ceil(totalSec * sr), sr);

    this.notes.forEach(n => {
      const t = n.start * this.stepDur;
      const dur = n.duration * this.stepDur;
      const freq = 440 * Math.pow(2, (n.midi - 69) / 12);
      const o = offline.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq;
      const g = offline.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.3 * n.velocity, t + 0.005);
      g.gain.setValueAtTime(0.3 * n.velocity, t + dur);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.05);
      o.connect(g);
      g.connect(offline.destination);
      o.start(t);
      o.stop(t + dur + 0.1);
    });

    const rendered = await offline.startRendering();
    if (window.OrriphaelExportPro){
      return window.OrriphaelExportPro.toWav(rendered, 24, true);
    }
    return this._encodeWav(rendered);
  }

  _encodeWav(buffer){
    const numCh = buffer.numberOfChannels, sr = buffer.sampleRate;
    const len = buffer.length * numCh * 2;
    const d = new DataView(new ArrayBuffer(44 + len));
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) d.setUint8(o + i, s.charCodeAt(i)); };
    ws(0,'RIFF'); d.setUint32(4, 36+len, true); ws(8,'WAVE'); ws(12,'fmt ');
    d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, numCh, true);
    d.setUint32(24, sr, true); d.setUint32(28, sr*numCh*2, true);
    d.setUint16(32, numCh*2, true); d.setUint16(34, 16, true);
    ws(36,'data'); d.setUint32(40, len, true);
    const chans = []; for (let c = 0; c < numCh; c++) chans.push(buffer.getChannelData(c));
    let off = 44;
    for (let i = 0; i < buffer.length; i++) for (let c = 0; c < numCh; c++){
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      d.setInt16(off, s * 0x7FFF, true); off += 2;
    }
    return new Blob([d.buffer], { type: 'audio/wav' });
  }
}

PianoRollV2.VERSION = SCHEMA_VERSION;
window.OrriphaelPianoRollV2 = PianoRollV2;
console.log(LOG_PREFIX, 'loaded — schema', SCHEMA_VERSION);
})();
