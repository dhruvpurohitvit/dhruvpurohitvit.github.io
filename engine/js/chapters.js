// The five mechanisms. Each one is a function of its own clock `t` in seconds, so it can also run backwards.
// Coordinates: x right, y up, z towards the viewer. The centre of every mechanism is (CX, floor, CZ).
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../vendor/RoundedBoxGeometry.js';
import { surface, texture } from './surfaces.js';

export const CX = 0.95;
export const CZ = -1.1;
const { sin, cos, min, max, exp, PI } = Math;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v));
const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const out = t => 1 - (1 - clamp(t)) ** 3;
const mix = (a, b, t) => a + (b - a) * t;
const round = (w, h, d, r = 0.012, s = 3) => new RoundedBoxGeometry(w, h, d, s, min(r, w / 2.01, h / 2.01, d / 2.01));

function mesh(geometry, material, parent, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const FONT = 'Instrument, "Helvetica Neue", Arial, sans-serif';
const led = () => new THREE.MeshBasicMaterial({ color: 0x000000 });
const AMBER = new THREE.Color(1, 0.36, 0.02);

// ---------------------------------------------------------------- Sovereign AI
export async function sovereign(root, { project, tier }) {
  const S = 2.2, base = 0.46, Y = base + 0.07 + S / 2;
  const alu = await surface('alu');
  const h = S / 2 + 0.03;
  for (const y of [base + 0.035, base + 0.07 + S + 0.03]) {
    const t = y < 1 ? 0.07 : 0.06;
    for (const s of [-1, 1]) {
      mesh(round(2 * h + 0.07, t, 0.07), alu, root, CX, y, CZ + s * h);
      mesh(round(0.07, t, 2 * h - 0.07), alu, root, CX + s * h, y, CZ);
    }
  }
  const hits = Array.from({ length: 8 }, () => new THREE.Vector4());
  const waves = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 99));
  const glass = tier > 2
    ? new THREE.MeshPhysicalMaterial({ color: 0xe9e5dd, roughness: 0.02, transmission: 1, thickness: 0.09, ior: 1.46, attenuationColor: 0x8a8070, attenuationDistance: 0.9, specularIntensity: 1 })
    : new THREE.MeshPhysicalMaterial({ color: 0x3a3733, roughness: 0.05, transparent: true, opacity: 0.24, specularIntensity: 1, depthWrite: false });
  glass.onBeforeCompile = s => {
    s.uniforms.hits = { value: hits };
    s.uniforms.waves = { value: waves };
    // where a sheet is stopped, light runs outwards through the glass
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 waves[8]; varying vec3 vAt;')
      .replace('#include <opaque_fragment>', `
        for (int i = 0; i < 8; i++) {
          float d = distance(vAt, waves[i].xyz), T = waves[i].w;
          float ring = exp(-pow((d - .22 - T * .75) * 20., 2.)) + .35 * exp(-pow((d - .10 - T * .5) * 26., 2.));
          float w = ring * exp(-T * 2.3) * step(T, 3.);
          outgoingLight += vec3(1., .93, .8) * w * 1.05; diffuseColor.a = min(1., diffuseColor.a + w * .5);
        }
        #include <opaque_fragment>`);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 hits[8]; varying vec3 vAt;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 bulge = vec3(0.); vAt = position;
        for (int i = 0; i < 8; i++) {
          vec3 d = position - hits[i].xyz; float e = hits[i].w * exp(-dot(d, d) * 5.5);
          bulge += normal * e; objectNormal += (d - normal * dot(d, normal)) * e * 9.;
        }
        objectNormal = normalize(objectNormal);`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += bulge;');
  };
  const box = mesh(new THREE.BoxGeometry(S, S, S, 40, 40, 40), glass, root, CX, Y, CZ);
  box.castShadow = false; box.receiveShadow = false;
  box.renderOrder = 5;

  const paper = await surface('paper');
  const g = new THREE.PlaneGeometry(0.62, 0.86, 10, 12);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.05 * (p.getX(i) / 0.31) ** 2 + 0.02 * sin(p.getY(i) * 4));
  g.computeVertexNormals();
  const sheets = project.papers.map((name, i) => {
    const m = paper.clone();
    m.normalMap = null; m.side = THREE.DoubleSide;
    m.map = canvasTexture(310, 430, (c, w, hh) => {
      c.fillStyle = '#f3efe6'; c.fillRect(0, 0, w, hh);
      c.fillStyle = '#1b1b1d'; c.font = `600 40px ${FONT}`; c.fillText(name, 28, 66, w - 50);
      c.fillStyle = '#6c6a66';
      for (let k = 0; k < 11; k++) c.fillRect(28, 104 + k * 26, k % 4 === 3 ? 120 : 214 + ((k * 37 + i * 53) % 42), 7);
    });
    m.color.set(0xffffff);
    const o = mesh(g, m, root);
    const front = i % 8 < 5;
    return {
      o, front, start: i * 0.62 + 0.75,
      home: new THREE.Vector3(((i * 0.618) % 1 - 0.5) * 1.15, ((i * 0.38 + 0.2) % 1 - 0.5) * 1.05, ((i * 0.77 + 0.1) % 1 - 0.5) * 1.0),
      goal: front ? new THREE.Vector3([-0.5, 0.45, -0.05, 0.62, -0.62][i % 5], [0.35, -0.3, 0.05, 0.45, -0.42][i % 5], S / 2 - 0.09) : new THREE.Vector3(S / 2 - 0.09, [0.3, -0.35, 0.05][i % 3], [-0.4, 0.3, 0][i % 3]),
      flat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, front ? 0 : PI / 2, (i % 3 - 1) * 0.08)),
      free: new THREE.Quaternion(),
    };
  });
  const e = new THREE.Euler();
  const PERIOD = 6.5;
  return {
    update(t) {
      sheets.forEach((s, i) => {
        const T = t - s.start;
        const since = T < 0 ? -1 : T % PERIOD; // seconds since this sheet last reached the wall
        const next = T < 0 ? -T : PERIOD - since; // seconds until it reaches the wall again
        const coming = ease(1 - next / 1.5) ** 1.5;
        const leaving = since < 0 ? 0 : exp(-since * 1.15) * (1 - 0.35 * sin(min(PI, since * 5)));
        const k = max(coming, leaving);
        s.o.position.set(CX + mix(s.home.x + 0.12 * sin(t * 0.5 + i * 2), s.goal.x, k), Y + mix(s.home.y + 0.1 * sin(t * 0.62 + i), s.goal.y, k), CZ + mix(s.home.z + 0.1 * cos(t * 0.45 + i * 1.7), s.goal.z, k));
        s.free.setFromEuler(e.set(0.25 * sin(t * 0.4 + i), i * 0.9 + 0.35 * sin(t * 0.3 + i), 0.2 * sin(t * 0.37 + i * 3)));
        s.o.quaternion.slerpQuaternions(s.free, s.flat, ease(k * 1.25));
        hits[i].set(s.goal.x + (s.front ? 0 : 0.09), s.goal.y, s.goal.z + (s.front ? 0.09 : 0), since < 0 ? 0 : 0.17 * exp(-since * 1.9) * cos(since * 9.5));
        waves[i].set(hits[i].x, hits[i].y, hits[i].z, since < 0 ? 99 : since);
      });
    },
  };
}

// ---------------------------------------------------------------- Bear
export async function bear(root, { project, uniforms, tier }) {
  const { atlas, cols, rows, panels } = project.comic;
  const map = await texture(atlas, { color: true });
  // a soft hand-made depth map: people and speech bubbles stand in front of the room
  const depth = canvasTexture(480, 180, (c, w, h) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
    panels.forEach((p, i) => p.near.forEach(([x, y, rx, ry]) => {
      const W = w / cols, H = h / rows, X = (i % cols) * W, Y = Math.floor(i / cols) * H;
      c.save(); c.beginPath(); c.rect(X, Y, W, H); c.clip();
      c.translate(X + x * W, Y + y * H); c.scale(rx * W * 1.25, ry * H * 1.25);
      const g = c.createRadialGradient(0, 0, 0.35, 0, 0, 1);
      g.addColorStop(0, '#fff'); g.addColorStop(1, '#fff0');
      c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore();
    }));
  });
  depth.flipY = false; depth.colorSpace = THREE.NoColorSpace;
  const paper = await surface('paper');
  const W = 1.66, H = W * 9 / 16;
  const plane = new THREE.PlaneGeometry(W, H);
  const list = panels.map((p, i) => {
    const g = new THREE.Group();
    const col = i % 3, row = Math.floor(i / 3);
    g.home = new THREE.Vector3(CX + 0.05 + (col - 1) * 1.78 + (row ? 0.1 : -0.1), row ? 1.42 : 2.6, CZ + [0.15, -0.25, 0.35, -0.1, 0.3, -0.3][i]);
    root.add(g);
    mesh(round(W + 0.09, H + 0.09, 0.035, 0.008), paper, g);
    const u = { cell: { value: new THREE.Vector4((i % cols) / cols, row / rows, 1 / cols, 1 / rows) }, ink: { value: 0 }, wash: { value: 0 }, sway: { value: new THREE.Vector2() }, depthMap: { value: depth }, zoom: { value: 1 } };
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.75, emissive: 0xffffff, emissiveIntensity: 1 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform vec4 cell; uniform float ink, wash, zoom; uniform vec2 sway; uniform sampler2D depthMap; vec3 print;
        float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.5); }
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
        vec2 at(vec2 p){ return cell.xy + clamp(p, .004, .996) * cell.zw; }`)
        .replace('#include <map_fragment>', `
          vec2 q = vec2(vMapUv.x, 1. - vMapUv.y);
          q = (q - .5) / zoom + .5;
          vec2 shifted = q;
          for (int i = 0; i < 4; i++) shifted = q - sway * (texture2D(depthMap, at(shifted)).r - .35);
          vec3 art = texture2D(map, at(shifted)).rgb;
          float lum = dot(art, vec3(.3, .59, .11));
          float order = q.x * .62 + q.y * .28 + n2(vec2(q.x * 5. + q.y * 9., q.y * 46. - q.x * 20.)) * .22; // strokes of a pen, moving across the page
          float drawn = smoothstep(order - .02, order + .02, ink * 1.2);
          float line = smoothstep(.10, .045, lum) + smoothstep(.02, .08, fwidth(lum) * 1.6);
          vec3 pencil = mix(vec3(.86, .83, .76), vec3(.03, .03, .035), clamp(line, 0., 1.) * drawn);
          float wet = smoothstep(order - .16, order + .16, wash * 1.4);
          print = mix(pencil, art, wet);
          diffuseColor.rgb = print;`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = print * .34;');
    };
    const art = mesh(plane, m, g, 0, 0, 0.0185);
    art.castShadow = false;
    return { g, u, p };
  });
  const light = new THREE.Color(), next = new THREE.Color();
  const STEP = 1.05, WIDE = STEP * panels.length + 0.3;
  const shot = { focus: new THREE.Vector3(), close: 0 };
  return {
    shot,
    light,
    update(t, k, pointer) {
      const n = panels.length;
      // after the first telling the camera visits one panel at a time, slowly
      const quiet = max(0, t - WIDE - 2.5), turn = quiet / 4.5;
      const at = t < WIDE ? min(n - 1, t / STEP) : Math.floor(turn) % n;
      const i = Math.floor(at), f = t < WIDE ? ease((at - i - 0.62) / 0.38) : 0;
      const a = list[i].g.home, b = list[min(n - 1, i + 1)].g.home;
      shot.focus.lerpVectors(a, b, f);
      shot.close = t < WIDE ? ease(t / 0.8) * (1 - ease((t - WIDE + 0.9) / 0.9)) : quiet > 0 ? 0.62 * sin(PI * (turn % 1)) ** 2 : 0;
      light.setRGB(...panels[i].light).lerp(next.setRGB(...panels[min(n - 1, i + 1)].light), f);
      uniforms.tint.value.copy(light).lerp(next.set(1, 1, 1), 0.12);
      list.forEach((o, j) => {
        const T = t - j * STEP, s = out((T + 0.55) / 0.75);
        o.g.position.set(o.g.home.x + (1 - s) * (j % 2 ? 2.6 : -1.4), o.g.home.y + 0.02 * sin(t * 0.7 + j), o.g.home.z + (1 - s) * (j % 2 ? 1.2 : -1.6));
        o.g.rotation.set(0.015 * sin(t * 0.5 + j), (1 - s) * (j % 2 ? -1.1 : 1.1) + 0.035 * sin(t * 0.43 + j * 2) + pointer.x * 0.04, 0);
        o.g.visible = s > 0.001;
        o.u.ink.value = clamp((T - 0.02) / 0.62);
        o.u.wash.value = clamp((T - 0.42) / 0.75);
        o.u.sway.value.set(0.02 * sin(t * 0.9 + j) + (T - 1) * 0.004 * exp(-max(0, T - 1)) + pointer.x * 0.008, 0.008 * cos(t * 0.7 + j) - pointer.y * 0.006);
        o.u.zoom.value = 1.045 + 0.03 * sin(t * 0.35 + j);
      });
    },
  };
}

