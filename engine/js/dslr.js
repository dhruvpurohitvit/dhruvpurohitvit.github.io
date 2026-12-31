// A procedural, unbranded DSLR. Origin: lens axis at the mount plane, +z out of the lens, +y up.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from '../vendor/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from '../vendor/RoundedBoxGeometry.js';

const TAU = Math.PI * 2, TEX = 'engine/assets/tex/';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));

// ---------- textures ----------
function load(name) {
  return new Promise((done) => new THREE.TextureLoader().load(TEX + name, (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; done(t);
  }, undefined, () => done(null)));
}
function sheet(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
// fine crinkle paint: tileable blurred noise turned into a normal and a roughness map
function crinkle(n = 256) {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const blur = (src, r) => {
    let a = src;
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const b = new Float32Array(n * n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        let s = 0; for (let k = -r; k <= r; k++) s += a[((y + dy * k + n) % n) * n + ((x + dx * k + n) % n)];
        b[y * n + x] = s / (2 * r + 1);
      }
      a = b;
    }
    return a;
  };
  const noise = () => Float32Array.from({ length: n * n }, rnd);
  const f = blur(blur(noise(), 1), 1), g = blur(blur(noise(), 3), 2);
  const h = f.map((v, i) => smooth(0.38, 0.62, v) * 0.6 + smooth(0.42, 0.58, g[i]) * 0.8);
  const nor = new Uint8Array(n * n * 4), rou = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, at = (a, b) => h[((b + n) % n) * n + ((a + n) % n)];
    const v = new THREE.Vector3((at(x - 1, y) - at(x + 1, y)) * 1.1, (at(x, y - 1) - at(x, y + 1)) * 1.1, 1).normalize();
    nor.set([v.x * 127 + 128, v.y * 127 + 128, v.z * 127 + 128, 255], i * 4);
    const r = 215 - h[i] * 50; rou.set([r, r, r, 255], i * 4);
  }
  return [nor, rou].map((d) => {
    const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = 8; t.needsUpdate = true; return t;
  });
}

// ---------- geometry ----------
function tris(pos, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv || new Float32Array(pos.length / 3 * 2), 2));
  return g;
}
const flat = (g) => { g.computeVertexNormals(); return g; };
// chamfer the corners of a closed [r, z] profile
function chamfer(p, c) {
  const out = [];
  p.forEach((b, i) => {
    const a = p[(i + p.length - 1) % p.length], d = p[(i + 1) % p.length], k = b[2] ?? c;
    if (!k) { out.push([b[0], b[1]]); return; }
    for (const q of [a, d]) {
      const l = Math.hypot(q[0] - b[0], q[1] - b[1]), s = Math.min(k, l * 0.45) / l;
      out.push([b[0] + (q[0] - b[0]) * s, b[1] + (q[1] - b[1]) * s]);
    }
  });
  return out;
}
// turned part about z. Profile runs anticlockwise in (r, z): up the outside, down the inside. Every segment is a crisp facet.
function turn(profile, { c = 0.0006, seg = 96, open = false } = {}) {
  const p = open ? profile : chamfer(profile, c), pos = [], nor = [], uv = [];
  for (let i = 0; i < p.length - (open ? 1 : 0); i++) {
    const [r0, z0] = p[i], [r1, z1] = p[(i + 1) % p.length], l = Math.hypot(r1 - r0, z1 - z0);
    if (l < 1e-7) continue;
    const nr = (z1 - z0) / l, nz = -(r1 - r0) / l;
    for (let j = 0; j < seg; j++) {
      const v = [[r0, z0, j], [r0, z0, j + 1], [r1, z1, j + 1], [r0, z0, j], [r1, z1, j + 1], [r1, z1, j]];
      for (const [r, z, k] of v) {
        const a = k / seg * TAU, C = Math.cos(a), S = Math.sin(a);
        pos.push(r * C, r * S, z); nor.push(nr * C, nr * S, nz); uv.push(k / seg, z);
      }
    }
  }
  const g = tris(pos, uv); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}
const disc = (r, z0, z1, c = 0.0008, seg = 40) => turn([[0, z0, 0], [r, z0], [r, z1], [0, z1, 0]], { c, seg });
// n raised ribs around z, trapezoid section, sloped ends
function ribs(r, z0, z1, n, depth = 0.0014, duty = 0.55, end = 0.0012) {
  const pos = [], q = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  const P = (rr, a, z) => [rr * Math.cos(a), rr * Math.sin(a), z];
  for (let i = 0; i < n; i++) {
    const w = TAU / n, a0 = i * w, s = w * 0.12, a = [a0, a0 + s, a0 + w * duty - s, a0 + w * duty], lo = r - depth;
    const A = [P(lo, a[0], z0), P(r, a[1], z0 + end), P(r, a[2], z0 + end), P(lo, a[3], z0)];
    const B = [P(lo, a[0], z1), P(r, a[1], z1 - end), P(r, a[2], z1 - end), P(lo, a[3], z1)];
    for (let k = 0; k < 3; k++) q(A[k], A[k + 1], B[k + 1], B[k]);
    q(A[0], A[3], A[2], A[1]); q(B[1], B[2], B[3], B[0]);
  }
  return flat(tris(pos));
}
// curved band of text around the barrel (reads from behind the camera), or flat annulus (reads from the front)
function band(r0, z0, r1, z1, v0, v1, { front = false, rep = 1, a0 = 0, a1 = TAU, seg = 96 } = {}) {
  const pos = [], uv = [];
  for (let j = 0; j < seg; j++) for (const [k, e] of [[j, 0], [j + 1, 0], [j + 1, 1], [j, 0], [j + 1, 1], [j, 1]]) {
    const f = k / seg, a = a0 + (a1 - a0) * f, r = e ? r1 : r0;
    pos.push(r * Math.cos(a), r * Math.sin(a), e ? z1 : z0); uv.push((front ? 1 - f : f) * rep, e ? v1 : v0);
  }
  const g = tris(pos, uv), n = [];
  const l = Math.hypot(r1 - r0, z1 - z0), nr = (z1 - z0) / l, nz = -(r1 - r0) / l;
  for (let i = 0; i < pos.length; i += 3) { const h = Math.hypot(pos[i], pos[i + 1]); n.push(nr * pos[i] / h, nr * pos[i + 1] / h, nz); }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return g;
}
// closed rings (arrays of [x, y, z]) stacked bottom to top
function loft(rings, skip) {
  const n = rings[0].length, pos = rings.flat(2), idx = [];
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) {
    const k = (i + 1) % n, a = j * n + i, b = j * n + k, c = b + n, d = a + n;
    if (skip && skip(rings[j][i], rings[j + 1][k])) continue;
    idx.push(a, b, c, a, c, d);
  }
  const g = tris(pos); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const box = (w, h, d, r = 0.0012, s = 3) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
