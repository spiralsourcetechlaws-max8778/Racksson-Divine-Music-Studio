/**
 * Orriphael Freeze — Bounce-in-place / render tracks to audio
 * Reduces CPU by converting live synthesis to AudioBuffers
 */
(function(){
'use strict';

class FreezeEngine {
  constructor(){ this.frozen = new Map(); }

  /** Render a full preset to a buffer. */
  async freezePreset(preset, durationSec){
    const ctx = window.Orriphael.ctx;
    const sr = ctx.sampleRate;
    const offline = new OfflineAudioContext(2, Math.ceil(durationSec * sr), sr);

    const masterGain = offline.createGain();
    masterGain.gain.value = 0.8;
    masterGain.connect(offline.destination);

    const stepDur = (60 / (preset.bpm || 90)) / 4;
    const scene = preset.scenes[preset.currentScene] || {};
    const freqMap = {
      bass: 82.41, lead: 523.25, chords: 261.63,
      strings: 392.00, brass: 329.63, pad: 130.81, vox: 523.25,
    };

    Object.keys(scene).forEach(trackId => {
      const pattern = scene[trackId];
      const track = preset.tracks.find(t => t.id === trackId);
      if (!pattern || !track) return;

      pattern.forEach((cell, step) => {
        if (!cell.on) return;
        const when = step * stepDur;
        const gain = (track.volume || 0.8) * (cell.vel || 1) * 0.25;

        if (trackId === 'drums'){
          const o = offline.createOscillator(); o.type = 'sine';
          o.frequency.setValueAtTime(60, when);
          o.frequency.exponentialRampToValueAtTime(30, when + 0.15);
          const g = offline.createGain();
          g.gain.setValueAtTime(0, when);
          g.gain.linearRampToValueAtTime(gain * 1.5, when + 0.005);
          g.gain.exponentialRampToValueAtTime(0.001, when + 0.4);
          o.connect(g); g.connect(masterGain);
          o.start(when); o.stop(when + 0.5);
        } else {
          const freq = (freqMap[trackId] || 261.63) * Math.pow(2, (cell.pitch || 0) / 12);
          const o = offline.createOscillator();
          o.type = trackId === 'bass' ? 'sawtooth' : 'sine';
          o.frequency.value = freq;
          const g = offline.createGain();
          g.gain.setValueAtTime(0, when);
          g.gain.linearRampToValueAtTime(gain, when + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, when + 0.5);
          o.connect(g); g.connect(masterGain);
          o.start(when); o.stop(when + 0.6);
        }
      });
    });

    return await offline.startRendering();
  }

  /** Bounce a single track to audio (per-track freeze). */
  async freezeTrack(preset, trackId, durationSec){
    const trackPreset = {
      ...preset,
      tracks: preset.tracks.filter(t => t.id === trackId),
      scenes: Object.keys(preset.scenes).reduce((acc, sc) => {
        acc[sc] = { [trackId]: preset.scenes[sc][trackId] || [] };
        return acc;
      }, {}),
    };
    return await this.freezePreset(trackPreset, durationSec);
  }

  /** Store a frozen buffer for playback. */
  storeFrozen(name, buffer){
    this.frozen.set(name, buffer);
  }

  /** Play a frozen buffer through a track. */
  playFrozen(name, targetNode, gain){
    const buffer = this.frozen.get(name);
    if (!buffer) return null;
    const ctx = window.Orriphael.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = gain || 1;
    src.connect(g);
    g.connect(targetNode || window.Orriphael.master);
    src.start();
    return src;
  }

  getFrozen(name){ return this.frozen.get(name); }
  hasFrozen(name){ return this.frozen.has(name); }
  unfreeze(name){ this.frozen.delete(name); }
  listFrozen(){ return Array.from(this.frozen.keys()); }

  /** Download frozen buffer as WAV. */
  downloadFrozen(name){
    const buf = this.frozen.get(name);
    if (!buf) return null;
    return window.OrriphaelExportPro ? window.OrriphaelExportPro.toWav(buf, 24, true) : null;
  }
}

window.OrriphaelFreeze = new FreezeEngine();
console.log('[Orriphael] Freeze engine loaded');
})();
