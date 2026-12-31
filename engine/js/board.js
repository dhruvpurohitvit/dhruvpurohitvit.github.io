// The board on the wall and the small things on the desk: photos joined to skills with red string, a mug, a signature, petals.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { surface } from './surfaces.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const B = (x, y, z) => V(x, z, -y); // Blender has z up, three.js has y up
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const HAND = 'Kalam, "Segoe Print", cursive', SANS = 'Instrument, Arial, sans-serif';
const TOP = 0.76, W = 1.56, H = 0.94;
export const BOARD = B(0.42, 1.525, 1.45);
const MUG = B(0.692, 0.012, TOP);

function paint(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// x and y from the middle of the board, in metres; the string starts at the pin on the upper edge
const PHOTOS = [[-0.61, 0.20, 0.05], [-0.33, 0.255, -0.04], [0.02, 0.215, 0.03], [0.35, 0.25, -0.05], [0.63, 0.19, 0.04]];
const SKILLS = [['Python', /Python|PySpark/, -0.36, -0.105, '#e3c7a4', -0.03], ['FastAPI', /FastAPI/, -0.06, -0.075, '#b9c7b0', 0.04], ['Docker', /Docker/, 0.23, -0.105, '#b5c6d1', -0.04], ['SQL', /SQL|DuckDB/, 0.52, -0.09, '#e2b8a3', 0.03]];
const PW = 0.19, PH = 0.228, TW = 0.16, TH = 0.062;

const note = (color, lines, w = 480, h = 330) => paint(w, h, g => {
  g.fillStyle = color; g.fillRect(0, 0, w, h);
  g.fillStyle = '#0000000a'; for (let y = 86; y < h; y += 48) g.fillRect(0, y, w, 2);
  g.fillStyle = '#2a2520'; g.textBaseline = 'alphabetic';
  lines.forEach((l, i) => { g.font = i ? `700 41px ${HAND}` : `700 62px ${HAND}`; g.fillText(l, 28, 78 + i * 60 + (i ? 8 : 0), w - 56); });
});

/** One string between two pins. `along` runs from 0 to 1, so that the middle can swing. */
function string(a, b) {
  const middle = a.clone().add(b).multiplyScalar(0.5).add(V(0, -0.018 - 0.03 * a.distanceTo(b), 0.012));
  const g = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, middle, b), 20, 0.0019, 5);
  const along = new Float32Array(g.attributes.position.count);
  for (let i = 0; i < along.length; i++) along[i] = Math.floor(i / 6) / 20;
  g.setAttribute('along', new THREE.BufferAttribute(along, 1));
  return g;
}