function plate(shape, depth, bevel = 0.002, seg = 4, curve = 24) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(1e-5, depth - bevel * 2), bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: seg, curveSegments: curve });
  return g.translate(0, 0, bevel);
}
function rrect(w, h, r, x = 0, y = 0, S = THREE.Shape) {
  const s = new S(), a = x - w / 2, b = y - h / 2, c = x + w / 2, d = y + h / 2;
  s.moveTo(a + r, b); s.lineTo(c - r, b); s.absarc(c - r, b + r, r, -Math.PI / 2, 0); s.lineTo(c, d - r); s.absarc(c - r, d - r, r, 0, Math.PI / 2);
  s.lineTo(a + r, d); s.absarc(a + r, d - r, r, Math.PI / 2, Math.PI); s.lineTo(a, b + r); s.absarc(a + r, b + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
const quad = (w, h, u0, v0, u1, v1) => { const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv; for (let i = 0; i < 4; i++) a.setXY(i, a.getX(i) ? u1 : u0, a.getY(i) ? v1 : v0); return g; };

// metres per texture tile; geometry in these materials gets box-projected uvs so grain has one size everywhere
const TILE = { paint: 0.019, satin: 0.019, leather: 0.05, metal: 0.09, steel: 0.09, rubber: 0.03 };
class Bag {
  constructor(mats) { this.mats = mats; this.by = {}; }
  add(name, geo, m) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (m) g.applyMatrix4(m);
    const p = g.attributes.position, nr = g.attributes.normal, u = g.attributes.uv, t = TILE[name];
    if (t) for (let i = 0; i < p.count; i += 3) {
      const s = [0, 0, 0]; for (let k = 0; k < 3; k++) { s[0] += nr.getX(i + k); s[1] += nr.getY(i + k); s[2] += nr.getZ(i + k); }
      const [ax, ay, az] = s.map(Math.abs);
      for (let k = i; k < i + 3; k++) {
        const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
        if (ax > ay && ax > az) u.setXY(k, z / t, y / t); else if (ay > az) u.setXY(k, x / t, z / t); else u.setXY(k, x / t, y / t);
      }
    }
    if (name === 'paint' || name === 'satin') {
      if (!g.attributes.color) { // worn bevels: facets that face no axis are a touch lighter
        const c = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) {
          const d = Math.max(Math.abs(nr.getX(i)), Math.abs(nr.getY(i)), Math.abs(nr.getZ(i)));
          c.fill(1 + (geo.userData.wear ?? 0.9) * smooth(0.97, 0.75, d), i * 3, i * 3 + 3);
        }
        g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      }
    } else g.deleteAttribute('color');
    (this.by[name] ||= []).push(g); return this;
  }
  build(parent) {
    for (const [name, list] of Object.entries(this.by)) {
      const mesh = new THREE.Mesh(mergeGeometries(list), this.mats[name]);
      const solid = !mesh.material.transparent; mesh.castShadow = mesh.receiveShadow = solid; mesh.name = name; parent.add(mesh);
    }
    return parent;
  }
}

