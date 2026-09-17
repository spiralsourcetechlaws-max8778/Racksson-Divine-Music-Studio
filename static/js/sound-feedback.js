(function(){
'use strict';
const SF={
ctx:null,enabled:true,volume:0.3,
init(){if(this.ctx)return;try{this.ctx=new(window.AudioContext||window.webkitAudioContext)()}catch(e){}
document.addEventListener('click',()=>{if(this.ctx&&this.ctx.state==='suspended')this.ctx.resume()},{once:true})},
_beep(freq,dur,vol,type='sine'){if(!this.enabled||!this.ctx)return;
if(this.ctx.state==='suspended')this.ctx.resume();
const o=this.ctx.createOscillator();o.type=type;o.frequency.value=freq;
const g=this.ctx.createGain();const t=this.ctx.currentTime;
g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol*this.volume,t+.005);
g.gain.exponentialRampToValueAtTime(.0001,t+dur);
o.connect(g);g.connect(this.ctx.destination);o.start(t);o.stop(t+dur+.02)},
click(v=.3,d=.06){this._beep(800+Math.random()*200,d,v)},
success(){[523,659,784].forEach((f,i)=>setTimeout(()=>this._beep(f,.1,.4),i*80))},
error(){this._beep(180,.15,.5,'sawtooth')},
toggle(on){this._beep(on?600:400,.05,.3)},
setEnabled(v){this.enabled=!!v;if(this.enabled)this.click(.1)},
setVolume(v){this.volume=Math.min(1,Math.max(0,v))}
};
document.addEventListener('click',()=>SF.init(),{once:true});
document.addEventListener('touchstart',()=>SF.init(),{once:true});
window.SoundFeedback=SF;
})();
