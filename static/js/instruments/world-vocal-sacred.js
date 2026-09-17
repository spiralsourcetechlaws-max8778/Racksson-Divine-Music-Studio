(function () {
  'use strict';
  const Ctx = () => window.Orriphael.ctx;
  const Out = () => (window.Orriphael && window.Orriphael.master) || Ctx().destination;

  function tineVoice(out, freq, vel, spec) {
    const ctx = Ctx();
    const parts = spec.partials || [1,4.2,8.7];
    const gains = spec.gains || [1,0.4,0.15];
    parts.forEach((p,i)=>{
      const o = ctx.createOscillator(); o.type='sine'; o.frequency.value = freq*p;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vel*gains[i], ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (spec.decay||2));
      o.connect(g); g.connect(out);
      o.start(); o.stop(ctx.currentTime + (spec.decay||2) + 0.1);
    });
  }
  function droneVoice(out, freq, vel, spec) {
    const ctx = Ctx();
    const o1 = ctx.createOscillator(); o1.type=spec.wave||'sawtooth'; o1.frequency.value = freq;
    const o2 = ctx.createOscillator(); o2.type=spec.wave||'sawtooth'; o2.frequency.value = freq*1.5;
    const o3 = ctx.createOscillator(); o3.type='sine'; o3.frequency.value = freq*0.5;
    const f = ctx.createBiquadFilter(); f.type='lowpass'; f.frequency.value = spec.cutoff||1800; f.Q.value = spec.q||3;
    const amp = ctx.createGain(); amp.gain.value = 0.0001;
    o1.connect(f); o2.connect(f); o3.connect(f); f.connect(amp); amp.connect(out);
    const lfo = ctx.createOscillator(); lfo.frequency.value=spec.wobble||0.8;
    const lg = ctx.createGain(); lg.gain.value=freq*0.01; lfo.connect(lg); lg.connect(o1.detune); lfo.start();
    o1.start(); o2.start(); o3.start();
    amp.gain.linearRampToValueAtTime(vel, ctx.currentTime+0.1);
    return { amp, freq, stop:()=>{try{o1.stop();o2.stop();o3.stop();lfo.stop();}catch(e){}} };
  }
  const VOWELS = { Aah:[800,1150,2900], Ooh:[300,870,2240], Eeh:[400,2000,2550], Mmm:[300,900,2200] };
  function vocalVoice(out, freq, vel, spec) {
    const ctx = Ctx();
    const s1 = ctx.createOscillator(); s1.type='sawtooth'; s1.frequency.value = freq;
    const s2 = ctx.createOscillator(); s2.type='sawtooth'; s2.frequency.value = freq; s2.detune.value = 8;
    const mix = ctx.createGain(); mix.gain.value = 0.5;
    s1.connect(mix); s2.connect(mix);
    const f = VOWELS[spec.vowel||'Aah'];
    const gains = [1,0.6,0.35];
    let prev = mix;
    f.forEach((fr,i)=>{
      const bp = ctx.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=fr; bp.Q.value=12;
      const g = ctx.createGain(); g.gain.value = gains[i];
      prev.connect(bp); bp.connect(g); prev = g;
    });
    const amp = ctx.createGain(); amp.gain.value = 0.0001;
    prev.connect(amp); amp.connect(out);
    s1.start(); s2.start();
    amp.gain.linearRampToValueAtTime(vel*0.6, ctx.currentTime+0.1);
    return { amp, freq, stop:()=>{try{s1.stop();s2.stop();}catch(e){}} };
  }
  function sacredVoice(out, freq, vel, spec) {
    const ctx = Ctx();
    const parts = spec.partials || [1,2.76,5.40,8.93];
    const decay = spec.decay || 5;
    parts.forEach((p,i)=>{
      const o = ctx.createOscillator(); o.type='sine'; o.frequency.value = freq*p;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vel*(0.5/(i+1)), ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + decay/(i+1));
      o.connect(g); g.connect(out);
      o.start(); o.stop(ctx.currentTime + decay + 0.2);
    });
    if (spec.shimmer) {
      const n = ctx.createBufferSource();
      const b = ctx.createBuffer(1, ctx.sampleRate*0.5, ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i=0;i<d.length;i++) d[i]=(Math.random()*2-1)*Math.exp(-i/(d.length*0.2));
      n.buffer = b;
      const bp = ctx.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=freq*4; bp.Q.value=3;
      const g = ctx.createGain(); g.gain.value = vel*0.2;
      n.connect(bp); bp.connect(g); g.connect(out); n.start();
    }
  }

  const SPECS = {
    Didgeridoo:{engine:'drone',wave:'sawtooth',cutoff:800,q:6,wobble:1.2,vol:0.7},
    Kalimba:{engine:'tine',partials:[1,4.2,8.7],decay:1.5,vol:0.65},
    Bagpipes:{engine:'drone',wave:'sawtooth',cutoff:2500,q:4,wobble:0.4,vol:0.6},
    'Uilleann Pipes':{engine:'drone',wave:'sawtooth',cutoff:2200,q:3,wobble:0.6,vol:0.6},
    Bansuri:{engine:'vocal',vowel:'Aah',vol:0.55},
    Sarod:{engine:'tine',partials:[1,3,5.5,7.7],decay:3,vol:0.6},
    Guzheng:{engine:'tine',partials:[1,2.3,4.1,6.2],decay:2.5,vol:0.6},
    Shamisen:{engine:'tine',partials:[1,2.4,5.1],decay:1.8,vol:0.6},
    Kora:{engine:'tine',partials:[1,3.4,6.8],decay:2.2,vol:0.6},
    Charango:{engine:'tine',partials:[1,2.1,3.4,5],decay:1.8,vol:0.6},
    Balalaika:{engine:'tine',partials:[1,2.7,4.4],decay:1.6,vol:0.6},
    Duduk:{engine:'vocal',vowel:'Ooh',vol:0.55},
    Ney:{engine:'vocal',vowel:'Eeh',vol:0.55},
    Oud:{engine:'tine',partials:[1,2,3.5,5],decay:2.5,vol:0.65},
    'Solo Soprano':{engine:'vocal',vowel:'Aah',vol:0.6},
    'Solo Alto':{engine:'vocal',vowel:'Aah',vol:0.6},
    'Solo Tenor':{engine:'vocal',vowel:'Ooh',vol:0.6},
    'Solo Bass':{engine:'vocal',vowel:'Ooh',vol:0.6},
    'Choir Aah':{engine:'vocal',vowel:'Aah',vol:0.7},
    'Choir Ooh':{engine:'vocal',vowel:'Ooh',vol:0.7},
    'Vocal Pad':{engine:'vocal',vowel:'Mmm',vol:0.6},
    'Gregorian':{engine:'vocal',vowel:'Mmm',vol:0.6},
    'Om Drone':{engine:'sacred',partials:[1,2,3],decay:8,vol:0.7},
    'Chakra Harp':{engine:'sacred',partials:[1,2.7,5.4,8.9,12.5],decay:6,vol:0.65},
    'Sun Gong':{engine:'sacred',partials:[1,1.5,2.4,3.7,5.6],decay:9,shimmer:true,vol:0.7},
    'Moon Bowl':{engine:'sacred',partials:[1,2.76,5.40],decay:7,vol:0.7},
    'Crystal Pyramid':{engine:'sacred',partials:[1,3,5,7,9],decay:5,shimmer:true,vol:0.6},
    'Tuning Fork':{engine:'sacred',partials:[1,6.2],decay:8,vol:0.7},
    'Starseed Bells':{engine:'sacred',partials:[1,2.4,4.8,7.2],decay:4,shimmer:true,vol:0.65},
    'Akashic Pad':{engine:'sacred',partials:[1,1.01,2.01,3.01,4.01],decay:10,vol:0.55},
    'Light Language':{engine:'vocal',vowel:'Eeh',vol:0.6},
    'Merkaba Pulse':{engine:'sacred',partials:[1,1.5,2.25,3.375],decay:6,vol:0.65},
    'Aether Strings':{engine:'sacred',partials:[1,2,3,4,5,6],decay:7,vol:0.55},
    'Nebula Choir':{engine:'vocal',vowel:'Aah',vol:0.6}
  };

  class WorldVocalSacredInstrument {
    constructor(name) {
      const ctx = Ctx();
      this.name = name;
      this.spec = SPECS[name] || SPECS.Kalimba;
      this.output = ctx.createGain();
      this.output.gain.value = this.spec.vol || 0.6;
      this.output.connect(Out());
    }
    applyPreset(n) { if (SPECS[n]) { this.spec = SPECS[n]; this.name = n; this.output.gain.value = this.spec.vol; } }
    noteOn(freq, vel = 0.9) {
      const s = this.spec;
      if (s.engine === 'tine') { tineVoice(this.output, freq, vel, s); return null; }
      if (s.engine === 'drone') return droneVoice(this.output, freq, vel, s);
      if (s.engine === 'vocal') return vocalVoice(this.output, freq, vel, s);
      if (s.engine === 'sacred') { sacredVoice(this.output, freq, vel, s); return null; }
      return null;
    }
    noteOff(v) {
      if (!v) return;
      const t = Ctx().currentTime;
      if (v.amp) {
        v.amp.gain.cancelScheduledValues(t);
        v.amp.gain.setValueAtTime(v.amp.gain.value, t);
        v.amp.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      }
      setTimeout(() => v.stop?.(), 600);
    }
  }
  window.OrriphaelWorld = { WorldVocalSacredInstrument, SPECS, ALL_NAMES: Object.keys(SPECS) };
})();
