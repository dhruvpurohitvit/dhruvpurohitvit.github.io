// The viewfinder: live camera readouts, and the numbers in a panel that settle when its chapter arrives.
// const h = hud(document); each frame: h.update({ position, chapter, focus, aperture, fov, time, calm })
// focus in metres, aperture as an f-number (or the 0 to 1 blur strength), fov vertical in degrees, time in seconds. Any of them may be missing.
const ISO = [100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200];
const SPEED = [30, 40, 50, 60, 80, 100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000];
const STOP = [1.2, 1.4, 1.8, 2, 2.2, 2.5, 2.8, 3.2, 3.5, 4, 4.5, 5, 5.6, 6.3, 7.1, 8, 9, 10, 11, 13, 16, 22];
const LIGHT = [1600, 640, 800, 1000, 400, 320, 500, 640, 1250]; // ISO for each chapter's light
const near = (list, v) => list.reduce((a, b) => (Math.abs(Math.log(b / v)) < Math.abs(Math.log(a / v)) ? b : a));
const two = n => String(Math.floor(n)).padStart(2, '0');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function decode(el) {
  const text = el.dataset.text || (el.dataset.text = el.textContent);
  const start = performance.now(), ms = 850;
  const run = (el.run = {});
  const step = now => {
    if (el.run !== run) return;
    const k = clamp((now - start) / ms, 0, 1);
    const fixed = Math.floor(k * (text.length + 1)); // digits lock from left to right
    el.textContent = k === 1 ? text : [...text].map((c, i) => (i >= fixed && /\d/.test(c) ? Math.floor(Math.random() * 10) : c)).join('');
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function hud(root = document) {
  const doc = root.ownerDocument || root;
  const box = root.id === 'hud' ? root : root.querySelector('#hud');
  const out = Object.fromEntries([...box.querySelectorAll('[data-hud]')].map(e => [e.dataset.hud, e]));
  const af = [...box.querySelectorAll('.af i')];
  const ev = box.querySelector('.ev i');
  const was = {};
  const write = (k, v) => { if (was[k] !== v) out[k].textContent = was[k] = v; };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (!still) for (const c of doc.querySelectorAll('.chapter')) {
    const big = c.querySelector('[data-decode]');
    if (!big) continue;
    let on = c.classList.contains('now');
    new MutationObserver(() => {
      const now = c.classList.contains('now');
      if (now && !on) decode(big);
      on = now;
    }).observe(c, { attributes: true, attributeFilter: ['class'] });
  }

  return {
    update({ position = 0, focus = 0.45, aperture = 2.8, fov = 27, time = 0, calm = still } = {}) {
      const i = clamp(Math.floor(position), 0, LIGHT.length - 1), t = clamp(position - i, 0, 1);
      const light = LIGHT[i] + (LIGHT[Math.min(i + 1, LIGHT.length - 1)] - LIGHT[i]) * t;
      const f = clamp(aperture > 0 && aperture < 1 ? 1.4 / aperture : aperture || 2.8, 1.2, 22); // below 1 it is the lens blur strength
      const iso = near(ISO, light);
      const exact = 125 * (light / 800) * (2.8 / f) ** 2;
      const speed = near(SPEED, exact);
      write('shutter', `1/${speed}`);
      write('f', `f/${near(STOP, f)}`);
      write('iso', String(iso));
      write('focal', `${Math.round(clamp(12 / Math.tan((fov * Math.PI) / 360), 8, 400))} mm`);
      write('dist', focus > 50 ? '∞' : `${focus.toFixed(focus < 10 ? 2 : 1)} m`);
      if (!calm) write('tc', `${two(time / 3600)}:${two((time / 60) % 60)}:${two(time % 60)}:${two((time % 1) * 24)}`);
      // the needle shows what is left after rounding to real camera steps, so it moves when the light does
      const off = clamp(Math.log2(speed / exact) + Math.sin(Math.PI * t) * 0.9, -2, 2).toFixed(2);
      if (was.ev !== off) ev.style.setProperty('--ev', (was.ev = off));
      const point = [4, 5, 1, 3, 7, 4, 2, 6, 4][clamp(Math.round(position), 0, 8)];
      if (was.af !== point) { af[was.af]?.classList.remove('on'); af[point].classList.add('on'); was.af = point; }
      const lock = Math.abs(position - Math.round(position)) < 0.06;
      if (was.lock !== lock) box.classList.toggle('locked', (was.lock = lock));
    },
  };
}
