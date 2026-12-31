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
const row = (name, body, cls = '') => `<div${cls && ` class="${cls}"`}><dt>${name}</dt><dd>${body}</dd></div>`;
// one shape for every project: problem, what it does, result, my part
const points = p => `<dl class="points">${row('Problem', esc(p.problem))}${row('What it does', list(p.does))}${row('Result', `<strong>${esc(p.result[0])}</strong> ${esc(p.result[1])}`, 'result')}${row('My part', esc(p.part))}${row('Built with', esc(p.tools))}</dl>`;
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
<meta name="theme-color" content="${css === 'site' ? '#ece6dc' : '#f1ebde'}">
<link rel="preload" href="engine/fonts/instrument-sans-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>${css === 'site' ? '\n<link rel="preload" href="engine/fonts/saira-semi-condensed-latin-600-normal.woff2" as="font" type="font/woff2" crossorigin>' : ''}
<link rel="stylesheet" href="engine/css/${css}.css">
`;
const person = JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Person', name: me.name, jobTitle: 'AI Engineer', description: me.pitch, url: site.url, email: `mailto:${me.email}`,
  address: { '@type': 'PostalAddress', addressLocality: 'Pune', addressCountry: 'IN' },
  affiliation: { '@type': 'CollegeOrUniversity', name: 'Vishwakarma Institute of Technology, Pune' }, knowsLanguage: ['English', 'Hindi', 'Marathi'], sameAs: [me.linkedin, me.github],
});

const names = ['Intro', ...projects.map(p => p.name), 'Internships', 'Skills', 'Contact'];
const ids = ['intro', ...projects.map(p => p.id), 'experience', 'skills', 'contact'];
const two = n => String(n).padStart(2, '0');
const count = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const chapter = (i, body, after = '') => `<section id="${ids[i]}" class="chapter${i % 2 ? ' right' : ''}" aria-labelledby="h-${ids[i]}"><div class="stage"><div class="panel"${i > 0 && i < 8 ? ` data-open="d-${ids[i]}"` : ''}><p class="idx" aria-hidden="true"><b>${two(i + 1)}</b> / ${two(names.length)}</p>${body}</div>${after}</div></section>`;
const stat = ([big, rest], cls = '') => `<p class="stat${cls}"><strong data-decode>${esc(big)}</strong> <span>${esc(rest)}</span></p>`;
// short lines that belong to the camera move behind the intro; main.js turns them on one at a time
const beats = ['', `Final-year AI student, ${esc(me.place.split(',')[0])}.`, `${count[projects.length + 1]} projects. All with open code.`, 'Go inside. The lens is the way in.'].map((t, i) => `<div class="beat${i === 2 ? ' r' : ''}" data-beat="${i}">${t && `<p>${t}</p>`}</div>`).join('');
const details = (id, title, body) => `<dialog id="d-${id}" aria-labelledby="t-${id}"><div class="sheet"><form method="dialog"><button class="close" autofocus>Close</button></form><h2 id="t-${id}">${esc(title)}</h2>${body}</div></dialog>`;

const index = `${head(site.title, '', 'site')}<script type="application/ld+json">${person}</script>
<script type="importmap">{"imports":{"three":"./engine/vendor/three.module.min.js"}}</script>
<script>document.documentElement.classList.add('js')</script>
${[['wide', '(min-width:760px) and (min-aspect-ratio:187/100)'], ['desk', '(min-width:760px) and (max-aspect-ratio:187/100)'], ['phone', '(max-width:759px)']].map(([n, when]) => `<link rel="preload" href="engine/assets/still_${n}.webp" as="image" media="${when}" fetchpriority="high">`).join('\n')}
${['vendor/three.module.min.js', 'vendor/GLTFLoader.js', 'js/world.js', 'js/barrel.js', 'js/dslr.js', 'js/desk.js', 'js/chapters.js', 'js/lens.js', 'js/surfaces.js'].map(f => `<link rel="modulepreload" href="engine/${f}">`).join('\n')}
</head>
<body>
<div id="still" aria-hidden="true"></div>
<canvas id="world" aria-hidden="true"></canvas>
<header>
  <a class="name" href="#intro">${esc(me.name)}</a>
  <nav aria-label="Main"><a href="quick.html">Quick view</a>${resume('Resume')}<a href="#contact">Contact</a><button id="sound" aria-pressed="false" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.500V5.500L7.500 9.500z"/><path class="wave" d="M15.500 9a4.500 4.500 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/><path class="mute" d="m16 9.500 5 5M21 9.500l-5 5"/></svg><span>Sound</span></button></nav>
