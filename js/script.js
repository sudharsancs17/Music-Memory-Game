/* ==========================================================================
   MUSIC MEMORY - NEON RHYTHM CHALLENGE  |  js/script.js
   --------------------------------------------------------------------------
   Structure: config, storage (localStorage), state, Web Audio tones, pause-aware
   timing helpers, UI helpers, game flow (countdown, playback, input checking,
   scoring, game over), modals, event wiring and the background particles.
   ========================================================================== */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const CANCEL = Symbol('cancel');
const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- config ---------- */
const PADS = [
  { name:'PULSE', freq:261.63, wave:'sine',     gain:.55, lp:null },
  { name:'BEAT',  freq:329.63, wave:'triangle', gain:.55, lp:null },
  { name:'VIBE',  freq:392.00, wave:'square',   gain:.17, lp:2200 },
  { name:'WAVE',  freq:523.25, wave:'sawtooth', gain:.15, lp:2400 }
];
const DIFFS = {
  easy:   { label:'Easy',   on:720, gap:320, mult:1   },
  medium: { label:'Medium', on:480, gap:220, mult:1.5 },
  hard:   { label:'Hard',   on:300, gap:120, mult:2   }
};
const ACTIVE = ['countdown','watch','input','busy'];
const levelFor = r => 1 + Math.floor((r - 1) / 3);
const roundPoints = (len, mult, level) => Math.round((40 + len * 12) * mult * (1 + (level - 1) * .15));

/* ---------- storage ---------- */
const KEY = 'music-memory-neon-v1';
const defaults = () => ({ best:{easy:0,medium:0,hard:0}, stats:{games:0,bestLevel:0,longest:0,rounds:0,presses:0,correct:0,total:0}, sound:true, diff:'medium' });
function load(){
  try {
    const r = JSON.parse(localStorage.getItem(KEY));
    if (r && typeof r === 'object') {
      const d = defaults();
      return { best:Object.assign(d.best, r.best), stats:Object.assign(d.stats, r.stats), sound:r.sound !== false, diff:DIFFS[r.diff] ? r.diff : 'medium' };
    }
  } catch (e) {}
  return defaults();
}
function save(){ try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} }
const store = load();

/* ---------- state ---------- */
const S = { state:'idle', paused:false, token:0, seq:[], inputIdx:0, seqShown:0, round:0, level:1, score:0,
            diff:store.diff, gameDiff:store.diff, startBest:0, bestToast:false };

/* ---------- elements ---------- */
const deck = $('#deck'), board = $('#board'), hubEl = $('#hub'), hubM = $('#hub-m'), hubS = $('#hub-s');
const pads = $$('.pad');
const btnStart = $('#btn-start'), btnPause = $('#btn-pause'), btnReplay = $('#btn-replay'), btnRestart = $('#btn-restart');
const pauseOv = $('#pause-ov'), toastEl = $('#toast'), levelupEl = $('#levelup');
const diffBtns = $$('#diffs button');

const ICON = {
  play:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10-6.5a1 1 0 0 0 0-1.8l-10-6.5A1 1 0 0 0 8 5.5z"/></svg>',
  pause:'<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>',
  replay:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>',
  restart:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20 4v5h-5"/></svg>'
};
function setBtn(btn, icon, label, longLabel){
  btn.innerHTML = ICON[icon] + '<span>' + label + (longLabel ? '<span class="t-long"> ' + longLabel + '</span>' : '') + '</span>';
}

