(function(){
'use strict';
const NOTE_MAP={a:0,w:1,s:2,e:3,d:4,f:5,t:6,g:7,y:8,h:9,u:10,j:11,k:12};
const NAMES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B','C'];
function midiToFreq(n){return 440*Math.pow(2,(n-69)/12)}
class Keyboard{
constructor(opts={}){this.instrument=opts.instrument||null;
this.containerId=opts.containerId||'kbd';this.octave=opts.octave??4;
this.baseNote=this.octave*12;this.voices=new Map();this.enabled=true;
this.onNote=opts.onNote||null;this._render();this._attach()}
setInstrument(i){this.allNotesOff();this.instrument=i}
setOctave(o){this.octave=Math.max(0,Math.min(8,o));this.baseNote=this.octave*12;this._render()}
_render(){const c=document.getElementById(this.containerId);if(!c)return;
c.innerHTML='';c.style.display='flex';c.style.justifyContent='center';
c.style.gap='2px';c.style.userSelect='none';
NAMES.forEach((n,i)=>{const el=document.createElement('div');
const black=n.includes('#');
el.style.cssText=`width:${black?36:52}px;height:${black?90:150}px;
background:${black?'#111':'#f5f5f5'};color:${black?'#eee':'#000'};
border-radius:0 0 6px 6px;border:1px solid #222;display:flex;align-items:flex-end;
justify-content:center;padding-bottom:8px;font-size:.7rem;cursor:pointer;
transition:background .05s;${black?'margin:0 -18px;z-index:2;':''}`;
el.textContent=n;el.dataset.midi=this.baseNote+i;el.dataset.idx=i;
el.onmousedown=(e)=>{e.preventDefault();this._play(this.baseNote+i,'m'+i);
el.style.background=black?'#d4af37':'#ffd966'};
const up=()=>{el.style.background=black?'#111':'#f5f5f5';this._release('m'+i)};
el.onmouseup=up;el.onmouseleave=up;
el.ontouchstart=(e)=>{e.preventDefault();el.onmousedown(e)};
el.ontouchend=up;c.appendChild(el)})}
_attach(){this._kd=(e)=>{if(e.repeat||!this.enabled)return;
const k=e.key.toLowerCase();
if(k==='z'){this.setOctave(this.octave-1);return}
if(k==='x'){this.setOctave(this.octave+1);return}
if(!(k in NOTE_MAP))return;e.preventDefault();
const m=this.baseNote+NOTE_MAP[k];this._play(m,k);this._hl(m,true)};
this._ku=(e)=>{const k=e.key.toLowerCase();
if(!(k in NOTE_MAP))return;this._release(k);this._hl(this.baseNote+NOTE_MAP[k],false)};
document.addEventListener('keydown',this._kd);
document.addEventListener('keyup',this._ku)}
_hl(m,on){const el=document.querySelector(`#${this.containerId} [data-midi="${m}"]`);
if(!el)return;const black=el.textContent.includes('#');
el.style.background=on?(black?'#d4af37':'#ffd966'):(black?'#111':'#f5f5f5')}
async _play(m,k){if(!this.instrument)return;
if(window.Orriphael.ctx.state==='suspended')await window.Orriphael.ctx.resume();
const f=midiToFreq(m);const v=this.instrument.noteOn(f,.9);this.voices.set(k,v);
if(this.onNote)this.onNote(m,f,'on')}
_release(k){const v=this.voices.get(k);if(!v)return;
if(this.instrument.noteOff)this.instrument.noteOff(v);this.voices.delete(k)}
allNotesOff(){this.voices.forEach((v,k)=>{if(this.instrument&&this.instrument.noteOff)this.instrument.noteOff(v)});this.voices.clear()}
detach(){document.removeEventListener('keydown',this._kd);
document.removeEventListener('keyup',this._ku)}}
window.OrriphaelKeyboard=Keyboard;
window.OrriphaelMidiToFreq=midiToFreq;
console.log('[Orriphael] Keyboard module loaded');
})();
