/* ============================================================
   STUDIO PRO 3.0 — Canonical external module
   All fixes: SP-C1 (freeze), SP-C3 (swing), SP-H1 (solo),
   SP-H2 (undo atomic), SP-H3 (DOM cache), SP-H4 (starter pack),
   SP-H7 (pad track), beforeunload guard.
   ============================================================ */
(function(){
'use strict';

const LS_KEY = 'orriphael-studio-pro-v2';
const LS_RECENT = 'orriphael-recent-projects';
const VERSION = '3.0';

const TRACK_PRESETS = [
  { id:'drums',  label:'🥁 Drums',  inst:null,                         freq:null   },
  { id:'bass',   label:'🎸 Bass',   inst:{cat:'bass',    name:'808 Sub'},         freq:55.00 },
  { id:'lead',   label:'✨ Lead',   inst:{cat:'synth',   name:'Orriphael Prime'}, freq:440.00 },
  { id:'chords', label:'🎹 Chords', inst:{cat:'keys',    name:'Rhodes EP'},       freq:261.63 },
  { id:'strings',label:'🎻 Strings',inst:{cat:'strings', name:'Violin'},          freq:196.00 },
  { id:'brass',  label:'🎺 Brass',  inst:{cat:'brass',   name:'Trumpet'},         freq:233.08 },
  { id:'pad',    label:'🌫 Pad',    inst:{cat:'synth',   name:'Golden Pad'},      freq:130.81 },
  { id:'vox',    label:'🎙 Vox',    inst:{cat:'world',   name:'Choir Aah'},       freq:329.63 }
];

const CHAKRAS = [
  { id:'root',  label:'🌍 Root',   freq:139.0 },
  { id:'sacral',label:'🍊 Sacral', freq:417.0 },
  { id:'solar', label:'☀️ Solar',  freq:528.0 },
  { id:'heart', label:'💚 Heart',  freq:639.0 },
  { id:'throat',label:'🎤 Throat', freq:741.0 },
  { id:'third', label:'👁️ 3rd Eye',freq:852.0 },
  { id:'crown', label:'👑 Crown',  freq:963.0 },
  { id:'a432',  label:'🎵 A=432',  freq:432.0 }
];

const VEL_CYCLE = [0.25, 0.5, 0.75, 1.0];
const PITCH_CYCLE = [-12, -5, 0, 5, 12];

const state = {
  engine:null, drums:null, instruments:{},
  bpm:90, swing:0, patternLength:16,
  isPlaying:false, currentStep:0, stepTimer:null,
  _nextLong:true,
  currentScene:'A', songMode:false, songChain:['A','A','B','A'], chainIndex:0,
  scenes:{ A:null, B:null, C:null, D:null },
  tracks:[],
  undoStack:[], redoStack:[],
  lastBlob:null, recTimer:null, recStart:0,
  activeChakras:new Map(),
  autoSaveTimer:null,
  dirty:false,
  _stepEls:null,   // cached step DOM for fast highlight
  _prevStep:null,
};

// ============================================================
// Utilities
// ============================================================
const diag = msg => {
  console.log('[SP]', msg);
  const d = document.getElementById('spDiag');
  if (d) d.textContent = 'diagnostic: ' + msg;
};
const $id = id => document.getElementById(id);

function getEls(){
  return { errBox: $id('spError'), loading: $id('spLoading'), main: $id('spMain') };
}
function showError(msg){
  const e = getEls();
  console.error('[SP]', msg);
  if (e.errBox){ e.errBox.style.display = 'block'; e.errBox.textContent = '⚠ ' + msg; }
  if (e.loading) e.loading.style.display = 'none';
  diag('ERROR: ' + msg);
}
function showMain(){
  const e = getEls();
  if (e.errBox) e.errBox.style.display = 'none';
  if (e.loading) e.loading.style.display = 'none';
  if (e.main) e.main.style.display = 'block';
}
function toast(msg){
  const t = $id('spToast');
  if (!t) return;
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), 1800);
}
function emptyPattern(len){ return Array.from({length: len}, () => ({ on:false, vel:1, pitch:0 })); }
function deepClone(o){ return JSON.parse(JSON.stringify(o)); }

// ============================================================
// Scene / state helpers
// ============================================================
function initScenes(){
  state.tracks = TRACK_PRESETS.map(t => ({
    id:t.id, label:t.label, instSpec:t.inst, freq:t.freq,
    volume:0.8, pan:0, muted:false, solo:false, outputRoute:'master'
  }));
  ['A','B','C','D'].forEach(sc => {
    state.scenes[sc] = {};
    state.tracks.forEach(t => { state.scenes[sc][t.id] = emptyPattern(state.patternLength); });
  });
}
function currentPattern(trackId){ return state.scenes[state.currentScene][trackId]; }

