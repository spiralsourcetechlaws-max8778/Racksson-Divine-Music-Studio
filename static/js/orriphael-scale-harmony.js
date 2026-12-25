/**
 * Orriphael Scale & Harmony — musical intelligence layer
 * ======================================================
 * Provides:
 *   • Scale      — 12 types × 12 roots (144 keys)
 *   • Chord      — 12 types × 12 roots (144 chords)
 *   • ScaleHarmony singleton — state + quantize + detect
 *
 * Used by Piano Roll v2 (grid highlighting), Lab v2 (scale lock),
 * MIDI v2 (input quantize), Studio Pro v3.
 *
 * Global: window.OrriphaelScaleHarmony
 */
(function(){
'use strict';

const LS_KEY = 'orriphael.scale';

const SCALE_TYPES = {
  major:          [0, 2, 4, 5, 7, 9, 11],
  minor:          [0, 2, 3, 5, 7, 8, 10],
  dorian:         [0, 2, 3, 5, 7, 9, 10],
  phrygian:       [0, 1, 3, 5, 7, 8, 10],
  lydian:         [0, 2, 4, 6, 7, 9, 11],
  mixolydian:     [0, 2, 4, 5, 7, 9, 10],
  locrian:        [0, 1, 3, 5, 6, 8, 10],
  harmonicMinor:  [0, 2, 3, 5, 7, 8, 11],
  melodicMinor:   [0, 2, 3, 5, 7, 9, 11],
  pentatonicMajor:[0, 2, 4, 7, 9],
  pentatonicMinor:[0, 3, 5, 7, 10],
  blues:          [0, 3, 5, 6, 7, 10],
};

const SCALE_LABELS = {
  major: 'Major',
  minor: 'Minor',
  dorian: 'Dorian',
  phrygian: 'Phrygian',
  lydian: 'Lydian',
  mixolydian: 'Mixolydian',
  locrian: 'Locrian',
  harmonicMinor: 'Harmonic Minor',
  melodicMinor: 'Melodic Minor',
  pentatonicMajor: 'Pentatonic Major',
  pentatonicMinor: 'Pentatonic Minor',
  blues: 'Blues',
};

const NOTE_NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

const CHORD_TYPES = {
  maj:   [0, 4, 7],
  min:   [0, 3, 7],
  maj7:  [0, 4, 7, 11],
  min7:  [0, 3, 7, 10],
  dom7:  [0, 4, 7, 10],
  sus2:  [0, 2, 7],
  sus4:  [0, 5, 7],
  dim:   [0, 3, 6],
  aug:   [0, 4, 8],
  dim7:  [0, 3, 6, 9],
  add9:  [0, 4, 7, 14],
  six:   [0, 4, 7, 9],
};

const CHORD_NAMES = {
  maj: '', min: 'm', maj7: 'maj7', min7: 'm7', dom7: '7',
  sus2: 'sus2', sus4: 'sus4', dim: 'dim', aug: 'aug',
  dim7: 'dim7', add9: 'add9', six: '6',
};

// Krumhansl-Schmuckler profiles
const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

// ============================================================
// Scale
// ============================================================
class Scale {
  constructor(rootPitchClass, type){
    if (!SCALE_TYPES[type]) throw new Error('Unknown scale type: ' + type);
    this.root = ((rootPitchClass % 12) + 12) % 12;
    this.type = type;
    this.intervals = SCALE_TYPES[type];
    this.pitchClasses = this.intervals.map(i => (this.root + i) % 12);
    this._set = new Set(this.pitchClasses);
  }
  contains(midiNote){
    const pc = ((midiNote % 12) + 12) % 12;
    return this._set.has(pc);
  }
  nearest(midiNote){
    if (this.contains(midiNote)) return midiNote;
    for (let delta = 1; delta <= 6; delta++){
      if (this.contains(midiNote + delta)) return midiNote + delta;
      if (this.contains(midiNote - delta)) return midiNote - delta;
    }
    return midiNote;
  }
  notesInRange(lowMidi, highMidi){
    const out = [];
    for (let m = lowMidi; m <= highMidi; m++) if (this.contains(m)) out.push(m);
    return out;
  }
  name(){
    return NOTE_NAMES[this.root] + ' ' + SCALE_LABELS[this.type];
  }
}

// ============================================================
// Chord
// ============================================================
class Chord {
  constructor(rootPitchClass, type, octave){
    if (!CHORD_TYPES[type]) throw new Error('Unknown chord: ' + type);
    this.root = ((rootPitchClass % 12) + 12) % 12;
    this.type = type;
    this.octave = octave != null ? octave : 4;
    this.intervals = CHORD_TYPES[type];
  }
  notes(){
    const baseMidi = 12 * (this.octave + 1) + this.root;
    return this.intervals.map(i => baseMidi + i);
  }
  name(){
    return NOTE_NAMES[this.root] + CHORD_NAMES[this.type];
  }
}

// ============================================================
// ScaleHarmony singleton
// ============================================================
class ScaleHarmony {
  constructor(){
    this.scale = null;
    this.chord = null;
    this._listeners = new Set();
    this._load();
  }

  on(fn){ this._listeners.add(fn); return () => this._listeners.delete(fn); }
  _emit(){ this._listeners.forEach(fn => { try { fn(this); } catch(e){} }); }

  setScale(rootName, type){
    if (!rootName || !type){ this.clearScale(); return; }
    const rootIdx = NOTE_NAMES.indexOf(rootName);
    if (rootIdx < 0) throw new Error('Unknown note: ' + rootName);
    this.scale = new Scale(rootIdx, type);
    this._save();
    this._emit();
    return this.scale;
  }
  setScaleByPitchClass(pc, type){
    return this.setScale(NOTE_NAMES[((pc % 12) + 12) % 12], type);
  }
  clearScale(){ this.scale = null; this._save(); this._emit(); }
  hasScale(){ return !!this.scale; }
  getScaleName(){ return this.scale ? this.scale.name() : null; }

  isInScale(midiNote){
    return this.scale ? this.scale.contains(midiNote) : true;
  }
  snapToScale(midiNote){
    return this.scale ? this.scale.nearest(midiNote) : midiNote;
  }
  quantizeNotes(notes){
    if (!this.scale) return notes;
    return notes.map(n => ({ ...n, midi: this.scale.nearest(n.midi) }));
  }

  // Krumhansl-Schmuckler key detection
  detectKey(notes){
    if (!notes || !notes.length) return null;
    const chroma = new Array(12).fill(0);
    notes.forEach(n => {
      const pc = ((n.midi % 12) + 12) % 12;
      chroma[pc] += (n.durationSec || n.duration || 1);
    });
    const total = chroma.reduce((s,v) => s+v, 0);
    if (total < 1e-9) return null;
    const norm = chroma.map(v => v / total);

    let best = { root: 0, type: 'major', score: -2 };
    for (let root = 0; root < 12; root++){
      for (const [type, profile] of [['major', KS_MAJOR], ['minor', KS_MINOR]]){
        const rotated = [];
        for (let i = 0; i < 12; i++) rotated.push(profile[(i - root + 12) % 12]);
        const corr = this._pearson(norm, rotated);
        if (corr > best.score) best = { root, type, score: corr };
      }
    }
    return {
      root: NOTE_NAMES[best.root],
      type: best.type,
      scaleName: NOTE_NAMES[best.root] + ' ' + SCALE_LABELS[best.type],
      confidence: Math.max(0, Math.min(1, best.score)),
    };
  }
  _pearson(a, b){
    const n = a.length;
    const ma = a.reduce((s,v) => s+v, 0) / n;
    const mb = b.reduce((s,v) => s+v, 0) / n;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++){
      num += (a[i]-ma) * (b[i]-mb);
      da += (a[i]-ma) ** 2;
      db += (b[i]-mb) ** 2;
    }
    const den = Math.sqrt(da * db);
    return den > 1e-9 ? num / den : 0;
  }

  getChord(rootName, type){
    const rootIdx = NOTE_NAMES.indexOf(rootName);
    if (rootIdx < 0) return null;
    return new Chord(rootIdx, type);
  }

  diatonicChords(){
    if (!this.scale) return [];
    const scalePcs = new Set(this.scale.pitchClasses);
    const chords = [];
    for (const rootPc of this.scale.pitchClasses){
      for (const [type, intervals] of Object.entries(CHORD_TYPES)){
        const chordPcs = intervals.map(i => (rootPc + i) % 12);
        if (chordPcs.every(pc => scalePcs.has(pc))){
          chords.push(new Chord(rootPc, type));
        }
      }
    }
    return chords;
  }

  playChord(chord, instrument, velocity = 0.85){
    if (!chord || !instrument) return [];
    const voices = [];
    chord.notes().forEach(midi => {
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      try {
        const v = instrument.noteOn(freq, velocity);
        if (v) voices.push(v);
      } catch(e){}
    });
    return voices;
  }

  _save(){
    try {
      if (this.scale){
        localStorage.setItem(LS_KEY, JSON.stringify({
          root: this.scale.root, type: this.scale.type,
        }));
      } else {
        localStorage.removeItem(LS_KEY);
      }
    } catch(e){}
  }
  _load(){
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (typeof data.root === 'number' && SCALE_TYPES[data.type]){
        this.scale = new Scale(data.root, data.type);
      }
    } catch(e){}
  }
}

window.OrriphaelScaleHarmony = new ScaleHarmony();
window.OrriphaelScale = Scale;
window.OrriphaelChord = Chord;
window.OrriphaelScaleTypes = SCALE_TYPES;
window.OrriphaelScaleLabels = SCALE_LABELS;
window.OrriphaelNoteNames = NOTE_NAMES;
window.OrriphaelChordTypes = CHORD_TYPES;
window.OrriphaelChordNames = CHORD_NAMES;

console.log('[Orriphael] Scale & Harmony ready — 144 keys, 144 chords');
})();
