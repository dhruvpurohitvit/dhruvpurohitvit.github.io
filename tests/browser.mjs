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
const reach = (page, n) => page.waitForFunction(k => document.querySelector('#bar a[aria-current]').textContent.trim()[0] === String(k), n, { timeout: 8000 });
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
    assert.equal(await toys('t.time'), 0); // it starts at night, then comes the morning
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
      await stop();
      await p.waitForFunction(() => !document.querySelector('#play').textContent.includes('Pause'), null, { timeout: 1000 });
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
  const seen = [];
  const end = Date.now() + 115000;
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