// ---------------------------------------------------------------- PII detector
export async function pii(root, { project }) {
  const alu = await surface('alu', { roughness: 1.15, color: [0.86, 0.855, 0.84] });
  const slat = round(3.80, 0.108, 0.034, 0.012, 3);
  const rows = project.rows.map(([label, value], i) => {
    const mid = 0.63 + 0.66 * (4 - i);
    const m = new THREE.MeshStandardMaterial({ roughness: 0.9, map: canvasTexture(1480, 208, (c, w, h) => {
      c.fillStyle = '#ece7dc'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#5d5a54'; c.font = `400 62px ${FONT}`; c.fillText(label, 70, 128);
      c.fillStyle = '#17181a'; c.font = `600 92px ${FONT}`; c.fillText(value, 390, 137, 1030);
    }) });
    mesh(new THREE.PlaneGeometry(3.72, 0.523), m, root, CX, mid, -1.462);
    const slats = Array.from({ length: 5 }, () => mesh(slat, alu, root, CX, mid, -1.29));
    const lamp = mesh(new THREE.SphereGeometry(0.026, 24, 16), led(), root, CX + 2.02, mid, -1.10);
    lamp.castShadow = false;
    return { mid, slats, lamp };
  });
  const LOOP = 11;
  return {
    update(t) {
      const T = t < LOOP ? t : (t - LOOP) % LOOP;
      const again = t >= LOOP;
      rows.forEach((r, i) => {
        const start = 1.0 + i * 0.72;
        let s = out((T - start) / 0.62);
        const land = max(0, T - start - 0.62);
        s -= 0.03 * exp(-land * 9) * sin(land * 40) * (T > start + 0.62 ? 1 : 0);
        if (again) s = max(s, 1 - ease((T - i * 0.06) / 0.6)); // open again before the next round
        r.slats.forEach((o, j) => (o.position.y = r.mid + 0.33 - (j * 0.112 + 0.106) * s));
        r.lamp.material.color.copy(AMBER).multiplyScalar(s > 0.95 ? 5 : 0.04);
      });
    },
  };
}

