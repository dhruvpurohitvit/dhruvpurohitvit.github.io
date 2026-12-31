// The 3D world: a room with the machine, and five rooms inside it. The page only passes in `state`.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/meshopt_decoder.module.js';
import { surface, texture, baked, bakedUniforms, Mirror, captureLight } from './surfaces.js';
import { Lens } from './lens.js';
import { desk, papers, screens, LENS, MOUNT } from './desk.js';
import { dslr } from './dslr.js';
import { barrel, route } from './barrel.js';
import { CX, CZ, sovereign, bear, pii, stockcast, nyc } from './chapters.js';

const query = new URLSearchParams(location.search);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const B = (x, y, z) => V(x, z, -y); // Blender has z up, three.js has y up
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const color = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);

// quality levels: 0 is for weak phones, 3 for a laptop with a graphics card
const TIERS = [
  { ratio: 0.8, samples: 0, blur: false, glow: false, mirror: 0, shadow: 512, dust: 0 },
  { ratio: 1.15, samples: 0, blur: false, glow: true, mirror: 0, shadow: 1024, dust: 60 },
  { ratio: 1.25, samples: 4, blur: true, taps: 16, glow: true, mirror: 0, shadow: 1024, dust: 120 },
  { ratio: 1.75, samples: 4, blur: true, taps: 30, glow: true, mirror: 768, shadow: 2048, dust: 220 },
];

// ---- where the camera stands ----
const MACHINE = B(0.34, 0.17, 0.925);
const ROOM = {
  intro: { at: B(-0.26, -1.16, 1.15), look: B(0.34, 0.12, 0.905), shift: [0.15, 0], rise: 0.23 },
  door: { at: B(0.34, 0.03, 0.94), look: B(0.34, 0.6, 0.94), shift: [0, 0], rise: 0 },
  work: { at: B(-0.34, -0.60, 1.52), look: B(-0.325, -0.06, 0.76), shift: [0.17, 0], rise: 0.22, cards: true },
  study: { at: B(0.30, -1.02, 1.50), look: B(0.42, 1.5, 1.42), shift: [-0.245, 0], rise: 0.20, cards: true } /* the board on the wall */,
  night: { at: B(-0.22, -1.06, 1.12), look: B(0.34, 0.12, 0.905), shift: [0.16, 0], rise: 0.19 },
};
// The walk round the camera while the intro scrolls: angle round it, angle from above, distance, how far
// the lens is pulled apart, and how far in front of the body the view looks.
const WALK = [
  { t: 0, turn: -0.44, tilt: 1.44, far: 1.08, open: 0, ahead: 0.06, shift: 0.17, rise: 0.0 },
  { t: 0.24, turn: -1.22, tilt: 0.42, far: 1.52, open: 0, ahead: 0.06, shift: 0.17, rise: 0.0 },
  { t: 0.46, turn: -3.06, tilt: 1.60, far: 0.80, open: 0, ahead: -0.06, shift: -0.19, rise: 0.0 },
  { t: 0.62, turn: -4.15, tilt: 0.26, far: 1.34, open: 0.15, ahead: 0.03, shift: 0.02, rise: 0.0 },
  { t: 0.82, turn: -4.98, tilt: 1.34, far: 1.22, open: 1, ahead: 0.25, shift: 0.13, rise: 0.0 },
  { t: 1, turn: -6.16, tilt: 1.47, far: 1.30, open: 1, ahead: 0.16, shift: 0.02, rise: 0.0 },
];
// One timeline (0 to 1) opens the camera. Scrolling scrubs it and a click plays it, so both give the same pose.
const HOLD_AT = 0.55, DIVE_AT = 0.72, RAIL = [0.60, 0.84];
const timeline = (orbit, position) => position > 0 ? DIVE_AT + (1 - DIVE_AT) * clamp(position / 0.5)
  : orbit < RAIL[1] ? HOLD_AT * clamp((orbit - RAIL[0]) / (RAIL[1] - RAIL[0])) : HOLD_AT + (DIVE_AT - HOLD_AT) * clamp((orbit - RAIL[1]) / (1 - RAIL[1]));
const OPEN_SECONDS = 2.6;
const HALO = color(0.30, 0.17, 0.06), PAPER = color(0.945, 0.925, 0.89), INK = color(0.012, 0.022, 0.038); // the last two are screen values
const CYAN = color(0.10, 0.72, 1), AMBER = color(1, 0.42, 0.10), RED = color(1, 0.05, 0.16);
const WHITE = color(1, 0.96, 0.9);
const PITCH = 22; // distance between two rooms inside
const LEVEL = [0, -8.5, 0.5, -8, 1]; // the height of each room: the way dives, climbs, dives and climbs
const STAND = V(-0.35, 2.3, 4.6);
const LOOK = V(0.7, 1.72, CZ);

// The day passes: morning in the first room, night in the last one.
const INSIDE = [
  { id: 'sovereign', make: sovereign, wide: 0.54, rise: 0.29, peak: 8, exposure: 0.38, haze: [0.95, 0.93, 0.88], hazeAmount: 0.010, key: { from: V(1, 0.85, 0.75), color: color(1, 0.93, 0.82), power: 5 }, look: V(0.72, 1.62, CZ), focus: 0,
    lamps: [['skylight', [0.86, 0.93, 1], 42, [0, 6.2, -3.05], [9, 0.02, 0.9]], ['side', [0.86, 0.93, 1], 12, [5.4, 2.5, 0.5], [0.02, 5.2, 12]]], beams: { from: [[-3.2, -1.6], [-0.9, 0.5]], sun: [1, -0.62, 0.62], tint: [1, 0.93, 0.82], power: 0.055 }, gain: [1, 0.995, 0.98], lift: [0.012, 0.012, 0.016] },
  { id: 'bear', dim: 1, make: bear, wide: 0.76, rise: 0.23, peak: 4, exposure: 0.85, haze: [0.3, 0.3, 0.3], hazeAmount: 0.004, key: { from: V(-0.5, 1, 1.1), color: color(1, 0.96, 0.9), power: 2.1 }, look: V(1.0, 1.95, CZ), focus: 0,
    lamps: [['skylight', [1, 0.96, 0.9], 9, [0, 6.2, 1.0], [9, 0.02, 1.2]], ['screen', [1, 1, 1], 1.1, [1.35, 2.35, -4.39], [5.3, 3.7, 0.02]]], gain: [1, 1, 1], lift: [0.012, 0.012, 0.016] },
  { id: 'pii', cool: [0.72, 0.8, 0.95], make: pii, wide: 0.68, gloss: 26,
    surfaces: { anodised: { color: [0.40, 0.285, 0.18], metalness: 0.85, roughness: 0.95, tile: 0.8 }, graphite: { color: [0.05, 0.048, 0.046], roughness: 0.34 }, concrete: { color: [0.36, 0.33, 0.30] } }, peak: 6, exposure: 0.95, haze: [0.5, 0.42, 0.34], hazeAmount: 0.004, key: { from: V(-0.55, 1.1, 0.9), color: color(1, 0.88, 0.72), power: 4.2 }, look: V(0.85, 1.9, CZ), focus: -0.3,
    lamps: [['skylight', [0.97, 0.98, 1], 34, [0, 6.2, 0.4], [9, 0.02, 1]]], gain: [1.01, 1, 0.975], lift: [0.010, 0.010, 0.013] },
  { id: 'stockcast', cool: [0.72, 0.66, 0.85], make: stockcast, wide: 0.66, peak: 7, exposure: 0.33, haze: [0.95, 0.6, 0.35], hazeAmount: 0.006, key: { from: V(0.75, 0.55, 0.9), color: color(1, 0.72, 0.44), power: 5 }, look: V(0.8, 1.5, CZ - 0.4), focus: -0.5,
    lamps: [['skylight', [1, 0.84, 0.7], 6, [0, 6.2, -3.05], [9, 0.02, 0.9]], ['side', [1, 0.74, 0.52], 3, [5.4, 2.5, 0.5], [0.02, 5.2, 12]]], beams: { from: [[-3.6, -3], [-2.45, -1.85], [-1.3, -0.7], [-0.15, 0.45], [1, 1.6]], sun: [1, -0.34, 0.42], tint: [1, 0.6, 0.3], power: 0.028 }, gain: [1.01, 0.99, 0.96], lift: [0.016, 0.012, 0.014] },
  { id: 'nyc', dim: 1, neon: 1, cool: [0.9, 0.95, 1], make: nyc, wide: 0.63, peak: 2.2, exposure: 2.1, haze: [0.10, 0.14, 0.24], hazeAmount: 0.008, key: { from: V(-0.35, 1, 1.0), color: color(0.72, 0.82, 1), power: 1.5 }, look: V(0.85, 2.3, CZ), focus: 0.1,
    lamps: [['skylight', [0.42, 0.58, 1], 9, [0, 6.2, -3.6], [9, 0.02, 0.6]], ['strip', [1, 0.5, 0.16], 20, [CX, 2.54, -1.05], [0.05, 0.012, 0.9]], ['floorstrip', [1, 0.5, 0.16], 6, [0, 0.05, -4.4], [8.6, 0.03, 0.02]]], gain: [1, 0.995, 1.0], lift: [0.010, 0.014, 0.026] },
];
// the room outside, at three times of the day
const DAY = [
  { exposure: 0.98, sky: color(0.80, 0.89, 1).multiplyScalar(5), key: { from: B(1, -0.4, 0.74), color: color(1, 0.92, 0.8), power: 7 }, haze: [0.9, 0.93, 0.95], lift: [0.012, 0.012, 0.016], gain: [1, 1, 0.985] },
  { exposure: 1.0, sky: color(0.95, 0.74, 0.62).multiplyScalar(3), key: { from: B(1, -0.3, 0.27), color: color(1, 0.6, 0.3), power: 11 }, haze: [1, 0.74, 0.5], lift: [0.018, 0.012, 0.016], gain: [1, 0.985, 0.95] },
  { exposure: 1.65, sky: color(0.13, 0.23, 0.52).multiplyScalar(0.34), key: { from: B(-0.9, -0.75, 1), color: color(1, 0.62, 0.34), power: 0.95 }, haze: [0.05, 0.08, 0.14], lift: [0.010, 0.013, 0.024], gain: [1, 0.99, 0.99] },
];

