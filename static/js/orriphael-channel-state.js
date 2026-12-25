/**
 * Orriphael Channel State — cross-page mixer channel persistence (localStorage)
 * ===============================================================
 * Persists ch1..ch16 params + FX chains + instrument routing via
 * localStorage so Mixer ↔ Lab ↔ MIDI ↔ Piano Roll stay in sync.
 *
 * Public API (window.OrriphaelChannelState):
 *   getChannel(chId) / setChannel(chId, cfg)
 *   getFxChain(chId) / setFxChain(chId, chain)
 *   getRoute(module) / setRoute(module, target)
 *   ensureTracks(n)      — create mixer ch1..chN if missing
 *   restoreChannel(chId) — apply saved state
 *   saveChannel(chId)    — snapshot current
 *   saveAll()            — snapshot all ch*
 *   clear()              — wipe
 */
(function(){
'use strict';

const SS_KEY = 'orriphael.channel.state';

const CHANNEL_LABELS = [
  'Drums','Bass','Lead','Chords','Pad','Arp','Pluck','Bell',
  'Strings','Brass','Wood','Vox','FX1','FX2','Aux1','Aux2'
];

class ChannelState {
  constructor(){
    this.state = this._load() || { channels: {}, fxChains: {}, routes: {} };
    this._autoInstalled = false;
  }

  _load(){
    try {
      const raw = localStorage.getItem(SS_KEY);
      if (raw) return JSON.parse(raw);
    } catch(e){}
    return null;
  }
  _save(){
    try { localStorage.setItem(SS_KEY, JSON.stringify(this.state)); } catch(e){}
  }

  getChannel(chId){ return this.state.channels[chId] || null; }
  setChannel(chId, config){ this.state.channels[chId] = config; this._save(); }

  getFxChain(chId){ return this.state.fxChains[chId] || null; }
  setFxChain(chId, chain){ this.state.fxChains[chId] = chain; this._save(); }

  getRoute(module){
    const r = this.state.routes[module];
    return (r == null) ? 'master' : r;
  }
  setRoute(module, target){
    this.state.routes[module] = target;
    this._save();
  }

  ensureTracks(n){
    const O = window.Orriphael;
    if (!O) return 0;
    let created = 0;
    for (let i = 0; i < n; i++){
      const id = 'ch' + (i + 1);
      if (!O.tracks.has(id)){
        try {
          O.createTrack(id, { label: CHANNEL_LABELS[i] || id });
          created++;
        } catch(e){}
      }
    }
    // Auto-restore saved channel configs
    for (let i = 0; i < n; i++){
      this.restoreChannel('ch' + (i + 1));
    }
    return created;
  }

  restoreChannel(chId){
    const O = window.Orriphael;
    if (!O) return;
    const cfg = this.getChannel(chId);
    if (!cfg) return;
    try {
      if (typeof cfg.volume === 'number') O.setVolume(chId, cfg.volume);
      if (typeof cfg.pan === 'number') O.setPan(chId, cfg.pan);
      if (cfg.mute) O.setMute(chId, true);
      if (cfg.solo) O.setSolo(chId, true);
      if (cfg.eq){
        if (typeof cfg.eq.low === 'number') O.setEQ(chId, 'low', cfg.eq.low);
        if (typeof cfg.eq.mid === 'number') O.setEQ(chId, 'mid', cfg.eq.mid);
        if (typeof cfg.eq.high === 'number') O.setEQ(chId, 'high', cfg.eq.high);
      }
      if (cfg.sends){
        Object.entries(cfg.sends).forEach(([bus, v]) => {
          try { O.setSend(chId, bus, v); } catch(e){}
        });
      }
    } catch(e){}
  }

  saveChannel(chId){
    const O = window.Orriphael;
    if (!O) return;
    const track = O.tracks.get(chId);
    if (!track) return;
    const st = track.state;
    this.setChannel(chId, {
      volume: st.volume,
      pan: st.pan,
      mute: st.muted,
      solo: st.soloed,
      eq: { low: st.eq.low, mid: st.eq.mid, high: st.eq.high },
      sends: { ...st.sends },
    });
  }

  saveAll(){
    const O = window.Orriphael;
    if (!O) return;
    O.tracks.forEach((t, id) => {
      if (typeof id === 'string' && id.startsWith('ch')) this.saveChannel(id);
    });
  }

  // Wrap engine setter methods to auto-save on every change
  installAutoSave(){
    if (this._autoInstalled) return;
    const O = window.Orriphael;
    if (!O) return;
    const self = this;
    const methods = ['setVolume','setPan','setMute','setSolo','setEQ','setSend'];
    methods.forEach(m => {
      if (typeof O[m] !== 'function') return;
      const orig = O[m].bind(O);
      O[m] = function(chId, ...args){
        const res = orig(chId, ...args);
        if (typeof chId === 'string' && chId.startsWith('ch')){
          try { self.saveChannel(chId); } catch(e){}
        }
        return res;
      };
    });
    this._autoInstalled = true;
  }

  clear(){
    this.state = { channels: {}, fxChains: {}, routes: {} };
    try { localStorage.removeItem(SS_KEY); } catch(e){}
  }
}

window.OrriphaelChannelState = new ChannelState();
console.log('[Orriphael] Channel state ready — cross-page mixer persistence active');
})();