/* ---------- audio ---------- */
let ctx = null, master = null;
const voices = new Set();
/** Create the AudioContext on first use (browsers need a user gesture first). */
function ensureAudio(){
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = store.sound ? .9 : 0;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended' && !S.paused) ctx.resume();
  } catch (e) {}
}
/** Fade out every playing tone so sounds never overlap. */
function stopVoices(){
  if (!ctx) return;
  const t = ctx.currentTime;
  voices.forEach(v => v.stop(t));
}
/** Play one oscillator note: { freq, type, vol, dur, at, slideTo, lp }. */
function tone(o){
  if (!ctx || !store.sound) return;
  const dur = Math.max(.12, o.dur || .3);
  const t = ctx.currentTime + (o.at || 0);
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = o.type || 'sine';
  osc.frequency.setValueAtTime(o.freq, t);
  if (o.slideTo) osc.frequency.linearRampToValueAtTime(o.slideTo, t + dur);
  if (o.lp) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp;
    osc.connect(f); f.connect(g);
  } else osc.connect(g);
  g.connect(master);
  const vol = o.vol || .4;
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + .015);
  g.gain.setValueAtTime(vol, t + Math.max(.02, dur - .08));
  g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  osc.start(t); osc.stop(t + dur + .03);
  const v = { stop(now){
    try {
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(Math.max(g.gain.value, .0001), now);
      g.gain.exponentialRampToValueAtTime(.0001, now + .04);
      osc.stop(now + .05);
    } catch (e) {}
  }};
  voices.add(v);
  osc.onended = () => { voices.delete(v); try { osc.disconnect(); g.disconnect(); } catch (e) {} };
}
/** Play the unique tone of pad i for ms milliseconds. */
function playPad(i, ms){
  if (!ctx) return;
  stopVoices();
  const p = PADS[i];
  tone({ freq:p.freq, type:p.wave, vol:p.gain, dur:ms / 1000, lp:p.lp });
}
/** Short feedback sounds: tick, go, win, level, bad. */
function sfx(kind){
  if (!ctx) return;
  stopVoices();
  if (kind === 'tick') tone({ freq:660, type:'sine', vol:.3, dur:.14 });
  if (kind === 'go') tone({ freq:880, type:'triangle', vol:.35, dur:.32 });
  if (kind === 'win') [523.25, 659.25, 783.99].forEach((f, k) => tone({ freq:f, type:'triangle', vol:.32, dur:.13, at:k * .12 }));
  if (kind === 'level') [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => tone({ freq:f, type:'triangle', vol:.32, dur:k === 3 ? .4 : .13, at:k * .12 }));
  if (kind === 'bad') tone({ freq:150, type:'sawtooth', vol:.28, dur:.6, slideTo:65, lp:900 });
}
function setSound(on, announce){
  store.sound = on; save();
  if (ctx && master) master.gain.setTargetAtTime(on ? .9 : 0, ctx.currentTime, .02);
  if (!on) stopVoices();
  const b = $('#btn-sound');
  b.setAttribute('aria-pressed', String(on));
  $('#sound-lbl').textContent = on ? 'Sound on' : 'Sound off';
  $('#ico-sound').innerHTML = on
    ? '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'
    : '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9.5l5 5M22 9.5l-5 5"/>';
  if (announce) toast(on ? 'Sound on' : 'Sound off');
}

/* ---------- timing (pause-aware, cancellable) ---------- */
function wait(ms, token){
  return new Promise((res, rej) => {
    let left = ms, last = performance.now();
    (function tick(){
      if (token !== S.token) return rej(CANCEL);
      const now = performance.now();
      if (!S.paused) left -= now - last;
      last = now;
      if (left <= 0) res(); else setTimeout(tick, 16);
    })();
  });
}
async function run(fn){
  try { await fn(); } catch (e) { if (e !== CANCEL) console.error(e); }
}