// ---------------------------------------------------------------- Stockcast
export async function stockcast(root) {
  const stone = await surface('travertine', { tile: 1.1 });
  const amber = await surface('alu', { color: [0.92, 0.25, 0.004], roughness: 0.95, metalness: 0.35 });
  const PAST = 18, ALL = 24;
  const g = round(0.158, 2.8, 0.44, 0.01, 3);
  // light map coordinates are not needed; surface coordinates in metres
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) Math.abs(n.getX(i)) > 0.6 ? uv.setXY(i, p.getY(i), p.getZ(i)) : uv.setXY(i, p.getY(i), p.getX(i) + p.getZ(i));
  const bars = Array.from({ length: ALL }, (_, i) => {
    const season = 0.5 + 0.5 * sin((i / 12) * 2 * PI - 1.3);
    const high = 0.55 + 0.035 * i + 0.85 * season ** 1.4 + 0.1 * sin(i * 2.7);
    const o = mesh(g, i < PAST ? stone : amber, root, CX + 0.1 - 2.24 + i * 0.195, 0, -1.6);
    return { o, high };
  });
  return {
    update(t) {
      bars.forEach(({ o, high }, i) => {
        const start = i < PAST ? 0.5 + i * 0.11 : 2.9 + (i - PAST) * 0.28;
        const k = i < PAST ? out((t - start) / 0.8) : ease((t - start) / 1.1);
        const live = i < PAST ? 0 : 0.025 * sin(t * 0.8 - i * 0.6) * k; // the forecast keeps breathing
        o.position.y = 0.31 - 1.4 + high * k + live - (1 - k) * 0.01;
      });
    },
  };
}