// ---------- body surface ----------
const BOT = -0.135, TOP = 0.095, N = 240;
const OUT = new THREE.CatmullRomCurve3([
  [-0.19, -0.075], [-0.191, -0.03], [-0.187, 0.012], [-0.175, 0.038], [-0.156, 0.049], [-0.137, 0.043], [-0.123, 0.022], [-0.115, 0], [-0.104, -0.013], [-0.088, -0.016],
  [-0.04, -0.016], [0.04, -0.016], [0.1, -0.016], [0.14, -0.018], [0.16, -0.026], [0.169, -0.045], [0.17, -0.07], [0.168, -0.1], [0.158, -0.115], [0.14, -0.118],
  [0.05, -0.118], [-0.05, -0.118], [-0.15, -0.118], [-0.172, -0.115], [-0.186, -0.1],
].map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal').getSpacedPoints(N).slice(0, N);
const NRM = OUT.map((_, i) => { const a = OUT[(i + N - 1) % N], b = OUT[(i + 1) % N]; return new THREE.Vector3(-(b.z - a.z), 0, b.x - a.x).normalize(); });
const at = (x, z) => OUT.reduce((b, p, i) => { const d = Math.hypot(p.x - x, p.z - z); return d < b[0] ? [d, i] : b; }, [9, 0])[1];
const drop = (y, z) => 0.028 * smooth(-0.035, 0.055, z) * clamp((y - 0.03) / 0.065);
function skinPoint(i, y, off = 0) {
  const i0 = ((Math.floor(i) % N) + N) % N, i1 = (i0 + 1) % N, f = i - Math.floor(i);
  let x = OUT[i0].x * (1 - f) + OUT[i1].x * f, z = OUT[i0].z * (1 - f) + OUT[i1].z * f;
  const nx = NRM[i0].x * (1 - f) + NRM[i1].x * f, nz = NRM[i0].z * (1 - f) + NRM[i1].z * f;
  if (z > -0.016) z = -0.016 + (z + 0.016) * (1 - 0.2 * smooth(-0.02, -0.135, y) - 0.13 * Math.exp(-(((y - 0.034) / 0.02) ** 2)));
  x += nx * off; z += nz * off;
  return [x, y - drop(y, z), z];
}
// a raised pad that follows the body: outline indices i0..i1, heights y0..y1, rounded corners
function pad(i0, i1, y0, y1, off, { lip = 0.0022, round = 0.01, bulge = 0 } = {}) {
  if (i1 < i0) i1 += N;
  const nu = Math.max(6, Math.ceil(i1 - i0)), nv = Math.max(6, Math.ceil((y1 - y0) / 0.004)), step = 0.0043, wide = (i1 - i0) * step;
  const e = [0, lip * 0.35, lip], axis = (len, n) => [...e, ...Array.from({ length: n - 1 }, (_, k) => lip + (len - 2 * lip) * (k + 1) / n), len - lip, len - lip * 0.35, len];
  const U = axis(wide, nu), V = axis(y1 - y0, nv), pos = [], idx = [];
  V.forEach((v) => {
    const c = Math.max(0, round - Math.min(v, y1 - y0 - v)), ins = round - Math.sqrt(Math.max(0, round * round - c * c));
    U.forEach((u) => {
      const uu = ins + u * (wide - 2 * ins) / wide, d = Math.min(u, wide - u, v, y1 - y0 - v), k = clamp(d / lip);
      const b = bulge * Math.sin(Math.PI * u / wide) * Math.sin(Math.PI * v / (y1 - y0));
      pos.push(...skinPoint(i0 + uu / step, y0 + v, -0.0006 + (off + 0.0006) * Math.sqrt(k * (2 - k)) + b));
    });
  });
  const w = U.length;
  for (let j = 0; j < V.length - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; idx.push(a, a + 1, a + w + 1, a, a + w + 1, a + w); }
  const g = tris(pos); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function strip(i0, i1, y0, y1, off) { // thin seam line
  if (i1 <= i0) i1 += N; const pos = [];
  for (let i = i0; i < i1; i++) { const a = skinPoint(i, y0, off), b = skinPoint(i + 1, y0, off), c = skinPoint(i + 1, y1, off), d = skinPoint(i, y1, off); pos.push(...a, ...b, ...c, ...a, ...c, ...d); }
  return flat(tris(pos));
}

export async function dslr({ screens = [], tier = 3 } = {}) {
  const [leatherN, leatherR, brushedN, brushedR] = await Promise.all(['leather_n.webp', 'leather_r.webp', 'brushed_n.webp', 'brushed_r.webp'].map(load));
  if (document.fonts?.load) await Promise.all([400, 600].map((w) => document.fonts.load(w + ' 40px "Instrument Sans"').catch(() => 0)));
  const [paintN, paintR] = crinkle();
  const F = (px, w = 600) => `${w} ${px}px "Instrument Sans", Arial, sans-serif`;
  const seg = tier > 1 ? 112 : 72;

  // lettering: lens scales
  const lensText = sheet(4096, 256, (c, w) => {
    c.fillStyle = '#eceef0'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = F(50); // row 0: focal lengths, centred on the top of the barrel (u = .25)
    [['24', 0.17], ['35', 0.205], ['50', 0.245], ['70', 0.285], ['85', 0.315], ['105', 0.35]].forEach(([s, u]) => { c.fillText(s, u * w, 26); c.fillRect(u * w - 2, 50, 4, 14); });
    c.font = F(36); // row 1: distances
    [['0.4', 0.17], ['0.5', 0.195], ['0.7', 0.22], ['1', 0.243], ['1.5', 0.266], ['3', 0.29], ['∞', 0.318]].forEach(([s, u]) => { c.fillStyle = '#eceef0'; c.fillText(s, u * w, 80); c.fillRect(u * w - 2, 106, 3, 14); });
    c.fillStyle = '#5fd8e6'; c.font = F(26); c.fillText('m', 0.337 * w, 82);
    c.fillStyle = '#e8eaec'; c.font = F(36); c.textBaseline = 'middle'; // row 2: name ring
    const say = 'PRIVATE MACHINE   24-105mm  1:2.8   ø77'; c.letterSpacing = '5px';
    c.fillText(say, w * 0.25, 160); c.fillText('DHRUV PUROHIT   ASPHERICAL  MULTI-COATED', w * 0.75, 160);
    c.letterSpacing = '3px'; c.font = F(40); c.fillStyle = '#d4d7da'; c.fillText('24-105mm  f/2.8', w * 0.02 + 340, 225); c.fillText('PRIVATE MACHINE', w * 0.5, 225); // row 3
  });
  // lettering: body. Left 1536 px is the back (0.33 x 0.22), the right column holds the rest.
  const bodyText = sheet(2048, 1024, (c) => {
    c.fillStyle = '#dfe2e4'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const X = (x) => (0.16 - x) / 0.33 * 1536, Y = (y) => (0.09 - y) / 0.22 * 1024;
    const lab = (s, x, y, px = 21) => { c.font = F(px); c.fillText(s, X(x), Y(y)); };
    lab('MENU', 0.1, 0.0585); lab('INFO', 0.074, 0.0585); lab('AF-ON', -0.1, 0.0775); lab('AEL', -0.124, 0.0775); lab('LV', -0.062, 0.0635);
    lab('Q', -0.066, 0.0075); lab('PLAY', -0.062, -0.0855, 17); lab('ZOOM', -0.086, -0.0855, 17); lab('DEL', -0.11, -0.0855, 17); lab('SET', -0.088, -0.04, 20);
    c.font = F(17, 400); c.fillStyle = '#8b9094'; c.fillText('PRIVATE MACHINE', X(0.035), Y(-0.0935));
    c.fillStyle = '#f2f3f4'; c.letterSpacing = '6px'; let px = 58; do c.font = F(px); while (c.measureText('DHRUV PUROHIT').width > 470 && --px); c.fillText('DHRUV PUROHIT', 1795, 48); c.letterSpacing = '7px';
    c.font = F(28, 400); c.fillText('PRIVATE MACHINE', 1792, 128); c.letterSpacing = '0px';
    c.save(); c.translate(1792, 420); // mode dial
    ['M', 'A', 'S', 'P', 'AI', '●', 'C1', 'C2'].forEach((s, i) => { c.save(); c.rotate(i / 8 * TAU); c.fillStyle = s === 'AI' ? '#6fe3ee' : '#f0f1f2'; c.font = F(54); c.fillText(s, 0, -150); c.restore(); });
    c.restore();
    c.font = F(30); c.fillStyle = '#dfe2e4'; c.fillText('ISO', 1600, 720); c.fillText('AF', 1700, 720); c.fillText('OFF', 1800, 720); c.fillText('ON', 1900, 720);
  });
  const T = (px0, py0, px1, py1) => [px0 / 2048, 1 - py1 / 1024, px1 / 2048, 1 - py0 / 1024];
  const lcd = sheet(768, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0b4250'); g.addColorStop(1, '#072a36'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = c.strokeStyle = '#a5f6ff'; c.textBaseline = 'middle';
    c.font = F(150); c.fillText('1/250', 40, 110); c.font = F(120); c.fillText('F2.8', 455, 115);
    c.lineWidth = 4; c.strokeRect(24, 212, w - 48, 1);
    c.font = F(64); c.fillText('ISO 400', 40, 280); c.fillText('AWB', 330, 280); c.fillText('RAW', 500, 280);
    for (let i = -9; i <= 9; i++) c.fillRect(w / 2 + i * 32 - 3, 350, 6, i % 3 ? 20 : 40); c.fillRect(w / 2 + 26, 402, 12, 26);
    c.font = F(56); c.fillText('M', 40, 460); c.fillText('[ 999 ]', 300, 460); c.strokeRect(610, 436, 100, 46); c.fillRect(712, 450, 10, 18); for (let i = 0; i < 3; i++) c.fillRect(620 + i * 30, 446, 22, 26);
  });
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const nv = (v) => new THREE.Vector2(v, v);
  const text = (map) => S({ map, transparent: true, roughness: 0.5, metalness: 0, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mats = {
    paint: S({ color: 0x222326, roughness: 0.74, metalness: 0.25, normalMap: paintN, roughnessMap: paintR, normalScale: nv(0.55), vertexColors: true }),
    satin: S({ color: 0x131416, roughness: 0.42, metalness: 0.55, normalMap: paintN, normalScale: nv(0.1), vertexColors: true }),
    leather: S({ color: 0x141414, roughness: 0.95, metalness: 0, normalMap: leatherN, roughnessMap: leatherR, normalScale: nv(1.1) }),
    rubber: S({ color: 0x101011, roughness: 0.72, metalness: 0, normalMap: paintN, normalScale: nv(0.18) }),
    metal: S({ color: 0xb9bcc0, roughness: 0.55, metalness: 1, normalMap: brushedN, roughnessMap: brushedR, normalScale: nv(0.35) }),
    steel: S({ color: 0x55585d, roughness: 0.5, metalness: 1, normalMap: brushedN, roughnessMap: brushedR, normalScale: nv(0.25) }),
    gloss: S({ color: 0x060708, roughness: 0.12, metalness: 0.1, envMapIntensity: 0.7 }),
    dark: S({ color: 0x050506, roughness: 0.85, metalness: 0.1, side: THREE.DoubleSide }),
    lensText: text(lensText), bodyText: text(bodyText),
  };

  // A cared-for object is never perfectly even: soft patches in the shine, a trace of dust on top, polish where hands go.
  // The spread of the normals inside one pixel makes the surface rougher, so small highlights do not shimmer.
  for (const [name, rough, dust] of [['paint', 0.11, 0.012], ['satin', 0.12, 0.010], ['leather', 0.10, 0.008], ['rubber', 0.14, 0.014], ['metal', 0.16, 0], ['steel', 0.14, 0], ['gloss', 0.10, 0.012]]) {
    const key = `worn ${name}`;
    mats[name].customProgramCacheKey = () => key;
    mats[name].onBeforeCompile = (p) => {
      p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt, vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vUp = normal;');
      p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vAt, vUp;
        float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
          return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          float worn = n3(vAt * 60.) * .4 + n3(vAt * 210.) * .35 + n3(vAt * 900.) * .25;
          roughnessFactor = clamp(roughnessFactor + (worn - .5) * ${rough.toFixed(3)} * 2., .04, 1.);
          float lies = smoothstep(.55, .95, normalize(vUp).y) * smoothstep(.35, .75, worn) * ${dust.toFixed(3)};
          diffuseColor.rgb += lies * vec3(.55, .56, .58); roughnessFactor = min(1., roughnessFactor + lies * 3.);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          vec3 nx = dFdx(normal), ny = dFdy(normal);
          roughnessFactor = sqrt(min(1., roughnessFactor * roughnessFactor + min(.18, .5 * (dot(nx, nx) + dot(ny, ny)))));`);
    };
  }

  const group = new THREE.Group(); group.name = 'dslr';
  const body = new Bag(mats), neon = [], screws = [];

  // ---------- shell ----------
  const RB = 0.011, rows = [];
  for (let k = 0; k <= 7; k++) { const a = k / 7 * Math.PI / 2; rows.push([BOT + RB * (1 - Math.sin(a)), -RB * (1 - Math.cos(a))]); }
  for (let k = 1; k < 30; k++) rows.push([BOT + RB + (TOP - BOT - 2 * RB) * k / 30, 0]);
  for (let k = 0; k <= 7; k++) { const a = k / 7 * Math.PI / 2; rows.push([TOP - RB * (1 - Math.sin(a)), -RB * (1 - Math.cos(a))]); }
  rows.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const loop = (y, off) => OUT.map((_, i) => skinPoint(i, y, off));
  const rings = rows.map(([y, off]) => loop(y, off));
  const cap = (y) => { const e = loop(y, -RB); return Array.from({ length: 9 }, (_, k) => e.map(([x, , z]) => { const f = k / 8, zz = z + (-0.066 - z) * f, xx = x + (clamp(x, -0.15, 0.13) - x) * f; return [xx, y - drop(y, zz), zz]; })); };
  const all = [...cap(BOT).reverse().slice(0, -1), ...rings, ...cap(TOP).slice(1)];
  const inHole = (p) => Math.hypot(p[0], p[1]) < 0.061 && p[2] > -0.05;
  const shell = loft(all, (a, b) => inHole(a) && inHole(b));
  { // worn edges only on the top and bottom bevels
    const n = shell.attributes.normal, p = shell.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const e = Math.abs(n.getY(i)); c.fill(1 + 0.8 * smooth(0.35, 0.65, e) * smooth(0.96, 0.75, e), i * 3, i * 3 + 3); }
    shell.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  body.add('paint', shell);

  // rubber skins, doors, seams
  const gripA = at(-0.189, -0.088), gripB = at(-0.106, -0.012);
  body.add('leather', pad(gripA, gripB, -0.12, 0.047, 0.0014, { round: 0.012 }));
  body.add('leather', pad(at(0.101, -0.016), at(0.169, -0.045), -0.12, 0.047, 0.0014, { round: 0.008 }));
  body.add('leather', pad(at(-0.12, -0.118), at(-0.176, -0.113), -0.018, 0.05, 0.002, { round: 0.012, bulge: 0.0055, lip: 0.003 }));
  const side = [at(0.17, -0.054), at(0.168, -0.101)];
  body.add('rubber', pad(side[0], side[1], -0.028, 0.04, 0.0013, { round: 0.005 })).add('rubber', pad(side[0], side[1], -0.112, -0.034, 0.0013, { round: 0.005 }));
  for (const [y, l] of [[0.006, 0.011], [-0.073, 0.011]]) body.add('rubber', box(0.0016, 0.0016, l * 2, 0.0007), M(0.1716, y, -0.077));
  body.add('dark', strip(0, N, 0.0565, 0.0575, 0.00025)).add('dark', strip(0, N, -0.1262, -0.1254, 0.00025));

  // mount housing around the lens throat
  const tomb = new THREE.Shape(); tomb.moveTo(-0.076, -0.112); tomb.lineTo(0.076, -0.112); tomb.lineTo(0.09, -0.095); tomb.lineTo(0.09, 0); tomb.absarc(0, 0, 0.09, 0, Math.PI); tomb.lineTo(-0.09, -0.095); tomb.closePath();
  const hole = new THREE.Path(); hole.absarc(0, 0, 0.062, 0, TAU, true); tomb.holes.push(hole);
  body.add('paint', toCreasedNormals(plate(tomb, 0.026, 0.0055, 5, 48), 0.6), M(0, 0, -0.03));
  body.add('metal', turn([[0.0585, -0.006], [0.0775, -0.006], [0.0775, 0], [0.0585, 0]], { seg }));
  body.add('steel', turn([[0.0765, -0.0055], [0.081, -0.0055], [0.0792, -0.0025], [0.0765, -0.0022]], { seg, c: 0.0004 }));
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.35; const g = new THREE.Group(); new Bag(mats).add('steel', disc(0.0028, -0.001, 0.0006, 0.0004, 18)).add('steel', disc(0.0014, -0.009, -0.001, 0.0002, 12)).add('dark', box(0.0038, 0.0007, 0.0004, 0.0001, 1), M(0, 0, 0.0006, 0, 0, a * 3)).build(g); g.position.set(Math.cos(a) * 0.0715, Math.sin(a) * 0.0715, 0); group.add(g); screws.push(g); }
  body.add('dark', turn([[0.0585, -0.075], [0.0585, -0.05], [0.0585, -0.02], [0.0585, -0.002]].reverse(), { open: true, seg: 48 }));
  body.add('dark', turn([[0.03, -0.0745], [0.06, -0.0745]].reverse(), { open: true, seg: 48 })).add('gloss', plate(rrect(0.072, 0.05, 0.001), 0.002, 0.0003, 1), M(0, 0, -0.0755));
  // release button, function buttons
  body.add('steel', turn([[0.0095, -0.018], [0.0118, -0.018], [0.0118, -0.0125], [0.0095, -0.0125]], { seg: 40 }), M(0.1035, -0.012, 0)).add('satin', disc(0.0092, -0.018, -0.008, 0.0016), M(0.1035, -0.012, 0));
  for (const y of [-0.045, -0.066]) body.add('satin', disc(0.0052, -0.02, -0.0095, 0.0012, 28), M(-0.098, y, 0));

  // ---------- pentaprism ---------- (its housing lifts off when the camera opens)
  const hood = new Bag(mats), hoodG = new THREE.Group(); group.add(hoodG);
  const ring = ([y, hw, zf, zb, rf, rb]) => { // rounded trapezoid outline, front edge first
    const o = [], line = (x0, z0, x1, z1, n) => { for (let k = 0; k < n; k++) o.push([x0 + (x1 - x0) * k / n, y, z0 + (z1 - z0) * k / n]); };
    const turnBy = (cx, cz, r, a0, n) => { for (let k = 0; k < n; k++) { const a = a0 - k / n * Math.PI / 2; o.push([cx + r * Math.cos(a), y, cz + r * Math.sin(a)]); } };
    line(-hw + rf, zf, hw - rf, zf, 8); turnBy(hw - rf, zf - rf, rf, Math.PI / 2, 12); line(hw, zf - rf, hw, zb + rb, 6); turnBy(hw - rb, zb + rb, rb, 0, 8);
    line(hw - rb, zb, -hw + rb, zb, 8); turnBy(-hw + rb, zb + rb, rb, -Math.PI / 2, 8); line(-hw, zb + rb, -hw, zf - rf, 6); turnBy(-hw + rf, zf - rf, rf, Math.PI, 12); return o;
  };
  // height, half width, front, back, front corner, back corner: a soft-shouldered housing that grows out of the mount
  const keys = [[0.066, 0.089, -0.0135, -0.112, 0.02, 0.012], [0.082, 0.0885, -0.004, -0.1125, 0.019, 0.012], [0.0925, 0.0845, 0.0045, -0.114, 0.018, 0.012], [0.0985, 0.0775, 0.0064, -0.1145, 0.017, 0.012],
    [0.114, 0.0655, 0.004, -0.114, 0.0155, 0.012], [0.1295, 0.0555, 0.0017, -0.1125, 0.014, 0.012], [0.1345, 0.0515, -0.0012, -0.1105, 0.0135, 0.012], [0.1445, 0.0435, -0.0135, -0.1045, 0.0125, 0.012], [0.1495, 0.0385, -0.0205, -0.1, 0.012, 0.011], [0.1517, 0.033, -0.0265, -0.095, 0.011, 0.01]];
  const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
  const roof = [];
  keys.forEach((k, i) => { if (i === keys.length - 1) { roof.push(ring(k)); return; } for (let q = 0; q < 4; q++) roof.push(ring(k.map((v, j) => cr((keys[i - 1] || k)[j], v, keys[i + 1][j], (keys[i + 2] || keys[i + 1])[j], q / 4)))); });
  roof.push(ring([0.1521, 0.024, -0.035, -0.086, 0.008, 0.008]), ring([0.1521, 0.0005, -0.06, -0.061, 0.0002, 0.0002]));
  { const g = loft(roof); g.userData.wear = 0; hood.add('paint', g); }
  const tilt = Math.atan2(0.0039, 0.027);
  hood.add('bodyText', quad(0.088, 0.0165, ...T(1536, 0, 2048, 96)), M(0, 0.1175, 0.0040, -tilt)).add('bodyText', quad(0.07, 0.0052, ...T(1600, 110, 1984, 146)), M(0, 0.1055, 0.0058, -tilt));
  // hot shoe
  hood.add('dark', box(0.026, 0.002, 0.028, 0.0005), M(0, 0.1525, -0.062)).add('metal', box(0.0235, 0.0012, 0.026, 0.0004), M(0, 0.1537, -0.062));
  for (const s of [-1, 1]) hood.add('metal', box(0.0018, 0.0055, 0.028, 0.0005), M(s * 0.0125, 0.1555, -0.062)).add('metal', box(0.0055, 0.0012, 0.028, 0.0004), M(s * 0.0105, 0.158, -0.062));
  hood.add('metal', box(0.0262, 0.0045, 0.0014, 0.0004), M(0, 0.155, -0.0485)); for (const [x, z] of [[0, -0.06], [-0.005, -0.069], [0, -0.069], [0.005, -0.069]]) hood.add('steel', disc(0.0014, 0, 0.0008, 0.0003, 14), M(x, 0.1542, z, -Math.PI / 2));
  // eyepiece
  const eye = rrect(0.06, 0.042, 0.012); eye.holes.push(rrect(0.036, 0.021, 0.005, 0, 0, THREE.Path));
  hood.add('rubber', toCreasedNormals(plate(eye, 0.02, 0.0045, 5, 12), 0.7), M(0, 0.1105, -0.132)).add('gloss', quad(0.04, 0.025, 0, 0, 1, 1), M(0, 0.1105, -0.122, 0, Math.PI)).add('satin', box(0.066, 0.046, 0.012, 0.005), M(0, 0.1095, -0.112));
  hood.add('steel', ribs(0.0062, 0, 0.007, 24, 0.0007), M(-0.041, 0.112, -0.1105, 0, -Math.PI / 2)).add('steel', disc(0.0056, 0, 0.0069, 0.0006, 28), M(-0.041, 0.112, -0.1105, 0, -Math.PI / 2));

  hood.build(hoodG);
  // the glass block under the housing
  const penta = new THREE.Shape(); [[-0.034, 0], [0.03, 0], [0.034, 0.012], [0.012, 0.038], [-0.022, 0.03]].forEach(([x, y], i) => (i ? penta.lineTo(x, y) : penta.moveTo(x, y))); penta.closePath();
  const prism = new THREE.Mesh(toCreasedNormals(plate(penta, 0.056, 0.0012, 3), 0.3), new THREE.MeshPhysicalMaterial({ color: 0x0b1a20, roughness: 0.04, metalness: 0, ior: 1.8, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.6, iridescenceIOR: 1.4, iridescenceThicknessRange: [300, 300], envMapIntensity: 1.8 }));
  prism.rotation.y = -Math.PI / 2; prism.position.set(0.028, 0.0955, -0.062); prism.castShadow = true; group.add(prism);

  // ---------- top deck ----------
  const up = -Math.PI / 2, y0 = TOP;
  body.add('gloss', box(0.069, 0.0036, 0.05, 0.0014, 4), M(-0.135, y0 + 0.0008, -0.077));
  const lcdMat = S({ color: 0x000000, roughness: 0.2, emissive: 0xffffff, emissiveMap: lcd, emissiveIntensity: 1.5 });
  const top = new THREE.Mesh(new THREE.PlaneGeometry(0.058, 0.0387), lcdMat); top.rotation.set(up, 0, Math.PI); top.position.set(-0.135, y0 + 0.0028, -0.077); group.add(top); neon.push(top);
  for (const [x, z] of [[-0.147, -0.036], [-0.126, -0.036]]) { const y = y0 - drop(TOP, z); body.add('satin', disc(0.0052, -0.004, 0.0022, 0.0009, 28), M(x, y, z, up + 0.05)); }
  body.add('bodyText', quad(0.012, 0.0045, ...T(1552, 700, 1648, 740)), M(-0.147, y0 + 0.0008, -0.0455, up, 0, Math.PI)).add('bodyText', quad(0.012, 0.0045, ...T(1652, 700, 1748, 740)), M(-0.126, y0 + 0.0008, -0.0455, up, 0, Math.PI));
  // shutter release on the sloped nose, power collar round it
  const nose = new THREE.Group(), nz = 0.012, slope = 0.43; nose.position.set(-0.155, y0 - drop(TOP, nz), nz); nose.rotation.x = slope; group.add(nose);
  const collar = new Bag(mats), stand = M(0, 0, 0, up);
  collar.add('satin', turn([[0.0096, -0.004], [0.0165, -0.004], [0.0165, 0.0028], [0.0096, 0.0028]], { seg: 56, c: 0.001 }).applyMatrix4(stand)).add('satin', ribs(0.0174, -0.002, 0.0022, 44, 0.0012, 0.55, 0.0004).applyMatrix4(stand)).add('satin', box(0.006, 0.0042, 0.009, 0.0016), M(0.0165, 0.0014, 0.004, 0, -0.35)).add('dark', disc(0.0098, -0.004, 0.0004, 0.0002).applyMatrix4(stand));
  collar.build(nose);
  const press = new THREE.LatheGeometry([[0, 0.0046], [0.003, 0.0047], [0.006, 0.0052], [0.0078, 0.0054], [0.0085, 0.0049], [0.0087, 0.004], [0.0087, -0.004]].reverse().map(([r, y]) => new THREE.Vector2(r, y)), 48);
  const shutter = new THREE.Mesh(press, S({ color: 0x9a9da2, roughness: 0.28, metalness: 1 })); shutter.castShadow = shutter.receiveShadow = true; nose.add(shutter);
  // command dials
  const wheel = (w, r) => { const g = ribs(r, -w / 2, w / 2, 30, 0.0012, 0.55, 0.0006); return [g, disc(r - 0.001, -w / 2 + 0.0003, w / 2 - 0.0003, 0.0006, 40)]; };
  for (const g of wheel(0.017, 0.0105)) body.add('satin', g, M(-0.155, 0.056, 0.0415, 0, Math.PI / 2));
  for (const g of wheel(0.024, 0.0105)) body.add('satin', g, M(-0.147, 0.0745, -0.1125, 0, Math.PI / 2));
  // mode dial
  const dial = new THREE.Group(); dial.position.set(0.128, y0, -0.064); group.add(dial);
  new Bag(mats).add('satin', ribs(0.0225, 0.0025, 0.0125, 54, 0.0011, 0.55, 0.0006).applyMatrix4(stand)).add('satin', turn([[0, 0.002, 0], [0.0214, 0.002], [0.0214, 0.0142, 0.0014], [0.0185, 0.0142, 0.0005], [0.0178, 0.0134, 0.0003], [0, 0.0134, 0]], { seg: 64 }).applyMatrix4(stand))
    .add('metal', turn([[0.0186, 0.0142], [0.0197, 0.0142], [0.0197, 0.0146], [0.0186, 0.0146]], { seg: 64, c: 0.0002 }).applyMatrix4(stand)).add('bodyText', quad(0.035, 0.035, ...T(1592, 220, 1992, 620)), M(0, 0.0136, 0, up, 0, Math.PI)).build(dial);
  body.add('steel', disc(0.0205, -0.002, 0.0022, 0.0005, 56), M(0.128, y0, -0.064, up)).add('metal', box(0.0012, 0.0008, 0.006, 0.0003), M(0.102, y0 + 0.0003, -0.064, 0, Math.PI / 2));
  // strap lugs
  for (const s of [-1, 1]) { const x = s < 0 ? -0.189 : 0.1685; body.add('metal', box(0.006, 0.012, 0.013, 0.0022, 4), M(x, 0.072, -0.072)).add('metal', new THREE.TorusGeometry(0.0072, 0.0011, 10, 28), M(x + s * 0.0055, 0.069, -0.072, 0, 0, s * 0.35)); }
  // tripod socket
  body.add('metal', disc(0.012, 0, 0.0012, 0.0004), M(0, BOT, -0.06, Math.PI / 2)).add('dark', disc(0.005, 0, 0.0014, 0.0003), M(0, BOT, -0.06, Math.PI / 2));

  // ---------- back ----------
  const Z = -0.118, back = Math.PI;
  body.add('satin', toCreasedNormals(plate(rrect(0.166, 0.121, 0.007), 0.009, 0.0022, 4, 8), 0.7), M(0.035, -0.036, Z + 0.003, 0, back)).add('gloss', plate(rrect(0.159, 0.114, 0.005), 0.002, 0.0006, 2, 8), M(0.035, -0.036, Z - 0.0052, 0, back));
  const viewer = sheet(960, 640, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#07222c'); g.addColorStop(1, '#250b2c'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#dff8fb'; c.font = F(64); c.textAlign = 'center'; c.fillText('PRIVATE MACHINE', w / 2, h / 2); c.font = F(30, 400); c.fillText('1/250   F2.8   ISO 400', w / 2, h - 50); });
  const pics = await Promise.all((screens || []).map((s) => typeof s === 'string' ? new THREE.TextureLoader().loadAsync(s).then((t) => { t.colorSpace = THREE.SRGBColorSpace; return t; }).catch(() => null) : s));
  const pic = (i) => pics[i] || viewer;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.1), S({ color: 0x222222, roughness: 0.16, metalness: 0, map: pic(0), emissive: 0xffffff, emissiveMap: pic(0), emissiveIntensity: 0.95 }));
  screen.position.set(0.035, -0.034, Z - 0.0076); screen.rotation.y = back; screen.name = 'screen'; group.add(screen);
  const setScreen = (i) => { const t = pic(i); if (screen.material.map !== t) { screen.material.map = screen.material.emissiveMap = t; screen.material.needsUpdate = true; } };
  body.add('bodyText', quad(0.33, 0.22, 0, 0, 0.75, 1), M(-0.005, -0.02, Z - 0.0005, 0, back));
  const key = (x, y, r = 0.0056) => body.add('satin', disc(r, 0, 0.0032, 0.0009, 32), M(x, y, Z + 0.0008, 0, back)).add('dark', turn([[r, 0], [r + 0.0009, 0], [r + 0.0009, 0.0011], [r, 0.0011]], { seg: 32, c: 0 }), M(x, y, Z + 0.0004, 0, back));
  for (const [x, y] of [[0.1, 0.05], [0.074, 0.05], [-0.1, 0.068], [-0.124, 0.068], [-0.066, -0.001], [-0.062, 0.0545], [-0.062, -0.095], [-0.086, -0.095], [-0.11, -0.095]]) key(x, y);
  // joystick
  body.add('satin', disc(0.0085, 0, 0.0022, 0.0009), M(-0.084, 0.034, Z + 0.0006, 0, back)).add('rubber', ribs(0.0052, 0.002, 0.0078, 20, 0.0007), M(-0.084, 0.034, Z, 0, back)).add('rubber', disc(0.0047, 0, 0.0082, 0.0012), M(-0.084, 0.034, Z, 0, back));
  // thumb wheel
  const W = M(-0.088, -0.04, Z + 0.0005, 0, back);
  body.add('satin', ribs(0.0262, 0.0005, 0.0052, 72, 0.001, 0.55, 0.0006), W).add('satin', turn([[0.0125, 0], [0.0253, 0], [0.0253, 0.0056, 0.0012], [0.015, 0.0044], [0.0125, 0.0036]], { seg: 72 }), W).add('gloss', disc(0.0112, 0, 0.0048, 0.0012), W);
  body.add('bodyText', quad(0.012, 0.006, ...(() => { const cx = (0.16 + 0.088) / 0.33 * 1536, cy = (0.09 + 0.04) / 0.22 * 1024; return T(cx - 28, cy - 14, cx + 28, cy + 14); })()), M(-0.088, -0.04, Z - 0.0046, 0, back));
  const led = (x, y, z, r, ry, color, k) => { const m = new THREE.Mesh(disc(r, 0, 0.0008, 0.0003, 20), S({ color: 0x050505, emissive: color, emissiveIntensity: k })); m.position.set(x, y, z); m.rotation.y = ry; group.add(m); neon.push(m); };
  led(-0.137, -0.095, Z + 0.0001, 0.0017, back, 0x38ffd0, 6);
  led(0.112, 0.0655, -0.0155, 0.0014, 0, 0x2ae6ff, 7);
  // lamp on the front, used as the flash
  body.add('steel', turn([[0.0078, -0.004], [0.0105, -0.004], [0.0105, 0.0022], [0.0078, 0.0016]], { seg: 40 }), M(-0.0975, 0.0425, -0.0145)); body.build(group);
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 32, 8, 0, TAU, 0, 0.68).rotateX(Math.PI / 2).translate(0, 0, -0.0098), S({ color: 0x6d747a, roughness: 0.14, metalness: 0.75, emissive: 0xfff1dc, emissiveIntensity: 0.12 }));
  flash.position.set(-0.0975, 0.0425, -0.0135); flash.name = 'flash'; group.add(flash);

  // ---------- lens ----------
  const barrel = new THREE.Group(); barrel.name = 'barrel'; group.add(barrel);
  const part = (fill) => { const g = new THREE.Group(), b = new Bag(mats); fill(b); b.build(g); barrel.add(g); return g; };
  const RI = 0.0572, row = (k) => [1 - (k + 1) * 0.25 + 0.004, 1 - k * 0.25 - 0.004], O = { seg };
  const rear = part((b) => {
    b.add('metal', turn([[0.053, -0.006], [0.0578, -0.006], [0.0578, 0.001], [0.053, 0.001]], O));
    b.add('satin', turn([[RI, 0.0004], [0.0625, 0.0004], [0.0645, 0.006], [0.0645, 0.0135], [0.0665, 0.0205], [RI, 0.0205]], O));
    b.add('metal', turn([[0.066, 0.0192], [0.0683, 0.0192], [0.0683, 0.0214], [0.066, 0.0214]], { seg, c: 0.0005 }));
    b.add('lensText', band(0.0647, 0.0068, 0.0647, 0.0128, ...row(3)));
  });
  const grip = (z0, z1, rr) => (b) => {
    b.add('satin', turn([[RI, z0], [rr - 0.0012, z0, 0.0008], [rr - 0.0012, z1, 0.0008], [RI, z1]], O));
    b.add('rubber', turn([[rr - 0.002, z0 + 0.0125], [rr, z0 + 0.0125, 0.0008], [rr, z1 - 0.0008, 0.0008], [rr - 0.002, z1 - 0.0008]], O));
  };
  const zoom = part((b) => {
    grip(0.022, 0.0675, 0.0692)(b);
    b.add('rubber', ribs(0.0712, 0.0362, 0.0655, 64, 0.0024, 0.66, 0.0012)); b.add('lensText', band(0.0682, 0.0232, 0.0682, 0.0336, ...row(0)));
  });
  const mid = part((b) => {
    b.add('satin', turn([[RI, 0.068], [0.0668, 0.068], [0.0668, 0.0915], [RI, 0.0915]], O));
    b.add('metal', turn([[0.066, 0.0892], [0.0689, 0.0892], [0.0689, 0.0914], [0.066, 0.0914]], { seg, c: 0.0005 }));
    b.add('gloss', band(0.0672, 0.071, 0.0672, 0.0862, 0, 1, { a0: 0.98, a1: 2.18, seg: 32 })); b.add('lensText', band(0.0674, 0.0735, 0.0674, 0.0838, ...row(1)));
    b.add('steel', box(0.0045, 0.012, 0.016, 0.0014), M(-0.0665, 0, 0.0785)); b.add('satin', box(0.0035, 0.008, 0.006, 0.0012), M(-0.0692, 0.001, 0.0785));
  });
  const focus = part((b) => {
    b.add('satin', turn([[RI, 0.092], [0.068, 0.092], [0.068, 0.1315], [RI, 0.1315]], O));
    b.add('rubber', turn([[0.066, 0.0945], [0.0696, 0.0945, 0.0008], [0.0696, 0.1292, 0.0008], [0.066, 0.1292]], O));
    for (const [a, c] of [[0.0965, 0.1068], [0.1072, 0.1168], [0.1172, 0.1274]]) b.add('rubber', ribs(0.0713, a, c, 84, 0.0021, 0.62, 0.001));
  });
  const nose2 = part((b) => {
    b.add('satin', turn([[0.056, 0.132], [0.0695, 0.132], [0.072, 0.139], [0.072, 0.171, 0.0014], [0.0635, 0.172, 0.0006], [0.0632, 0.1655, 0], [0.0525, 0.1605, 0.0003], [0.0525, 0.1585, 0], [0.056, 0.1575, 0]], O));
    b.add('metal', turn([[0.0715, 0.1418], [0.0725, 0.1418], [0.0725, 0.1432], [0.0715, 0.1432]], { seg, c: 0.0003 }));
    const th = []; for (let k = 0; k < 6; k++) th.push([0.0634, 0.1712 - k * 0.0009], [0.0627, 0.17075 - k * 0.0009]); b.add('steel', turn(th, { seg, open: true }));
    b.add('lensText', band(0.0618, 0.16505, 0.0542, 0.1615, row(2)[1], row(2)[0], { front: true }));
  });
  const glow = new THREE.Mesh(new THREE.TorusGeometry(0.0628, 0.00045, 8, 128), S({ color: 0x000000, emissive: 0x35dcff, emissiveIntensity: 5 })); glow.position.z = 0.1659; nose2.add(glow); neon.push(glow);

  // glass: reflections at full strength over a clear body (src ONE), so coatings read without the transmission pass
  // plus a faint two-colour bloom towards the rim, as a multi-coated element shows against any soft light
  const glass = (tint, inner, rim, lo, hi) => {
    const m = new THREE.MeshPhysicalMaterial({
      color: 0x020304, roughness: 0.03, metalness: 0, ior: 1.9, specularColor: tint, specularIntensity: 1, envMapIntensity: 1.6, iridescence: 1, iridescenceIOR: 1.45, iridescenceThicknessRange: [lo, hi],
      transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    m.onBeforeCompile = (s) => {
      s.uniforms.uIn = { value: new THREE.Color(inner) }; s.uniforms.uRim = { value: new THREE.Color(rim) };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = length(position.xy) / 0.05;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vR;\nuniform vec3 uIn, uRim;')
        .replace('#include <emissivemap_fragment>', `float side = 0.5 + 0.5 * dot(normal, normalize(vec3(-0.55, 0.75, 0.35)));
          float coat = smoothstep(0.25, 1.0, vR) * side * side;
          totalEmissiveRadiance += mix(uIn, uRim, smoothstep(0.5, 1.0, vR)) * (coat * 0.1 + 0.003);`);
    };
    return m;
  };
  const coats = [glass(0xb08aff, 0x3a22c8, 0xb02cff, 300, 300), glass(0x6cf0b4, 0x0a5a60, 0x18c88a, 420, 420), glass(0xffbd78, 0x5a1c50, 0xff8a2a, 240, 240)];
  // [home z, glass radius, front sag, back sag, centre thickness, coat]; positive sag bulges outward
  const elements = [[0.1535, 0.0495, 0.0085, -0.003, 0.0045, 0], [0.128, 0.0515, 0.006, 0.005, 0.004, 1], [0.108, 0.051, -0.005, -0.004, 0.0035, 2], [0.086, 0.05, 0.007, 0.004, 0.004, 0], [0.043, 0.049, -0.005, 0.005, 0.0035, 1], [0.018, 0.0485, 0.005, 0.006, 0.004, 2]].map(([home, r, a, bk, t, coat]) => {
    const g = part((b) => b.add('steel', turn([[r - 0.0008, -0.0035], [r + 0.0026, -0.0035], [r + 0.0026, -0.0012], [r + 0.0031, -0.0012], [r + 0.0031, 0.0012], [r + 0.0026, 0.0012], [r + 0.0026, 0.0035], [r - 0.0008, 0.0035]], { seg: 80, c: 0.0004 })));
    const p = [], K = 10, e = t / 2; // edge half thickness; surfaces are parabolic caps
    for (let k = 0; k <= K; k++) { const f = k / K; p.push(new THREE.Vector2(r * f, -e - bk * (1 - f * f))); }
    for (let k = K; k >= 0; k--) { const f = k / K; p.push(new THREE.Vector2(r * f, e + a * (1 - f * f))); }
    const m = new THREE.Mesh(new THREE.LatheGeometry(p, 72).rotateX(Math.PI / 2), coats[coat]); m.renderOrder = 2 + home * 10; g.add(m);
    g.position.z = home; g.userData.home = home; g.userData.span = [-Math.max(0.0035, e + bk), Math.max(0.0035, e + a)]; return g;
  });

  // ---------- iris: nine crescents, each swinging on its own pivot ----------
  const irisG = part((b) => b.add('satin', turn([[0.0412, 0.0018], [0.0555, 0.0018], [0.0555, 0.0034], [0.0412, 0.0034]], { seg: 80, c: 0.0005 })).add('steel', turn([[0.0412, -0.0034], [0.0555, -0.0034], [0.0555, -0.0018], [0.0412, -0.0018]], { seg: 80, c: 0.0005 })).add('metal', turn([[0.0535, -0.002], [0.0558, -0.002], [0.0558, 0.002], [0.0535, 0.002]], { seg: 80, c: 0.0003 })));
  const RP = 0.0475, inn = 0.0414, out = 0.0555, arc = 2.75, bl = new THREE.Shape();
  bl.absarc(0, 0, out, -0.1, arc, false); bl.absarc(0, 0, inn, arc + 0.08, -0.1, true); bl.closePath();
  const bladeG = new THREE.ExtrudeGeometry(bl, { depth: 0.00012, bevelEnabled: false, curveSegments: 28 }).translate(-RP, 0, 0);
  const blades = new THREE.InstancedMesh(bladeG, S({ color: 0x777b82, roughness: 0.42, metalness: 0.75, side: THREE.DoubleSide }), 18); blades.castShadow = blades.receiveShadow = true; blades.frustumCulled = false; irisG.add(blades);
  const irisHome = 0.063; irisG.position.z = irisHome; irisG.userData.span = [-0.0034, 0.0034];
  let last = -1; const m0 = new THREE.Matrix4(), m1 = new THREE.Matrix4();
  const iris = { group: irisG, set(o) {
    o = clamp(o); if (o === last) return; last = o;
    // a second set trails behind the first and stops early, closing the slits near the rim at small apertures
    for (let i = 0; i < 18; i++) {
      const reach = (1 - o) * 0.0392, phi = 2 * Math.asin((i < 9 ? reach : Math.min(reach, 0.029)) / (2 * RP));
      // each blade leans a little so it lies over the next one
      m0.makeRotationZ(i / 9 * TAU); m0.multiply(m1.makeTranslation(RP, 0, i < 9 ? 0.0004 : -0.0012)); m0.multiply(m1.makeRotationX(0.026)); m0.multiply(m1.makeRotationZ(phi)); blades.setMatrixAt(i, m0);
    }
    blades.instanceMatrix.needsUpdate = true;
  } };
  iris.set(0.45);

  // ---------- exploded view ----------
  const E = elements, line = [[rear, 0, 0.0214], [E[5]], [zoom, 0.022, 0.0675], [E[4]], [irisG], [mid, 0.068, 0.0915], [E[3]], [E[2]], [focus, 0.092, 0.1315], [E[1]], [nose2, 0.132, 0.172], [E[0]]]
    .map(([o, a, b]) => ({ o, home: o.position.z, a: a ?? o.position.z + o.userData.span[0], b: b ?? o.position.z + o.userData.span[1] }));
  const LONG = 0.555, START = 0.03, gap = (LONG - START - line.reduce((s, l) => s + l.b - l.a, 0)) / (line.length - 1);
  let cur = START; for (const l of line) { l.move = cur - l.a; cur += l.b - l.a + gap; }
  // The pose is a function of the timeline alone, apart from a slow breath. The front leaves first, 45 ms apart.
  const back2 = (x) => { x = clamp(x) - 1; return 1 + 2.25 * x * x * x + 1.25 * x * x; }; // 6% too far, then it settles
  const homes = { dial: dial.position.y, nose: nose.position.y, prism: prism.position.y }, near = elements.map(() => 0);
  const pose = (T, now = 0, chosen = -1, dt = 1) => {
    const calm = smooth(0.5, 0.6, T), breath = (i) => 0.0012 * calm * Math.sin(now * 1.3 + i * 1.7);
    barrel.rotation.z = -TAU / 6 * smooth(0.18, 0.27, T); // the bayonet lets go
    line.forEach((l, i) => { const late = (line.length - 1 - i) * 0.0173; l.o.position.z = l.home + l.move * back2((T - 0.21 - late * 0.8) / 0.19) + breath(i); });
    elements.forEach((o, i) => { near[i] += ((i === chosen ? 1 : 0) - near[i]) * (1 - Math.exp(-dt * 9)); o.scale.setScalar(1 + 0.16 * near[i]); });
    screws.forEach((g, i) => { const k = smooth(0.24 + i * 0.012, 0.44 + i * 0.012, T); g.position.z = 0.026 * k + breath(i) * k; g.rotation.z = k * TAU * 5; });
    hoodG.position.y = 0.062 * back2((T - 0.27) / 0.24) + breath(3); hoodG.rotation.x = -0.10 * smooth(0.27, 0.36, T) * (1 - smooth(0.4, 0.53, T));
    prism.position.y = homes.prism + 0.017 * back2((T - 0.32) / 0.22) + breath(5);
    dial.position.y = homes.dial + 0.026 * back2((T - 0.34) / 0.2) + breath(7); nose.position.y = homes.nose + 0.022 * back2((T - 0.36) / 0.19) + breath(9);
  };

  return { group, barrel, rings: [zoom, focus], elements, iris, pose, shutter, dial, flash, screen, setScreen, neon };
}
