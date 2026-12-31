// Page controls: chapters, tour, dialogs. The 3D world is loaded afterwards and only listens to `state`.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const TOUR_SECONDS = 9, INTRO_SECONDS = 17; // the tour scrolls through one chapter in this time
const DIVE = 0.78, HOLD = 0.55; // the part of a chapter's scroll before the view leaves it
const IDLE_SECONDS = 5;

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const chapters = $$('.chapter');
const links = $$('#bar a');
const names = links.map(a => $('span', a).textContent);
const last = chapters.length - 1;
const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

// position: 0 to 8, whole numbers while a chapter is being read
// orbit: 0 to 1, the walk round the camera on the desk. arc: 0 to 1, the walk inside one room
const state = { position: 0, orbit: 0, arc: 0, chapter: -1, calm, paused: false, go: i => goTo(i) };

let target = 0;
let selfScrollUntil = 0;
let touring = false;
function readScroll() {
  const i = Math.max(0, chapters.findLastIndex(c => c.offsetTop <= scrollY + 2));
  const f = (scrollY - chapters[i].offsetTop) / chapters[i].offsetHeight;
  const stay = i ? HOLD : DIVE;
  state.position = i === last ? last : i + smooth((f - stay) / (1 - stay));
  const walk = calm ? 0 : Math.min(1, Math.max(0, f / stay));
  // a jump by button goes straight to its place, without racing through the whole walk
  if (i === 0) { if (touring || performance.now() > selfScrollUntil || f < 0.01) state.orbit = walk; } else state.arc = i === last ? 0 : walk;
  document.documentElement.style.setProperty('--pos', state.position.toFixed(3));
  const beat = i || calm || (performance.now() < selfScrollUntil && !touring) ? 0 : walk < 0.1 ? 0 : walk < 0.33 ? 1 : walk < 0.56 ? 2 : walk < 0.72 || f > 0.83 ? -1 : 3;
  $$('.beat').forEach(b => b.classList.toggle('on', +b.dataset.beat === beat && beat > 0));
  $('#intro .panel').classList.toggle('away', beat !== 0);
  const now = Math.round(state.position);
  if (now === state.chapter) return;
  state.chapter = now;
  chapters.forEach((c, k) => c.classList.toggle('now', k === now));
  links.forEach((a, k) => (k === now ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current')));
  $('#back').disabled = now === 0;
  $('#next').disabled = now === last;
  $('#now').textContent = `Chapter ${now + 1} of ${last + 1}: ${names[now]}`;
}

function goTo(i) {
  target = Math.min(last, Math.max(0, i));
  selfScrollUntil = performance.now() + 2500;
  scrollTo({ top: chapters[target].offsetTop, behavior: calm ? 'instant' : 'smooth' });
}
const step = d => goTo((performance.now() < selfScrollUntil ? target : state.chapter) + d);

// ---- tour ----
let touched = false; // the visitor has taken over, so the tour never starts by itself again
let elapsed = 0;
const seconds = () => (state.chapter === 0 ? INTRO_SECONDS : TOUR_SECONDS);
let idle = 0;
function setTour(on) {
  touring = state.touring = on;
  elapsed = 0;
  if (on) { const c = chapters[state.chapter]; elapsed = Math.max(0, (scrollY - c.offsetTop) / c.offsetHeight) * seconds(); }
  $('#play span').textContent = on ? 'Pause' : 'Play';
  $$('.panel [data-tour]').forEach(b => (b.textContent = on ? 'Pause tour' : 'Play tour'));
  $('#bar').style.setProperty('--done', on ? 0 : 1);
  if (on && state.chapter === last) goTo(0);
}
function takeOver() {
  touched = true;
  if (touring) setTour(false);
}
let before = performance.now();
setInterval(() => {
  const now = performance.now();
  const dt = Math.min(0.5, (now - before) / 1000);
  before = now;
  if (document.hidden || $('dialog[open]')) return;
  if (touring) {
    elapsed += dt;
    $('#bar').style.setProperty('--done', Math.min(1, elapsed / seconds()));
    if (calm || state.chapter === last) {
      if (elapsed < TOUR_SECONDS) return;
      if (state.chapter === last) return setTour(false);
      elapsed = 0;
      goTo(state.chapter + 1);
    }
  } else if (!touched && !calm && state.chapter === 0 && document.body.classList.contains('ready')) {
    idle += dt;
    if (idle >= IDLE_SECONDS) setTour(true);
  }
}, 100);

// the tour is a slow scroll, so it shows exactly what a visitor sees by scrolling
let ride = -1, rideTime = 0, rideBefore = 0;
function glide(ms) {
  requestAnimationFrame(glide);
  const dt = Math.min(0.1, (ms - rideBefore) / 1000);
  rideBefore = ms;
  if (!touring || calm || document.hidden || $('dialog[open]')) { ride = -1; return; }
  if (ride < 0) {
    ride = Math.max(0, chapters.findLastIndex(c => c.offsetTop <= scrollY + 2));
    rideTime = (scrollY - chapters[ride].offsetTop) / chapters[ride].offsetHeight;
  }
  if (ride === last) return;
  rideTime += dt / (ride ? TOUR_SECONDS : INTRO_SECONDS);
  if (rideTime >= 1) { ride++; rideTime = 0; elapsed = 0; }
  selfScrollUntil = performance.now() + 300;
  scrollTo({ top: chapters[ride].offsetTop + chapters[ride].offsetHeight * rideTime + 1, behavior: 'instant' });
}
requestAnimationFrame(glide);

// ---- input ----
let wasTouring = false;
addEventListener('pointermove', () => (idle = 0), { passive: true });
addEventListener('pointerdown', () => { wasTouring = touring; takeOver(); }, { passive: true, capture: true });
addEventListener('wheel', takeOver, { passive: true });
addEventListener('touchmove', takeOver, { passive: true });
addEventListener('scroll', () => {
  readScroll();
  if (performance.now() > selfScrollUntil) takeOver(); // for example the scrollbar
}, { passive: true });
addEventListener('resize', readScroll);

addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || $('dialog[open]')) return;
  if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('button, a, video')) wasTouring = touring;
  takeOver();
  const moves = {
    ArrowRight: () => step(1), ArrowDown: () => step(1), PageDown: () => step(1),
    ArrowLeft: () => step(-1), ArrowUp: () => step(-1), PageUp: () => step(-1),
    Home: () => goTo(0), End: () => goTo(last),
  };
  const run = moves[e.key] || (/^[1-9]$/.test(e.key) && (() => goTo(e.key - 1)));
  if (run) { e.preventDefault(); run(); }
});