// ---------------------------------------------------------------- NYC 311
export async function nyc(root, { project }) {
  const [paper, metal, dark] = await Promise.all([surface('paper'), surface('anodised'), surface('graphite')]);
  const BED = 1.375, w = 0.80, h = 0.52;
  const texts = project.cards.map((kind, i) => canvasTexture(400, 260, (c, W, H) => {
    c.fillStyle = '#efeae0'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#17181a'; c.font = `600 50px ${FONT}`; c.fillText(kind, 28, 80, W - 50);
    c.fillStyle = '#5d5a54'; c.font = `400 34px ${FONT}`; c.fillText(`Record ${3101 + i}`, 28, 134);
    for (let k = 0; k < 3; k++) c.fillRect(28, 168 + k * 24, 300 - k * 60, 6);
  }));
  const mats = texts.map(map => { const m = paper.clone(); m.map = map; m.normalMap = null; m.color.set(0xffffff); return m; });
  const g = round(w, h, 0.014, 0.004, 2);
  const uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  const N = 9, GAP = 0.52, SPEED = 1.72; // a new card every GAP seconds
  const cards = Array.from({ length: N + 5 }, () => mesh(g, mats[0], root));
  // records in the stream, true means: the same record again
  const order = [[0], [1], [1, true], [2], [3], [0, true], [4], [5], [5, true], [6], [7], [2, true]];

  const box = new THREE.Group();
  box.position.set(CX, 3.47, -0.86);
  root.add(box);
  mesh(round(2.62, 0.74, 0.42, 0.035, 4), metal, box);
  const strip = canvasTexture(128, 1280, c => {
    c.fillStyle = '#141517'; c.fillRect(0, 0, 128, 1280);
    c.fillStyle = '#f3eee4'; c.font = `600 112px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let k = 0; k < 10; k++) c.fillText(k, 64, 64 + k * 128 + 6);
  });
  strip.wrapT = THREE.RepeatWrapping;
  const shade = canvasTexture(4, 64, (c, W, H) => {
    const f = c.createLinearGradient(0, 0, 0, H);
    f.addColorStop(0, '#000e'); f.addColorStop(0.3, '#0000'); f.addColorStop(0.7, '#0000'); f.addColorStop(1, '#000e');
    c.fillStyle = f; c.fillRect(0, 0, W, H);
  });
  mesh(round(2.40, 0.54, 0.02, 0.008), dark, box, 0, 0, 0.206);
  const wheels = Array.from({ length: 6 }, (_, i) => {
    const map = strip.clone();
    map.repeat.set(1, 0.125);
    const x = (i - 2.5) * 0.36 + (i > 2 ? 0.09 : -0.09);
    const o = mesh(new THREE.PlaneGeometry(0.34, 0.46), new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.55 }), box, x, 0, 0.2175);
    const s = mesh(new THREE.PlaneGeometry(0.34, 0.46), new THREE.MeshBasicMaterial({ map: shade, transparent: true, toneMapped: false }), box, x, 0, 0.2185);
    o.castShadow = s.castShadow = false;
    return map;
  });
  const comma = canvasTexture(64, 128, c => { c.fillStyle = '#f3eee4'; c.font = `600 112px ${FONT}`; c.textAlign = 'center'; c.fillText(',', 32, 92); });
  mesh(new THREE.PlaneGeometry(0.19, 0.38), new THREE.MeshBasicMaterial({ map: comma, transparent: true, color: 0x999999 }), box, 0, 0, 0.2175).castShadow = false;

  const show = value => wheels.forEach((map, i) => {
    const place = 10 ** (5 - i), v = value / place, whole = Math.floor(v + 1e-9);
    // a wheel turns only while the wheel to its right passes from 9 to 0
    const f = v - whole, turn = i === 5 ? f : ease((f - 0.9) / 0.1);
    map.offset.y = 1 - ((whole % 10) + turn + 0.5) / 10 - 0.0625;
  });
  return {
    update(t) {
      const first = Math.floor(t / GAP) + 5;
      cards.forEach((o, i) => {
        const id = first - i; // newest first
        const age = t + 5 * GAP - id * GAP;
        const x = -3.75 + age * SPEED;
        o.visible = id >= 0 && x < 3.7;
        if (!o.visible) return;
        const [kind, again] = order[id % order.length];
        o.material = mats[kind];
        const fall = again ? max(0, (x + 0.05) / SPEED) : 0;
        const push = ease(fall / 0.28), T = max(0, fall - 0.2);
        const edge = ease((x + 3.75) / 0.3) * ease((3.7 - x) / 0.3);
        o.position.set(CX + (fall ? -0.05 + 0.2 * out(fall) : x), BED + h / 2 + 0.01 - 3.4 * T * T, CZ + push * 0.62 + (1 - edge) * -0.5);
        o.rotation.set(-0.16 + T * 2.2, 0.12, -T * 0.7);
        o.visible = o.position.y > 0.05;
        o.scale.setScalar(max(0.001, edge));
      });
      show(project.count * out((t - 0.4) / 4.8));
    },
  };
}