</header>
<main>
${chapter(0, `<h1 id="h-intro">${esc(me.name)}</h1><p class="story">${esc(me.pitch)}</p><p class="status">${esc(me.status)}</p><ul class="glance"><li><a href="#sovereign"><strong>${projects.length + 1}</strong> projects, open code</a></li><li><a href="#experience"><strong>${P.experience.length}</strong> data internships</a></li><li><a href="#skills"><strong>${P.openSource.items.length}</strong> open-source fixes</a></li></ul><p class="buttons">${resume('Resume (PDF)', 'button main')}<a class="button" href="quick.html">Quick view</a></p>`, beats)}
${projects.map((p, i) => chapter(i + 1, `<h2 id="h-${p.id}">${esc(p.name)}</h2><p class="story">${esc(p.problem)}</p><p class="line">${esc(p.line)}</p>${stat(p.result)}<p class="buttons">${p.buttons.map((b, k) => link(b, k ? 'button' : 'button main')).join('')}<button data-open="d-${p.id}">Full details</button></p><p class="caption">${esc(p.caption)}</p>`)).join('\n')}
${chapter(6, `<h2 id="h-experience">Internships</h2>${P.experience.map(j => `<div class="job"><h3>${esc(j.role)}<span>, ${esc(j.org)}</span></h3><p class="when">${esc(j.when)}, ${esc(j.place)}</p><div class="does">${list(j.short.slice(0, 2))}</div></div>`).join('')}<p class="buttons"><button class="main" data-open="d-experience">Full details</button>${resume('Resume (PDF)', 'button')}</p>`)}
${chapter(7, `<h2 id="h-skills">Skills and open source</h2>${stat([String(P.openSource.items.length), 'open-source fixes merged in December 2026'])}<ul class="fixes">${P.openSource.items.map(([, what, url]) => `<li>${link([what, url])}</li>`).join('')}</ul><dl class="kit">${P.skills.map(([k, v]) => row(k, esc(v.split(', ').slice(0, 7).join(', ')))).join('')}</dl><p class="buttons"><button class="main" data-open="d-skills">Full details</button>${resume('Resume (PDF)', 'button')}</p>`)}
${chapter(8, `<h2 id="h-contact" class="story">${esc(me.contact)}</h2><p class="line">${esc(me.looking)}</p><p class="buttons">${contactLinks('button').replace('class="button"', 'class="button main"')}</p><p class="caption">${esc(me.email)}</p>`)}
</main>
<div id="hud" aria-hidden="true">
  <i class="corner"></i><i class="corner"></i><i class="corner"></i><i class="corner"></i>
  <div class="af">${'<i></i>'.repeat(9)}</div>
  <p class="rec"><b>REC</b> <span data-hud="tc">00:00:00:00</span></p>
  <p class="read"><span data-hud="shutter">1/125</span><span data-hud="f">f/2.8</span><span><small>ISO</small> <b data-hud="iso">800</b></span><span data-hud="focal">50 mm</span><span data-hud="dist">0.45 m</span></p>
  <div class="ev"><b>+</b><i></i><b>−</b></div>
</div>
<div id="toys" role="group" aria-label="Use the camera">
  <button class="spot big" id="spot-lens"><span>Open the camera</span></button>
  <button class="spot" id="spot-shutter"><span>Take a photo</span></button>
  <button class="spot" id="spot-dial"><span>Change the light</span></button>
  <button class="spot" id="spot-photos"><span>Open the photos</span></button>
  <div id="turn"><span>Drag to turn</span><button id="left" aria-label="Turn left"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5 4 9l4 4M4 9h9a6 6 0 1 1 0 11h-3"/></svg></button><button id="right" aria-label="Turn right"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 5 4 4-4 4M20 9h-9a6 6 0 1 0 0 11h3"/></svg></button><button id="up" aria-label="View from higher"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V5M6 11l6-6 6 6"/></svg></button><button id="down" aria-label="View from lower"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v15M6 13l6 6 6-6"/></svg></button><button id="out" aria-label="Zoom out"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg></button><button id="in" aria-label="Zoom in"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14"/></svg></button></div>
</div>
<div id="held"><button data-go>Go inside</button><button data-back>Put back</button></div>
<p id="tip" aria-hidden="true"></p><p id="say" class="sr" aria-live="polite"></p>
<div id="bar" role="group" aria-label="Chapters">
  <button id="play" data-tour><span>Play</span><span class="long">&nbsp;tour</span></button>
  <button id="back">Back</button>
  <ol>${names.map((n, i) => `<li><a href="#${ids[i]}"><b>${i + 1}</b> <span>${esc(n.replace(' pipeline', ''))}</span></a></li>`).join('')}</ol>
  <button id="next">Next</button>
</div>
<p id="now" class="sr" aria-live="polite"></p>
${projects.map(p => details(p.id, p.name, `<p class="line">${esc(p.line)}</p>${points(p)}${p.details.length ? `<h3>Good to know</h3>${list(p.details)}` : ''}${media(p.media)}<p class="caption">In the 3D scene: ${esc(p.caption)}</p><p class="buttons">${[...p.buttons, ...p.links].map(b => link(b, 'button')).join('')}</p>`)).join('\n')}
${details('experience', 'Internships', jobs)}
${details('skills', 'Skills, open source and education', `<h3>Open source</h3><p>${esc(P.openSource.line)}</p>${fixes}<h3>Skills</h3>${skills}<h3>Team project</h3>${teamHtml.replace('<h3>', '<h4>').replace('</h3>', '</h4>')}<h3>Education and more</h3>${more}`)}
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
<section id="projects"><h2>Projects</h2><div>${projects.map(p => `<article id="${p.id}"><h3>${esc(p.name)}</h3><p class="line">${esc(p.line)}</p>${points(p)}${list(p.details)}<p class="links">${[...p.buttons, ...p.links].map(b => link(b)).join('')}</p>${p.media.length ? `<details><summary>${p.media.some(m => m.video) ? 'Film and pictures' : 'Pictures'}</summary>${media(p.media)}</details>` : ''}</article>`).join('')}<article>${teamHtml}</article></div></section>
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