document.addEventListener('click', e => {
  if (e.target.closest('[data-tour]')) {
    setTour(!wasTouring);
    wasTouring = false;
    return;
  }
  const anchor = e.target.closest('a[href^="#"]');
  if (anchor) {
    e.preventDefault();
    goTo(chapters.findIndex(c => `#${c.id}` === anchor.getAttribute('href')));
    return;
  }
  if (e.target.id === 'back') return step(-1);
  if (e.target.id === 'next') return step(1);
  if (e.target.matches('dialog')) return e.target.close(); // the dark area around the sheet
  const opener = e.target.closest('[data-open]');
  if (opener && !e.target.closest('a') && !getSelection().toString()) {
    const d = document.getElementById(opener.dataset.open);
    d.showModal();
    d.scrollTop = 0;
    state.paused = true;
  }
});
$$('dialog').forEach(d => d.addEventListener('close', () => {
  $$('video', d).forEach(v => v.pause());
  state.paused = false;
}));

const wanted = chapters.findIndex(c => `#${c.id}` === location.hash);
if (wanted > 0) goTo(wanted);
readScroll();

import('./hud.js').then(h => (state.hud = h.hud($('#hud')))).catch(console.error);
import('./world.js').then(w => w.start(state)).catch(err => {
  console.error(err);
  location.replace('quick.html');
});
