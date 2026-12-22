/**
 * Orriphael MIDI — Web MIDI API integration
 * Features: device enumeration, note on/off routing, CC mapping, MIDI Learn, SMF export
 */
(function(){
'use strict';

const MIDI_STORAGE = 'orriphael-midi-mappings-v1';

class MIDIManager {
  constructor(){
    this.access = null;
    this.inputs = [];
    this.outputs = [];
    this.activeInput = null;
    this.enabled = false;

    // State
    this.activeInstrument = null;       // object with noteOn(freq, vel) / noteOff(voice)
    this.voiceMap = new Map();           // midi note → voice object
    this.ccMappings = new Map();         // cc number → { target, min, max }
    this.learningCC = null;              // callback when in Learn mode
    this.onNote = null;                  // optional callback
    this.onCC = null;
    this.onPitchBend = null;
    this.onDeviceChange = null;

    this.pitchBend = 0;                  // -1 to +1
    this.velocityCurve = 'linear';       // 'linear', 'soft', 'hard'
    this.transpose = 0;                  // semitones
    this.octave = 0;                     // octave shift

    this._loadMappings();
  }

  async init(){
    if (!navigator.requestMIDIAccess){
      throw new Error('Web MIDI API not supported');
    }
    this.access = await navigator.requestMIDIAccess({ sysex: false });
    this.access.onstatechange = (e) => {
      this._refreshDevices();
      if (this.onDeviceChange) this.onDeviceChange(e);
    };
    this._refreshDevices();
    this.enabled = true;
    return this.getDevices();
  }

  _refreshDevices(){
    if (!this.access) return;
    this.inputs = Array.from(this.access.inputs.values());
    this.outputs = Array.from(this.access.outputs.values());
    if (this.inputs.length && !this.activeInput){
      this.connectInput(this.inputs[0].id);
    }
  }

  connectInput(id){
    // Disconnect previous
    if (this.activeInput) this.activeInput.onmidimessage = null;
    const input = this.access.inputs.get(id);
    if (!input) return;
    this.activeInput = input;
    input.onmidimessage = (msg) => this._handleMessage(msg);
    console.log('[MIDI] Connected:', input.name);
    return input;
  }

  getDevices(){
    return {
      inputs: this.inputs.map(i => ({ id: i.id, name: i.name, manufacturer: i.manufacturer })),
      outputs: this.outputs.map(o => ({ id: o.id, name: o.name, manufacturer: o.manufacturer })),
    };
  }

  _handleMessage(msg){
    const [status, d1, d2] = msg.data;
    const type = status & 0xF0;
    const channel = (status & 0x0F) + 1;

    // ---- Note On ----
    if (type === 0x90 && d2 > 0){
      this._noteOn(d1, d2 / 127);
    }
    // ---- Note Off ----
    else if (type === 0x80 || (type === 0x90 && d2 === 0)){
      this._noteOff(d1);
    }
    // ---- Control Change ----
    else if (type === 0xB0){
      this._controlChange(d1, d2);
    }
    // ---- Pitch Bend ----
    else if (type === 0xE0){
      const value = ((d2 << 7) | d1) / 8192 - 1;
      this.pitchBend = value;
      if (this.onPitchBend) this.onPitchBend(value);
    }
  }

  _applyVelocityCurve(vel){
    switch (this.velocityCurve){
      case 'soft':
        return Math.pow(vel, 0.6);
      case 'hard':
        return Math.pow(vel, 1.5);
      default:
        return vel;
    }
  }

  _noteOn(midiNote, vel){
    if (!this.activeInstrument) return;
    const adjustedNote = midiNote + this.transpose + (this.octave * 12);
    const freq = 440 * Math.pow(2, (adjustedNote - 69) / 12);
    const mappedVel = this._applyVelocityCurve(vel);

    try {
      const voice = this.activeInstrument.noteOn(freq, mappedVel);
      this.voiceMap.set(midiNote, voice);
      // Track note start for SMF export
      if (!this._noteHistory) this._noteHistory = [];
      if (!this._activeNoteStart) this._activeNoteStart = new Map();
      if (!this._firstNoteTime) this._firstNoteTime = performance.now();
      this._activeNoteStart.set(midiNote, { start: performance.now(), vel: mappedVel });
      if (this.onNote) this.onNote(midiNote, freq, mappedVel, 'on');
    } catch(e){
      console.warn('[MIDI] noteOn failed:', e.message);
    }
  }

  _noteOff(midiNote){
    if (!this.activeInstrument) return;
    const voice = this.voiceMap.get(midiNote);
    if (voice && this.activeInstrument.noteOff){
      try { this.activeInstrument.noteOff(voice); } catch(e){}
    }
    this.voiceMap.delete(midiNote);
    if (this.onNote) this.onNote(midiNote, 0, 0, 'off');
  }

  _controlChange(cc, value){
    // Learning?
    if (this.learningCC){
      const cb = this.learningCC;
      this.learningCC = null;
      cb(cc);
      return;
    }

    const mapping = this.ccMappings.get(cc);
    if (mapping && mapping.target){
      const norm = value / 127;
      const val = mapping.min + norm * (mapping.max - mapping.min);
      try {
        if (mapping.target instanceof AudioParam){
          mapping.target.setTargetAtTime(val, mapping.target.context.currentTime, 0.01);
        } else if (typeof mapping.target === 'function'){
          mapping.target(val);
        }
      } catch(e){}
    }

    if (this.onCC) this.onCC(cc, value);
  }

  setInstrument(instrument){
    this.activeInstrument = instrument;
  }

  setVelocityCurve(curve){ this.velocityCurve = curve; }
  setTranspose(semis){ this.transpose = Math.max(-24, Math.min(24, semis)); }
  setOctave(oct){ this.octave = Math.max(-3, Math.min(3, oct)); }

  getActiveNotes(){ return Array.from(this.voiceMap.keys()); }

  getNoteHistory(){ return (this._noteHistory || []).slice(); }

  clearNoteHistory(){
    this._noteHistory = [];
    this._activeNoteStart = new Map();
    this._firstNoteTime = 0;
  }

  allNotesOff(){
    this.voiceMap.forEach((voice, note) => {
      if (this.activeInstrument && this.activeInstrument.noteOff){
        try { this.activeInstrument.noteOff(voice); } catch(e){}
      }
    });
    this.voiceMap.clear();
  }

  // ---- CC Mapping / Learn ----
  mapCC(cc, target, min = 0, max = 1, label = ''){
    this.ccMappings.set(cc, { target, min, max, label });
    this._saveMappings();
  }

  // Resolve a label back to a live target (for rebind after reload)
  _rebindFromLabel(label){
    const O = window.Orriphael;
    if (!O) return null;
    switch(label){
      case 'master_volume':
        return { target: O.master ? O.master.gain : null, min: 0, max: 1.2 };
      case 'limiter_threshold':
        return { target: O.limiter ? O.limiter.threshold : null, min: -6, max: 0 };
      case 'metronome_volume':
        return { target: O.metronomeGain ? O.metronomeGain.gain : null, min: 0, max: 1 };
      case 'bpm':
        return { target: (v) => { try { O.setBpm(Math.round(v)); } catch(e){} }, min: 40, max: 240 };
      default:
        return null;
    }
  }

  unmapCC(cc){
    this.ccMappings.delete(cc);
    this._saveMappings();
  }

  learnCC(callback){
    this.learningCC = callback;
  }

  getMappings(){
    const out = [];
    this.ccMappings.forEach((m, cc) => {
      out.push({ cc, min: m.min, max: m.max, hasTarget: !!m.target });
    });
    return out;
  }

  _saveMappings(){
    try {
      const saved = [];
      this.ccMappings.forEach((m, cc) => {
        saved.push({ cc, min: m.min, max: m.max, label: m.label || '' });
      });
      localStorage.setItem(MIDI_STORAGE, JSON.stringify(saved));
    } catch(e){}
  }

  _loadMappings(){
    try {
      const raw = localStorage.getItem(MIDI_STORAGE);
      if (!raw) return;
      const data = JSON.parse(raw);
      data.forEach(m => {
        const resolved = m.label ? this._rebindFromLabel(m.label) : null;
        this.ccMappings.set(m.cc, {
          target: resolved ? resolved.target : null,
          min: m.min, max: m.max, label: m.label || ''
        });
      });
    } catch(e){}
  }

  // ---- MIDI File Export (SMF Type 0) ----
  exportSMF(notes, tempoBPM = 120, filename = 'orriphael_midi.mid'){
    // notes: [{ midi, startSec, durationSec, velocity }]
    const ticksPerBeat = 480;
    const usPerBeat = Math.round(60000000 / tempoBPM);

    // Sort events by absolute tick
    const events = [];
    notes.forEach(n => {
      const startTick = Math.round((n.startSec / 60) * tempoBPM * ticksPerBeat);
      const endTick = Math.round(((n.startSec + n.durationSec) / 60) * tempoBPM * ticksPerBeat);
      events.push({ tick: startTick, type: 0x90, note: n.midi, vel: Math.round((n.velocity || 1) * 127), priority: 1 });
      events.push({ tick: endTick, type: 0x80, note: n.midi, vel: 0, priority: 0 });
    });
    events.sort((a, b) => a.tick - b.tick || a.priority - b.priority);

    // Delta-encode
    const trackBytes = [];
    let lastTick = 0;
    events.forEach(ev => {
      const delta = ev.tick - lastTick;
      lastTick = ev.tick;
      // Variable-length delta time
      const varlen = encodeVarLen(delta);
      varlen.forEach(b => trackBytes.push(b));
      trackBytes.push(ev.type);
      trackBytes.push(ev.note & 0x7F);
      trackBytes.push(ev.vel & 0x7F);
    });
    // End of track
    trackBytes.push(0x00, 0xFF, 0x2F, 0x00);

    // Header chunk "MThd"
    const header = [
      0x4D, 0x54, 0x68, 0x64,          // "MThd"
      0x00, 0x00, 0x00, 0x06,           // length
      0x00, 0x00,                       // format 0
      0x00, 0x01,                       // 1 track
      (ticksPerBeat >> 8) & 0xFF, ticksPerBeat & 0xFF
    ];

    // Tempo meta event
    const tempoEvent = [
      0x00,                              // delta
      0xFF, 0x51, 0x03,                  // tempo meta
      (usPerBeat >> 16) & 0xFF,
      (usPerBeat >> 8) & 0xFF,
      usPerBeat & 0xFF
    ];
    const fullTrack = [...tempoEvent, ...trackBytes];

    // Track chunk "MTrk"
    const trackHeader = [
      0x4D, 0x54, 0x72, 0x6B,          // "MTrk"
      (fullTrack.length >> 24) & 0xFF,
      (fullTrack.length >> 16) & 0xFF,
      (fullTrack.length >> 8) & 0xFF,
      fullTrack.length & 0xFF
    ];

    const bytes = new Uint8Array([...header, ...trackHeader, ...fullTrack]);
    const blob = new Blob([bytes], { type: 'audio/midi' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return blob;
  }

  dispose(){
    this.allNotesOff();
    if (this.activeInput) this.activeInput.onmidimessage = null;
    this.enabled = false;
  }
}

function encodeVarLen(value){
  const bytes = [value & 0x7F];
  value >>= 7;
  while (value > 0){
    bytes.unshift((value & 0x7F) | 0x80);
    value >>= 7;
  }
  return bytes;
}

window.OrriphaelMIDI = new MIDIManager();
console.log('[Orriphael] MIDI manager ready');
})();
