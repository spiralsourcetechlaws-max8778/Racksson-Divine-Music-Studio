/**
 * Orriphael Piano Roll — Grid-based melodic editor
 * Features: notes, velocity, snap, undo/redo, MIDI import, playback
 */
(function(){
'use strict';

const NOTE_NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

class PianoRoll {
  constructor(canvas, opts){
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = opts || {};

    // Grid
    this.bars = opts.bars || 8;
    this.beatsPerBar = 4;
    this.stepsPerBeat = 4;
    this.octaves = 4;
    this.lowestNote = 36;   // C2

    // View
    this.scrollX = 0;
    this.scrollY = 0;
    this.zoom = 1;
    this.snap = 4;          // steps per snap (1/16 = 4)

    // Notes: [{ id, midi, start, duration, velocity }]
    this.notes = [];
    this.selected = new Set();
    this.nextId = 1;

    // Playback
    this.playing = false;
    this.playhead = 0;
    this.playStart = 0;

    // Undo/redo
    this.undoStack = [];
    this.redoStack = [];

    // Instruments
    this.instrument = null;

    // Layout constants
    this.LANE_W = 60;       // left piano keys
    this.RULER_H = 24;      // top bar ruler
    this.VEL_H = 60;        // bottom velocity lane
    this.CELL_W = 16;       // pixels per step at zoom=1
    this.ROW_H = 14;        // pixels per semitone

    this._bindEvents();
    this._startLoop();
    this.render();
  }

  // ============================================================
  // GRID
  // ============================================================
  get totalSteps(){ return this.bars * this.beatsPerBar * this.stepsPerBeat; }
  get totalRows(){ return this.octaves * 12; }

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

    // Background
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

    // Horizontal lines (note rows)
    for (let row = 0; row < this.totalRows; row++){
      const y = this.rowToY(row);
      if (y < gridTop || y > gridBottom) continue;
      const midi = this.rowToMidi(row);
      const noteName = NOTE_NAMES[midi % 12];
      // Black key rows have darker background
      if (noteName.includes('#')){
        c.fillStyle = 'rgba(0,0,0,0.4)';
        c.fillRect(this.LANE_W, y, W - this.LANE_W, this.ROW_H * this.zoom);
      }
      // Row separator
      c.strokeStyle = 'rgba(255,255,255,0.03)';
      c.beginPath(); c.moveTo(this.LANE_W, y); c.lineTo(W, y); c.stroke();
    }

    // Vertical lines (steps)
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

      if (y < this.RULER_H - h || y > gridBottom) return;

      const isSelected = this.selected.has(note.id);

      // Velocity color
      const alpha = 0.4 + note.velocity * 0.6;
      c.fillStyle = isSelected
        ? `rgba(255,217,102,${alpha})`
        : `rgba(212,175,55,${alpha})`;
      c.fillRect(x, y, w, h);

      // Border
      c.strokeStyle = isSelected ? '#fff' : '#8a6b1f';
      c.lineWidth = 1;
      c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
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
      // Bar separator
      c.strokeStyle = 'rgba(212,175,55,0.4)';
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x, this.RULER_H); c.stroke();
    }

    // Bottom border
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

    // Right border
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
      const velH = (note.velocity * (this.VEL_H - 16));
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

      // In velocity lane?
      if (y > cv.height - this.VEL_H){
        this._handleVelocityClick(x, y, e.shiftKey);
        return;
      }

      // On a note?
      const hit = this._hitTest(x, y);

      if (e.button === 2){
        // Right-click: delete
        if (hit){
          this._pushUndo();
          this.notes = this.notes.filter(n => n.id !== hit.id);
          this.selected.delete(hit.id);
          this.render();
        }
        return;
      }

      if (e.ctrlKey || e.metaKey){
        // Ctrl-click: toggle selection
        if (hit){
          if (this.selected.has(hit.id)) this.selected.delete(hit.id);
          else this.selected.add(hit.id);
          this.render();
        }
        return;
      }

      if (hit){
        // Drag note
        if (!this.selected.has(hit.id)){
          if (!e.shiftKey) this.selected.clear();
          this.selected.add(hit.id);
        }
        dragNote = hit;
        dragOffset = this.xToStep(x) - hit.start;
        // Near right edge? Resize
        const noteRightX = this.stepToX(hit.start + hit.duration);
        dragMode = (x > noteRightX - 8) ? 'resize' : 'move';
        this._pushUndo();
        this._playNote(hit.midi, hit.velocity);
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
        this._playNote(midi, 0.8);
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
        dragNote = null;
      }
    });

    cv.addEventListener('contextmenu', (e) => e.preventDefault());

    // Wheel scroll
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.shiftKey){
        // Horizontal
        this.scrollX += e.deltaY > 0 ? 4 : -4;
        this.scrollX = Math.max(0, this.scrollX);
      } else if (e.ctrlKey || e.metaKey){
        // Zoom
        this.zoom = Math.max(0.3, Math.min(3, this.zoom + (e.deltaY > 0 ? -0.1 : 0.1)));
      } else {
        // Vertical
        this.scrollY += e.deltaY > 0 ? 1 : -1;
        this.scrollY = Math.max(0, Math.min(this.totalRows - 1, this.scrollY));
      }
      this.render();
    });

    // Keyboard
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey){
        e.preventDefault(); this.undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))){
        e.preventDefault(); this.redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'a'){
        e.preventDefault();
        this.selected.clear();
        this.notes.forEach(n => this.selected.add(n.id));
        this.render();
      } else if (e.key === 'Delete' || e.key === 'Backspace'){
        if (this.selected.size > 0){
          this._pushUndo();
          this.notes = this.notes.filter(n => !this.selected.has(n.id));
          this.selected.clear();
          this.render();
        }
      } else if (e.key === ' '){
        e.preventDefault();
        this.playing ? this.stop() : this.play();
      } else if (e.key === 'ArrowLeft' && this.selected.size){
        this._pushUndo();
        this.notes.forEach(n => { if (this.selected.has(n.id)) n.start = Math.max(0, n.start - this.snap); });
        this.render();
      } else if (e.key === 'ArrowRight' && this.selected.size){
        this._pushUndo();
        this.notes.forEach(n => { if (this.selected.has(n.id)) n.start += this.snap; });
        this.render();
      } else if (e.key === 'ArrowUp' && this.selected.size){
        this._pushUndo();
        this.notes.forEach(n => { if (this.selected.has(n.id)) n.midi = Math.min(this.lowestNote + this.totalRows - 1, n.midi + 1); });
        this.render();
      } else if (e.key === 'ArrowDown' && this.selected.size){
        this._pushUndo();
        this.notes.forEach(n => { if (this.selected.has(n.id)) n.midi = Math.max(this.lowestNote, n.midi - 1); });
        this.render();
      }
    });
  }

  _hitTest(x, y){
    // Iterate backwards (topmost first)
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

  _handleVelocityClick(x, y, isShift){
    const step = this.xToStep(x);
    const H = this.canvas.height;
    const velH = H - 4 - y;
    const vel = Math.max(0.05, Math.min(1, velH / (this.VEL_H - 16)));

    // Find note at this step
    const hit = this.notes.find(n => step >= n.start && step < n.start + n.duration);
    if (hit){
      this._pushUndo();
      hit.velocity = vel;
      this.render();
    }
  }

  _playNote(midi, velocity){
    if (!this.instrument) return;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    try {
      const voice = this.instrument.noteOn(freq, velocity);
      setTimeout(() => {
        if (voice && this.instrument.noteOff) this.instrument.noteOff(voice);
      }, 200);
    } catch(e){}
  }

  // ============================================================
  // PLAYBACK
  // ============================================================
  play(){
    if (this.playing) return;
    this.playing = true;
    this.playhead = 0;
    this.playStart = performance.now();
    this._scheduled = new Set();

    const stepDur = 60000 / ((window.Orriphael ? window.Orriphael.bpm : 90) * 4);

    const tick = () => {
      if (!this.playing) return;
      const elapsed = performance.now() - this.playStart;
      this.playhead = elapsed / stepDur;
      if (this.playhead >= this.totalSteps){
        this.stop();
        return;
      }
      // Schedule notes
      this.notes.forEach(n => {
        const key = n.id + '_' + Math.floor(this.playhead);
        if (!this._scheduled.has(key) && Math.floor(this.playhead) === n.start){
          this._playNote(n.midi, n.velocity);
          this._scheduled.add(key);
        }
      });
      this.render();
      requestAnimationFrame(tick);
    };
    tick();
  }

  stop(){
    this.playing = false;
    this.playhead = 0;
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
  // IO
  // ============================================================
  importNotes(notes){
    this._pushUndo();
    this.notes = notes.map(n => ({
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

  _startLoop(){
    const tick = () => {
      if (!this.playing) this.render();
      requestAnimationFrame(tick);
    };
    tick();
  }
}

window.OrriphaelPianoRoll = PianoRoll;
console.log('[Orriphael] Piano Roll loaded');
})();
