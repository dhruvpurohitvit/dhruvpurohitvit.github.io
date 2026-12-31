// Page controls: chapters, tour, dialogs. The 3D world is loaded afterwards and only listens to `state`.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const TOUR_SECONDS = 10, INTRO_SECONDS = 17; // the tour scrolls through one chapter in this time
const DIVE = 0.78, HOLD = 0.5; // the part of a chapter's scroll before the view leaves it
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
const world3d = () => window.world3d;

// ---- words in space ----
const panels = chapters.map(c => $('.panel', c));
const beatBoxes = $$('.beat');
const beatsAt = [null, [0.11, 0.34], [0.35, 0.58], [0.73, 1.0]];
const writers = $$('.chapter:not(#intro) .story, .beat p').map(el => {
  const text = el.textContent, seen = document.createElement('span'), rest = document.createElement('span'), caret = document.createElement('i');
  caret.className = 'caret'; rest.className = 'rest-of';
  if (!calm) el.replaceChildren(seen, caret, rest); // the unwritten part keeps its room, so nothing jumps
  let was = -1;
  const w = { el, text, count: 0, write(n) {
    n = Math.max(0, Math.min(text.length, Math.round(n)));
    if (calm || n === was) return;
    was = n; seen.textContent = text.slice(0, n); rest.textContent = text.slice(n); caret.style.display = n && n < text.length ? '' : 'none';
  } };
  w.write(0);
  return w;
});
const writerOf = el => writers.find(w => w.el === el);
const clamp = v => Math.min(1, Math.max(0, v));
let clockBefore = 0;
/** Stands the words beside the camera's way. d is the way to (below 0) or past (above 0) a chapter. */
function place(position, arc, orbit, step) {
  const now = performance.now(), dt = step || Math.min(0.1, (now - clockBefore) / 1000), narrow = innerWidth <= 760;
  clockBefore = now;
  if (calm) { panels.forEach((p, i) => { const on = Math.round(position) === i; p.style.opacity = +on; p.style.visibility = on ? 'visible' : 'hidden'; }); return; }
  panels.forEach((p, i) => {
    const side = i % 2 ? 1 : -1;
    let d = position - i;
    if (i === 0) d = position > last ? position - last - 1 : d + clamp(orbit / 0.1) * 0.5;
    const come = clamp((d + 0.42) / 0.36), go = clamp(d / 0.3), shown = smooth(come) * (1 - smooth(go * 1.15)), walk = i ? arc * (Math.abs(d) < 0.5 ? 1 : 0) : 0;
    const style = p.style;
    if (shown < 0.004) { if (style.visibility !== 'hidden') { style.visibility = 'hidden'; style.opacity = 0; } const w = writerOf($('.story', p)); if (w) { w.count = 0; w.write(0); } return; }
    const lift = state.lift || 0, sky = i % 2 ? -1 : 1; // words come up from below, the next ones down from above
    const y = sky * ((1 - smooth(come)) ** 2 * 380 - go * go * 420) + (i ? sky * (0.5 - walk) * 46 : 0) + lift * 34;
    const far = (1 - smooth(come)) * -900 + go * go * 620 + (walk - 0.5) * 70;
    const turn = side * (narrow ? 0.35 : 1) * (-8 + 5 * walk + (1 - smooth(come)) * 34 - go * 62);
    const x = side * (narrow ? 0.2 : 1) * ((1 - smooth(come)) * -260 + go * go * 420);
    style.visibility = 'visible';
    style.opacity = shown.toFixed(3);
    style.transformOrigin = side < 0 ? '0 50%' : '100% 50%';
    style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${far.toFixed(1)}px) rotateX(${(-lift * 9 - sky * (1 - smooth(come)) * 26 + sky * go * 24).toFixed(2)}deg) rotateY(${turn.toFixed(2)}deg)`;
    const w = writerOf($('.story', p));
    if (w && come > 0.75) { w.count += dt * 46; w.write(w.count); }
  });
  beatBoxes.forEach((b, k) => {
    if (!beatsAt[k]) return;
    const [from, to] = beatsAt[k], v = (orbit - from) / (to - from), out = Math.max(clamp(position / 0.22), k === 3 ? 0 : clamp((v - 0.8) / 0.2));
    const shown = position > 1 || v <= 0 || v > 1.001 ? 0 : smooth(v / 0.12) * (1 - smooth(out)), side = k === 2 ? 1 : -1;
    b.style.visibility = shown < 0.004 ? 'hidden' : 'visible';
    b.style.opacity = shown.toFixed(3);
    b.style.transformOrigin = side < 0 ? '0 50%' : '100% 50%';
    b.style.transform = `translateY(${narrow ? 0 : -50}%) translate3d(${(out * side * 260).toFixed(1)}px,${((0.5 - v) * 90 + (state.lift || 0) * 34).toFixed(1)}px,${((v - 1) * 160 + out * 420).toFixed(1)}px) rotateY(${(side * (narrow ? 0.4 : 1) * (26 - 40 * v - 34 * out)).toFixed(2)}deg)`;
    const w = writerOf($('p', b));
    w.write(clamp((v - 0.04) / 0.34) * w.text.length);
  });
  if (position > last + 0.997 && scrollY > 0) round(0);
}
state.place = place;
state.takeOver = () => takeOver(); // also for a click that comes without a pointer, as from a screen reader
/** The opening has flown into the lens: the page follows to the chapter without scrolling through the intro. */
state.arrive = i => {
  selfScrollUntil = performance.now() + 400;
  scrollTo({ top: chapters[i].offsetTop + 1, behavior: 'instant' });
  readScroll();
};
/** From the end to the beginning, or back. Both pictures are the same, so nobody sees the seam. */
function round(top) {
  selfScrollUntil = performance.now() + 250;
  scrollTo({ top, behavior: 'instant' });
  readScroll();
  world3d()?.snap();
}
addEventListener('wheel', e => { if (!calm && e.deltaY < 0 && scrollY <= 0 && !$('dialog[open]') && world3d()) { const h = chapters[last].offsetHeight - innerHeight; round(chapters[last].offsetTop + h * 0.86); } }, { passive: true });

function readScroll() {
  const i = Math.max(0, chapters.findLastIndex(c => c.offsetTop <= scrollY + 2));
  const f = (scrollY - chapters[i].offsetTop) / chapters[i].offsetHeight;
  const stay = i ? HOLD : DIVE;
  if (i === last) { // after the last chapter the way leads back to the first picture, so the journey has no end
    const room = 1 - innerHeight / chapters[i].offsetHeight;
    state.position = calm || room <= 0.05 ? last : last + smooth((f / room - 0.4) / 0.6);
  } else state.position = i + smooth((f - stay) / (1 - stay));
  const walk = calm ? 0 : Math.min(1, Math.max(0, f / stay));
  // a jump by button goes straight to its place, without racing through the whole walk
  if (i === 0) { if (touring || performance.now() > selfScrollUntil || f < 0.01) state.orbit = walk; } else state.arc = i === last ? 0 : walk;
  $('#bar').style.setProperty('--pos', state.position.toFixed(3)); // only here: on the whole page it would restyle everything
  if (!world3d()) place(state.position, state.arc, state.orbit);
  const now = Math.round(state.position) % (last + 1);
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
  const top = chapters[target].offsetTop;
  if (!calm && state.chapter > 0 && target > 0 && Math.abs(target - state.chapter) === 1) return fly(top, 2400); // one room on: a flight, not a jump
  flight = 0;
  scrollTo({ top, behavior: calm ? 'instant' : 'smooth' });
}
let flightTop = -9;
let flight = 0; // a new flight, or the visitor's hand, ends the one before
function fly(top, ms) {
  const mine = flight = performance.now(), from = scrollY;
  const step = now => {
    if (flight !== mine) return;
    const t = Math.min(1, Math.max(0, (now - mine) / ms));
    selfScrollUntil = performance.now() + 300;
    scrollTo({ top: from + (top - from) * (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2), behavior: 'instant' });
    flightTop = scrollY;
    if (t < 1) requestAnimationFrame(step); else flight = 0;
  };
  requestAnimationFrame(step);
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
  flight = 0;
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
let rideTop = -9; // where the tour itself put the page
let ride = -1, rideTime = 0, rideBefore = 0;
function glide(ms) {
  requestAnimationFrame(glide);
  const dt = Math.min(0.3, (ms - rideBefore) / 1000); // keeps real time down to about 3 frames a second
  rideBefore = ms;
  if (!touring || calm || document.hidden || $('dialog[open]')) { ride = -1; return; }
  if (ride < 0) {
    ride = Math.max(0, chapters.findLastIndex(c => c.offsetTop <= scrollY + 2));
    rideTime = (scrollY - chapters[ride].offsetTop) / chapters[ride].offsetHeight;
  }
  if (ride === last) return;
  rideTime += dt / (ride ? TOUR_SECONDS : INTRO_SECONDS);
  if (rideTime >= 1) { ride++; rideTime = 0; elapsed = 0; }
  scrollTo({ top: chapters[ride].offsetTop + chapters[ride].offsetHeight * rideTime + 1, behavior: 'instant' });
  rideTop = scrollY;
}
requestAnimationFrame(glide);

// ---- input ----
let wasTouring = false;
addEventListener('pointermove', () => (idle = 0), { passive: true });
addEventListener('pointerdown', () => { wasTouring = touring; takeOver(); }, { passive: true, capture: true });
addEventListener('wheel', takeOver, { passive: true });
addEventListener('touchmove', takeOver, { passive: true });

// two fingers: spreading them goes one room further in, closing them goes one room back
let pinch = null;
const apart = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
addEventListener('touchstart', e => { if (e.touches.length === 2 && !$('dialog[open]')) pinch = { from: apart(e.touches), by: 1, zoom: world3d()?.toys.zoom ?? 1 }; }, { passive: true });
addEventListener('touchmove', e => { if (pinch && e.touches.length === 2) pinch.by = apart(e.touches) / pinch.from; }, { passive: true });
addEventListener('touchcancel', () => (pinch = null), { passive: true });
addEventListener('touchend', e => {
  if (!pinch || e.touches.length) return;
  const { by, zoom } = pinch;
  pinch = null;
  if (state.chapter === 0) { if (zoom / by < 0.42) world3d() ? state.open(1) : goTo(1); } // closer than the camera allows: go into the lens
  else if (by > 1.3) step(1);
  else if (by < 0.77) step(-1);
}, { passive: true });
addEventListener('scroll', () => {
  readScroll();
  if (performance.now() > selfScrollUntil && !(flight && Math.abs(scrollY - flightTop) < 4) && !(touring && !calm && Math.abs(scrollY - rideTop) < 4)) takeOver(); // for example the scrollbar
}, { passive: true });
addEventListener('resize', readScroll);

addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || $('dialog[open]')) return;
  if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('button, a, video')) wasTouring = touring;
  takeOver();
  if (state.chapter === 0 && world3d()) {
    if (e.key === 'Escape') return state.shut();
    if (e.key === 'Enter' && !e.target.closest('button, a, video')) return state.open(1);
    if (e.shiftKey && e.key.startsWith('Arrow')) { e.preventDefault(); return world3d().toys.nudge(e.key); }
  }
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

import('./sound.js').then(s => { state.sound = s.sound($('#sound')); document.addEventListener('click', e => { if (e.target.closest('button:not(#sound, #spot-shutter, #spot-dial, #spot-photos, #spot-lens), a')) state.sound.play('tick'); }); }).catch(console.error);
import('./hud.js').then(h => h.settle()).catch(console.error);
import('./world.js').then(w => w.start(state)).catch(err => {
  console.error(err);
  location.replace('quick.html');
});