/* ---------- ui helpers ---------- */
function bind(k, v){
  v = String(v);
  $$('[data-bind="' + k + '"]').forEach(el => { if (el.textContent !== v) el.textContent = v; });
}
function bump(el){ el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
function hub(main, sub, mood){
  hubM.textContent = main;
  hubM.classList.toggle('sm', main.length > 5);
  hubS.textContent = sub || '';
  hubEl.dataset.mood = mood || 'idle';
  deck.dataset.mood = mood || 'idle';
  hubM.classList.remove('pop'); void hubM.offsetWidth; hubM.classList.add('pop');
}
let toastT;
function toast(msg, kind){
  toastEl.textContent = msg;
  toastEl.className = 'toast show' + (kind ? ' ' + kind : '');
  clearTimeout(toastT);
  toastT = setTimeout(() => { toastEl.className = 'toast'; }, 2000);
}
function floatScore(n){
  const el = document.createElement('div');
  el.className = 'fl'; el.textContent = '+' + n;
  deck.appendChild(el);
  setTimeout(() => el.remove(), 1200);
}
function showLevelUp(lv){
  $('#lu-t').textContent = 'LEVEL ' + lv;
  levelupEl.hidden = false;
  levelupEl.querySelectorAll('.t,.u,.ring').forEach(e => { e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; });
}
function setState(st){
  S.state = st;
  const open = st === 'input' || st === 'idle' || st === 'over';
  board.classList.toggle('locked', !open);
  syncButtons();
}
function syncButtons(){
  const idle = S.state === 'idle' || S.state === 'over';
  const active = ACTIVE.indexOf(S.state) > -1;
  btnStart.disabled = !idle;
  setBtn(btnStart, 'play', S.state === 'over' ? 'Play again' : 'Start', 'game');
  btnPause.disabled = !active;
  setBtn(btnPause, S.paused ? 'play' : 'pause', S.paused ? 'Resume' : 'Pause');
  btnReplay.disabled = !(S.state === 'input' && !S.paused);
  setBtn(btnReplay, 'replay', 'Replay', 'sequence');
  btnRestart.disabled = S.state === 'idle';
  setBtn(btnRestart, 'restart', 'Restart');
  diffBtns.forEach(b => { b.disabled = !idle; b.setAttribute('aria-checked', String(b.dataset.d === S.diff)); });
}
function updateProgress(){
  const total = S.seq.length;
  const shown = (S.state === 'input' || S.state === 'busy') ? total : S.seqShown;
  const sp = total ? shown / total * 100 : 0;
  const ip = total ? S.inputIdx / total * 100 : 0;
  $('#bar-seq i').style.width = sp + '%';
  $('#bar-inp i').style.width = ip + '%';
  $('#bar-seq').setAttribute('aria-valuenow', Math.round(sp));
  $('#bar-inp').setAttribute('aria-valuenow', Math.round(ip));
  bind('seqTxt', shown + ' / ' + total);
  bind('inpTxt', S.inputIdx + ' / ' + total);
}
const BASE_TITLE = document.title;
function renderAll(){
  document.title = S.score > 0 ? S.score + ' pts | ' + BASE_TITLE : BASE_TITLE;
  bind('score', S.score);
  bind('level', S.level);
  bind('round', S.round);
  bind('best', Math.max(store.best[S.diff], S.score));
  bind('diff', DIFFS[S.diff].label);
  $('#tile-diff').dataset.d = S.diff;
  updateProgress();
}
function renderCareer(){
  const s = store.stats;
  bind('c-games', s.games); bind('c-level', s.bestLevel); bind('c-long', s.longest); bind('c-rounds', s.rounds);
  bind('c-acc', s.presses ? Math.round(s.correct / s.presses * 100) + '%' : '—');
  bind('c-total', s.total.toLocaleString());
  bind('b-easy', store.best.easy); bind('b-medium', store.best.medium); bind('b-hard', store.best.hard);
}

/* ---------- pads ---------- */
const litTimers = [];
function light(i, on){ pads[i].classList.toggle('lit', on); }
function flash(i, ms){ clearTimeout(litTimers[i]); light(i, true); litTimers[i] = setTimeout(() => light(i, false), ms); }
function clearLit(){ litTimers.forEach(clearTimeout); pads.forEach(p => p.classList.remove('lit', 'wrong')); deck.classList.remove('shake'); }

/* ---------- game flow ---------- */
function commitBest(){
  if (S.score > store.best[S.gameDiff]) { store.best[S.gameDiff] = S.score; save(); renderCareer(); }
}
function resetSession(){
  S.token++;
  Object.assign(S, { seq:[], inputIdx:0, seqShown:0, round:0, level:1, score:0, bestToast:false, paused:false });
  pauseOv.hidden = true; levelupEl.hidden = true;
  clearLit();
  setState('idle');
  hub('READY', 'Press start', 'idle');
  renderAll();
}
function startGame(){
  ensureAudio();
  commitBest();
  const t = ++S.token;
  S.paused = false; pauseOv.hidden = true; levelupEl.hidden = true;
  clearLit();
  Object.assign(S, { seq:[], inputIdx:0, seqShown:0, round:0, level:1, score:0, bestToast:false, gameDiff:S.diff, startBest:store.best[S.diff] });
  closeModal($('#m-over'), true);
  renderAll();
  run(async () => {
    setState('countdown');
    for (const n of [3, 2, 1]) { hub(String(n), 'Get ready', 'count'); sfx('tick'); await wait(800, t); }
    hub('GO', '', 'go'); sfx('go'); await wait(450, t);
    await nextRound(t);
  });
}
async function nextRound(t){
  S.round++;
  const lv = levelFor(S.round);
  if (lv > S.level) {
    S.level = lv; renderAll(); showLevelUp(lv); sfx('level');
    hub('LEVEL ' + lv, 'Speed up', 'level');
    await wait(1500, t);
    levelupEl.hidden = true;
  }
  S.seq.push(Math.floor(Math.random() * 4));
  renderAll();
  await playSequence(t);
}
async function playSequence(t){
  setState('watch');
  S.seqShown = 0; S.inputIdx = 0; updateProgress();
  hub('WATCH', 'Memorize', 'watch');
  await wait(650, t);
  const d = DIFFS[S.diff], k = Math.max(.5, 1 - (S.level - 1) * .08);
  const on = Math.max(170, d.on * k), gap = Math.max(70, d.gap * k);
  for (let i = 0; i < S.seq.length; i++) {
    const p = S.seq[i];
    light(p, true); playPad(p, on * .96 / 1000 * 1000);
    S.seqShown = i + 1; updateProgress();
    await wait(on, t);
    light(p, false);
    await wait(gap, t);
  }
  S.inputIdx = 0;
  setState('input');
  hub('0/' + S.seq.length, 'Your turn', 'input');
  updateProgress();
}
function handlePress(i){
  ensureAudio();
  if (S.paused) return;
  if (S.state === 'idle' || S.state === 'over') { playPad(i, 320); flash(i, 260); return; }
  if (S.state !== 'input') return;
  playPad(i, 320); flash(i, 260);
  store.stats.presses++;
  if (i === S.seq[S.inputIdx]) {
    store.stats.correct++;
    S.inputIdx++;
    updateProgress();
    hub(S.inputIdx + '/' + S.seq.length, 'Your turn', 'input');
    if (S.inputIdx === S.seq.length) run(roundComplete);
  } else {
    save();
    run(() => wrongPress(i));
  }
  renderCareer();
}
async function roundComplete(){
  const t = S.token;
  setState('busy');
  const pts = roundPoints(S.seq.length, DIFFS[S.diff].mult, S.level);
  S.score += pts; store.stats.rounds++; save();
  renderAll(); renderCareer();
  bump($('#v-score'));
  if (S.startBest > 0 && S.score > S.startBest && !S.bestToast) { S.bestToast = true; toast('New personal best!', 'gold'); }
  hub('CLEAR', '+' + pts, 'win');
  floatScore(pts);
  await wait(450, t);
  sfx('win');
  await wait(750, t);
  await nextRound(t);
}
async function wrongPress(i){
  const t = S.token;
  try { if (navigator.vibrate) navigator.vibrate([120, 60, 180]); } catch (e) {}
  setState('busy');
  clearTimeout(litTimers[i]);
  pads[i].classList.add('wrong');
  deck.classList.remove('shake'); void deck.offsetWidth; deck.classList.add('shake');
  hub('MISS', 'Wrong pad', 'bad');
  sfx('bad');
  const expected = S.seq[S.inputIdx];
  await wait(750, t);
  pads[i].classList.remove('wrong');
  light(expected, true);
  hub('IT WAS', PADS[expected].name, 'bad');
  await wait(800, t);
  light(expected, false);
  await wait(200, t);
  gameOver();
}
function countUp(el, to){
  if (reduce || to === 0) { el.textContent = to; return; }
  const t0 = performance.now();
  (function f(now){
    const p = Math.min(1, (now - t0) / 800);
    el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(f);
  })(t0);
}
function gameOver(){
  clearLit();
  setState('over');
  const completed = Math.max(0, S.round - 1);
  const isNew = S.score > S.startBest && S.score > 0;
  store.stats.games++; store.stats.total += S.score;
  store.stats.bestLevel = Math.max(store.stats.bestLevel, S.level);
  store.stats.longest = Math.max(store.stats.longest, completed);
  commitBest(); save();
  renderAll(); renderCareer();
  hub('GAME OVER', S.score + ' pts', 'bad');
  $('#go-badge').hidden = !isNew;
  $('#go-level').textContent = S.level;
  $('#go-round').textContent = S.round;
  $('#go-seq').textContent = completed;
  $('#go-best').textContent = store.best[S.gameDiff];
  countUp($('#go-score'), S.score);
  openModal($('#m-over'), $('#go-again'));
}
function restart(){
  if (S.state === 'idle') return;
  commitBest(); save();
  startGame();
}
function pause(){
  if (S.paused || ACTIVE.indexOf(S.state) < 0) return;
  S.paused = true;
  try { if (ctx) ctx.suspend(); } catch (e) {}
  pauseOv.hidden = false;
  syncButtons();
  $('#btn-resume2').focus({ preventScroll:true });
}
function resume(){
  if (!S.paused) return;
  S.paused = false;
  try { if (ctx) ctx.resume(); } catch (e) {}
  pauseOv.hidden = true;
  syncButtons();
  btnPause.focus({ preventScroll:true });
}
function replay(){
  if (S.state !== 'input' || S.paused) return;
  const t = S.token;
  run(() => playSequence(t));
}
function setDiff(d){
  if (!(S.state === 'idle' || S.state === 'over') || !DIFFS[d]) return;
  commitBest();
  S.diff = d; S.gameDiff = d; store.diff = d; save();
  resetSession();
}

/* ---------- modals ---------- */
let lastFocus = null, openModalEl = null;
function openModal(el, focusEl){
  lastFocus = document.activeElement;
  openModalEl = el; el.hidden = false;
  (focusEl || el.querySelector('button')).focus({ preventScroll:true });
}
function closeModal(el, silent){
  if (!el || el.hidden) return;
  el.hidden = true;
  if (openModalEl === el) openModalEl = null;
  if (!silent && lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll:true }); } catch (e) {} }
}
function trapTab(e){
  if (e.key !== 'Tab' || !openModalEl) return;
  const f = Array.from(openModalEl.querySelectorAll('button:not([disabled])'));
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

/* ---------- events ---------- */
pads.forEach((p, i) => {
  p.addEventListener('pointerdown', e => { if (e.button > 0) return; e.preventDefault(); handlePress(i); });
  p.addEventListener('click', e => { if (e.detail === 0) handlePress(i); });
});
btnStart.addEventListener('click', startGame);
btnPause.addEventListener('click', () => S.paused ? resume() : pause());
$('#btn-resume2').addEventListener('click', resume);
btnReplay.addEventListener('click', replay);
btnRestart.addEventListener('click', restart);
$('#go-again').addEventListener('click', startGame);
diffBtns.forEach(b => b.addEventListener('click', () => setDiff(b.dataset.d)));
$('#btn-sound').addEventListener('click', () => { ensureAudio(); setSound(!store.sound, true); });
$('#btn-help').addEventListener('click', () => { pause(); openModal($('#m-help')); });
$$('.modal').forEach(m => {
  m.addEventListener('pointerdown', e => { if (e.target === m) closeModal(m); });
  m.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => closeModal(m)));
});
let resetArmed = false, resetT;
$('#btn-reset').addEventListener('click', e => {
  const b = e.currentTarget;
  if (!resetArmed) {
    resetArmed = true; b.textContent = 'Tap again to erase all statistics and best scores';
    resetT = setTimeout(() => { resetArmed = false; b.textContent = 'Reset statistics'; }, 3500);
    return;
  }
  clearTimeout(resetT); resetArmed = false; b.textContent = 'Reset statistics';
  const d = defaults();
  store.best = d.best; store.stats = d.stats; save();
  S.startBest = 0; renderAll(); renderCareer();
  toast('Statistics reset');
});
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (openModalEl) {
    if (e.key === 'Escape') closeModal(openModalEl);
    else trapTab(e);
    return;
  }
  if (e.repeat) return;
  if (e.key.length === 1 && '1234'.indexOf(e.key) > -1) { handlePress('1234'.indexOf(e.key)); return; }
  if (e.key === 'p' || e.key === 'P') { if (S.paused) resume(); else pause(); }
  if (e.key === 'r' || e.key === 'R') replay();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

