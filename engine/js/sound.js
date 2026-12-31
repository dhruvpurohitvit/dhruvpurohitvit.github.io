// All sounds are made here with the Web Audio API: no files, no licences. Silent until the visitor turns them on.
const KEY = 'sound';
const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const vary = k => 1 + (Math.random() * 2 - 1) * k; // so that nothing sounds the same twice

export function sound(button) {
  let ctx = null, out = null, noise = null, wind = null, on = false;
  const last = {};

  function build() {
    ctx = new AudioContext();
    const squeeze = ctx.createDynamicsCompressor();
    squeeze.threshold.value = -16; squeeze.ratio.value = 5;
    out = ctx.createGain();
    out.gain.value = 0;
    // a small room: short, dark reflections
    const room = ctx.createConvolver(), wet = ctx.createGain(), n = ctx.sampleRate * 0.55, tail = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = tail.getChannelData(c); let low = 0; for (let i = 0; i < n; i++) { low += ((Math.random() * 2 - 1) - low) * 0.35; d[i] = low * (1 - i / n) ** 4; } }
    room.buffer = tail; wet.gain.value = 0.22;
    out.connect(squeeze); out.connect(room); room.connect(wet); wet.connect(squeeze); squeeze.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // moving air: louder and brighter with the speed of the camera, and a very quiet room when nothing moves
    const air = ctx.createBufferSource(), band = ctx.createBiquadFilter(), level = ctx.createGain();
    air.buffer = noise; air.loop = true; band.type = 'lowpass'; band.frequency.value = 180; band.Q.value = 0.4; level.gain.value = 0.012;
    air.connect(band); band.connect(level); level.connect(out); air.start();
    wind = { band, level };
  }
  /** A burst of filtered noise: the body of every click, scrape and slap. */
  function hit(at, { type = 'bandpass', from = 2000, to = from, q = 1, long = 0.03, rise = 0.001, gain = 0.3, pan = 0 }) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner();
    s.buffer = noise; f.type = type; f.Q.value = q; p.pan.value = pan;
    f.frequency.setValueAtTime(from, at); f.frequency.exponentialRampToValueAtTime(to, at + long);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + rise); g.gain.exponentialRampToValueAtTime(0.0001, at + rise + long);
    s.connect(f); f.connect(g); g.connect(p); p.connect(out);
    s.start(at, Math.random() * 1.5, rise + long + 0.05);
  }
  /** A short falling tone: the weight behind a click, or the ring of metal. */
  function tone(at, { from = 200, to = from, long = 0.08, gain = 0.2, type = 'sine', pan = 0 }) {
    const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
    o.type = type; p.pan.value = pan;
    o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + long);
    g.gain.setValueAtTime(gain, at); g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    o.connect(g); g.connect(p); p.connect(out);
    o.start(at); o.stop(at + long + 0.02);
  }
  const click = (at, v = 1, pan = 0) => { const k = vary(0.12); hit(at, { from: 3600 * k, q: 1.6, long: 0.012, gain: 0.32 * v, pan }); tone(at, { from: 1250 * k, to: 700 * k, long: 0.022, gain: 0.07 * v, pan }); tone(at, { from: 170 * k, to: 90, long: 0.045, gain: 0.16 * v, pan }); };

  const sounds = {
    tick: at => click(at, 0.38),
    dial: at => { click(at, 0.7, 0.3); click(at + 0.055, 0.45, 0.3); },
    // mirror up, first curtain, second curtain, mirror down
    shutter: at => {
      const k = vary(0.06);
      click(at, 0.9); tone(at, { from: 150 * k, to: 60, long: 0.07, gain: 0.45 });
      hit(at + 0.018, { from: 2600 * k, to: 1300, q: 0.7, long: 0.04, gain: 0.42 });
      hit(at + 0.085, { from: 3100 * k, to: 1700, q: 0.8, long: 0.03, gain: 0.34 });
      tone(at + 0.09, { from: 120 * k, to: 55, long: 0.08, gain: 0.36 }); click(at + 0.105, 0.6);
    },
    // the bayonet turns, then the glass slides out one group after the other
    open: at => {
      hit(at, { from: 700, to: 1500, q: 3, long: 0.22, rise: 0.05, gain: 0.10, pan: -0.1 }); click(at + 0.24, 0.8);
      for (let i = 0; i < 6; i++) { const t = at + 0.3 + i * 0.085 * vary(0.1); hit(t, { from: 900 + i * 160, to: 2200 + i * 180, q: 2.4, long: 0.16, rise: 0.04, gain: 0.055, pan: -0.5 + i * 0.16 }); click(t + 0.17, 0.26, -0.5 + i * 0.16); }
    },
    snap: at => { click(at, 1); tone(at, { from: 210, to: 70, long: 0.12, gain: 0.5 }); tone(at + 0.004, { from: 2350 * vary(0.03), to: 2300, long: 0.16, gain: 0.018 }); },
    gate: at => { for (let i = 0; i < 5; i++) hit(at + i * 0.018, { from: 2400 + i * 420, to: 3800 + i * 380, q: 5, long: 0.05, gain: 0.06, pan: -0.4 + i * 0.2 }); },
    // three plucked strings, a little apart
    string: at => { const k = vary(0.08); [196, 247, 294].forEach((f, i) => { tone(at + i * 0.028, { from: f * k * 1.01, to: f * k, long: 0.5, gain: 0.075, type: 'triangle', pan: -0.3 + i * 0.3 }); hit(at + i * 0.028, { from: 2600, q: 2, long: 0.012, gain: 0.05 }); }); },
    mug: at => { const k = vary(0.05); for (const [d, v] of [[0, 1], [0.21, 0.45], [0.33, 0.2]]) { tone(at + d, { from: 1840 * k, to: 1820 * k, long: 0.16, gain: 0.07 * v, pan: 0.4 }); tone(at + d, { from: 3170 * k, long: 0.09, gain: 0.035 * v, pan: 0.4 }); tone(at + d, { from: 230, to: 150, long: 0.05, gain: 0.22 * v, pan: 0.4 }); } },
    pencil: at => { for (let i = 0; i < 9; i++) hit(at + i * 0.115 * vary(0.12), { from: 3000 * vary(0.2), to: 4600 * vary(0.2), q: 1.4, long: 0.08, rise: 0.02, gain: 0.045 * vary(0.3) }); },
    paper: at => { hit(at, { type: 'highpass', from: 2600, to: 5200, q: 0.5, long: 0.13, rise: 0.03, gain: 0.07 }); hit(at + 0.09, { type: 'highpass', from: 4200, to: 3000, q: 0.5, long: 0.07, rise: 0.02, gain: 0.05 }); },
  };

  function set(next, keep = true) {
    on = next;
    if (on && !ctx) build();
    button.setAttribute('aria-pressed', on);
    if (keep) try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private window */ }
    if (!ctx) return;
    if (on) ctx.resume();
    out.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.06);
  }
  const api = {
    get on() { return on; }, get running() { return ctx?.state === 'running'; }, played: [],
    play(name) {
      if (!on || !ctx || document.hidden) return;
      const now = ctx.currentTime;
      if (now - (last[name] ?? -9) < 0.05) return;
      last[name] = now;
      api.played.push(name); if (api.played.length > 20) api.played.shift();
      sounds[name](now + 0.002);
    },
    /** speed 0 to 1: how fast the camera flies. */
    air(speed) {
      if (!on || !ctx) return;
      wind.level.gain.setTargetAtTime(0.012 + 0.16 * speed, ctx.currentTime, 0.12);
      wind.band.frequency.setTargetAtTime(180 + 1500 * speed, ctx.currentTime, 0.12);
    },
  };
  button.hidden = false;
  button.addEventListener('click', () => { set(!on); api.play('tick'); });
  document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : on && ctx.resume(); });
  // a returning visitor who had turned it on: browsers still need one click or key first
  if (saved() === 'on') { const wake = e => { ['pointerup', 'keydown'].forEach(n => removeEventListener(n, wake, true)); if (!button.contains(e.target)) set(true, false); }; ['pointerup', 'keydown'].forEach(n => addEventListener(n, wake, true)); }
  return api;
}
