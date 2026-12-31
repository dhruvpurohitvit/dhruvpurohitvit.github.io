// The page in a real browser. Needs Playwright. Run: node tests/browser.mjs [tour] (the tour takes 100 seconds)
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname } from 'node:path';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.pdf': 'application/pdf', '.woff2': 'font/woff2' };
const server = http.createServer((q, r) => {
  const f = '.' + decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html');
  if (f.includes('..') || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }).end(readFileSync(f));
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const gl = ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];
const open = async (options = {}, args = gl, path = '?tier=0') => {
  const browser = await chromium.launch({ args });
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 }, ...options });
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await page.goto(url + path);
  return page;
};
const current = page => page.$eval('#bar a[aria-current]', a => +a.textContent.trim()[0]);
const reach = (page, n) => page.waitForFunction(k => document.querySelector('#bar a[aria-current]').textContent.trim()[0] === String(k), n, { timeout: 20000 }); // without a graphics card the page stands still for up to 10 s while the 3D is prepared
const touring = page => page.$eval('#play', b => b.textContent.includes('Pause'));

const checks = {
  async 'numbers, names, buttons, keys and scroll all move'() {
    const p = await open();
    await p.click('#bar a >> nth=2'); await reach(p, 3);
    await p.click('#next'); await reach(p, 4);
    await p.click('#back'); await reach(p, 3);
    await p.keyboard.press('ArrowRight'); await reach(p, 4);
    await p.keyboard.press('7'); await reach(p, 7);
    await p.keyboard.press('ArrowLeft'); await reach(p, 6);
    await p.keyboard.press('1'); await reach(p, 1);
    await p.waitForTimeout(1200);
    for (let i = 0; i < 12 && (await current(p)) < 2; i++) { await p.mouse.wheel(0, 300); await p.waitForTimeout(120); }
    await reach(p, 2);
    assert.deepEqual(p.errors, []);
    return p;
  },
  async 'a panel opens its details, and Escape closes them'() {
    const p = await open();
    for (const [n, id] of [[2, 'sovereign'], [3, 'bear'], [4, 'pii'], [5, 'stockcast'], [6, 'nyc'], [7, 'experience'], [8, 'skills']]) {
      await p.keyboard.press(String(n)); await reach(p, n); await p.waitForTimeout(700);
      await p.click(`#${id} .panel h2`);
      assert(await p.$eval(`#d-${id}`, d => d.open), id);
      await p.keyboard.press('Escape');
      assert(!(await p.$eval(`#d-${id}`, d => d.open)), id);
    }
    return p;
  },
  async 'the camera: turn, zoom, photo, light, and into the lens'() {
    const p = await open();
    const toys = f => p.evaluate(`(t => ${f})(window.world3d.toys)`);
    await p.waitForFunction(() => document.body.classList.contains('desk'), null, { timeout: 60000 });
    await p.mouse.move(700, 120); await p.mouse.down(); await p.mouse.move(500, 160, { steps: 4 }); await p.mouse.up();
    await p.waitForFunction(() => Math.abs(window.world3d.toys.yaw) > 0.5, null, { timeout: 15000 });
    await p.click('#in');
    await p.waitForFunction(() => window.world3d.toys.zoom < 0.9, null, { timeout: 15000 });
    await p.click('#left', { force: true }); await p.click('#out');
    await p.$eval('#spot-dial', b => b.click());
    assert.equal(await toys('t.time'), 1); // it starts in the morning, then comes the golden hour
    await p.$eval('#spot-shutter', b => b.click());
    await p.waitForSelector('#held.on', { timeout: 30000 });
    assert.equal(await p.textContent('#held [data-go]'), 'Go inside Sovereign AI');
    await p.click('#held [data-go]'); await reach(p, 2);
    await p.keyboard.press('1'); await reach(p, 1);
    await p.waitForFunction(() => document.body.classList.contains('desk'), null, { timeout: 30000 });
    await p.$eval('#spot-lens', b => b.click()); await reach(p, 2);
    assert.deepEqual(p.errors, []);
    return p;
  },
  async 'the opening: play, turn round, close, open again, arrive; click and scroll give one pose'() {
    const p = await open();
    await p.waitForFunction(() => document.body.classList.contains('desk'), null, { timeout: 60000 });
    const until = (f, timeout = 30000) => p.waitForFunction(f, null, { timeout, polling: 30 });
    await p.keyboard.press('Enter');
    await until(() => world3d.T > 0.3);
    await p.keyboard.press('Escape');
    await until(() => !world3d.opening.on && world3d.T === 0);
    assert.equal(await p.evaluate(() => scrollY), 0);
    // the same moment of the timeline, once played and once scrolled
    const poses = await p.evaluate(() => {
      const w = world3d, out = [], read = () => [...w.cam.barrel.children.map(o => o.position.z), w.cam.barrel.rotation.z, w.cam.dial.position.y];
      const still = Math.sin; Math.sin = x => 0; // without the slow breath
      const hold = [document.getElementById('intro') || document.querySelector('.chapter')][0];
      for (const [t, f] of [[0, 0], [0.275, 0.72], [0.55, 0.84], [0.635, 0.92], [0.72, 1]]) {
        w.opening.on = true; w.opening.dir = 0; w.opening.t = t; w.draw(0.001); const a = read();
        w.opening.on = false; scrollTo({ top: hold.offsetTop + hold.offsetHeight * 0.78 * f, behavior: 'instant' }); dispatchEvent(new Event('scroll'));
        w.snap(); w.draw(0.001); out.push([t, w.T, Math.max(...read().map((v, i) => Math.abs(v - a[i])))]);
      }
      Math.sin = still; scrollTo({ top: 0, behavior: 'instant' }); dispatchEvent(new Event('scroll')); w.snap();
      return out;
    });
    for (const [t, scrolled, gap] of poses) assert(Math.abs(t - scrolled) < 0.004 && gap < 0.002, `t ${t}: scroll gives ${scrolled}, parts differ by ${gap}`);
    await p.waitForTimeout(400);
    await p.$eval('#spot-lens', b => b.click());
    await until(() => world3d.T > 0.2);
    assert(!(await touring(p)));
    await p.mouse.click(700, 330); // a click anywhere turns it round
    await until(() => world3d.opening.dir === -1 || !world3d.opening.on);
    await until(() => !world3d.opening.on);
    await p.$eval('#spot-lens', b => b.click());
    await reach(p, 2);
    assert.deepEqual(p.errors, []);
    return p;
  },
  async 'the names on the open lens: pointing at one waits, a click goes there'() {
    const p = await open();
    await p.waitForFunction(() => document.body.classList.contains('desk'), null, { timeout: 60000 });
    await p.mouse.move(500, 630); await p.waitForFunction(() => world3d.lift < -0.8, null, { timeout: 15000 });
    await p.$eval('#spot-lens', b => b.click());
    await p.waitForFunction(() => { if (world3d.T < 0.56) return false; world3d.opening.dir = 0; return true; }, null, { timeout: 30000, polling: 30 }); // slow test machine: stop while the mouse travels
    const middle = () => p.evaluate(() => { const r = document.querySelectorAll('#cells button')[3].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await p.mouse.move(...await middle());
    await p.waitForFunction(() => world3d.opening.hold === 3, null, { timeout: 5000 });
    await p.evaluate(() => { world3d.opening.dir = 1; }); await p.waitForTimeout(2500);
    assert(await p.evaluate(() => world3d.opening.on && world3d.opening.hold === 3 && world3d.T < 0.72), 'it did not wait');
    await p.mouse.click(...await middle());
    await reach(p, 5);
    assert.deepEqual(p.errors, []);
    return p;
  },
  async 'up and down: the pointer, the hand and the buttons change the height of the view'() {
    const p = await open();
    await p.waitForFunction(() => document.body.classList.contains('desk'), null, { timeout: 60000 });
    const height = () => p.evaluate(() => world3d.camera.position.y);
    await p.mouse.move(600, 4); await p.waitForFunction(() => world3d.lift > 0.8, null, { timeout: 15000 }); const high = await height();
    await p.mouse.move(600, 636); await p.waitForFunction(() => world3d.lift < -0.8, null, { timeout: 15000 }); const low = await height();
    assert(high - low > 0.35, `${low} to ${high}`); assert(low > 0.8, 'the view went through the desk');
    await p.mouse.move(600, 320);
    await p.click('#up', { force: true }); await p.waitForFunction(() => world3d.toys.pitch > 0.25, null, { timeout: 15000 });
    await p.waitForFunction(() => Math.abs(world3d.toys.pitch) < 0.05, null, { timeout: 40000 }); // left alone, it comes back
    assert.deepEqual(p.errors, []);
    return p;
  },
  async 'scrolling past the end leads back to the beginning, and up from the beginning to the end'() {
    const p = await open();
    await p.waitForFunction(() => window.world3d, null, { timeout: 60000 });
    await p.keyboard.press('9'); await reach(p, 9);
    await p.waitForFunction(() => window.world3d.position > 7.9, null, { timeout: 30000 });
    for (let i = 0; i < 40 && (await p.evaluate(() => scrollY > 900)); i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(200); }
    await reach(p, 1);
    await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await p.waitForTimeout(300);
    await p.mouse.wheel(0, -200); await p.waitForFunction(() => scrollY > 5000, null, { timeout: 8000 });
    assert.deepEqual(p.errors, []);
    return p;
  },
  async 'the camera is seen before the 3D is ready'() {
    const p = await open({}, gl, '?still&tier=0');
    const [seen, ready] = await p.evaluate(() => { const u = getComputedStyle(document.querySelector('#still')).backgroundImage.match(/"(.*)"/)[1]; const i = new Image(); i.src = u; return i.decode().then(() => [i.naturalWidth > 600, document.body.classList.contains('ready')]); });
    assert(seen && !ready);
    assert((await p.textContent('#intro .story')).startsWith('I build AI'), 'the first line must stand there at once');
    return p;
  },
  async 'the way between two rooms dives and climbs, and the gates are open when the view is there'() {
    const p = await open({}, gl, '?still&tier=0');
    await p.waitForFunction(() => window.world3d?.complete, null, { timeout: 90000 });
    const heights = await p.evaluate(() => [1, 1.5, 2, 2.5, 3, 4, 5].map(k => { world3d.set(k, 1); world3d.draw(0.001); return world3d.camera.position.y; }));
    assert(heights[0] - heights[2] > 7 && heights[4] - heights[2] > 7 && heights[4] - heights[5] > 7 && heights[6] - heights[5] > 7, heights.join(' '));
    assert(heights[1] < heights[0] - 1 && heights[1] > heights[2] + 1, 'half way it is between the two');
    const jump = await p.evaluate(() => { let most = 0, was = null; for (let k = 1; k <= 5; k += 0.01) { world3d.set(k, 1); world3d.draw(0.0001); const c = world3d.camera.position.clone(); if (was) most = Math.max(most, c.distanceTo(was)); was = c; } return most; });
    assert(jump < 1.2, `the view jumps by ${jump} m`);
    assert.deepEqual(p.errors, []);
    return p;
  },
  async 'the board: pointing plucks the strings, a click opens the project; the table answers too'() {
    const p = await open();
    await p.waitForFunction(() => document.body.classList.contains('desk'), null, { timeout: 60000 });
    await p.$eval('#spot-mug', b => b.click()); assert(await p.evaluate(() => world3d.toys.wall.busy));
    await p.$eval('#spot-board', b => b.click()); await reach(p, 8);
    await p.waitForFunction(() => Math.abs(world3d.position - 7) < 0.002, null, { timeout: 30000 }); await p.waitForTimeout(900);
    const spot = n => p.evaluate(n => { const w = world3d, v = w.toys.wall.items.find(i => i.name.includes(n)).mesh.getWorldPosition(w.camera.position.clone()).project(w.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, n);
    await p.mouse.move(...await spot('Bear'));
    await p.waitForFunction(() => document.querySelector('#tip').textContent === 'Go inside Bear', null, { timeout: 5000 });
    await p.mouse.click(...await spot('fixes')); await p.waitForFunction(() => document.querySelector('#d-skills').open, null, { timeout: 5000 });
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.mouse.click(...await spot('Bear')); await reach(p, 3);
    assert.deepEqual(p.errors, []);
    return p;
  },
  async 'two fingers on a phone: into the camera, on to the next project, and back'() {
    const p = await open({ viewport: { width: 412, height: 840 }, isMobile: true, hasTouch: true });
    await p.waitForFunction(() => document.body.classList.contains('desk'), null, { timeout: 60000 });
    const t = await p.context().newCDPSession(p);
    const pinch = async (from, to) => {
      const send = (type, d) => t.send('Input.dispatchTouchEvent', { type, touchPoints: d ? [{ x: 206 - d / 2, y: 260, id: 0 }, { x: 206 + d / 2, y: 260, id: 1 }] : [] });
      await send('touchStart', from);
      for (let i = 1; i <= 8; i++) await send('touchMove', from + (to - from) * i / 8);
      await send('touchEnd');
    };
    const there = n => p.waitForFunction(n => Math.abs(world3d.position - n) < 0.01, n, { timeout: 30000 });
    await pinch(100, 150); await p.waitForTimeout(1500); assert.equal(await current(p), 1); // a small pinch only zooms
    await pinch(70, 350); await reach(p, 2); await there(1);
    await pinch(100, 250); await reach(p, 3); await there(2);
    await pinch(250, 100); await reach(p, 2); await there(1);
    assert.equal(await p.evaluate(() => visualViewport.scale), 1); // the page itself is not enlarged
    assert.deepEqual(p.errors, []);
    return p;
  },
  async 'sound is off, a click turns it on, and it is remembered'() {
    const p = await open();
    await p.waitForFunction(() => document.body.classList.contains('desk'), null, { timeout: 60000 });
    assert.equal(await p.getAttribute('#sound', 'aria-pressed'), 'false');
    await p.$eval('#spot-dial', b => b.click()); // must stay silent
    await p.click('#sound');
    assert.equal(await p.getAttribute('#sound', 'aria-pressed'), 'true');
    await p.$eval('#spot-shutter', b => b.click());
    await p.keyboard.press('Shift');
    assert.equal(await p.evaluate(() => localStorage.getItem('sound')), 'on');
    await p.reload(); await p.waitForSelector('#sound:not([hidden])');
    assert.equal(await p.getAttribute('#sound', 'aria-pressed'), 'false'); // the browser needs one key or click first
    await p.keyboard.press('Shift');
    await p.waitForFunction(() => document.querySelector('#sound').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
    assert.deepEqual(p.errors, []);
    return p;
  },
  async 'the resume downloads'() {
    const p = await open();
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('header a[download]')]);
    assert.equal(d.suggestedFilename(), 'Dhruv_Purohit_Resume.pdf');
    assert(statSync(await d.path()).size > 10000);
    return p;
  },
  async 'the tour starts by itself after 5 seconds, and click, key, wheel and touch stop it at once'() {
    const p = await open({ hasTouch: true });
    await p.waitForFunction(() => document.querySelector('#play').textContent.includes('Pause'), null, { timeout: 40000 });
    const stops = { click: () => p.mouse.click(500, 300), key: () => p.keyboard.press('Shift'), wheel: () => p.mouse.wheel(0, 40), touch: () => p.touchscreen.tap(500, 300), pause: () => p.click('#play') };
    for (const [name, stop] of Object.entries(stops)) {
      if (!(await touring(p))) await p.click('#play');
      assert(await touring(p), `${name}: could not start`);
      // counted from the moment the page gets the input: without a graphics card a frame alone can take a second
      await p.evaluate(() => { window.stopped = new Promise(done => { for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, () => setTimeout(() => done(!document.querySelector('#play').textContent.includes('Pause'))), { once: true, passive: true }); }); });
      await stop();
      assert(await p.evaluate(() => Promise.race([window.stopped, new Promise(r => setTimeout(r, 8000, false))])), `${name}: the tour went on`);
      await p.waitForTimeout(300); assert(!(await touring(p)), `${name}: the tour started again`);
    }
    return p;
  },
  async 'reduced motion: no tour by itself, chapters still work'() {
    const p = await open({ reducedMotion: 'reduce' });
    await p.waitForTimeout(7000);
    assert(!(await touring(p)));
    await p.keyboard.press('5'); await reach(p, 5);
    assert.deepEqual(p.errors, []);
    return p;
  },
  async 'no WebGL: the quick view opens'() {
    const p = await open({}, ['--disable-gpu', '--disable-3d-apis'], '');
    await p.waitForURL(/quick\.html/, { timeout: 15000 });
    assert((await p.textContent('body')).includes('562,256'));
    return p;
  },
  async 'without scripts the text is still there'() {
    const p = await open({ javaScriptEnabled: false });
    assert(await p.isVisible('text=I build AI that keeps your data'));
    return p;
  },
};
const tour = async () => {
  const p = await open();
  await p.waitForFunction(() => document.querySelector('#play').textContent.includes('Pause'), null, { timeout: 60000 });
  const seen = [];
  const end = Date.now() + 115000; // from the start of the tour: loading takes long without a graphics card
  while (Date.now() < end && !(seen.at(-1) === 9 && !(await touring(p)))) {
    const n = await current(p);
    if (n !== seen.at(-1)) { seen.push(n); console.log(`  chapter ${n} at ${((Date.now() - end) / 1000 + 115).toFixed(1)} s`); }
    await p.waitForTimeout(100);
  }
  assert.deepEqual(seen, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(p.errors, []);
  return p;
};

let failed = 0;
const run = process.argv[2] === 'tour' ? { 'the tour plays all 9 chapters untouched': tour } : checks;
const only = process.argv[2] === 'tour' ? undefined : process.argv[2];
for (const [name, f] of Object.entries(run)) {
  if (only && !name.includes(only)) continue;
  try { const p = await f(); await p.context().browser().close(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}: ${e.stack.split('\n').filter(l => /Error|browser.mjs/.test(l)).slice(0, 2).join(' ')}`); }
}
server.close();
process.exit(failed);
