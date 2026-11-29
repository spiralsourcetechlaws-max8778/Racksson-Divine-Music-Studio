/**
 * Orriphael MIDI Import — Standard MIDI File (.mid) parser
 * Supports: Type 0, Type 1, tempo, note on/off, program change
 */
(function(){
'use strict';

class MIDIFile {
  constructor(arrayBuffer){
    this.data = new Uint8Array(arrayBuffer);
    this.pos = 0;
    this.tracks = [];
    this.ticksPerBeat = 480;
    this.tempoBPM = 120;
  }

  parse(){
    this._readHeader();
    for (let i = 0; i < this.header.trackCount; i++){
      this._readTrack();
    }
    return {
      ticksPerBeat: this.ticksPerBeat,
      tempoBPM: this.tempoBPM,
      tracks: this.tracks,
    };
  }

  _readHeader(){
    const sig = String.fromCharCode(...this.data.slice(0, 4));
    if (sig !== 'MThd') throw new Error('Not a MIDI file (missing MThd)');
    this.pos = 4;
    const headerLen = this._readU32();
    const format = this._readU16();
    const trackCount = this._readU16();
    const division = this._readU16();

    this.header = { format, trackCount, division };

    if (division & 0x8000){
      // SMPTE time
      const fps = 256 - ((division >> 8) & 0xFF);
      const tpf = division & 0xFF;
      this.ticksPerBeat = fps * tpf;
    } else {
      this.ticksPerBeat = division;
    }

    // Skip any remaining header bytes
    this.pos = 4 + 4 + headerLen;
  }

  _readTrack(){
    // Find MTrk
    while (this.pos < this.data.length){
      const sig = String.fromCharCode(...this.data.slice(this.pos, this.pos + 4));
      if (sig === 'MTrk'){
        this.pos += 4;
        const len = this._readU32();
        const endPos = this.pos + len;
        const events = this._readEvents(endPos);
        this.tracks.push({ events });
        this.pos = endPos;
        return;
      }
      this.pos++;
    }
  }

  _readEvents(endPos){
    const events = [];
    let delta = 0;
    let runningStatus = 0;
    let absTick = 0;

    while (this.pos < endPos){
      delta = this._readVarLen();
      absTick += delta;

      let status = this.data[this.pos];

      // Meta event
      if (status === 0xFF){
        this.pos++;
        const type = this.data[this.pos++];
        const len = this._readVarLen();
        if (type === 0x51 && len === 3){
          const usPerBeat = (this.data[this.pos] << 16) | (this.data[this.pos + 1] << 8) | this.data[this.pos + 2];
          this.tempoBPM = 60000000 / usPerBeat;
        }
        this.pos += len;
        continue;
      }

      // SysEx
      if (status === 0xF0 || status === 0xF7){
        this.pos++;
        const len = this._readVarLen();
        this.pos += len;
        continue;
      }

      // Running status
      if (status < 0x80){
        status = runningStatus;
      } else {
        this.pos++;
        runningStatus = status;
      }

      const type = status & 0xF0;
      const channel = status & 0x0F;

      if (type === 0x90 || type === 0x80){
        const note = this.data[this.pos++];
        const vel = this.data[this.pos++];
        events.push({
          tick: absTick,
          type: (type === 0x90 && vel > 0) ? 'on' : 'off',
          channel,
          note,
          velocity: vel / 127,
        });
      } else if (type === 0xB0 || type === 0xE0){
        this.pos += 2;
      } else if (type === 0xC0 || type === 0xD0){
        this.pos += 1;
      } else if (type === 0xA0){
        this.pos += 2;
      }
    }

    return events;
  }

  _readU16(){
    const v = (this.data[this.pos] << 8) | this.data[this.pos + 1];
    this.pos += 2;
    return v;
  }

  _readU32(){
    const v = (this.data[this.pos] << 24) | (this.data[this.pos + 1] << 16) | (this.data[this.pos + 2] << 8) | this.data[this.pos + 3];
    this.pos += 4;
    return v >>> 0;
  }

  _readVarLen(){
    let value = 0;
    let byte;
    do {
      byte = this.data[this.pos++];
      value = (value << 7) | (byte & 0x7F);
    } while (byte & 0x80);
    return value;
  }
}

// ============================================================
// CONVERT MIDI EVENTS TO PIANO ROLL NOTES
// ============================================================
function convertToPianoRollNotes(midiData, stepsPerBeat){
  stepsPerBeat = stepsPerBeat || 4;
  const { tracks, ticksPerBeat } = midiData;
  const notes = [];

  tracks.forEach(track => {
    const activeNotes = new Map();   // note number → { start, velocity }
    track.events.forEach(ev => {
      if (ev.type === 'on'){
        activeNotes.set(ev.note, { start: ev.tick, velocity: ev.velocity });
      } else if (ev.type === 'off'){
        const active = activeNotes.get(ev.note);
        if (active){
          const startSteps = Math.round((active.start / ticksPerBeat) * stepsPerBeat);
          const endSteps = Math.round((ev.tick / ticksPerBeat) * stepsPerBeat);
          notes.push({
            midi: ev.note,
            start: startSteps,
            duration: Math.max(1, endSteps - startSteps),
            velocity: active.velocity,
          });
          activeNotes.delete(ev.note);
        }
      }
    });
    // Close any hanging notes at track end
    activeNotes.forEach((active, note) => {
      const startSteps = Math.round((active.start / ticksPerBeat) * stepsPerBeat);
      notes.push({
        midi: note,
        start: startSteps,
        duration: 1,
        velocity: active.velocity,
      });
    });
  });

  notes.sort((a, b) => a.start - b.start);
  return notes;
}

async function parseMidiFile(file){
  const buffer = await file.arrayBuffer();
  const parser = new MIDIFile(buffer);
  const data = parser.parse();
  const notes = convertToPianoRollNotes(data, 4);
  return {
    notes,
    tempoBPM: data.tempoBPM,
    ticksPerBeat: data.ticksPerBeat,
    trackCount: data.tracks.length,
  };
}

window.OrriphaelMIDIImport = { MIDIFile, convertToPianoRollNotes, parseMidiFile };
console.log('[Orriphael] MIDI Import loaded');
})();
