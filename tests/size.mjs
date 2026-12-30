// What a first visit downloads, before and after the first picture. Run: node tests/size.mjs <address>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const got = [];
p.on('requestfinished', async r => { const s = await r.sizes().catch(() => null); if (s) got.push([r.url().replace(/^.*?\/\/[^/]+\//, ''), s.responseBodySize]); });
await p.goto(process.argv[2] || 'http://localhost:8102/?still&tier=1');
await p.waitForFunction(() => document.body.classList.contains('ready'), null, { timeout: 60000 });
const first = got.reduce((s, r) => s + r[1], 0), n = got.length;
await p.waitForFunction(() => window.world3d.complete, null, { timeout: 90000 });
const all = got.reduce((s, r) => s + r[1], 0);
console.log(`until the room is visible: ${(first / 1e6).toFixed(2)} MB in ${n} files; all chapters: ${(all / 1e6).toFixed(2)} MB`);
console.log(got.sort((a, b) => b[1] - a[1]).slice(0, 14).map(r => `${(r[1] / 1000).toFixed(0).padStart(5)} KB  ${r[0]}`).join('\n'));
await b.close();
