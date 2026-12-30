// Writes index.html and quick.html from content/profile.json. Run: node build.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const P = JSON.parse(readFileSync('content/profile.json', 'utf8'));
const { site, person: me, projects, teamProject: team } = P;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ext = u => (u.startsWith('http') ? ' target="_blank" rel="noopener"' : '');
const link = ([text, url], cls = '') => `<a${cls && ` class="${cls}"`} href="${esc(url)}"${ext(url)}>${esc(text)}</a>`;
const list = a => (a.length ? `<ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
const resume = (text, cls = '') => `<a${cls && ` class="${cls}"`} href="${me.resume}" download="${me.resumeName}">${text}</a>`;
const media = a => a.map(m => `<figure>${m.video
  ? `<video src="${m.video}" poster="${m.poster}" width="${m.w}" height="${m.h}" controls playsinline preload="none"${m.sound ? '' : ' muted loop'} aria-label="${esc(m.alt)}"></video>`
  : `<img src="${m.img}" width="${m.w}" height="${m.h}" loading="lazy" alt="${esc(m.alt)}">`}<figcaption>${esc(m.caption)}</figcaption></figure>`).join('');
const jobs = P.experience.map(j => `<article><h3>${esc(j.role)}, ${esc(j.org)}</h3><p class="when">${esc(j.when)}, ${esc(j.place)}</p>${list(j.points)}</article>`).join('');
const fixes = `<ul>${P.openSource.items.map(([where, what, url]) => `<li>${link([what, url])} in ${esc(where)}</li>`).join('')}</ul>`;
const skills = `<dl>${P.skills.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
const shortSkills = `<dl>${P.skills.map(([k, v]) => { const a = v.split(', '); return `<div><dt>${k}</dt><dd>${esc(a.slice(0, 5).join(', '))}<span class="rest">, ${esc(a.slice(5).join(', '))}</span></dd></div>`; }).join('')}</dl>`;
const teamHtml = `<h3>${esc(team.name)}</h3><p>${esc(team.line)}</p><p>${esc(team.proof)}</p><p>${link(['Code', team.link])}</p>`;
const more = `<dl><div><dt>Education</dt><dd>${esc(me.education.title)}, ${esc(me.education.where)}, ${esc(me.education.when)}. ${esc(me.education.note)}</dd></div>${me.more.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
const contactLinks = cls => `${link(['Email', `mailto:${me.email}`], cls)}${link(['LinkedIn', me.linkedin], cls)}${link(['GitHub', me.github], cls)}${resume('Resume (PDF)', cls)}`;

const head = (title, page, css) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(site.description)}">
<link rel="canonical" href="${site.url}${page}">
<link rel="icon" href="engine/assets/favicon.svg" type="image/svg+xml">
<meta property="og:type" content="profile">
<meta property="og:title" content="${esc(site.title)}">
<meta property="og:description" content="${esc(me.pitch)}">
<meta property="og:url" content="${site.url}${page}">
<meta property="og:image" content="${site.url}content/media/share.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#17181a">
<link rel="preload" href="engine/fonts/host-grotesk-latin-600-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="engine/css/${css}.css">
`;
const person = JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Person', name: me.name, jobTitle: 'AI Engineer', description: me.pitch, url: site.url, email: `mailto:${me.email}`,
  address: { '@type': 'PostalAddress', addressLocality: 'Pune', addressCountry: 'IN' },
  affiliation: { '@type': 'CollegeOrUniversity', name: 'Vishwakarma Institute of Technology, Pune' }, knowsLanguage: ['English', 'Hindi', 'Marathi'], sameAs: [me.linkedin, me.github],
});

const names = ['Intro', ...projects.map(p => p.name), 'Experience', 'Contact'];
const ids = ['intro', ...projects.map(p => p.id), 'experience', 'contact'];
const chapter = (i, body) => `<section id="${ids[i]}" class="chapter" aria-labelledby="h-${ids[i]}"><div class="stage"><div class="panel"${i > 0 && i < 7 ? ` data-open="d-${ids[i]}"` : ""}>${body}</div></div></section>`;
const details = (id, title, body) => `<dialog id="d-${id}" aria-labelledby="t-${id}"><div class="sheet"><form method="dialog"><button class="close" autofocus>Close</button></form><h2 id="t-${id}">${esc(title)}</h2>${body}</div></dialog>`;

