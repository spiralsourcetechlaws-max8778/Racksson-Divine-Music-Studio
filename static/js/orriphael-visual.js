(function(){
'use strict';
const V={canvas:null,ctx:null,analyser:null,raf:null,rotation:0,
init(id='orriVisual'){this.canvas=document.getElementById(id);if(!this.canvas)return;
this.ctx=this.canvas.getContext('2d');
if(!this.analyser&&window.Orriphael)this.analyser=window.Orriphael.masterAnalyser;
this._resize();window.addEventListener('resize',()=>this._resize());this.start()},
_resize(){const r=this.canvas.getBoundingClientRect();
this.canvas.width=r.width*devicePixelRatio;
this.canvas.height=r.height*devicePixelRatio},
start(){const draw=()=>{if(!this.ctx||!this.canvas)return;
const W=this.canvas.width,H=this.canvas.height;
const cx=W/2,cy=H/2;this.ctx.fillStyle='rgba(0,0,0,0.25)';
this.ctx.fillRect(0,0,W,H);
if(this.analyser){const b=new Uint8Array(this.analyser.frequencyBinCount);
this.analyser.getByteFrequencyData(b);
this._mandala(cx,cy,b,Math.min(W,H)*.42)}
else{this._idle(cx,cy,Math.min(W,H)*.35)}
this.rotation+=.004;this.raf=requestAnimationFrame(draw)};draw()},
_mandala(cx,cy,data,radius){const ctx=this.ctx;const bins=128;
ctx.save();ctx.translate(cx,cy);ctx.rotate(this.rotation);
for(let ring=0;ring<3;ring++){ctx.beginPath();
for(let i=0;i<=bins;i++){const idx=Math.floor(i/bins*data.length);
const v=data[idx]/255;const angle=i/bins*Math.PI*2;
const r=radius*(.5+ring*.25)+v*40*(ring+1);
const x=Math.cos(angle)*r,y=Math.sin(angle)*r;
if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)}
ctx.closePath();
ctx.strokeStyle=`hsla(${(this.rotation*30+ring*60)%360},80%,60%,.8)`;
ctx.lineWidth=2*devicePixelRatio;ctx.stroke()}
ctx.restore()},
_idle(cx,cy,radius){const ctx=this.ctx;
ctx.save();ctx.translate(cx,cy);ctx.rotate(this.rotation);
for(let ring=0;ring<3;ring++){ctx.beginPath();
ctx.arc(0,0,radius*(.5+ring*.25),0,Math.PI*2);
ctx.strokeStyle=`hsla(${(this.rotation*30+ring*60)%360},70%,55%,.5)`;
ctx.lineWidth=2*devicePixelRatio;ctx.stroke()}
ctx.restore()},
stop(){if(this.raf)cancelAnimationFrame(this.raf)}};
window.OrriphaelVisual=V;
console.log('[Orriphael] Visual module ready');
})();