export async function board({ room, profile, faces, state, open, wake }) {
  await Promise.all(['700 50px Kalam', '400 36px Kalam'].map(f => document.fonts.load(f)));
  const group = new THREE.Group();
  group.position.copy(BOARD);
  room.add(group);
  const items = []; // everything that can be pointed at: { name, run, box, mesh, links }
  const pin = (x, y) => V(x, y, 0.030);

  // ---- linen in an oak frame, with the soft shadows of everything on it painted in ----
  const K = 1400 / W, px = x => (x + W / 2) * K, py = y => (H / 2 - y) * K;
  const links = profile.projects.map(p => SKILLS.map((s, k) => (s[1].test(p.tools) ? k : -1)).filter(k => k >= 0));
  const top = i => [PHOTOS[i][0], PHOTOS[i][1] + PH / 2 - 0.012], tag = k => [SKILLS[k][2], SKILLS[k][3] + TH / 2 - 0.010];
  const NOTES = [
    { at: [-0.575, -0.285, 0.04], size: [0.27, 0.186], look: note('#f0d9a8', ['Internships', ...profile.experience.map(j => j.org)]), name: 'Internships', run: () => state.go(6) },
    { at: [-0.215, -0.30, -0.03], size: [0.25, 0.172], look: note('#cdd8c4', [`${profile.openSource.items.length} fixes merged`, 'in open source,', 'December 2026']), name: 'Open-source fixes', run: () => open('d-skills') },
    { at: [0.565, -0.29, -0.035], size: [0.27, 0.186], look: note('#f3b9a0', ['Next: your team?', 'AI and software roles', 'Write to me']), name: 'Write to me', run: () => state.go(8) },
  ];
  const linen = paint(1400, Math.round(H * K), (g, w, h) => {
    g.fillStyle = '#d9cbb3'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) { g.fillStyle = `rgba(${random() < 0.5 ? '96,74,44' : '255,250,238'},${0.05 + random() * 0.09})`; g.fillRect(0, y, w, 1.5); }
    for (let x = 0; x < w; x += 3) { g.fillStyle = `rgba(${random() < 0.5 ? '96,74,44' : '255,250,238'},${0.05 + random() * 0.09})`; g.fillRect(x, 0, 1.5, h); }
    // a fine tailor's grid in chalk
    g.strokeStyle = '#ffffff38'; g.lineWidth = 1.5;
    for (let x = 70; x < w; x += 70) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 70; y < h; y += 70) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.shadowColor = '#3a281070'; g.shadowBlur = 20; g.shadowOffsetX = -9; g.shadowOffsetY = 14; g.fillStyle = '#c9b999';
    const lay = (x, y, a, b, r) => { g.save(); g.translate(px(x), py(y)); g.rotate(-r); g.fillRect(-a * K / 2, -b * K / 2, a * K, b * K); g.restore(); };
    PHOTOS.forEach(([x, y, r]) => lay(x, y, PW, PH, r)); SKILLS.forEach(s => lay(s[2], s[3], TW, TH, s[5])); NOTES.forEach(n => lay(...n.at.slice(0, 2), ...n.size, n.at[2]));
    g.shadowColor = '#0000'; g.strokeStyle = '#4a2f1a38'; g.lineWidth = 4;
    links.forEach((l, i) => l.forEach(k => { const [a, b] = top(i), [c, d] = tag(k); g.beginPath(); g.moveTo(px(a) - 8, py(b) + 12); g.quadraticCurveTo(px((a + c) / 2) - 10, py((b + d) / 2) + 42, px(c) - 8, py(d) + 12); g.stroke(); }));
    const edge = g.createLinearGradient(0, 0, 0, 40); edge.addColorStop(0, '#3a281050'); edge.addColorStop(1, '#3a281000'); g.fillStyle = edge; g.fillRect(0, 0, w, 40);
  });
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: linen, roughness: 1, color: 0xd8d0c4 }));
  const oak = await surface('wood', { color: [0.42, 0.27, 0.15], roughness: 0.6 });
  const bar = (w, h, x, y) => new THREE.BoxGeometry(w, h, 0.034).translate(x, y, 0.008);
  const F = 0.026, frame = new THREE.Mesh(mergeGeometries([bar(W + 2 * F, F, 0, H / 2 + F / 2), bar(W + 2 * F, F, 0, -H / 2 - F / 2), bar(F, H, W / 2 + F / 2, 0), bar(F, H, -W / 2 - F / 2, 0)]), oak);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.22, H * 1.36), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: paint(256, 192, (g, w, h) => { g.filter = 'blur(12px)'; g.fillStyle = '#2a1f1478'; g.fillRect(w * 0.09, h * 0.16, w * 0.80, h * 0.74); }) }));
  shade.position.set(-0.02, -0.03, -0.018);
  group.add(shade, cloth, frame);

  // ---- photos, skills and notes ----
  const put = (w, h, [x, y, r], look, name, run, own) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: look, roughness: 0.8, color: 0xc4bdb1, emissive: 0xffffff, emissiveMap: look, emissiveIntensity: 0.02 }));
    mesh.position.set(x, y, 0.010);
    mesh.rotation.z = r;
    group.add(mesh);
    const c = V(x, y, 0.01).add(BOARD), item = { name, run, mesh, links: own, up: 0, box: new THREE.Box3(c.clone().sub(V(w / 2, h / 2, 0.02)), c.clone().add(V(w / 2, h / 2, 0.02))) };
    items.push(item);
    return item;
  };
  profile.projects.forEach((p, i) => put(PW, PH, PHOTOS[i], faces[i], `Go inside ${p.name}`, () => state.go(i + 1), [i]));
  SKILLS.forEach(([name, , x, y, color, r], k) => put(TW, TH, [x, y, r], paint(420, 163, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h); g.fillStyle = '#2a2520'; g.font = `700 92px ${HAND}`; g.textAlign = 'center'; g.fillText(name, w / 2, 116);
  }), `${links.filter(l => l.includes(k)).length} projects use ${name}`, () => { pluck(links.flatMap((l, i) => (l.includes(k) ? [i] : []))); }, links.flatMap((l, i) => (l.includes(k) ? [i] : []))));
  NOTES.forEach(n => put(...n.size, n.at, n.look, n.name, n.run, []));

  const heads = [...PHOTOS.map((_, i) => top(i)), ...SKILLS.map((_, k) => tag(k)), ...NOTES.map(n => [n.at[0], n.at[1] + n.size[1] / 2 - 0.012])];
  const pins = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0078, 14, 10), new THREE.MeshStandardMaterial({ roughness: 0.25 }), heads.length), m4 = new THREE.Matrix4();
  heads.forEach(([x, y], i) => { pins.setMatrixAt(i, m4.makeTranslation(x, y, 0.030)); pins.setColorAt(i, new THREE.Color(i < 5 ? 0xc22a1c : i < 9 ? 0xf0a52a : 0x2c5a6b)); });
  pins.frustumCulled = false;
  group.add(pins);

  // ---- red string: one bundle for each project ----
  const strings = links.map((l, i) => {
    const swing = { value: 0 }, m = new THREE.MeshStandardMaterial({ color: 0xb81f16, roughness: 0.75, emissive: 0xd42a1c, emissiveIntensity: 0.05 });
    m.onBeforeCompile = s => {
      s.uniforms.swing = swing;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float along; uniform float swing;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.yz += sin(along * 3.14159) * swing * vec2(1., .5);');
    };
    const o = new THREE.Mesh(mergeGeometries(l.map(k => string(pin(...top(i)), pin(...tag(k))))), m);
    group.add(o);
    return { m, swing, age: 9, glow: 0 };
  });
  const pluck = list => { list.forEach(i => (strings[i].age = 0)); state.sound?.play('string'); wake(); };

  // ---- a mug with a name on it ----
  const mug = new THREE.Group();
  mug.position.copy(MUG);
  const glaze = paint(1024, 384, (g, w, h) => {
    g.fillStyle = '#efe6d6'; g.fillRect(0, 0, w, h);
    const tones = ['#c8553d', '#e8a33d', '#6f8f7a', '#3d6b80', '#d99a82', '#2f2a26'];
    for (let i = 0; i < 230; i++) { // terrazzo
      const x = random() * w, y = random() * h, r = 4 + random() * 13;
      if (Math.hypot((x - w / 2) / 1.75, y - h * 0.52) < 118) continue;
      g.fillStyle = tones[Math.floor(random() * 6)]; g.beginPath();
      for (let k = 0; k < 5; k++) { const a = k * 1.2566 + random() * 0.7, d = r * (0.6 + random() * 0.6); g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
      g.fill();
    }
    g.fillStyle = '#2a2520'; g.textAlign = 'center'; g.font = `700 150px ${HAND}`; g.fillText(profile.person.name.split(' ')[0], w / 2, h * 0.66);
    g.strokeStyle = '#c8553d'; g.lineWidth = 8; g.lineCap = 'round'; g.beginPath(); g.moveTo(w / 2 - 120, h * 0.76); g.quadraticCurveTo(w / 2, h * 0.83, w / 2 + 130, h * 0.74); g.stroke();
  });
  glaze.wrapS = THREE.RepeatWrapping;
  const turned = (points, material) => { const o = new THREE.Mesh(new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), 56), material); o.castShadow = true; mug.add(o); return o; };
  const china = new THREE.MeshPhysicalMaterial({ color: 0xefe6d6, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.15 });
  const side = new THREE.Mesh(new THREE.CylinderGeometry(0.0430, 0.0430, 0.078, 56, 1, true), new THREE.MeshPhysicalMaterial({ map: glaze, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.15 }));
  side.position.y = 0.053; side.rotation.y = Math.PI - 0.42; side.castShadow = true; mug.add(side);
  turned([[0, 0.004], [0.030, 0.004], [0.036, 0.006], [0.043, 0.014]], china);
  turned([[0.043, 0.092], [0.0424, 0.0955], [0.0405, 0.0955], [0.0392, 0.092], [0.0388, 0.02], [0, 0.016]], china).material.side = THREE.DoubleSide;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.0058, 12, 32, Math.PI * 1.12), china);
  handle.position.set(0.043, 0.053, 0); handle.rotation.z = -Math.PI * 0.56; handle.castShadow = true;
  const grip = new THREE.Group(); grip.add(handle); grip.rotation.y = -0.35; mug.add(grip);
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.0392, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a1d0d, roughness: 0.12 }));
  coffee.position.y = 0.081; mug.add(coffee);
  // a woven coaster and the soft dark under it
  const coaster = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.004, 48), [new THREE.MeshStandardMaterial({ color: 0x9c4a32, roughness: 0.9 }), new THREE.MeshStandardMaterial({ roughness: 0.95, map: paint(256, 256, (g, w) => {
    g.fillStyle = '#efe6d6'; g.fillRect(0, 0, w, w); g.fillStyle = '#b4553a80';
    for (let i = 0; i < w; i += 32) { g.fillRect(i, 0, 16, w); g.fillRect(0, i, w, 16); }
  }) }), new THREE.MeshStandardMaterial({ color: 0x9c4a32 })]);
  coaster.position.copy(MUG).y += 0.0025;
  const under = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, map: paint(128, 128, g => { const r = g.createRadialGradient(64, 64, 30, 64, 64, 62); r.addColorStop(0, '#1d130a99'); r.addColorStop(1, '#1d130a00'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }) }));
  under.position.copy(MUG).y += 0.0012;
  const steam = new THREE.Mesh(new THREE.PlaneGeometry(0.10, 0.20).translate(0, 0.10, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, puff: { value: 0 }, power: { value: 1 } },
    vertexShader: 'varying vec2 u; void main(){ u = uv; vec4 c = modelViewMatrix * vec4(0., position.y, 0., 1.); c.x += position.x; gl_Position = projectionMatrix * c; }', // always turned to the viewer
    fragmentShader: `varying vec2 u; uniform float time, puff, power;
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1., 0.), vec2(127.1, 311.7)), dot(i + vec2(0., 1.), vec2(127.1, 311.7)), dot(i + 1., vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
      void main(){ float x = u.x - .5 + (n(vec2(u.y * 3. - time * .7, 3.)) - .5) * .55 * u.y;
        float a = n(vec2(x * 9., u.y * 3.2 - time * .8)) * n(vec2(x * 17. + 5., u.y * 6. - time * 1.3)) * 2.4;
        a *= smoothstep(.34, .04, abs(x)) * smoothstep(0., .12, u.y) * smoothstep(1., .3, u.y);
        gl_FragColor = vec4(vec3(power), clamp(a * (.42 + puff), 0., .85)); }`,
  }));
  steam.position.copy(MUG).y += 0.082;
  steam.renderOrder = 8;
  room.add(mug, coaster, under, steam);

  // ---- the pencil signs, and the branches drop petals ----
  const ink = document.createElement('canvas'); ink.width = 512; ink.height = 192;
  const inkMap = new THREE.CanvasTexture(ink); inkMap.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.056).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: inkMap, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  sign.position.copy(B(-0.10, 0.12, TOP + 0.0012)); sign.rotation.y = 0.12; sign.visible = false;
  const petals = new THREE.InstancedMesh(new THREE.CircleGeometry(0.0085, 7).scale(1, 0.62, 1), new THREE.MeshStandardMaterial({ color: 0xf0b7a4, roughness: 0.8, side: THREE.DoubleSide }), 22), dummy = new THREE.Object3D();
  petals.visible = false; petals.frustumCulled = false;
  const falls = Array.from({ length: 22 }, () => ({ x: 1.05 + (random() - 0.5) * 0.5, y: 0.52 + (random() - 0.5) * 0.4, z: 1.25 + random() * 0.4, w: random() * 6, v: 0.24 + random() * 0.18 }));
  room.add(sign, petals);
  let signing = -1, falling = 99, hop = 9;
  const box = (x, y, z, a, b, c) => new THREE.Box3().setFromCenterAndSize(B(x, y, z), V(a, c, b));
  const things = [
    { name: 'A coffee for the road', box: box(0.700, 0.012, TOP + 0.05, 0.12, 0.10, 0.11), run() { hop = 0; state.sound?.play('mug'); wake(); } },
    { name: 'Sign it', box: box(-0.02, 0.03, TOP + 0.008, 0.15, 0.06, 0.03), run() { signing = 0; sign.visible = true; state.sound?.play('pencil'); wake(); } },
    { name: 'Touch the branches', box: box(1.05, 0.56, TOP + 0.36, 0.34, 0.2, 0.72), run() { falling = 0; petals.visible = true; state.sound?.play('paper'); wake(); } },
  ];

  return {
    items, things, at: BOARD, box: new THREE.Box3().setFromCenterAndSize(BOARD, V(W, H, 0.06)),
    get busy() { return hop < 1.6 || (signing >= 0 && signing < 1) || falling < 6 || strings.some(s => s.age < 1.6 || s.glow > 0.02); },
    mugBox: things[0].box,
    /** over: what the pointer is on. exposure: so that white steam stays white at every time of day. */
    update(dt, now, over, exposure, calm) {
      const chosen = items.includes(over) ? over : null;
      for (const it of items) {
        const up = it === chosen ? 1 : 0;
        if (up && !it.was && it.links.length) pluck(it.links);
        it.was = up;
        it.up += (up - it.up) * (1 - Math.exp(-dt * 12));
        it.mesh.position.z = 0.010 + 0.016 * it.up;
        it.mesh.scale.setScalar(1 + 0.05 * it.up);
      }
      strings.forEach((s, i) => {
        s.age += dt;
        s.swing.value = calm ? 0 : 0.016 * Math.exp(-s.age * 3.2) * Math.sin(s.age * 42);
        s.glow += ((chosen?.links.includes(i) ? 1 : 0) - s.glow) * (1 - Math.exp(-dt * 10));
        s.m.emissiveIntensity = (0.05 + 0.75 * s.glow) / exposure;
      });
      hop += dt;
      const k = Math.exp(-hop * 3.4), t = calm ? 0 : k * Math.sin(hop * 17);
      mug.rotation.set(0.10 * t, 0, 0.13 * t);
      mug.position.y = MUG.y + 0.0045 + (calm ? 0 : 0.03 * Math.max(0, Math.sin(Math.min(hop, 0.26) / 0.26 * Math.PI)));
      steam.material.uniforms.time.value = now;
      steam.material.uniforms.puff.value = 0.9 * Math.exp(-hop * 1.1);
      steam.material.uniforms.power.value = 0.95 / exposure;
      steam.visible = !calm;
      if (signing >= 0 && signing < 1) {
        signing = calm ? 1 : Math.min(1, signing + dt / 1.1);
        const g = ink.getContext('2d');
        g.clearRect(0, 0, 512, 192); g.save(); g.beginPath(); g.rect(0, 0, 512 * ease(signing), 192); g.clip();
        g.fillStyle = '#2b3f55'; g.font = `400 104px ${HAND}`; g.fillText(profile.person.name, 14, 120, 480);
        g.strokeStyle = '#2b3f55'; g.lineWidth = 4; g.beginPath(); g.moveTo(30, 152); g.quadraticCurveTo(230, 132, 480, 146); g.stroke(); g.restore();
        inkMap.needsUpdate = true;
      }
      if (falling < 9) {
        falling += dt;
        falls.forEach((f, i) => {
          const land = (f.z - TOP - 0.004) / f.v, a = Math.min(falling, land), flat = clamp((falling - land + 0.3) / 0.3);
          dummy.position.copy(B(f.x - 0.05 * a + 0.03 * Math.sin(a * 2.2 + f.w), f.y - 0.09 * a, f.z - f.v * a));
          dummy.rotation.set(-Math.PI / 2 * flat + (1 - flat) * Math.sin(a * 3 + f.w), f.w + a * (1 - flat), (1 - flat) * a * 2);
          dummy.scale.setScalar(ease(falling * 3) * (1 - ease((falling - 7.5) / 1.4)));
          dummy.updateMatrix(); petals.setMatrixAt(i, dummy.matrix);
        });
        petals.instanceMatrix.needsUpdate = true;
        if (falling >= 9) petals.visible = false;
      }
    },
  };
}
