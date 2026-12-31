// The big number of a chapter runs through a few digits and settles when its chapter arrives.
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

export function settle() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const c of document.querySelectorAll('.chapter')) {
    const big = c.querySelector('[data-decode]');
    if (!big) continue;
    let on = c.classList.contains('now');
    new MutationObserver(() => {
      const now = c.classList.contains('now');
      if (now && !on) decode(big);
      on = now;
    }).observe(c, { attributes: true, attributeFilter: ['class'] });
  }
}
