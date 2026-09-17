(function(){
'use strict';
document.addEventListener('DOMContentLoaded',()=>{
restoreTheme();initFeedback();wireFeedback();wireMobileNav();highlightActive();buildToast();
});
function restoreTheme(){try{const s=localStorage.getItem('racksson-theme');if(s){document.documentElement.classList.add(s);document.body.classList.add(s)}}catch(e){}}
window.switchTheme=function(name){
['theme-golden','theme-indigo','theme-violet'].forEach(c=>{document.documentElement.classList.remove(c);document.body.classList.remove(c)});
if(name){document.documentElement.classList.add(name);document.body.classList.add(name);try{localStorage.setItem('racksson-theme',name)}catch(e){}}
if(window.SoundFeedback)SoundFeedback.click(.25,.05);showToast('Theme: '+(name||'golden').replace('theme-',''));
};
function initFeedback(){if(window.SoundFeedback&&!SoundFeedback.ctx)SoundFeedback.init()}
window.toggleSoundFeedback=function(){
if(!window.SoundFeedback)return;const n=!SoundFeedback.enabled;SoundFeedback.setEnabled(n);
const b=document.getElementById('soundToggle');if(b){b.style.opacity=n?'1':'0.4';b.title=n?'Sound ON':'Sound OFF';b.textContent=n?'🔊':'🔇'}
showToast(n?'Sound feedback ON':'Sound feedback OFF');
};
function wireFeedback(){
const sel='button,.btn,.btn-pro,.sound-pad,.op-pad,.seq-step,.dr-pad,.dr-cell,.lab-cat,.lab-preset,.module-card,.dash-card,.nav-link,.theme-btn,.take-btn,.lab-rec-btn,.snapshot-btn,.scene-btn';
document.querySelectorAll(sel).forEach(el=>{
if(el.__opFB)return;el.__opFB=true;
el.addEventListener('click',()=>{if(window.SoundFeedback)SoundFeedback.click(.25,.05)},{passive:true});
});
document.querySelectorAll('input[type="range"]').forEach(el=>{
if(el.__opSFB)return;el.__opSFB=true;let last=0;
el.addEventListener('input',()=>{const n=Date.now();if(n-last<80)return;last=n;if(window.SoundFeedback)SoundFeedback.click(.12,.03)},{passive:true});
});
document.querySelectorAll('input[type="checkbox"],.toggle-input').forEach(el=>{
if(el.__opCFB)return;el.__opCFB=true;
el.addEventListener('change',()=>{if(window.SoundFeedback)SoundFeedback.toggle(el.checked)});
});
}
function wireMobileNav(){
const t=document.getElementById('navToggle'),n=document.getElementById('navBar');if(!t||!n)return;
t.addEventListener('click',()=>{n.classList.toggle('open');if(window.SoundFeedback)SoundFeedback.click(.2,.04)});
n.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>n.classList.remove('open')));
}
function highlightActive(){
const here=location.pathname.replace(/\/$/,'')||'/';
document.querySelectorAll('.nav-link').forEach(a=>{
try{const u=new URL(a.href,location.origin);const p=u.pathname.replace(/\/$/,'')||'/';
if(p===here)a.classList.add('active');else a.classList.remove('active')}catch(e){}
});
}
function buildToast(){
if(document.getElementById('opToastContainer'))return;
const c=document.createElement('div');c.id='opToastContainer';
c.style.cssText='position:fixed;bottom:20px;right:20px;display:flex;flex-direction:column;gap:8px;z-index:9999;pointer-events:none';
document.body.appendChild(c);
}
window.showToast=function(msg,ms=2000){
const c=document.getElementById('opToastContainer');if(!c)return;
const t=document.createElement('div');t.textContent=msg;
t.style.cssText='background:rgba(20,20,30,.98);color:#e6e1d5;border:1px solid #d4af37;padding:10px 16px;border-radius:12px;font-size:.85rem;box-shadow:0 8px 24px rgba(0,0,0,.5);opacity:0;transform:translateY(10px);transition:opacity .2s,transform .2s;pointer-events:auto';
c.appendChild(t);requestAnimationFrame(()=>{t.style.opacity='1';t.style.transform='translateY(0)'});
setTimeout(()=>{t.style.opacity='0';t.style.transform='translateY(10px)';setTimeout(()=>t.remove(),250)},ms);
};
window.feedbackSuccess=function(){if(window.SoundFeedback)SoundFeedback.success()};
window.feedbackError=function(){if(window.SoundFeedback)SoundFeedback.error()};
document.addEventListener('keydown',(e)=>{
if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();
const b=document.getElementById('saveProjectBtn');if(b)b.click();
else if(window.OrriphaelSession)window.OrriphaelSession.save().then(()=>showToast('Session saved'));
}
if(e.key==='Escape'&&window.Orriphael&&window.Orriphael.isPlaying){window.Orriphael.stop();showToast('Stopped')}
});
})();