// SP-H1 fix: audibility computed dynamically, not via mutation
function isAudible(track){
  if (state.tracks.some(t => t.solo)) return track.solo;
  return !track.muted;
}

// ============================================================
// Undo / redo (SP-H2 fix: atomic — includes solo, label, instSpec)
// ============================================================
function snapshot(){
  return deepClone({
    scenes: state.scenes,
    tracks: state.tracks.map(t => ({
      id:t.id, volume:t.volume, pan:t.pan, muted:t.muted, solo:t.solo,
      label:t.label, instSpec:t.instSpec, outputRoute:t.outputRoute || 'master'
    })),
    currentScene: state.currentScene,
    bpm: state.bpm, swing: state.swing, patternLength: state.patternLength,
    songChain: state.songChain,
  });
}
function pushUndo(){
  state.undoStack.push(snapshot());
  if (state.undoStack.length > 50) state.undoStack.shift();
  state.redoStack.length = 0;
  state.dirty = true;
}
function undo(){
  if (!state.undoStack.length){ toast('Nothing to undo'); return; }
  state.redoStack.push(snapshot());
  restoreSnapshot(state.undoStack.pop());
  toast('↶ Undo');
}
function redo(){
  if (!state.redoStack.length){ toast('Nothing to redo'); return; }
  state.undoStack.push(snapshot());
  restoreSnapshot(state.redoStack.pop());
  toast('↷ Redo');
}
function restoreSnapshot(s){
  state.scenes = s.scenes;
  s.tracks.forEach(ts => {
    const t = state.tracks.find(x => x.id === ts.id);
    if (!t) return;
    t.volume = ts.volume;
    t.pan = ts.pan;
    t.muted = ts.muted;
    t.solo = ts.solo;
    if (ts.label) t.label = ts.label;
    if (ts.instSpec && (!t.instSpec || ts.instSpec.name !== t.instSpec.name)){
      t.instSpec = ts.instSpec;
      try { state.instruments[t.id] = OrriphaelInstruments.create(t.instSpec.cat, t.instSpec.name); }
      catch(e){ console.warn('[SP] inst reload:', e); }
    }
    if (ts.outputRoute) t.outputRoute = ts.outputRoute;
  });
  state.currentScene = s.currentScene;
  state.bpm = s.bpm; state.swing = s.swing; state.patternLength = s.patternLength;
  state.songChain = s.songChain;
  syncControls(); buildSequencer(); rebuildChainSlots();
  clearRouteCache();
  applyAllRoutes(true);
}
function syncControls(){
  if ($id('spBpm')) $id('spBpm').value = state.bpm;
  if ($id('spSwing')) $id('spSwing').value = state.swing;
  if ($id('spSwingVal')) $id('spSwingVal').textContent = state.swing + '%';
  if ($id('spLength')) $id('spLength').value = state.patternLength;
  document.querySelectorAll('.sp-scene').forEach(b =>
    b.classList.toggle('active', b.dataset.scene === state.currentScene));
}

// ============================================================
// Boot
// ============================================================
async function boot(){
  try {
    diag('checking deps');
    if (!window.Orriphael) throw new Error('orriphael-engine.js not loaded');
    if (!window.OrriphaelInstruments) throw new Error('orriphael-instruments.js not loaded');
    diag('deps OK');

    diag('audio init');
    await Promise.race([
      window.OrriphaelEnsureAudio ? window.OrriphaelEnsureAudio() : window.Orriphael.init(),
      new Promise(r => setTimeout(r, 2000))
    ]);
    diag('audio ctx: ' + (window.Orriphael.ctx ? window.Orriphael.ctx.state : 'missing'));

    state.engine = window.Orriphael;
    state.drums = new OrriphaelInstruments.SpiralDrums();

    diag('instruments');
    state.tracks = [];
    TRACK_PRESETS.forEach(p => {
      let inst = null;
      if (p.inst){
        try { inst = OrriphaelInstruments.create(p.inst.cat, p.inst.name); }
        catch(e){ console.warn('Instrument failed:', p.id, e.message); }
      }
      state.instruments[p.id] = inst;
    });

    diag('scenes'); initScenes();
    diag('restore'); await restoreAutoSave();

    diag('UI build');
    buildSequencer();
    buildChakraBank();
    attachEvents();
    wireFreezeButton();
    rebuildChainSlots();
    syncControls();
    applyAllRoutes();

    showMain();
    $id('spSeqStatus').textContent =
      'Ready · ' + state.tracks.length + ' tracks · ' + state.patternLength + ' steps';
    diag('READY');

    state.autoSaveTimer = setInterval(autoSave, 30000);

    // SP-H4 fix: starter pack auto-load now works (was only in dead external file)
    setTimeout(() => { checkPendingStarterPack(); }, 800);
  } catch(err){
    showError(err.message + ' — tap to reload');
    document.body.addEventListener('click', () => location.reload(), { once:true });
  }
}