const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const model = async name => (await gltf.loadAsync(`engine/assets/${name}.glb`)).scene;
const kind = m => (Array.isArray(m) ? m[0] : m).name.split(/[._]/)[0];

async function dressBaked(scene, uniforms, maps, over = {}) {
  const jobs = [];
  scene.traverse(o => {
    if (!o.isMesh) return;
    o.receiveShadow = true;
    const k = (o.userData.kind ||= kind(o.material));
    jobs.push(surface(k, over[k]).then(m => { o.material = baked(m, uniforms, maps); }));
  });
  await Promise.all(jobs);
}

export async function start(state) {
  const canvas = document.getElementById('world');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
  renderer.setClearColor(0x050506, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NoToneMapping; // the lens does it
  renderer.info.autoReset = false;
  const profile = await (await fetch('content/profile.json')).json();
  await document.fonts.load('600 40px Instrument');
  await document.fonts.load('400 40px Instrument');

  await Promise.all(['500 50px Saira', '700 60px Saira'].map(f => document.fonts.load(f)));

  const phone = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
  const chip = (() => { const g = renderer.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); return String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); })();
  const weak = /SwiftShader|llvmpipe|Basic Render|Mali-(4|T|G[357]\d\b)|Adreno \(TM\) [3-6]\d\d|PowerVR/i.test(chip), shared = /Intel|UHD|Iris|Vega|Radeon\(TM\) Graphics/i.test(chip);
  let tier = query.has('tier') ? +query.get('tier') : weak ? 0 : phone ? 1 : shared ? 2 : 3;
  const fixedTier = query.has('tier');
  const lens = new Lens(renderer);
  let mirror = null, dirty = true;
  const camera = new THREE.PerspectiveCamera(32, 1, 0.02, 60);

  // ================================================================ the room outside
  const room = new THREE.Scene();
  const roomLight = bakedUniforms();
  roomLight.peaks.value.set(8, 5, 0.8);
  roomLight.gloss.value = 0.9;
  const roomMaps = { room: [], desk: [] };
  for (const part of ['room', 'desk']) roomMaps[part].push(await texture(`engine/assets/${part}_day.webp`));
  await document.fonts.load('600 40px Saira');
  const [roomModel, cam] = await Promise.all([model('room'), screens(profile).then(s => dslr({ screens: s, tier }))]);
  const machine = cam.group;
  const paperLooks = await papers(profile);
  // evening and night arrive later; until then the morning map stands in for them
  const dressRoom = () => Promise.all(roomModel.children.map(part => {
    const d = roomMaps[part.name][0];
    return dressBaked(part, roomLight, [d, d, d], paperLooks);
  }));
  await dressRoom();
  room.add(roomModel);

  const outside = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  outside.position.copy(B(2.4, 0.06, 1.7));
  outside.rotation.y = -Math.PI / 2;
  room.add(outside);

  // the camera stands on a low turntable with a thin line of light
  machine.position.copy(MOUNT);
  room.add(machine);
  const plinth = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.268, 0], [0.272, 0.004], [0.272, 0.013], [0.264, 0.015], [0.264, 0.021], [0.272, 0.023], [0.272, 0.038], [0.266, 0.045], [0, 0.045]].map(p => new THREE.Vector2(...p)), 160), await surface('graphite', { roughness: 0.42, metalness: 0.5, color: [0.03, 0.032, 0.038] }));
  plinth.position.copy(MOUNT).setY(0.76).add(V(0, 0, 0.035));
  plinth.receiveShadow = true;
  const tube = (size, at, tint, power, parent = room) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ color: tint.clone().multiplyScalar(power) }));
    o.position.copy(at);
    parent.add(o);
    return o;
  };
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.2655, 0.0022, 8, 160), new THREE.MeshBasicMaterial({ color: CYAN.clone().multiplyScalar(5) }));
  halo.rotation.x = Math.PI / 2;
  halo.position.copy(plinth.position).add(V(0, 0.018, 0));
  room.add(plinth, halo);
  // neon on the walls: seen by the visitor, reflected in the camera, and the reason for the coloured light
  const neons = [
    tube([0.022, 2.1, 0.022], B(-1.5, 1.5, 1.75), CYAN, 6), tube([0.022, 1.5, 0.022], B(-1.38, 1.5, 1.5), CYAN, 2.2),
    tube([1.7, 0.018, 0.018], B(0.7, 1.5, 2.1), AMBER, 5), tube([0.018, 0.9, 0.018], B(1.55, 1.5, 1.64), RED, 5),
  ];
  // softboxes that only the reflections see
  const boxes = [tube([1.5, 0.02, 0.35], B(0.3, 0.1, 2.5), color(0.75, 0.88, 1), 7), tube([0.03, 1.3, 0.35], B(-1.5, -0.7, 1.4), CYAN, 9), tube([0.03, 1.2, 0.3], B(1.75, -0.6, 1.4), AMBER, 8), tube([0.5, 0.7, 0.03], B(0.0, -2.4, 1.7), color(0.8, 0.9, 1), 1.2)];
  boxes.forEach(o => { o.visible = false; o.userData.tint = o.material.color.clone(); });
  const rims = [[CYAN, 11, B(-0.75, 0.75, 1.55)], [AMBER, 5, B(1.35, 0.55, 1.5)], [color(0.72, 0.86, 1), 2.3, B(-0.35, -0.95, 1.95)], [CYAN, 1.4, B(-0.9, -0.5, 1.0)]].map(([tint, power, at]) => {
    const l = new THREE.SpotLight(tint, power, 5, 0.75, 0.9, 2);
    l.position.copy(at);
    l.target = machine;
    l.userData.power = power;
    room.add(l);
    return l;
  });
  for (const [tint, power, at] of [[CYAN, 1.5, B(-1.2, 1.15, 1.7)], [RED, 0.9, B(1.3, 1.1, 1.75)]]) { // a wash of colour on the wall
    const l = new THREE.PointLight(tint, power, 4, 2);
    l.position.copy(at);
    l.userData.power = power;
    rims.push(l);
    room.add(l);
  }
  const toys = await desk({ room, cam, profile, state, lens, wake: () => (dirty = true) });

  const roomKey = new THREE.DirectionalLight(0xffffff, 1);
  roomKey.castShadow = true;
  Object.assign(roomKey.shadow.camera, { left: -0.5, right: 0.5, top: 0.4, bottom: -0.4, near: 0.5, far: 5 });
  roomKey.shadow.bias = -0.0004;
  roomKey.shadow.normalBias = 0.002;
  roomKey.shadow.radius = 3;
  roomKey.target.position.copy(MACHINE);
  room.add(roomKey, roomKey.target);

  const haze = new THREE.Color();
  let night = 0, dim = null, timeBefore = -1, envTaken = -9, shadowOf = '';
  let roomEnv = null, roomEnvTime = -1;
  /** time: 0 morning, 1 golden hour, 2 night */
  function setRoomTime(time) {
    const i = Math.min(1, Math.floor(time)), f = time - i, a = DAY[i], b = DAY[i + 1];
    roomLight.mixA.value = clamp(time);
    roomLight.mixB.value = clamp(time - 1);
    outside.material.color.copy(a.sky).lerp(b.sky, f);
    roomKey.color.copy(a.key.color).lerp(b.key.color, f);
    roomKey.intensity = mix(a.key.power, b.key.power, f);
    roomKey.position.copy(a.key.from).normalize().lerp(b.key.from.clone().normalize(), f).multiplyScalar(2.4).add(MACHINE);
    const dark = smooth((time - 1.05) / 0.75); // the neon is for the evening; set before the reflections are taken
    neons.forEach(o => { o.visible = dark > 0.01; o.material.color.copy(o.userData.tint ||= o.material.color.clone()).multiplyScalar(dark); });
    // the reflections are taken again when the light has come to rest, or now and then while it changes
    const gap = Math.abs(time - roomEnvTime), rested = time === timeBefore;
    timeBefore = time;
    if (!roomEnv || (rested ? gap > 0.02 : gap > (tier < 2 ? 0.6 : 0.3)) && now - envTaken > 0.35) {
      envTaken = now;
      const old = roomEnv, neon = smooth((time - 1.05) / 0.75);
      boxes.forEach(o => { const c = o.userData.tint, l = (c.r + c.g + c.b) / 3; o.material.color.setRGB(l, l * 0.97, l * 0.93).lerp(c, neon); }); // by day the softboxes are white
      roomEnv = (boxes.forEach(o => (o.visible = true)), captureLight(renderer, room, B(0.3, -0.35, 1.12), roomLight, [machine]));
      boxes.forEach(o => (o.visible = false));
      room.environment = roomEnv.texture;
      roomEnvTime = time;
      old?.dispose();
    }
    const u = lens.look;
    u.exposure.value = Math.exp(mix(Math.log(a.exposure), Math.log(b.exposure), f)) * (1 + 1.6 * Math.max(toys.flash, flashed));
    u.haze.value.copy(haze.setRGB(...a.haze)).lerp(haze.setRGB(...b.haze), f);
    u.hazeAmount.value = 0.012;
    u.lift.value.fromArray(a.lift).lerp(V(...b.lift), f);
    u.gain.value.fromArray(a.gain).lerp(V(...b.gain), f);
    halo.material.color.copy(CYAN).multiplyScalar(5 * dark).add(HALO);
    cam.neon.forEach(o => (o.material.emissiveIntensity = 0.25 + 4.75 * dark));
    rims.forEach(l => (l.intensity = l.userData.power * mix(0.02, 1, dark)));
    u.neon.value = mix(0.12, 1, dark);
    night = smooth((time - 1.25) / 0.5);
    roomLight.tint.value.setRGB(mix(1, 0.24, dark), mix(1, 0.33, dark), mix(1, 0.52, dark));
  }

  // ================================================================ the rooms inside
  const inside = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xffffff, 1);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -4.2, right: 4.2, top: 4, bottom: -4, near: 1, far: 18 });
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.015;
  key.shadow.radius = 4;
  inside.add(key, key.target);
  const insideRims = [[CYAN, V(-3.4, 2.9, 1.2)], [AMBER, V(4.2, 2.6, -2.6)]].map(([tint, at]) => {
    const l = new THREE.PointLight(tint, 1, 14, 2);
    l.userData.at = at;
    l.userData.tint = tint;
    inside.add(l);
    return l;
  });
  const places = INSIDE.map(() => null);
  const loading = INSIDE.map(() => null);

  const portOut = i => V(-2.5, 1.95 + LEVEL[i], -PITCH * i - 4.75), portIn = i => V(-2.5, 1.95 + LEVEL[i], -PITCH * i + 6.25);
  function beam(spec) {
    const g = new THREE.BufferGeometry(), pos = [], uv = [], index = [];
    const dir = V(-spec.sun[0], -spec.sun[2], spec.sun[1]).normalize(); // direction in which the light travels
    const LONG = 9, N = 7;
    spec.from.forEach(([y0, y1]) => {
      for (let i = 0; i < N; i++) {
        const y = mix(y0, y1, (i + 0.5) / N), n = pos.length / 3;
        for (const [z, l] of [[0, 0], [4.5, 0], [0, LONG], [4.5, LONG]]) {
          pos.push(4.4 + dir.x * l, z + dir.y * l, -y + dir.z * l);
          uv.push(z / 4.5, l / LONG);
        }
        index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
      }
    });
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { tint: { value: color(...spec.tint).multiplyScalar(spec.power) }, time: { value: 0 }, ground: { value: 0 } },
      vertexShader: 'varying vec2 u; varying vec3 w; void main(){ u = uv; vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec2 u; varying vec3 w; uniform vec3 tint; uniform float time, ground;
        void main(){ float a = smoothstep(0., .22, u.x) * smoothstep(1., .75, u.x) * smoothstep(1., .25, u.y) * smoothstep(-.02, .5, w.y - ground);
          a *= .8 + .2 * sin(w.x * 1.7 + time * .25) * sin(w.y * 2.3 - time * .17 + w.z);
          gl_FragColor = vec4(tint * a, 1.); }`,
    });
    const o = new THREE.Mesh(g, m);
    o.renderOrder = 8;
    return o;
  }

  async function loadPlace(i) {
    const spec = INSIDE[i];
    const uniforms = bakedUniforms();
    uniforms.peaks.value.setScalar(spec.peak);
    uniforms.shade.value = 0.62;
    uniforms.tint.value.setRGB(...(spec.cool || [0.50, 0.68, 0.95]));
    uniforms.gloss.value = (spec.gloss || 7) / spec.peak;
    const [shell, map] = await Promise.all([model(`in_${spec.id === 'stockcast' ? 'stock' : spec.id}`), texture(`engine/assets/in_${spec.id === 'stockcast' ? 'stock' : spec.id}.webp`)]);
    await dressBaked(shell, uniforms, [map], { travertine: { tile: 3.6, color: [1.12, 1.1, 1.06] }, ...spec.surfaces });
    const root = new THREE.Group();
    root.position.set(0, LEVEL[i], -PITCH * i);
    root.add(shell);
    const lamps = spec.lamps.map(([name, c, power, at, size]) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ color: color(...c).multiplyScalar(power) }));
      o.position.set(...at);
      o.name = name;
      root.add(o);
      return o;
    });
    if (spec.neon) for (const [size, at, tint, power] of [[[0.04, 3.4, 0.04], [-3.9, 2.3, -4.2], CYAN, 6], [[7.8, 0.035, 0.035], [0.2, 0.06, -4.25], CYAN, 4], [[0.04, 2.6, 0.04], [4.25, 2.5, -4.2], AMBER, 6]]) tube(size, V(...at), tint, power / spec.exposure, root);
    const beams = spec.beams ? beam(spec.beams) : null;
    if (beams) { root.add(beams); beams.material.uniforms.ground.value = LEVEL[i]; }
    const moving = new THREE.Group();
    root.add(moving);
    const project = profile.projects[i];
    const mechanism = await spec.make(moving, { project, uniforms, tier });
    mechanism.update(0, 0, { x: 0, y: 0 });
    // light for the moving parts, taken from the finished room
    inside.add(root);
    const others = places.filter(Boolean).map(p => p.root);
    others.push(...places.filter(p => p?.barrel).map(p => p.barrel.group));
    others.forEach(o => (o.visible = false));
    const env = captureLight(renderer, inside, V(CX - 0.3, 1.7 + LEVEL[i], root.position.z + CZ + 1.6), uniforms, beams ? [moving, beams] : [moving]);
    others.forEach(o => (o.visible = true));
    root.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial) { o.material.envMap = env.texture; o.material.needsUpdate = true; } });
    const place = { root, moving, mechanism, uniforms, spec, beams, screen: lamps.find(l => l.name === 'screen'), clock: 0, look: spec.look };
    renderer.setRenderTarget(lens.main); // programs differ between the screen and a buffer
    await renderer.compileAsync(root, camera, inside).catch(() => {});
    await warm(root);
    root.visible = false;
    if (i < INSIDE.length - 1) { // the barrel that leads on from here
      const b = place.barrel = await barrel(portOut(i), portIn(i + 1), WHITE, env.texture);
      b.group.visible = false;
      inside.add(b.group);
      renderer.setRenderTarget(lens.main);
      await renderer.compileAsync(b.group, camera, inside).catch(() => {});
    }
    places[i] = place;
    return place;
  }
  /** Sends pictures and shapes to the graphics card a few at a time, so that no single frame has to carry them all. */
  async function warm(root) {
    const pictures = new Set(), shapes = [];
    root.traverse(o => { if (o.isMesh) shapes.push(o); for (const m of [o.material].flat()) for (const k in m || {}) if (m[k]?.isTexture && m[k].image && !m[k].isRenderTargetTexture) pictures.add(m[k]); });
    for (const t of pictures) { renderer.initTexture(t); await nextFrame(); }
    const eye = new THREE.PerspectiveCamera(), seen = shapes.map(o => o.visible);
    for (let i = 0; i < shapes.length; i += 24) {
      const some = new Set(shapes.slice(i, i + 24)), hidden = [];
      inside.traverseVisible(o => { if ((o.isMesh || o.isPoints) && !some.has(o)) hidden.push(o); });
      const culled = [...some].map(o => o.frustumCulled);
      hidden.forEach(o => (o.layers.mask = 0)); some.forEach(o => (o.frustumCulled = false));
      renderer.setRenderTarget(tiny); renderer.render(inside, eye); renderer.setRenderTarget(null);
      hidden.forEach(o => (o.layers.mask = 1)); [...some].forEach((o, n) => (o.frustumCulled = culled[n]));
      await nextFrame();
    }
    shapes.forEach((o, i) => (o.visible = seen[i]));
  }
  const tiny = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const nextFrame = () => new Promise(r => (document.hidden || query.has('still') ? setTimeout(r) : requestAnimationFrame(r)));
  const quiet = () => new Promise(r => (query.has('still') || !window.requestIdleCallback ? setTimeout(r, 30) : requestIdleCallback(r, { timeout: 1200 })));
  const need = i => (loading[i] ||= loadPlace(i));

  // dust in the light
  const dustCount = 220;
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: dustCount * 3 }, () => Math.random()), 3));
  const dust = new THREE.Points(dustGeometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, tint: { value: new THREE.Color() }, size: { value: 1 } },
    vertexShader: `uniform float time, size; varying float a;
      void main(){ vec3 r = position; vec3 p = fract(r + vec3(.011, -.006, .007) * time * (.4 + r.zxy)) ; p = vec3(mix(-3.5, 4., p.x), mix(.3, 4.4, p.y), mix(-3.6, 3.6, p.z));
        p += .06 * sin(time * .3 + r.yzx * 40.); vec4 v = modelViewMatrix * vec4(p, 1.); a = (.35 + .65 * r.x) * smoothstep(.6, 1.6, -v.z);
        gl_Position = projectionMatrix * v; gl_PointSize = size * (.6 + r.y) / -v.z; }`,
    fragmentShader: 'uniform vec3 tint; varying float a; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(tint * a * smoothstep(.5, .05, d), 1.); }',
  }));
  dust.frustumCulled = false;
  dust.renderOrder = 9;
  inside.add(dust);

  // the same dust floats round the camera on the desk: near, middle and far layers that slide past each other
  const motes = new THREE.Points(dustGeometry, dust.material.clone());
  motes.material.vertexShader = dust.material.vertexShader.replace('vec3(mix(-3.5, 4., p.x), mix(.3, 4.4, p.y), mix(-3.6, 3.6, p.z))', 'vec3(mix(-1.1, 1.8, p.x), mix(.8, 2.1, p.y), mix(-1.2, 1.3, p.z))').replace('.06 * sin', '.02 * sin').replace('smoothstep(.6, 1.6, -v.z)', 'smoothstep(.12, .5, -v.z)');
  motes.frustumCulled = false;
  motes.renderOrder = 9;
  room.add(motes);

  // ================================================================ camera path
  let W = 0, H = 0;
  function resize() {
    W = innerWidth;
    H = innerHeight;
    document.body.classList.toggle('plain-film', tier < 2); // live blur costs too much on slow devices
    const q = TIERS[tier], ratio = Math.min(devicePixelRatio || 1, q.ratio) * scale;
    shadowOf = '';
    renderer.setPixelRatio(1);
    renderer.setSize(Math.round(W * ratio), Math.round(H * ratio), false);
    lens.setSize(Math.round(W * ratio), Math.round(H * ratio), q);
    if (mirror) mirror.target.dispose();
    mirror = q.mirror ? new Mirror(q.mirror) : null;
    for (const l of [key, roomKey]) if (l.shadow.mapSize.x !== q.shadow) { l.shadow.mapSize.setScalar(q.shadow); l.shadow.map?.dispose(); l.shadow.map = null; }
    dustGeometry.setDrawRange(0, q.dust);
    dust.material.uniforms.size.value = 11 * (H * ratio) / 900;
    motes.material.uniforms.size.value = 2.6 * (H * ratio) / 900;
    if (!mirror) [roomLight, ...places.filter(Boolean).map(p => p.uniforms)].forEach(u => (u.mirrorOn.value = 0));
  }
  const portrait = () => W < 760;

  const at = V(), ahead = V(), look = V(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), m4 = new THREE.Matrix4();
  const facing = (q, from, to) => q.setFromRotationMatrix(m4.lookAt(from, to, THREE.Object3D.DEFAULT_UP));
  const stand = i => V(STAND.x, STAND.y + LEVEL[i], STAND.z - PITCH * i);
  const paths = INSIDE.map((_, i) => {
    const s = stand(i), z = -PITCH * i, y = LEVEL[i], port = portOut(i), pts = [s, V(-1.75, 2.15 + y, z + 1.4), V(-2.35, 1.98 + y, z - 2.6), port];
    const first = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    if (i === INSIDE.length - 1) return first;
    const bend = route(port, portIn(i + 1)), all = [...first.getPoints(14), ...bend.getPoints(26), portIn(i + 1)];
    const way = new THREE.CatmullRomCurve3([...all, V(-1.6, 2.1 + LEVEL[i + 1], z - PITCH + 5.3), stand(i + 1)], false, 'centripetal');
    way.arcLengthDivisions = 500;
    way.tube = [first.getLength() / way.getLength(), (first.getLength() + bend.getLength() + 3.8) / way.getLength()]; // where the barrel begins and ends
    return way;
  });
  const entry = new THREE.CatmullRomCurve3([V(-2.5, 1.95, 6.4), V(-2.0, 2.0, 5.6), stand(0)], false, 'centripetal');
  const view = { shiftX: 0, shiftY: 0, fade: 1, inRoom: true, focus: 2, time: 0, open: 0, frost: 0, tube: 0, deep: 0 };

  function setView(from, qFrom, to, qTo, f) {
    camera.position.lerpVectors(from, to, f);
    camera.quaternion.slerpQuaternions(qFrom, qTo, f);
  }
  const spin = new THREE.Spherical(), arm = V(), BOX = [B(-3.0, -3.2, 0.8), B(1.78, 1.38, 3)];
  function roomPose(a, b, f) {
    setView(a.at, facing(q0, a.at, a.look), b.at, facing(q1, b.at, b.look), f);
    view.widen = 1;
    if (portrait()) { // stand further back on a phone, except at the door
      const far = mix(a === ROOM.door ? 0 : 1, b === ROOM.door ? 0 : 1, f);
      camera.position.add(V(0.10, 0.0, -0.10 * far).multiplyScalar(far));
    }
    view.shiftX = mix(a.shift[0], b.shift[0], f);
    view.shiftY = mix(a.rise, b.rise, f);
    const depth = p => (p.cards ? p.at.distanceTo(p.look) : p.at.distanceTo(LENS) - 0.02);
    view.focus = mix(depth(a), depth(b), f);
  }
  /** The walk round the camera: from the scroll, plus what the hand adds. `near` fades the hand out on the way in. */
  const pivot = V(), stop = {}, goal = {};
  const along = (o, out) => {
    const n = Math.max(1, WALK.findIndex(k => k.t >= o)), a = WALK[n - 1], b = WALK[n];
    const g = clamp((o - a.t) / (b.t - a.t)), e = mix(g, smooth(g), 0.6);
    for (const key in a) out[key] = mix(a[key], b[key], e);
    return out;
  };
  /** lift: -1 low over the desk, 1 high above it. The way up is a parabola: the higher, the further back. */
  function walk(o, near) {
    along(o, stop);
    let hand = near, yaw = toys.yaw;
    if (opening.on && T < HOLD_AT) { // from wherever the visitor stands to the side view of the open lens, the short way round
      const e = smooth(T / HOLD_AT);
      along(RAIL[1], goal);
      yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      const from = stop.turn + yaw * near;
      goal.turn += Math.round((from - goal.turn) / (2 * Math.PI)) * 2 * Math.PI;
      stop.turn = from; yaw = 0;
      for (const key in stop) stop[key] = mix(stop[key], goal[key], e);
      hand = near * (1 - e);
    } else if (opening.on) hand = 0;
    pivot.copy(MOUNT).add(V(0, -0.012, stop.ahead));
    const radius = stop.far * mix(1, toys.zoom, hand) * (portrait() ? 0.98 : 1) * (1 + 0.24 * lift * lift * near);
    arm.setFromSpherical(spin.set(1, clamp(stop.tilt - toys.pitch * hand - (lift > 0 ? 0.78 : 0.30) * lift * near, 0.2, 1.64), stop.turn + yaw * hand));
    let reach = radius;
    for (const [axis, side] of [['x', 0], ['x', 1], ['z', 0], ['z', 1]]) {
      const wall = side ? Math.max(BOX[0][axis], BOX[1][axis]) : Math.min(BOX[0][axis], BOX[1][axis]);
      const k = (wall - pivot[axis]) / arm[axis];
      if (k > 0) reach = Math.min(reach, k);
    }
    camera.position.copy(pivot).addScaledVector(arm, reach);
    camera.position.y = Math.max(camera.position.y, 0.815); // never through the desk
    facing(camera.quaternion, camera.position, pivot);
    view.widen = Math.min(1.7, radius / reach);
    view.shiftX = stop.shift;
    view.shiftY = 0.20;
    view.focus = Math.max(0.2, reach - 0.1);
  }

  // ---- the opening ----
  const opening = { on: false, dir: 1, t: 0, to: 1, since: 0, hold: -1 };
  let T = 0, lift = 0, trauma = 0, flashed = 0, ringAge = 9;
  /** A click plays the timeline; a second one turns it round at any moment. */
  state.open = (to = 1) => {
    state.takeOver();
    if (opening.on) { opening.dir = -opening.dir; return; }
    if (state.calm || state.position > 0.001 || position > 0.02) return state.go(to);
    Object.assign(opening, { on: true, dir: 1, to, t: timeline(orbit, 0), since: performance.now(), hold: -1 });
  };
  state.opening = () => opening.on;
  state.shut = () => { if (opening.on) opening.dir = -1; };
  addEventListener('click', e => { if (opening.on && performance.now() - opening.since > 250 && !e.target.closest('button, a, dialog')) state.open(); });
  addEventListener('wheel', e => { if (opening.on && !e.ctrlKey) { e.preventDefault(); opening.dir = e.deltaY < 0 ? -1 : 1; } }, { passive: false });
  // five glass elements name the five projects while the lens is apart
  const cells = document.createElement('div');
  cells.id = 'cells';
  document.body.append(cells);
  const tags = profile.projects.map((p, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = p.name; b.setAttribute('aria-label', `Go inside ${p.name}`);
    b.addEventListener('pointerenter', () => (opening.hold = i));
    b.addEventListener('pointerleave', () => (opening.hold = -1));
    b.addEventListener('focus', () => (opening.hold = i));
    b.addEventListener('blur', () => (opening.hold = -1));
    b.addEventListener('click', () => { opening.hold = -1; if (opening.on) { opening.to = i + 1; opening.dir = 1; } else state.go(i + 1); });
    cells.append(b);
    return b;
  });
  const spotOf = V();
  function label() {
    const seen = view.inRoom ? smooth((T - 0.46) / 0.08) * (1 - smooth((T - 0.66) / 0.07)) : 0;
    cells.style.visibility = seen > 0.01 ? 'visible' : 'hidden';
    if (seen <= 0.01) { if (opening.hold >= 0) opening.hold = -1; return; }
    cells.style.opacity = seen.toFixed(3);
    tags.forEach((b, i) => {
      cam.elements[i].getWorldPosition(spotOf).add(V(0, i % 2 ? -0.056 : 0.056, 0)).project(camera);
      b.className = i % 2 ? 'low' : '';
      b.style.transform = `translate(${((spotOf.x + 1) / 2 * W).toFixed(1)}px, ${((1 - spotOf.y) / 2 * H).toFixed(1)}px)`;
    });
  }
  function play(dt) {
    if (opening.on && state.position > 0.001) opening.on = false; // a key or a button chose another way
    if (opening.on) {
      const was = opening.t, slow = was > HOLD_AT && was < DIVE_AT ? (opening.hold >= 0 && opening.dir > 0 ? 0 : 0.35) : 1;
      opening.t = clamp(was + opening.dir * dt * slow / OPEN_SECONDS);
      if (was < 0.15 && opening.t >= 0.15) { flashed = 1; trauma = 1; ringAge = 0; state.sound?.play('shutter'); }
      if (opening.dir > 0 && was < 0.19 && opening.t >= 0.19) state.sound?.play('open');
      if (opening.dir < 0 && opening.t === 0) { opening.on = false; trauma = 0.35; state.sound?.play('snap'); } // snaps shut with a click
      if (opening.t >= 1) { opening.on = false; position = 0.5001; state.arrive(opening.to); }
    }
    flashed *= Math.exp(-dt * 9);
    trauma = Math.max(0, trauma - dt / 0.36);
    ringAge += dt;
    T = opening.on ? opening.t : position < 0.5 ? timeline(orbit, position) : 0;
  }

  let drift = 0, daylight = 0;
  const k0 = k => (k % 2 ? 0.17 : -0.17); // the subject stands opposite the words
  let orbit = state.orbit, arc = state.arc;
  const goAt = V(), goTurn = new THREE.Quaternion();
  function pose(p, time) {
    view.close = 0;
    view.tube = view.deep = 0;
    if (opening.on && T > DIVE_AT) p = (T - DIVE_AT) / (1 - DIVE_AT) * 0.4999;
    const i = Math.min(8, Math.floor(p)), f = p - i;
    view.frost = p > 0 && p < 1 ? (p < 0.5 ? smooth((p - 0.36) / 0.13) : 1 - smooth((p - 0.51) / 0.17)) : 0;
    view.fade = 1;
    view.blur = 0;
    view.open = 0;
    view.near = 0;
    const last = INSIDE.length; // chapters 1 to 5 are inside
    if (p < 0.5 || p >= last + 0.5) {
      view.inRoom = true;
      if (p < 0.5) {
        const g = f / 0.5;
        view.near = 1 - smooth(g * 2.4);
        walk(opening.on ? (T < HOLD_AT ? orbit : RAIL[1] + (1 - RAIL[1]) * clamp((T - HOLD_AT) / (DIVE_AT - HOLD_AT))) : orbit, view.near);
        if (g > 0) { // straight through the glass
          const e = smooth(g) * 0.45 + g * g * 0.55;
          goAt.copy(ROOM.door.at); goTurn.copy(facing(q1, ROOM.door.at, ROOM.door.look));
          camera.position.lerp(goAt, e);
          camera.position.x = mix(camera.position.x, goAt.x, smooth(g * 1.7));
          camera.position.y = mix(camera.position.y, goAt.y, smooth(g * 1.7));
          camera.quaternion.slerp(goTurn, smooth(g * 1.5));
          view.shiftX *= 1 - smooth(g * 1.6);
          view.shiftY *= 1 - smooth(g * 1.6);
          view.focus = Math.max(0.12, camera.position.z - MOUNT.z);
          view.widen = 1;
        }
        view.open = smooth(g * 2);
        view.time = daylight;
      } else if (p < last + 1) {
        const g = 1 - (f - 0.5) / 0.5;
        roomPose(ROOM.work, ROOM.door, smooth(g) * 0.35 + g * g * g * 0.65);
        view.fade = 1 - smooth((g - 0.86) / 0.13);
        view.time = 0.1;
      } else if (p < last + 2) {
        const g = smooth(p - last - 1);
        roomPose(ROOM.work, ROOM.study, g);
        view.time = mix(0.1, 0.45, g);
      } else if (p >= last + 3) { // round to the first picture
        const g = smooth(p - last - 3);
        roomPose(ROOM.night, ROOM.night, 0);
        const from = camera.position.clone(), turn = camera.quaternion.clone(), focus = view.focus, shift = view.shiftX, rise = view.shiftY;
        walk(0, 1);
        camera.position.lerp(from, 1 - g); camera.quaternion.slerp(turn, 1 - g);
        view.focus = mix(focus, view.focus, g); view.shiftX = mix(shift, view.shiftX, g); view.shiftY = mix(rise, view.shiftY, g);
        view.time = mix(1, daylight, g);
      } else {
        const g = smooth(p - last - 2);
        roomPose(ROOM.study, ROOM.night, g);
        view.time = mix(0.45, 1, g);
      }
      return;
    }
    view.inRoom = false;
    const phone = portrait();
    if (p < 1) {
      const g = (f - 0.5) / 0.5, e = smooth(g);
      entry.getPoint(e, at);
      look.copy(INSIDE[0].look);
      facing(q0, V(-2.5, 1.95, 6.4), V(-2.3, 1.95, 0));
      facing(q1, stand(0), look);
      camera.position.copy(at);
      camera.quaternion.slerpQuaternions(q0, q1, e);
      view.k = 0; view.next = 0; view.mixNext = 0;
      view.wide = INSIDE[0].wide;
    } else {
      const k = i - 1, out = k === INSIDE.length - 1;
      const g = out ? f / 0.5 : f, e = smooth(g);
      paths[k].getPointAt(clamp(e, 0, 1), at);
      camera.position.copy(at);
      const a = INSIDE[k].look.clone(); a.z -= PITCH * k; a.y += LEVEL[k];
      facing(q0, stand(k), a);
      if (out) facing(q1, V(0, 1.98, 0), V(0, 1.95, -5)); // straight ahead through the port
      else {
        paths[k].getPointAt(clamp(e + 0.07), ahead); // the eye leads the body into the bend
        if (e > 0.93) ahead.add(V(0, 0, -(e - 0.93) * 60));
        facing(q1, at, ahead);
        const [t0, t1] = paths[k].tube;
        view.deep = clamp((e - t0) / (t1 - t0));
        view.tube = Math.sin(Math.PI * view.deep);
      }
      camera.quaternion.slerpQuaternions(q0, q1, smooth(e / (out ? 0.42 : 0.26)));
      if (!out) {
        const b = INSIDE[k + 1].look.clone(); b.z -= PITCH * (k + 1); b.y += LEVEL[k + 1];
        facing(q0, stand(k + 1), b);
        camera.quaternion.slerp(q0, smooth((e - 0.84) / 0.16));
        if (!state.calm) camera.rotateZ((k % 2 ? 1 : -1) * 0.34 * Math.sin(2 * Math.PI * view.deep) * view.tube); // it banks like a plane
      } else view.fade = 1 - smooth((g - 0.62) / 0.36);
      view.k = k;
      view.next = out ? k : k + 1;
      view.mixNext = out ? 0 : smooth((view.deep - 0.3) / 0.4);
      view.wide = mix(INSIDE[k].wide, INSIDE[view.next].wide, view.mixNext) + 0.30 * view.tube;
      // scrolling walks an arc round the mechanism, before the way leads on
      const bend = smooth(arc) * (1 - smooth(e * 3)) * (phone ? 0.5 : 1);
      if (bend > 0) {
        const c0 = V(CX, 1.6 + LEVEL[k], CZ - PITCH * k), before = camera.position.clone();
        arm.copy(camera.position).sub(c0).applyAxisAngle(V(0, 1, 0), (k % 2 ? 0.52 : -0.44) * bend).multiplyScalar(1 - 0.10 * bend);
        camera.position.copy(c0).add(arm);
        camera.position.y += (k % 2 ? -1.15 : 1.6) * bend; // one room is climbed, the next one is walked low
        facing(q0, before, a); facing(q1, camera.position, V(mix(a.x, CX, 0.6), a.y, a.z));
        camera.quaternion.premultiply(q0.invert().premultiply(q1));
      }
      // the hand climbs or sinks round the mechanism, on the same kind of bowl as at the desk
      const n = e < 0.5 ? k : k + 1, room3 = (1 - smooth(Math.min(e, 1 - e) * 4.5)) * (out && e > 0.5 ? 0 : 1) * (1 - (places[k]?.mechanism.shot?.close || 0));
      if (Math.abs(lift) * room3 > 0.001) {
        const l = lift * room3, c0 = V(CX, 1.6 + LEVEL[n], CZ - PITCH * n), before = camera.position.clone();
        arm.copy(before).sub(c0);
        const flat = Math.hypot(arm.x, arm.z), a1 = clamp(Math.atan2(arm.y, flat) + l * (l > 0 ? 0.50 : 0.34), -0.28, 0.72), r = arm.length();
        arm.set(arm.x / flat * Math.cos(a1), Math.sin(a1), arm.z / flat * Math.cos(a1)).multiplyScalar(r);
        camera.position.copy(c0).add(arm);
        facing(q0, before, c0); facing(q1, camera.position, c0);
        camera.quaternion.premultiply(q0.invert().premultiply(q1));
      }
      // Bear moves the camera from panel to panel
      const s = places[k]?.mechanism.shot;
      if (s && s.close > 0) {
        const c = s.close * (1 - smooth(g * 5));
        view.close = c;
        const target = s.focus.clone(); target.z -= PITCH * k; target.y += LEVEL[k];
        const eye = target.clone().add(V(-0.12, 0.06, phone ? 2.45 : 3.7));
        facing(q1, eye, target);
        view.wide = mix(view.wide, 0.5, c);
        camera.position.lerp(eye, c);
        camera.quaternion.slerp(q1, c);
      }
    }
    view.shiftX = p < 1 ? -0.17 : mix(k0(view.k), k0(view.next), smooth((f - 0.35) / 0.5));
    if (p > last && p < last + 0.5) view.shiftX = -0.17;
    if (view.close) view.shiftX += 0.13 * view.close;
    view.shiftY = mix(INSIDE[view.k].rise || 0.19, INSIDE[view.next].rise || 0.19, view.mixNext);
    const c = INSIDE[view.mixNext > 0.5 ? view.next : view.k];
    const n1 = view.mixNext > 0.5 ? view.next : view.k, centre = V(CX, 1.6 + LEVEL[n1], CZ + c.focus - PITCH * n1);
    view.focus = mix(Math.max(1.2, camera.position.distanceTo(centre) - 0.4), 5, smooth(view.tube * 3));
    view.shiftX *= 1 - smooth(view.tube * 1.4); view.shiftY *= 1 - smooth(view.tube * 1.4);
  }

  // ================================================================ every frame
  const wasAt = V();
  let speed = 0, lastGate = -1, beat = 0, castBefore = false, resized = false, scale = 1;
  const pointer = { x: 0, y: 0 }, eased = { x: 0, y: 0 };
  addEventListener('pointermove', e => { pointer.x = (e.clientX / innerWidth) * 2 - 1; pointer.y = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
  let screen = -1, cutting = false, cut = 1, steady = 0, lastWanted = -1;
  let position = state.position, now = 0, times = [], spent = 0, slowFor = 0, fastFor = 0, best = tier;
  const mixSpec = (a, b, t, get) => new THREE.Vector3(...get(a)).lerp(new THREE.Vector3(...get(b)), t);

  function draw(dt, real = 0) { // real: the opening keeps its 2.6 s on a slow device too
    now += dt;
    const e = state.calm ? 1 : 1 - Math.exp(-dt * 4.2);
    // a long jump is a cut through black, not a race through every room
    const far = Math.abs(state.position - position) > 1.4;
    if (far && !cutting) cutting = true;
    steady = state.position === lastWanted ? steady + dt : 0;
    lastWanted = state.position;
    cut = clamp(cut + (cutting ? -dt : dt) * 4);
    if (cutting && cut === 0 && steady > 0.12) {
      position = state.position + (position < state.position ? -0.22 : 0.22) * (state.calm ? 0 : 1);
      position = clamp(position, 0, 9);
      cutting = false;
    }
    const walkEase = state.calm ? 1 : 1 - Math.exp(-dt * 5);
    orbit += (state.orbit - orbit) * walkEase;
    if (position < 0.45 || state.arc < arc) arc += (state.arc - arc) * walkEase; else arc += (state.arc - arc) * walkEase * 0.7;
    if (!cutting) position += (state.position - position) * e;
    if (Math.abs(state.position - position) < 0.0004) position = state.position;
    eased.x += (pointer.x - eased.x) * (1 - Math.exp(-dt * 3));
    eased.y += (pointer.y - eased.y) * (1 - Math.exp(-dt * 3));
    const hour = toys.time === null ? drift : toys.time;
    daylight = state.calm || query.has('still') ? hour : toys.time === null ? daylight + (hour - daylight) * Math.min(1, dt * 2) : daylight + clamp(hour - daylight, -dt * 1.1, dt * 1.1);
    const reach = -eased.y; // a hand near the edge goes further than one near the middle
    state.lift = lift = state.calm ? 0 : clamp(0.45 * reach + 0.55 * reach * reach * reach, -1, 1);
    play(real || dt);
    if (position < 0.5) state.lift = lift *= 1 - smooth(T / 0.45); // the open lens stands still, so that its names can be clicked
    toys.now = daylight;
    toys.move(dt, now, view.near ?? 1);
    toys.orbit = orbit;
    document.body.classList.toggle('walking', orbit > 0.05);
    pose(position, now);

    // a hand-held calm drift, never enough to disturb reading
    if (!state.calm) {
      const s = view.inRoom ? 0.012 * view.fade * (view.near ?? 1) : 0.15;
      camera.position.x += s * (Math.sin(now * 0.31) + eased.x * 0.9);
      camera.position.y += s * (0.6 * Math.sin(now * 0.23 + 1) - eased.y * 0.5);
    }
    if (trauma > 0 && !state.calm) { // the shutter kicks the hand that holds the view
      const s = trauma * trauma * 0.007;
      camera.rotateX(s * Math.sin(now * 91)); camera.rotateY(s * Math.sin(now * 77 + 2)); camera.rotateZ(s * 0.6 * Math.sin(now * 63 + 4));
    }
    const aspect = W / H;
    // keep about the same width of the scene in view, also on a tall phone
    const base = view.inRoom ? 0.56 * (view.widen || 1) : view.wide;
    const tan = Math.max(0.3, base / Math.max(aspect, 0.2) / (aspect < 1 ? 1.28 : 1));
    camera.fov = 2 * Math.atan(tan) * 180 / Math.PI;
    camera.near = view.inRoom ? 0.008 : 0.06;
    camera.far = view.inRoom ? 14 : 46;
    camera.aspect = aspect;
    if (portrait()) camera.setViewOffset(W, H, 0, H * view.shiftY, W, H);
    else camera.setViewOffset(W, H, -W * view.shiftX, H * 0.02, W, H);
    camera.updateMatrixWorld();

    toys.update(dt, camera, view.near, view.inRoom && !state.paused, Math.abs(position - 7) < 0.12);
    if (toys.focus) view.focus = mix(view.focus, toys.focus[0], toys.focus[1]);
    const u = lens.look;
    u.time.value = now;
    u.fade.value = view.fade * cut;
    u.frost.value = view.frost;
    u.ring.value.set(0.5 + view.shiftX, 0.55, ringAge * 1.5, ringAge < 0.9 ? 0.02 * (1 - ringAge / 0.9) : 0);
    u.reach.value = view.inRoom ? 0.035 : 0.32;
    u.focus.value = view.focus;
    const small = lens.height / 900;
    u.maxBlur.value = mix(8, 15, view.blur || 0) * small;
    u.aperture.value = 9 * small;

    // mechanisms run while their chapter is open, and run backwards when the visitor leaves
    places.forEach((p, i) => {
      if (!p) return;
      const here = Math.abs(position - (i + 1)) < 0.42;
      if (state.calm) p.clock = 10.5;
      else if (here) p.clock += dt;
      else p.clock = Math.max(0, Math.min(p.clock, 7) - dt * 4);
      p.root.visible = !view.inRoom && (i === view.k && view.deep < 0.9 || i === view.next && view.deep > 0.12 || i === view.k && view.k === view.next);
      if (p.barrel) { const b = p.barrel; b.group.visible = !view.inRoom && i === view.k && view.k !== view.next; if (b.group.visible) b.update(view.deep, p.spec.exposure, u.exposure.value, mix(0.13, 0.03, night)); }
      if (p.root.visible) {
        p.mechanism.update(p.clock, dt, eased);
        if (p.beams) p.beams.material.uniforms.time.value = now;
        if (p.screen) p.screen.material.color.copy(p.mechanism.light).multiplyScalar(0.85);
      }
    });

    let scene, uniforms, level;
    if (view.inRoom) {
      setRoomTime(view.time);
      cam.pose(T, state.calm ? 0 : now, opening.hold, dt);
      const lean = smooth(T / 0.12) * (1 - smooth((T - 0.14) / 0.06)); // it settles before it opens
      machine.position.y = MOUNT.y - 0.004 * lean;
      machine.rotation.x = -0.035 * lean;
      if (lean) { neons.forEach(o => o.material.color.multiplyScalar(1 - 0.25 * lean)); rims.forEach(l => (l.intensity *= 1 - 0.25 * lean)); }
      motes.material.uniforms.time.value = now + (ringAge < 2 ? 14 * (1 - Math.exp(-ringAge * 2)) * Math.exp(-ringAge * 2) : 0);
      motes.material.uniforms.tint.value.setRGB(0.5, 0.75, 1).multiplyScalar(0.10 / u.exposure.value);
      cam.iris.set(clamp(0.42 + 0.3 * Math.sin(now * 0.7) * (1 - view.open) + view.open + smooth((T - 0.18) / 0.3) * 0.5 - 0.7 * lean));
      cam.rings.forEach((o, i) => (o.rotation.z = (i ? 1 : -1) * (0.5 * orbit * 6 + view.open * 1.4)));
      cam.elements.forEach((o, i) => (o.rotation.z = 0.25 * now * smooth((T - 0.3) / 0.25) * (i % 2 ? 1 : -1)));
      const shown = Math.floor(now / 2.2) % profile.projects.length;
      if (shown !== screen) cam.setScreen(screen = shown);
      [scene, uniforms, level] = [room, roomLight, 0.76];
    } else {
      const a = INSIDE[view.k], b = INSIDE[view.next], t = view.mixNext, active = t > 0.5 ? view.next : view.k;
      u.exposure.value = Math.exp(mix(Math.log(a.exposure), Math.log(b.exposure), t));
      u.haze.value.setRGB(...mixSpec(a, b, t, s => s.haze).toArray());
      u.hazeAmount.value = mix(a.hazeAmount, b.hazeAmount, t);
      u.lift.value.copy(mixSpec(a, b, t, s => s.lift));
      u.gain.value.copy(mixSpec(a, b, t, s => s.gain));
      const c = INSIDE[active], z = -PITCH * active;
      key.color.copy(c.key.color);
      key.intensity = c.key.power;
      key.target.position.set(CX, 1.3 + LEVEL[active], z + CZ);
      key.position.copy(c.key.from).normalize().multiplyScalar(8).add(key.target.position);
      if (tier > 2) key.position.x += eased.x * 0.8;
      insideRims.forEach(l => { l.position.copy(l.userData.at); l.position.z += z; l.position.y += LEVEL[active]; l.intensity = (c.neon ? 26 : 5) / c.exposure; l.color.copy(c.neon ? l.userData.tint : WHITE); });
      night = mix(a.dim || 0, b.dim || 0, smooth((t - 0.3) / 0.4));
      u.neon.value = mix(0.2, 1, night);
      dust.position.set(0, LEVEL[active], z);
      dust.material.uniforms.time.value = now;
      dust.material.uniforms.tint.value.copy(c.key.color).multiplyScalar(0.34 / u.exposure.value);
      [scene, uniforms, level] = [inside, places[active]?.uniforms, LEVEL[active]];
      if (!places[view.k]) { need(view.k); u.fade.value = 0; }
      if (!places[view.next]) need(view.next);
    }

    u.lit.value = 1 - night;
    u.veil.value.copy(PAPER).lerp(INK, night);
    if (dim !== night > 0.5) document.body.classList.toggle('dim', dim = night > 0.5); // light words on a dark scene, dark words on a light one
    u.words.value = (1 - 0.9 * smooth(view.tube * 1.5)) * (portrait() ? 1 + 1.8 * smooth(2 - 2 * Math.abs(position - 6.75)) : 1); // on a phone the camera stands behind the words of these two chapters
    const flown = Math.min(1, camera.position.distanceTo(wasAt) / Math.max(dt, 0.004) / 16);
    wasAt.copy(camera.position);
    speed += ((view.inRoom && !opening.on ? flown * 2 : flown) * (far ? 0 : 1) - speed) * (1 - Math.exp(-dt * 6));
    state.sound?.air(clamp(speed));
    const gate = view.inRoom ? -1 : [0.05, 0.31, 0.57].findLastIndex(g => view.deep > g);
    if (gate > lastGate && view.deep > 0 && view.deep < 1) state.sound?.play('gate');
    lastGate = gate;
    u.low.value = portrait() ? 1 : 0;
    u.side.value = clamp(0.5 - view.shiftX * 3.2);
    label();
    const shownAt = opening.on ? Math.max(position, 0.5 * smooth(T / 0.3)) : position; // the words step aside for the opening
    state.place?.(shownAt, arc, orbit, dt);
    // ---- shadows only when needed ----
    const moving = view.inRoom ? toys.busy || T > 0 && T < 1 : tier > 2 || (beat++ & 1) === 0;
    const cast = view.inRoom ? `room ${view.time.toFixed(2)}` : `inside ${view.k} ${view.next} ${view.deep > 0.12} ${view.mixNext > 0.5}`;
    if (moving || castBefore || cast !== shadowOf) { renderer.shadowMap.needsUpdate = true; shadowOf = cast; }
    castBefore = view.inRoom && moving;
    renderer.info.reset();
    if (mirror && uniforms) mirror.render(renderer, scene, camera, uniforms, level);
    lens.render(scene, camera);
  }

  let before = 0;
  function frame(ms) {
    requestAnimationFrame(frame);
    if (document.hidden || state.paused) { before = 0; return; }
    const dt = before ? Math.min(0.1, (ms - before) / 1000) : 1 / 60;
    const real = before ? ms - before : 0;
    before = ms;
    if (resized) { resized = false; resize(); }
    const still = state.calm && orbit === state.orbit && Math.abs(state.position - position) < 0.0004 && cut === 1 && !dirty && !toys.busy;
    if (still) return;
    dirty = false;
    draw(dt, Math.min(0.3, real / 1000));
    if (fixedTier || !real) return;
    // the middle value of about a second of frames, so that a single hitch does not count
    times.push(real);
    spent += real;
    if (times.length < 24 && (spent < 1200 || times.length < 5)) return;
    const middle = times.sort((a, b) => a - b)[times.length >> 1], target = 16.8;
    // while rooms still load, short stops are normal: only a very slow device steps down then
    const slow = middle > target * (world.complete ? 1.22 : 1.9), fast = world.complete && middle < target * 0.75;
    slowFor = slow ? slowFor + 1 : 0;
    fastFor = fast ? fastFor + 1 : 0;
    if (slowFor >= 2) { // first a few pixels less, then a lower level
      if (middle > target * 3 && tier > 0) { tier = 0; scale = 1; }
      else if (scale > 0.8) scale -= 0.15;
      else if (tier > 0) { tier--; scale = 1; }
      else scale = Math.max(0.6, scale - 0.1);
      if (world.complete) best = tier;
      slowFor = 0; resized = true;
    } else if (fastFor >= 8 && (scale < 1 || tier < best)) { if (scale < 1) scale = Math.min(1, scale + 0.1); else tier++; fastFor = 0; resized = true; }
    world.frame = middle;
    times = [];
    spent = 0;
  }
  const world = { toys, opening, camera, cam, get T() { return T; }, get lift() { return lift; },  get tier() { return tier; }, info: renderer.info, draw, need, places, get position() { return position; }, setDrift: v => (drift = v), snap() { position = state.position; orbit = state.orbit; arc = state.arc; cut = 1; cutting = false; }, set(p, o) { scrollTo(0, 0); state.position = position = p; state.orbit = orbit = o; cut = 1; cutting = false; }, jump(p) { state.position = position = p; cut = 1; cutting = false; }, frame: 0 };
  window.world3d = world;

  addEventListener('resize', () => { resize(); dirty = true; });
  addEventListener('scroll', () => (dirty = true), { passive: true });
  canvas.addEventListener('webglcontextlost', () => location.replace('quick.html'));
  resize();
  renderer.setRenderTarget(lens.main); // programs differ between the screen and a buffer
  await renderer.compileAsync(room, camera).catch(() => {});
  if (!query.has('still')) requestAnimationFrame(frame);
  draw(1 / 60);
  [roomEnvTime, envTaken] = [-1, -9]; // the first frame has set every lamp: take the reflections again, now with the right light
  draw(1 / 60);
  document.body.classList.add('ready');

  // the rest arrives in the background, nearest chapter first
  (async () => {
    const first = clamp(Math.round(state.position) - 1, 0, 4);
    if (state.position < 0.5) await new Promise(r => setTimeout(r, query.has('still') ? 0 : 900)); // the first picture comes in smoothly
    await need(first);
    for (const part of ['room', 'desk']) for (const n of ['gold', 'night']) roomMaps[part].push(await texture(`engine/assets/${part}_${n}.webp`));
    for (const part of roomModel.children) part.traverse(o => { const m = o.material?.userData.maps; if (m) [, m.map1.value, m.map2.value] = roomMaps[part.name]; });
    world.lit = true;
    if (roomLight.mixA.value > 0) roomEnvTime = -1; // the morning needs none of the new maps
    for (const i of [0, 1, 2, 3, 4]) { await quiet(); await need(i); }
    dirty = true;
    world.complete = true;
  })().catch(console.error);
}
