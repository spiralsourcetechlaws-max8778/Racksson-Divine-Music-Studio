/**
 * Orriphael main.js — Global UI glue
 * Version: 4.6.0
 * Theme switching · sound feedback · toasts · navigation · shortcuts
 */
(function(){
'use strict';

// ============================================================
// DOM READY
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  console.log('[Orriphael] Main UI initialised');

  restoreTheme();
  initSoundFeedback();
  wireGlobalFeedback();
  wireSliders();
  wireCheckboxes();
  wireMobileNav();
  wireActiveLink();
  buildToastContainer();
  wireKeyboardShortcuts();
});

// ============================================================
// THEME
// ============================================================
function restoreTheme(){
  try {
    const saved = localStorage.getItem('racksson-theme');
    if (saved){
      document.documentElement.classList.add(saved);
      document.body.classList.add(saved);
    }
  } catch(e){}
}

window.switchTheme = function(name){
  const themes = ['theme-golden', 'theme-indigo', 'theme-violet'];
  themes.forEach(c => {
    document.documentElement.classList.remove(c);
    document.body.classList.remove(c);
  });
  if (name){
    document.documentElement.classList.add(name);
    document.body.classList.add(name);
    try { localStorage.setItem('racksson-theme', name); } catch(e){}
  }
  if (window.SoundFeedback) window.SoundFeedback.click(0.25, 0.05);
  showToast('Theme: ' + (name || 'golden').replace('theme-', ''));
};

// ============================================================
// SOUND FEEDBACK
// ============================================================
function initSoundFeedback(){
  if (window.SoundFeedback && !window.SoundFeedback.ctx){
    window.SoundFeedback.init();
  }
}

window.toggleSoundFeedback = function(){
  if (!window.SoundFeedback) return;
  const newState = !window.SoundFeedback.enabled;
  window.SoundFeedback.setEnabled(newState);
  const btn = document.getElementById('soundToggle');
  if (btn){
    btn.style.opacity = newState ? '1' : '0.4';
    btn.title = newState ? 'Sound ON' : 'Sound OFF';
    btn.textContent = newState ? '🔊' : '🔇';
  }
  showToast(newState ? 'Sound feedback ON' : 'Sound feedback OFF');
};

// ============================================================
// GLOBAL FEEDBACK WIRING
// ============================================================
function wireGlobalFeedback(){
  const selector = [
    'button', '.btn', '.btn-pro', '.sound-pad', '.op-pad', '.op-btn',
    '.seq-step', '.dr-pad', '.dr-cell', '.lab-cat', '.lab-preset',
    '.module-card', '.dash-card', '.db-card', '.nav-link', '.theme-btn',
    '.snapshot-btn', '.scene-btn', '.dl-btn', '.dl-tab', '.dl-item button',
    '.mt-btn', '.au-btn', '.au-preset', '.an-btn', '.mi-btn',
    '.sp-btn', '.sp-mini', '.sp-scene', '.lab-rec-btn',
    '.harm-chakra', '.take-btn', '.lc-btn'
  ].join(',');

  document.querySelectorAll(selector).forEach(el => {
    if (el.__opFeedback) return;
    el.__opFeedback = true;
    el.addEventListener('click', () => {
      if (window.SoundFeedback) window.SoundFeedback.click(0.25, 0.05);
    }, { passive: true });
  });
}

function wireSliders(){
  document.querySelectorAll('input[type="range"]').forEach(el => {
    if (el.__opSliderFB) return;
    el.__opSliderFB = true;
    let last = 0;
    el.addEventListener('input', () => {
      const now = Date.now();
      if (now - last < 80) return;
      last = now;
      if (window.SoundFeedback) window.SoundFeedback.click(0.12, 0.03);
    }, { passive: true });
  });
}

function wireCheckboxes(){
  document.querySelectorAll('input[type="checkbox"], .toggle-input').forEach(el => {
    if (el.__opCbFB) return;
    el.__opCbFB = true;
    el.addEventListener('change', () => {
      if (window.SoundFeedback) window.SoundFeedback.toggle(el.checked);
    });
  });
}

// ============================================================
// MOBILE NAV
// ============================================================
function wireMobileNav(){
  const toggle = document.getElementById('navToggle');
  const nav = document.getElementById('navBar');
  if (!toggle || !nav) return;
  toggle.addEventListener('click', () => {
    nav.classList.toggle('open');
    if (window.SoundFeedback) window.SoundFeedback.click(0.2, 0.04);
  });
  nav.querySelectorAll('a').forEach(a => {
    a.addEventListener('click', () => nav.classList.remove('open'));
  });
}

// ============================================================
// ACTIVE LINK
// ============================================================
function wireActiveLink(){
  const here = location.pathname.replace(/\/$/, '') || '/';
  document.querySelectorAll('.nav-link').forEach(a => {
    try {
      const url = new URL(a.href, location.origin);
      const path = url.pathname.replace(/\/$/, '') || '/';
      if (path === here) a.classList.add('active');
      else a.classList.remove('active');
    } catch(e){}
  });
}

// ============================================================
// TOAST SYSTEM
// ============================================================
function buildToastContainer(){
  if (document.getElementById('opToastContainer')) return;
  const c = document.createElement('div');
  c.id = 'opToastContainer';
  c.style.cssText = 'position:fixed;bottom:20px;right:20px;display:flex;flex-direction:column;gap:8px;z-index:9999;pointer-events:none;';
  document.body.appendChild(c);
}

window.showToast = function(msg, ms){
  const c = document.getElementById('opToastContainer');
  if (!c) return;
  const t = document.createElement('div');
  t.textContent = msg;
  t.style.cssText = 'background:rgba(20,20,30,0.98);color:#e6e1d5;border:1px solid #d4af37;padding:10px 16px;border-radius:12px;font-size:.85rem;box-shadow:0 8px 24px rgba(0,0,0,0.5);opacity:0;transform:translateY(10px);transition:opacity 0.2s,transform 0.2s;pointer-events:auto;';
  c.appendChild(t);
  requestAnimationFrame(() => {
    t.style.opacity = '1';
    t.style.transform = 'translateY(0)';
  });
  setTimeout(() => {
    t.style.opacity = '0';
    t.style.transform = 'translateY(10px)';
    setTimeout(() => t.remove(), 250);
  }, ms || 2000);
};

// ============================================================
// GLOBAL HELPERS
// ============================================================
window.feedbackSuccess = function(){
  if (window.SoundFeedback) window.SoundFeedback.success();
};
window.feedbackError = function(){
  if (window.SoundFeedback) window.SoundFeedback.error();
};

// ============================================================
// KEYBOARD SHORTCUTS
// ============================================================
function wireKeyboardShortcuts(){
  document.addEventListener('keydown', (e) => {
    const target = e.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;

    // Ctrl/Cmd + S = save
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's'){
      e.preventDefault();
      const btn = document.getElementById('saveProjectBtn') || document.getElementById('spSave');
      if (btn) btn.click();
      else if (window.OrriphaelSession && window.OrriphaelSession.save){
        window.OrriphaelSession.save().then(() => showToast('Session saved'));
      }
      return;
    }

    // Esc = stop playback
    if (e.key === 'Escape'){
      if (window.Orriphael && window.Orriphael.isPlaying){
        window.Orriphael.stop();
        showToast('Stopped');
      }
      return;
    }
  });
}

})();