// ============================================================
// Sequencer (SP-H3 fix: cache step DOM references)
// ============================================================
function buildSequencer(){
  const c = $id('spTracks');
  if (!c) return;
  c.innerHTML = '';
  const len = state.patternLength;

  state._stepEls = new Map();  // stepIdx → [elements]
  state._prevStep = null;

  state.tracks.forEach(track => {
    const pat = currentPattern(track.id);
    const row = document.createElement('div');
    row.className = 'sp-track' + (track.muted ? ' muted':'') + (track.solo ? ' solo':'');
    row.dataset.track = track.id;

    const header = document.createElement('div');
    header.className = 'sp-track-header';

    const nameEl = document.createElement('span');
    nameEl.className = 'sp-track-name';
    nameEl.textContent = track.label;
    header.appendChild(nameEl);

    if (track.instSpec){
      const instSel = document.createElement('select');
      instSel.className = 'sp-inst-select';
      instSel.setAttribute('aria-label', 'Instrument');
      const cat = track.instSpec.cat;
      const allNames = ({
        keys: OrriphaelInstruments.KEYS, strings: OrriphaelInstruments.STRINGS,
        brass: OrriphaelInstruments.BRASS, world: OrriphaelInstruments.WORLD,
        synth: OrriphaelInstruments.SYNTHS, bass: OrriphaelInstruments.BASS,
      })[cat] || [];
      allNames.forEach(n => {
        const o = document.createElement('option');
        o.value = n; o.textContent = n;
        if (n === track.instSpec.name) o.selected = true;
        instSel.appendChild(o);
      });
      instSel.onchange = () => {
        pushUndo();
        track.instSpec.name = instSel.value;
        try { state.instruments[track.id] = OrriphaelInstruments.create(cat, instSel.value); }
        catch(e){ toast('Load failed: ' + e.message); }
        applyTrackRoute(track, true);
        toast('→ ' + instSel.value);
      };
      header.appendChild(instSel);
    }

    const mBtn = document.createElement('button');
    mBtn.className = 'sp-mini' + (track.muted ? ' active':'');
    mBtn.textContent = 'M';
    mBtn.setAttribute('aria-label', 'Mute ' + track.label);
    mBtn.onclick = () => { pushUndo(); track.muted = !track.muted; buildSequencer(); };
    header.appendChild(mBtn);

    const sBtn = document.createElement('button');
    sBtn.className = 'sp-mini' + (track.solo ? ' active':'');
    sBtn.textContent = 'S';
    sBtn.setAttribute('aria-label', 'Solo ' + track.label);
    sBtn.onclick = () => { pushUndo(); track.solo = !track.solo; buildSequencer(); };
    header.appendChild(sBtn);

    const volLabel = document.createElement('span');
    volLabel.style.cssText = 'color:#8a8478;font-size:.65rem;';
    volLabel.textContent = 'Vol';
    header.appendChild(volLabel);
    const volIn = document.createElement('input');
    volIn.type = 'range'; volIn.min = '0'; volIn.max = '1'; volIn.step = '0.01';
    volIn.value = track.volume; volIn.style.width = '60px';
    volIn.setAttribute('aria-label', 'Volume');
    volIn.oninput = () => track.volume = parseFloat(volIn.value);
    volIn.onchange = () => { /* snapshot on release via next pushUndo */ };
    header.appendChild(volIn);

    const panLabel = document.createElement('span');
    panLabel.style.cssText = 'color:#8a8478;font-size:.65rem;';
    panLabel.textContent = 'Pan';
    header.appendChild(panLabel);
    const panIn = document.createElement('input');
    panIn.type = 'range'; panIn.min = '-1'; panIn.max = '1'; panIn.step = '0.01';
    panIn.value = track.pan; panIn.style.width = '50px';
    panIn.setAttribute('aria-label', 'Pan');
    panIn.oninput = () => track.pan = parseFloat(panIn.value);
    header.appendChild(panIn);

    // v3.1 — output route select
    const outLabel = document.createElement('span');
    outLabel.style.cssText = 'color:#8a8478;font-size:.65rem;';
    outLabel.textContent = 'Out';
    header.appendChild(outLabel);
    const outSel = document.createElement('select');
    outSel.style.cssText = 'background:#0a0a12;border:1px solid #2a2a3a;color:#e6e1d5;border-radius:4px;padding:2px 4px;font-size:.65rem;max-width:66px;';
    outSel.innerHTML = '<option value="master">Master</option>' +
      Array.from({length:16}, (_,i) => '<option value="ch' + (i+1) + '">ch' + (i+1) + '</option>').join('');
    outSel.value = track.outputRoute || 'master';
    outSel.setAttribute('aria-label', 'Output route');
    outSel.onchange = () => {
      pushUndo();
      track.outputRoute = outSel.value;
      applyTrackRoute(track, true);
    };
    header.appendChild(outSel);

    row.appendChild(header);

    const grid = document.createElement('div');
    grid.className = 'sp-seq';
    grid.style.gridTemplateColumns = `repeat(${len}, 1fr)`;
    grid.setAttribute('role', 'grid');

    for (let s = 0; s < len; s++){
      const step = document.createElement('div');
      step.className = 'sp-step';
      step.dataset.step = s;
      step.dataset.track = track.id;
      step.setAttribute('role', 'gridcell');
      step.setAttribute('aria-label', `${track.label} step ${s+1}`);

      const cell = pat[s];
      if (cell.on){
        step.classList.add('active');
        step.style.opacity = 0.4 + cell.vel * 0.6;
        if (cell.pitch !== 0){
          const span = document.createElement('span');
          span.textContent = (cell.pitch > 0 ? '+' : '') + cell.pitch;
          span.style.fontSize = '.5rem';
          step.appendChild(span);
        }
      }
      if (s % 4 === 0){
        step.textContent = step.textContent || String(s/4+1);
        step.style.borderLeft = '1px solid #4a4a5a';
      }

      step.onclick = (e) => {
        pushUndo();
        if (e.ctrlKey || e.metaKey){ cell.on = false; cell.vel = 1; cell.pitch = 0; }
        else if (e.shiftKey){ const i = VEL_CYCLE.indexOf(cell.vel); cell.vel = VEL_CYCLE[(i+1)%VEL_CYCLE.length]; cell.on = true; }
        else if (e.altKey){ const i = PITCH_CYCLE.indexOf(cell.pitch); cell.pitch = PITCH_CYCLE[(i+1)%PITCH_CYCLE.length]; cell.on = true; }
        else { cell.on = !cell.on; }
        buildSequencer();
        if (cell.on) triggerTrack(track.id, cell);
      };
      grid.appendChild(step);

      if (!state._stepEls.has(s)) state._stepEls.set(s, []);
      state._stepEls.get(s).push(step);
    }
    row.appendChild(grid);

    const tools = document.createElement('div');
    tools.className = 'sp-tools';
    [
      { label:'↺ Rand',   fn:() => randomizeTrack(track.id) },
      { label:'4th',      fn:() => fillTrack(track.id, 4) },
      { label:'8th',      fn:() => fillTrack(track.id, 2) },
      { label:'16th',     fn:() => fillTrack(track.id, 1) },
      { label:'← Shift',  fn:() => shiftTrack(track.id, -1) },
      { label:'→ Shift',  fn:() => shiftTrack(track.id, +1) },
      { label:'🗑 Clear', fn:() => clearTrack(track.id) }
    ].forEach(d => {
      const b = document.createElement('button');
      b.className = 'sp-mini';
      b.textContent = d.label;
      b.onclick = () => { pushUndo(); d.fn(); buildSequencer(); };
      tools.appendChild(b);
    });
    row.appendChild(tools);

    c.appendChild(row);
  });
}

