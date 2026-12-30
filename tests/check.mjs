// Facts, links, privacy and size. Run: node tests/check.mjs
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const files = d => readdirSync(d, { withFileTypes: true }).flatMap(f => (['.git', 'node_modules', 'out'].includes(f.name) ? [] : f.isDirectory() ? files(`${d}/${f.name}`) : [`${d}/${f.name}`]));
const all = files('.');
const text = all.filter(f => /\.(html|css|js|mjs|json|md|py|sh|svg)$/.test(f) && !f.includes('vendor'));
const pages = { index: readFileSync('index.html', 'utf8'), quick: readFileSync('quick.html', 'utf8') };
const plain = s => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

// 1. the generated pages match the content
execFileSync('node', ['build.mjs']);
for (const n of ["index", "quick"]) assert(readFileSync(`${n}.html`, "utf8") === pages[n], `${n}.html is older than content/profile.json: run node build.mjs`);

// 2. facts from the brief are on both pages
for (const fact of ['2,000+ automated tests', '562,256 records', '14 quality checks', '36% less error than repeating last year’s sales', '148 Australian retail markets', '33 patterns', 'My team built', '1.00 to 0.74', '29 June to 29 October 2026', 'December 2024 to May 2025', '8.56/10', 'dhruvpurohit124@gmail.com'])
  for (const n of ['index', 'quick']) assert(plain(pages[n]).includes(fact), `"${fact}" is missing in ${n}.html`);

// 3. things that must never be said or shown
const banned = [/won the hackathon/i, /fully secure/i, /never leaves? (the|your) computer/i, /passionate|leverag|cutting-edge/i, /\/in\/dhruvpurohit\b/, /(ghp|gho|hf|sk)_[A-Za-z0-9]{16,}/];
// words that only you know should stay out: PRIVATE_WORDS="one,two" node tests/check.mjs
if (process.env.PRIVATE_WORDS) banned.push(new RegExp(process.env.PRIVATE_WORDS.split(',').join('|'), 'i'));
for (const f of text.filter(f => !f.includes('tests/'))) for (const b of banned) assert(!b.test(readFileSync(f, 'utf8')), `${f} contains ${b}`);

// 4. no phone number: ten digits in a row starting with 6 to 9, in text files and in the resume
const phone = /(?<![\d.])(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/;
for (const f of text) {
  const t = readFileSync(f, 'utf8').replace(/dhruv-purohit-628033346|activity:\d+/g, '');
  assert(!phone.test(t), `${f} may contain a phone number: ${t.match(phone)}`);
}
const pdf = all.filter(f => f.endsWith('.pdf'));
assert.deepEqual(pdf, ['./content/Dhruv_Purohit_Resume_Public.pdf']);
try { assert(!phone.test(execFileSync('pdftotext', [pdf[0], '-'], { encoding: 'utf8' })), 'phone number in the resume'); } catch (e) { if (e.code !== 'ENOENT') throw e; console.log('pdftotext is not installed: resume text not checked'); }

// 5. every local file that a page names exists
for (const n of ['index', 'quick']) for (const [, u] of pages[n].matchAll(/(?:href|src|poster)="([^"#]+)"/g)) if (!/^(https?|mailto):/.test(u)) assert(existsSync(u.split('#')[0]), `${n}.html names a missing file: ${u}`);

const mb = list => (list.reduce((s, f) => s + statSync(f).size, 0) / 1e6).toFixed(2);
console.log(`All checks passed. Whole site: ${mb(all.filter(f => /^\.\/(content|engine|index|quick)/.test(f)))} MB.`);