/* ---------- ambient particles ---------- */
(function particles(){
  const cv = $('#fx'), c = cv.getContext('2d');
  if (!c) return;
  const cols = ['#22e6ff', '#a45bff', '#3b82ff', '#ff3d5a', '#2bff88', '#ffd23f'];
  let W = 0, H = 0, parts = [];
  function size(){
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.max(24, Math.min(70, Math.round(W * H / 24000)));
    parts = Array.from({ length:n }, () => ({
      x:Math.random() * W, y:Math.random() * H, r:Math.random() * 2 + .6,
      vx:(Math.random() - .5) * .25, vy:-(Math.random() * .3 + .08),
      a:Math.random() * .5 + .2, col:cols[Math.floor(Math.random() * cols.length)], ph:Math.random() * 6.28
    }));
  }
  function draw(time){
    c.clearRect(0, 0, W, H);
    for (const p of parts) {
      if (!reduce) { p.x += p.vx; p.y += p.vy; }
      if (p.y < -10) { p.y = H + 10; p.x = Math.random() * W; }
      if (p.x < -10) p.x = W + 10; else if (p.x > W + 10) p.x = -10;
      const tw = reduce ? 1 : .7 + .3 * Math.sin(time / 900 + p.ph);
      c.globalAlpha = p.a * tw * .35; c.fillStyle = p.col;
      c.beginPath(); c.arc(p.x, p.y, p.r * 4, 0, 6.2832); c.fill();
      c.globalAlpha = p.a * tw; c.beginPath(); c.arc(p.x, p.y, p.r, 0, 6.2832); c.fill();
    }
    c.globalAlpha = 1;
    if (!reduce) requestAnimationFrame(draw);
  }
  size(); requestAnimationFrame(draw);
  window.addEventListener('resize', () => { size(); if (reduce) requestAnimationFrame(draw); });
})();

/* ---------- init ---------- */
setSound(store.sound, false);
resetSession();
renderCareer();
})();