function triggerTrack(id, cell){
  const track = state.tracks.find(t => t.id === id);
  if (!track || !isAudible(track)) return;
  const vel = (cell && cell.vel) || 1;
  const pitch = (cell && cell.pitch) || 0;

  if (id === 'drums'){
    const idx = state.currentStep % 16;
    const padMap = [0,2,1,2,0,2,1,4];
    state.drums.hit(padMap[idx % padMap.length], null, track.volume * vel);
    return;
  }
  const inst = state.instruments[id];
  if (!inst || !inst.noteOn) return;
  const freq = (track.freq || 261.63) * Math.pow(2, pitch/12);
  const voice = inst.noteOn(freq, track.volume * vel);
  setTimeout(() => { if (inst.noteOff) inst.noteOff(voice); }, 250);
}

function randomizeTrack(id){
  const pat = currentPattern(id);
  pat.forEach(c => { c.on = Math.random() < 0.35; c.vel = 0.5 + Math.random()*0.5; });
  toast('Randomized ' + id);
}
function fillTrack(id, every){
  const pat = currentPattern(id);
  pat.forEach((c, i) => { if (i % every === 0) c.on = true; c.vel = 1; });
  toast('Filled ' + id);
}
function shiftTrack(id, dir){
  const pat = currentPattern(id);
  if (dir > 0) pat.unshift(pat.pop()); else pat.push(pat.shift());
  toast('Shifted ' + id);
}
function clearTrack(id){
  const pat = currentPattern(id);
  pat.forEach(c => { c.on = false; c.vel = 1; c.pitch = 0; });
  toast('Cleared ' + id);
}