const index = `${head(site.title, '', 'site')}<script type="application/ld+json">${person}</script>
<script type="importmap">{"imports":{"three":"./engine/vendor/three.module.min.js"}}</script>
</head>
<body>
<canvas id="world" aria-hidden="true"></canvas>
<header>
  <a class="name" href="#intro">${esc(me.name)}</a>
  <nav aria-label="Main"><a href="quick.html">Quick view</a>${resume('Resume')}<a href="#contact">Contact</a></nav>
</header>
<main>
${chapter(0, `<h1 id="h-intro"><span>${esc(me.name)}</span> ${esc(me.pitch)}</h1><p>${esc(me.status)}</p><p class="buttons"><button class="main" data-tour>Play tour</button>${resume('Resume (PDF)', 'button')}<a class="button" href="quick.html">Quick view</a></p>`)}
${projects.map((p, i) => chapter(i + 1, `<h2 id="h-${p.id}">${esc(p.name)}</h2><p class="line">${esc(p.line)}</p><p class="proof">${esc(p.proof)}</p><p><b>My part:</b> ${esc(p.part)}</p><p class="buttons">${p.buttons.map((b, k) => link(b, k ? 'button' : 'button main')).join('')}<button data-open="d-${p.id}">Full details</button></p><p class="caption">${esc(p.caption)}</p>`)).join('\n')}
${chapter(6, `<h2 id="h-experience">Experience, open source and skills</h2><div class="pages"><div>${P.experience.map(j => `<h3>${esc(j.role)}, ${esc(j.org)}</h3><p>${esc(j.when)}</p>`).join('')}</div><div><h3>Open source</h3><p>${esc(P.openSource.line)} Two in cyclopts, a Python CLI framework, and one in Dreamshift, a TypeScript app.</p></div><div><h3>Skills</h3>${shortSkills}</div></div><p class="buttons"><button class="main" data-open="d-experience">Full details</button>${resume('Resume (PDF)', 'button')}</p>`)}
${chapter(7, `<h2 id="h-contact">${esc(me.contact)}</h2><p><b>Looking for:</b> ${esc(me.looking)}</p><p class="buttons">${contactLinks('button').replace('class="button"', 'class="button main"')}</p><p class="caption">${esc(me.email)}</p>`)}
</main>
<div id="bar" role="group" aria-label="Chapters">
  <button id="play" data-tour><span>Play</span><span class="long">&nbsp;tour</span></button>
  <button id="back">Back</button>
  <ol>${names.map((n, i) => `<li><a href="#${ids[i]}"><b>${i + 1}</b> <span>${esc(n)}</span></a></li>`).join('')}</ol>
  <button id="next">Next</button>
</div>
<p id="now" class="sr" aria-live="polite"></p>
${projects.map(p => details(p.id, p.name, `<p class="line">${esc(p.line)}</p><p class="proof">${esc(p.proof)}</p><p><b>My part:</b> ${esc(p.part)}</p>${p.details.length ? `<h3>Good to know</h3>${list(p.details)}` : ''}${media(p.media)}<p class="buttons">${[...p.buttons, ...p.links].map(b => link(b, 'button')).join('')}</p>`)).join('\n')}
${details('experience', 'Experience, open source and skills', `${jobs}<h3>Open source</h3><p>${esc(P.openSource.line)}</p>${fixes}<h3>Skills</h3>${skills}<h3>Team project</h3>${teamHtml.replace('<h3>', '<h4>').replace('</h3>', '</h4>')}<h3>Education and more</h3>${more}`)}
<script type="module" src="engine/js/main.js"></script>
</body>
</html>
`;

const quick = `${head(`${me.name}, quick view`, 'quick.html', 'quick')}<script type="application/ld+json">${person}</script>
</head>
<body>
<header><h1>${esc(me.name)}</h1><p class="pitch">${esc(me.pitch)}</p><p>${esc(me.status)}</p><p class="buttons">${resume('Resume (PDF)', 'main')}${contactLinks('').replace(resume('Resume (PDF)'), '')}</p>
<nav aria-label="Sections"><a href="#projects">Projects</a><a href="#experience">Experience</a><a href="#open-source">Open source</a><a href="#skills">Skills</a><a href="#contact">Contact</a><a href="index.html">3D version</a></nav></header>
<main>
<section><h2>About</h2><div><p>${esc(me.about)}</p><p><b>Looking for:</b> ${esc(me.looking)}</p></div></section>
<section id="projects"><h2>Projects</h2><div>${projects.map(p => `<article id="${p.id}"><h3>${esc(p.name)}</h3><p class="line">${esc(p.line)}</p><p>${esc(p.proof.replace('Every panel moving here was', 'The film and pictures here were'))}</p><p><b>My part:</b> ${esc(p.part)}</p>${list(p.details)}<p class="links">${[...p.buttons, ...p.links].map(b => link(b)).join('')}</p>${p.media.length ? `<details><summary>${p.media.some(m => m.video) ? 'Film and pictures' : 'Pictures'}</summary>${media(p.media)}</details>` : ''}</article>`).join('')}<article>${teamHtml}</article></div></section>
<section id="experience"><h2>Experience</h2><div>${jobs}</div></section>
<section id="open-source"><h2>Open source</h2><div><p>${esc(P.openSource.line)}</p>${fixes}</div></section>
<section id="skills"><h2>Skills</h2><div>${skills}</div></section>
<section><h2>Education and more</h2><div>${more}</div></section>
<section id="contact"><h2>Contact</h2><div><p class="line">${esc(me.contact)}</p><p class="links">${contactLinks('')}</p><p>${esc(me.email)}</p></div></section>
</main>
<footer><p>Facts last checked on ${esc(site.updated)}.</p></footer>
</body>
</html>
`;
writeFileSync('index.html', index);
writeFileSync('quick.html', quick);
