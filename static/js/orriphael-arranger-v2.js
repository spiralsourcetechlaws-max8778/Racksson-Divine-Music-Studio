/**
 * Orriphael Arranger V2 — Timeline with clip fades & crossfades
 */
(function(){
'use strict';

class ArrangerV2 {
  constructor(opts){
    this.opts = opts || {};
    this.tracks = [];
    this.durationSec = 60;
    this.isPlaying = false;
    this.startPosSec = 0;
    this.startCtxTime = 0;
    this.activeSources = [];
    this.playheadRAF = null;
    this.onPlayhead = null;
    this.pixelsPerSec = 60;
  }

  addTrack(name){
    const id = 'trk_' + Math.random().toString(36).slice(2, 8);
    this.tracks.push({
      id,
      name: name || `Track ${this.tracks.length + 1}`,
      gain: 0.9,
      clips: [],
    });
    return id;
  }

  removeTrack(id){
    this.tracks = this.tracks.filter(t => t.id !== id);
  }

  addClip(trackId, clip){
    const t = this.tracks.find(x => x.id === trackId);
    if (!t) return;
    const c = Object.assign({
      takeId: null,
      startSec: 0,
      offsetSec: 0,
      durationSec: 2,
      fadeInSec: 0,
      fadeOutSec: 0,
      gain: 1,
    }, clip);
    t.clips.push(c);
  }

  removeClip(trackId, index){
    const t = this.tracks.find(x => x.id === trackId);
    if (t) t.clips.splice(index, 1);
  }

  updateClip(trackId, index, patch){
    const t = this.tracks.find(x => x.id === trackId);
    if (!t) return;
    const clip = t.clips[index];
    if (clip) Object.assign(clip, patch);
  }

  computeDuration(){
    let max = 0;
    for (const t of this.tracks){
      for (const c of t.clips){
        const end = c.startSec + c.durationSec;
        if (end > max) max = end;
      }
    }
    this.durationSec = Math.max(20, max + 2);
    return this.durationSec;
  }

  async play(fromSec){
    if (this.isPlaying) return;
    const ctx = window.Orriphael.ctx;
    if (ctx.state === 'suspended') await ctx.resume();

    const startPos = fromSec != null ? fromSec : this.startPosSec;
    this.startPosSec = startPos;
    this.startCtxTime = ctx.currentTime;
    this.isPlaying = true;
    this.activeSources = [];

    for (const track of this.tracks){
      const trackGain = ctx.createGain();
      trackGain.gain.value = track.gain;
      trackGain.connect(window.Orriphael.master);

      for (const clip of track.clips){
        const clipEnd = clip.startSec + clip.durationSec;
        if (clipEnd <= startPos) continue;

        const buffer = await window.TakeStore.toBuffer(clip.takeId);
        if (!buffer) continue;

        const src = ctx.createBufferSource();
        src.buffer = buffer;

        // Fade in/out via gain automation
        const clipGain = ctx.createGain();
        clipGain.gain.value = clip.gain || 1;

        const when = ctx.currentTime + Math.max(0, clip.startSec - startPos);
        const offsetInBuffer = Math.max(0, startPos - clip.startSec) + (clip.offsetSec || 0);
        const remainingDur = clip.durationSec - Math.max(0, startPos - clip.startSec);

        if (remainingDur > 0){
          // Fades
          const fadeIn = clip.fadeInSec || 0;
          const fadeOut = clip.fadeOutSec || 0;

          if (fadeIn > 0 && offsetInBuffer < fadeIn){
            const startVol = (clip.gain || 1) * (offsetInBuffer / fadeIn);
            clipGain.gain.setValueAtTime(startVol, when);
            clipGain.gain.linearRampToValueAtTime(clip.gain || 1, when + Math.min(fadeIn - offsetInBuffer, remainingDur));
          }

          if (fadeOut > 0 && remainingDur >= fadeOut){
            const fadeStart = when + remainingDur - fadeOut;
            clipGain.gain.setValueAtTime(clip.gain || 1, fadeStart);
            clipGain.gain.linearRampToValueAtTime(0, when + remainingDur);
          }

          src.connect(clipGain);
          clipGain.connect(trackGain);

          src.start(when, offsetInBuffer, remainingDur);
          this.activeSources.push(src);
        }
      }
    }

    this._loop();
  }

  stop(){
    this.isPlaying = false;
    this.startPosSec = 0;
    for (const s of this.activeSources){
      try { s.stop(); } catch(e){}
    }
    this.activeSources = [];
    if (this.playheadRAF) cancelAnimationFrame(this.playheadRAF);
    if (this.onPlayhead) this.onPlayhead(0);
  }

  pause(){
    if (!this.isPlaying) return;
    const pos = this.getPosition();
    this.stop();
    this.startPosSec = pos;
  }

  getPosition(){
    if (!this.isPlaying) return this.startPosSec;
    return this.startPosSec + (window.Orriphael.ctx.currentTime - this.startCtxTime);
  }

  _loop(){
    const tick = () => {
      if (!this.isPlaying) return;
      const pos = this.getPosition();
      if (this.onPlayhead) this.onPlayhead(pos);
      if (pos >= this.durationSec){ this.stop(); return; }
      this.playheadRAF = requestAnimationFrame(tick);
    };
    tick();
  }

  async renderWAV(){
    const duration = this.computeDuration();
    const onlineCtx = window.Orriphael.ctx;
    const sr = onlineCtx.sampleRate;
    const offline = new OfflineAudioContext(2, Math.ceil(duration * sr), sr);

    for (const track of this.tracks){
      const trackGain = offline.createGain();
      trackGain.gain.value = track.gain;
      trackGain.connect(offline.destination);

      for (const clip of track.clips){
        const buffer = await window.TakeStore.toBuffer(clip.takeId);
        if (!buffer) continue;

        const src = offline.createBufferSource();
        src.buffer = buffer;

        const clipGain = offline.createGain();
        clipGain.gain.value = clip.gain || 1;

        const when = clip.startSec;
        const fadeIn = clip.fadeInSec || 0;
        const fadeOut = clip.fadeOutSec || 0;

        if (fadeIn > 0){
          clipGain.gain.setValueAtTime(0, when);
          clipGain.gain.linearRampToValueAtTime(clip.gain || 1, when + fadeIn);
        }
        if (fadeOut > 0 && clip.durationSec >= fadeOut){
          const fadeStart = when + clip.durationSec - fadeOut;
          clipGain.gain.setValueAtTime(clip.gain || 1, fadeStart);
          clipGain.gain.linearRampToValueAtTime(0, when + clip.durationSec);
        }

        src.connect(clipGain);
        clipGain.connect(trackGain);

        src.start(when, clip.offsetSec || 0, clip.durationSec);
      }
    }

    return await offline.startRendering();
  }

  serialize(){
    return JSON.stringify({
      version: '2.0',
      tracks: this.tracks,
      durationSec: this.durationSec,
      created: Date.now(),
    }, null, 2);
  }

  async loadFromJSON(text){
    const d = JSON.parse(text);
    this.tracks = d.tracks || [];
    this.durationSec = d.durationSec || 60;
  }
}

window.OrriphaelArrangerV2 = ArrangerV2;
console.log('[Orriphael] Arranger V2 loaded');
})();