// ============================================================
// Clock — SP-C3 fix: proper swing (8th-note length is preserved)
// ============================================================
function startClock(){
  if (state.stepTimer) clearTimeout(state.stepTimer);
  state.stepTimer = null;
  if (!state.isPlaying) return;
  state._nextLong = (state.currentStep % 2 === 0);
  tick();
}
function tick(){
  if (!state.isPlaying) return;
  executeStep();
  const baseMs = (60 / state.bpm / 4) * 1000;
  const s = state.swing / 100;
  const isLong = state._nextLong;
  state._nextLong = !isLong;
  const delay = baseMs * (1 + (isLong ? s : -s));
  state.stepTimer = setTimeout(tick, delay);
}
function executeStep(){
  state.tracks.forEach(t => {
    const pat = currentPattern(t.id);
    const cell = pat[state.currentStep];
    if (cell && cell.on) triggerTrack(t.id, cell);
  });

  // SP-H3 fix: cached DOM highlight
  if (state._stepEls){
    if (state._prevStep != null && state._stepEls.has(state._prevStep)){
      state._stepEls.get(state._prevStep).forEach(el => el.classList.remove('playing'));
    }
    if (state._stepEls.has(state.currentStep)){
      state._stepEls.get(state.currentStep).forEach(el => el.classList.add('playing'));
    }
    state._prevStep = state.currentStep;
  }

  state.currentStep++;
  if (state.currentStep >= state.patternLength){
    state.currentStep = 0;
    if (state.songMode){
      state.chainIndex++;
      if (state.chainIndex >= state.songChain.length) state.chainIndex = 0;
      const nextScene = state.songChain[state.chainIndex];
      if (nextScene !== state.currentScene && state.scenes[nextScene]){
        state.currentScene = nextScene;
        syncControls();
        buildSequencer();
      }
    }
  }
}

// ============================================================
// Song chain
// ============================================================
function rebuildChainSlots(){
  const c = $id('spChainSlots');
  if (!c) return;
  c.innerHTML = '';
  state.songChain.forEach((sc, i) => {
    const slot = document.createElement('span');
    slot.className = 'sp-songslot' + (i === state.chainIndex ? ' current':'');
    slot.textContent = sc;
    slot.onclick = () => { state.chainIndex = i; rebuildChainSlots(); };
    c.appendChild(slot);
  });
}

// ============================================================
// Chakra tuner
// ============================================================
function buildChakraBank(){
  const c = $id('spChakras');
  if (!c) return;
  c.innerHTML = '';
  CHAKRAS.forEach(ch => {
    const el = document.createElement('div');
    el.className = 'sp-chakra';
    el.innerHTML = `
      <div>
        <div class="sp-chakra-label">${ch.label}</div>
        <div class="sp-chakra-hz">${ch.freq} Hz</div>
      </div>
      <div style="display:flex;gap:4px;">
        <button class="sp-mini play" data-freq="${ch.freq}" data-id="${ch.id}" aria-label="Play ${ch.label}">▶</button>
        <button class="sp-mini stop" data-id="${ch.id}" aria-label="Stop ${ch.label}">■</button>
      </div>`;
    c.appendChild(el);
  });
  c.onclick = e => {
    const id = e.target.dataset.id;
    const freq = parseFloat(e.target.dataset.freq);
    if (e.target.classList.contains('play') && id) startChakra(id, freq);
    if (e.target.classList.contains('stop') && id) stopChakra(id);
  };
}
function startChakra(id, freq){
  stopChakra(id);
  if (!state.engine || !state.engine.ctx) return;
  const ctx = state.engine.ctx;
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = 0.0001;
  o.connect(g); g.connect(state.engine.master); o.start();
  g.gain.linearRampToValueAtTime(0.2, ctx.currentTime + 0.25);
  state.activeChakras.set(id, { o, g });
}
function stopChakra(id){
  const v = state.activeChakras.get(id);
  if (!v) return;
  const ctx = state.engine.ctx;
  v.g.gain.cancelScheduledValues(ctx.currentTime);
  v.g.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
  setTimeout(() => { try { v.o.stop(); } catch(e){}; state.activeChakras.delete(id); }, 450);
}

// ============================================================
// Events
// ============================================================
function attachEvents(){
  $id('spPlay').onclick = () => {
    if (state.isPlaying) return;
    state.isPlaying = true;
    state.currentStep = 0;
    if (state.songMode) state.chainIndex = 0;
    $id('spSeqStatus').textContent = '▶ Playing';
    $id('spPlay').disabled = true;
    startClock();
  };
  $id('spStop').onclick = () => {
    state.isPlaying = false;
    state.currentStep = 0;
    if (state.stepTimer){ clearTimeout(state.stepTimer); state.stepTimer = null; }
    if (state._stepEls){
      state._stepEls.forEach(els => els.forEach(el => el.classList.remove('playing')));
    }
    $id('spSeqStatus').textContent = 'Stopped';
    $id('spPlay').disabled = false;
  };
  $id('spBpm').oninput = () => {
    state.bpm = Math.max(40, Math.min(240, parseInt($id('spBpm').value) || 90));
    if (state.isPlaying) startClock();
  };
  $id('spSwing').oninput = () => {
    state.swing = parseInt($id('spSwing').value);
    $id('spSwingVal').textContent = state.swing + '%';
  };
  $id('spLength').onchange = () => {
    pushUndo();
    state.patternLength = parseInt($id('spLength').value);
    Object.keys(state.scenes).forEach(sc => {
      Object.keys(state.scenes[sc]).forEach(tid => {
        const pat = state.scenes[sc][tid];
        while (pat.length < state.patternLength) pat.push({ on:false, vel:1, pitch:0 });
        state.scenes[sc][tid] = pat.slice(0, state.patternLength);
      });
    });
    state.currentStep = 0;
    buildSequencer();
    $id('spSeqStatus').textContent = 'Ready · ' + state.tracks.length + ' tracks · ' + state.patternLength + ' steps';
  };
  $id('spUndo').onclick = undo;
  $id('spRedo').onclick = redo;
  $id('spHelp').onclick = () => $id('spHelpModal').classList.add('show');

  document.querySelectorAll('.sp-scene').forEach(b => {
    b.onclick = () => {
      state.currentScene = b.dataset.scene;
      syncControls(); buildSequencer();
      toast('Scene ' + state.currentScene);
    };
  });

  $id('spSceneCopy').onclick = () => {
    pushUndo();
    const order = ['A','B','C','D'];
    const i = order.indexOf(state.currentScene);
    const next = order[(i + 1) % 4];
    state.scenes[next] = deepClone(state.scenes[state.currentScene]);
    toast('Copied ' + state.currentScene + ' → ' + next);
  };

  $id('spSongMode').onclick = () => {
    state.songMode = !state.songMode;
    $id('spSongMode').classList.toggle('active', state.songMode);
    $id('spSongBar').style.display = state.songMode ? 'flex' : 'none';
    toast(state.songMode ? '🎼 Song chain ON' : 'Song chain OFF');
  };
  $id('spChainAdd').onclick = () => { state.songChain.push(state.currentScene); rebuildChainSlots(); };
  $id('spChainClear').onclick = () => { state.songChain = []; state.chainIndex = 0; rebuildChainSlots(); };

  $id('spSave').onclick = async () => {
    const name = $id('spProjectName').value.trim() || 'project';
    const payload = {
      name, bpm: state.bpm, swing: state.swing,
      patternLength: state.patternLength,
      currentScene: state.currentScene,
      songMode: state.songMode, songChain: state.songChain,
      tracks: state.tracks.map(t => ({
        id:t.id, label:t.label, instSpec:t.instSpec, freq:t.freq,
        volume:t.volume, pan:t.pan, muted:t.muted,
        outputRoute:t.outputRoute || 'master'
      })),
      scenes: state.scenes,
      created: Date.now(),
      version: '2.0'
    };
    try {
      const res = await fetch('/api/save-project', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok){
        $id('spSeqStatus').textContent = '✅ Saved: ' + (data.filename || data.id);
        addRecentProject(name);
        toast('Saved to server');
        state.dirty = false;
      } else {
        $id('spSeqStatus').textContent = '❌ ' + (data.error || res.status);
      }
    } catch(e){
      $id('spSeqStatus').textContent = '❌ Network error';
    }
  };
  $id('spLoad').onclick = () => $id('spLoadFile').click();
  $id('spLoadFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      loadProjectData(data);
      $id('spSeqStatus').textContent = '✅ Loaded: ' + (data.name || 'project');
      toast('Loaded');
    } catch(e){
      $id('spSeqStatus').textContent = '❌ Invalid file';
    }
    e.target.value = '';
  };
  $id('spExport').onclick = exportWAV;

  $id('spRec').onclick = async () => {
    if (!window.OrriphaelRecord){ $id('spRecStatus').textContent = '⚠ Recorder not loaded'; return; }
    const r = await OrriphaelRecord.start({ instrument:'Studio Pro', bpm: state.bpm });
    if (!r.ok){ $id('spRecStatus').textContent = '❌ ' + r.error; return; }
    state.recStart = performance.now();
    state.recTimer = setInterval(() => {
      const s = (performance.now() - state.recStart) / 1000;
      const m = Math.floor(s/60), ss = Math.floor(s%60), t = Math.floor((s%1)*10);
      $id('spRecTimer').textContent = String(m).padStart(2,'0') + ':' + String(ss).padStart(2,'0') + '.' + t;
    }, 100);
    $id('spRec').disabled = true;
    $id('spRecStop').disabled = false;
    $id('spRecDownload').disabled = true;
    $id('spRecStatus').textContent = '🔴 Recording…';
    if (OrriphaelRecord.onLevel) OrriphaelRecord.onLevel = v => { $id('spRecMeter').style.width = (v*100).toFixed(0) + '%'; };
  };
  $id('spRecStop').onclick = async () => {
    const take = await OrriphaelRecord.stop();
    clearInterval(state.recTimer);
    $id('spRec').disabled = false;
    $id('spRecStop').disabled = true;
    if (take){
      state.lastBlob = take.blob;
      $id('spRecDownload').disabled = false;
      $id('spRecStatus').textContent = '✅ Saved: ' + take.name;
    } else $id('spRecStatus').textContent = 'Stopped';
  };
  $id('spRecDownload').onclick = () => {
    if (!state.lastBlob) return;
    const url = URL.createObjectURL(state.lastBlob);
    const a = document.createElement('a');
    a.href = url; a.download = `studio_rec_${Date.now()}.webm`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.code === 'Space'){ e.preventDefault(); state.isPlaying ? $id('spStop').click() : $id('spPlay').click(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey){ e.preventDefault(); undo(); }
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))){ e.preventDefault(); redo(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's'){ e.preventDefault(); $id('spSave').click(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e'){ e.preventDefault(); $id('spExport').click(); }
    if (e.key >= '1' && e.key <= '4'){
      const sc = ['A','B','C','D'][parseInt(e.key) - 1];
      const btn = document.querySelector(`.sp-scene[data-scene="${sc}"]`);
      if (btn) btn.click();
    }
    if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey){ $id('spRec').click(); }
    if (e.key === '?') $id('spHelpModal').classList.toggle('show');
    if (e.key === 'Escape'){
      $id('spHelpModal').classList.remove('show');
      state.activeChakras.forEach((_, id) => stopChakra(id));
    }
  });

  window.addEventListener('beforeunload', e => {
    if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
  });
}

// ============================================================
// SP-C1 fix: freeze button wired inside IIFE + module loaded by template
// ============================================================
function wireFreezeButton(){
  const btn = $id('spFreezeAll');
  if (!btn) return;
  btn.onclick = async () => {
    if (!state.engine || !state.engine.ctx){ toast('Audio not ready'); return; }
    btn.disabled = true;
    btn.textContent = '⏳ Freezing…';
    try {
      await freezeCurrentProject();
    } catch(e){
      console.error('[SP] Freeze error:', e);
      toast('Freeze failed: ' + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '❄️ FREEZE';
    }
  };
}

async function freezeCurrentProject(){
  if (!window.OrriphaelFreeze){
    toast('Freeze module not loaded');
    return;
  }
  toast('⏳ Freezing project to audio…');
  const preset = {
    name: $id('spProjectName')?.value || 'Studio Pro',
    bpm: state.bpm,
    currentScene: state.currentScene,
    tracks: state.tracks,
    scenes: state.scenes,
  };
  const bars = state.patternLength;
  const durationSec = bars * 4 * (60 / state.bpm) + 2;
  const buffer = await OrriphaelFreeze.freezePreset(preset, durationSec);
  OrriphaelFreeze.storeFrozen('full', buffer);
  toast('✅ Project frozen — CPU reduced');
  console.log('[Freeze] Stored frozen buffer:', buffer.duration.toFixed(1) + 's');
  return buffer;
}

// ============================================================
// Export WAV (unchanged — works in v2)
// ============================================================
async function exportWAV(){
  const btn = $id('spExport');
  btn.textContent = '⏳ Rendering…';
  try {
    const duration = (state.patternLength * (60 / state.bpm / 4)) + 1;
    const sr = state.engine.ctx.sampleRate;
    const offline = new OfflineAudioContext(2, sr * duration, sr);

    state.tracks.forEach(track => {
      if (!isAudible(track)) return;
      const pat = currentPattern(track.id);
      pat.forEach((cell, s) => {
        if (!cell.on) return;
        const t = s * (60 / state.bpm / 4);
        const freq = (track.freq || 261.63) * Math.pow(2, cell.pitch / 12);
        const o = offline.createOscillator();
        o.type = track.id === 'drums' ? 'square' : 'sine';
        o.frequency.value = freq;
        const g = offline.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(track.volume * cell.vel * 0.3, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        o.connect(g); g.connect(offline.destination);
        o.start(t); o.stop(t + 0.25);
      });
    });

    const rendered = await offline.startRendering();
    const blob = bufferToWav(rendered);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `studio_pro_${Date.now()}.wav`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    $id('spSeqStatus').textContent = '✅ WAV exported';
    toast('WAV exported');
  } catch(e){
    $id('spSeqStatus').textContent = '❌ Export: ' + e.message;
  }
  btn.textContent = '⬇ EXPORT';
}

function bufferToWav(buffer){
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

// ============================================================
// Auto-save + restore
// ============================================================
function autoSave(){
  try {
    const snap = {
      name: $id('spProjectName')?.value || 'Untitled',
      bpm: state.bpm, swing: state.swing,
      patternLength: state.patternLength,
      currentScene: state.currentScene,
      songMode: state.songMode, songChain: state.songChain,
      tracks: state.tracks.map(t => ({
        id:t.id, label:t.label, instSpec:t.instSpec, freq:t.freq,
        volume:t.volume, pan:t.pan, muted:t.muted,
        outputRoute:t.outputRoute || 'master'
      })),
      scenes: state.scenes,
      savedAt: Date.now()
    };
    localStorage.setItem(LS_KEY, JSON.stringify(snap));
    state.dirty = false;
  } catch(e){ console.warn('Auto-save failed', e); }
}
async function restoreAutoSave(){
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (Date.now() - (data.savedAt || 0) > 24*3600*1000) return;
    loadProjectData(data, true);
  } catch(e){ console.warn('Restore failed', e); }
}
function loadProjectData(data, silent){
  if (data.bpm) state.bpm = data.bpm;
  if (data.swing != null) state.swing = data.swing;
  if (data.patternLength) state.patternLength = data.patternLength;
  if (data.currentScene) state.currentScene = data.currentScene;
  if (data.songMode != null) state.songMode = data.songMode;
  if (data.songChain && Array.isArray(data.songChain)){
    const valid = new Set(['A','B','C','D']);
    state.songChain = data.songChain.filter(s => valid.has(s));
    if (!state.songChain.length) state.songChain = ['A'];
  }
  if (data.tracks){
    data.tracks.forEach(saved => {
      const t = state.tracks.find(x => x.id === saved.id);
      if (!t) return;
      t.volume = saved.volume ?? t.volume;
      t.pan = saved.pan ?? t.pan;
      t.muted = !!saved.muted;
      if (saved.outputRoute) t.outputRoute = saved.outputRoute;
      if (saved.instSpec && saved.instSpec.name !== (t.instSpec?.name)){
        t.instSpec = saved.instSpec;
        try { state.instruments[t.id] = OrriphaelInstruments.create(saved.instSpec.cat, saved.instSpec.name); }
        catch(e){}
      }
    });
  }
  if (data.scenes){
    Object.keys(data.scenes).forEach(sc => {
      if (!state.scenes[sc]) state.scenes[sc] = {};
      Object.keys(data.scenes[sc]).forEach(tid => {
        const arr = data.scenes[sc][tid];
        if (Array.isArray(arr)){
          while (arr.length < state.patternLength) arr.push({ on:false, vel:1, pitch:0 });
          state.scenes[sc][tid] = arr.slice(0, state.patternLength);
        }
      });
    });
  }
  syncControls(); buildSequencer(); rebuildChainSlots();
  clearRouteCache();
  applyAllRoutes(true);
  if (data.name){ const inp = $id('spProjectName'); if (inp) inp.value = data.name; }
  if (!silent) toast('Project loaded');
}
function addRecentProject(name){
  try {
    const list = JSON.parse(localStorage.getItem(LS_RECENT) || '[]');
    list.unshift({ name, ts: Date.now() });
    localStorage.setItem(LS_RECENT, JSON.stringify(list.slice(0, 10)));
  } catch(e){}
}

// ============================================================
// Starter pack auto-load (SP-H4 fix)
// ============================================================
async function checkPendingStarterPack(){
  const pending = sessionStorage.getItem('orriphael-pending-preset');
  if (pending){
    try {
      const data = JSON.parse(pending);
      loadProjectData(data, false);
      sessionStorage.removeItem('orriphael-pending-preset');
      toast('🌸 Loaded: ' + (data.name || 'starter pack'));
      return true;
    } catch(e){
      console.warn('Failed to load pending starter pack:', e);
      sessionStorage.removeItem('orriphael-pending-preset');
    }
  }
  const params = new URLSearchParams(location.search);
  const slug = params.get('load');
  if (slug){
    try {
      const r = await fetch('/api/starter-packs/' + slug + '/data');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      loadProjectData(data, false);
      toast('🌸 Loaded: ' + (data.name || slug));
      const u = new URL(location.href);
      u.searchParams.delete('load');
      history.replaceState(null, '', u.toString());
      return true;
    } catch(e){
      console.warn('Failed to load starter pack from URL:', e);
    }
  }
  return false;
}

// ============================================================
// Start
// ============================================================
diag('studio_pro.js starting');
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

setTimeout(() => {
  const e = getEls();
  if (e.loading && e.loading.style.display !== 'none'){
    showError('JS did not initialize in 5s. Reload with ?clearcache=1');
  }
}, 5000);

})();
