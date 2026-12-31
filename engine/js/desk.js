// The desk: a camera to turn, zoom and use, photos of the projects, and cards about work and study.
import * as THREE from 'three';
import { texture } from './surfaces.js';
import { board } from './board.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const B = (x, y, z) => V(x, z, -y); // Blender has z up, three.js has y up
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const FONT = 'Saira, Instrument, Arial, sans-serif';

// The photos must match tools/room.py
export const MOUNT = B(0.34, 0.16, 0.94); // where the lens meets the body
export const LENS = B(0.34, 0.0, 0.94); // the front glass
const TOP = 0.76, W = 0.14, H = 0.168;
const PRINTS = [[0.03, -0.165, 0.16], [0.195, -0.17, -0.09], [0.36, -0.155, 0.05], [0.535, -0.17, -0.13], [0.70, -0.16, 0.10]];
const UP = V(0, 1, 0), RIGHT = V(1, 0, 0);
const lying = turn => new THREE.Quaternion().setFromAxisAngle(UP, turn).multiply(new THREE.Quaternion().setFromAxisAngle(RIGHT, -Math.PI / 2));

function paint(w, h, draw, flipY) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.flipY = flipY;
  return t;
}
const photo = (image, i, name, flipY) => paint(560, 672, g => {
  g.fillStyle = '#f3efe7'; g.fillRect(0, 0, 560, 672);
  const s = image.height;
  g.drawImage(image, s * i, 0, s, s, 36, 36, 488, 488);
  g.fillStyle = '#23201c'; g.textBaseline = 'middle';
  g.font = `600 52px ${FONT}`; g.fillText(name, 36, 612, 410);
  g.textAlign = 'right'; g.fillStyle = '#a34a06'; g.fillText(`0${i + 1}`, 524, 612);
}, flipY);
const card = ([title, ...lines]) => paint(840, 560, g => {
  g.fillStyle = '#f3efe7'; g.fillRect(0, 0, 840, 560);
  g.fillStyle = '#23201c'; g.font = `700 82px ${FONT}`; g.fillText(title, 64, 148, 712);
  g.fillStyle = '#c2610c'; g.fillRect(64, 184, 90, 6);
  g.fillStyle = '#26221d'; g.font = `500 48px ${FONT}`; lines.forEach((l, i) => g.fillText(l, 64, 276 + i * 72, 712));
}, false);

/** Looks for the photos and cards that lie on the desk, by material name. */
export async function papers(profile) {
  const atlas = (await texture('content/media/photos.webp')).image;
  const looks = {};
  profile.projects.forEach((p, i) => (looks[`print${i}`] = { glow: 0.04, color: 0xd6d1c8, roughness: 0.32, map: photo(atlas, i, p.name, false) }));
  profile.cards.forEach((c, i) => (looks[`card${i}`] = { glow: 0.04, color: 0xc4beb3, roughness: 0.9, map: card(c.lines) }));
  return looks;
}

/** What the screen on the back of the camera shows: one picture per project. */
export async function screens(profile) {
  const atlas = (await texture('content/media/photos.webp')).image, s = atlas.height;
  return profile.projects.map((p, i) => paint(960, 640, g => {
    g.fillStyle = '#05080c'; g.fillRect(0, 0, 960, 640);
    g.drawImage(atlas, s * i, s * 0.1, s, s * 0.8, 0, 0, 960, 640);
    const fade = g.createLinearGradient(0, 380, 0, 640);
    fade.addColorStop(0, '#05080c00'); fade.addColorStop(1, '#05080cf2');
    g.fillStyle = fade; g.fillRect(0, 380, 960, 260);
    g.fillStyle = '#eef4f8'; g.font = `600 66px ${FONT}`; g.fillText(p.name, 44, 560, 700);
    g.fillStyle = '#c9d2d8'; g.font = `500 34px ${FONT}`; g.fillText('PLAYBACK', 44, 606);
    g.textAlign = 'right'; g.fillStyle = '#ffb347'; g.fillText(`${i + 1} / ${profile.projects.length}`, 916, 606);
  }, true));
}

export async function desk({ room, cam: body, profile, state, wake, lens }) {
  const atlas = (await texture('content/media/photos.webp')).image;
  const names = profile.projects.map(p => p.name);
  const { barrel, dial } = body, bulb = body.flash.material;
  room.updateMatrixWorld(true);
  const placeOf = o => o.getWorldPosition(V(0, 0, 0));
  const buttonHome = body.shutter.position.y, dialHome = dial.rotation.y;

  // one loose photo: it comes out of the lens, or is picked up from the desk
  const loose = new THREE.Group();
  const front = new THREE.MeshStandardMaterial({ roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 0 });
  const edge = new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.6 });
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.0012), [edge, edge, edge, edge, front, edge]);
  sheet.castShadow = true;
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(W * 488 / 560, W * 488 / 560), new THREE.MeshStandardMaterial({ color: 0x2b2a27, roughness: 0.3, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
  veil.position.set(0, H / 2 - W * 280 / 560, 0.0009);
  loose.add(sheet, veil);
  loose.visible = false;
  room.add(loose);
  const faces = names.map((n, i) => { const t = photo(atlas, i, n, true); return t; });

  const me = {
    yaw: 0, pitch: 0, zoom: 1, time: null, now: 0, focus: null, flash: 0, busy: false, touched: false, barrel, orbit: 0,
  };
  const want = { yaw: 0, pitch: 0, zoom: 1 };
  const LOW = -0.35, HIGH = 1.05; // how far the hand can tip the view; behind that it pulls back like rubber
  let spin = 0, tip = 0, rest = 0, held = -1, from = null, clock = 0, leaving = 0, next = 0, press = 9, dialWant = 0, inView = false, onBoard = false, over = null, wait = 0;
  const pose = { p: V(0, 0, 0), q: new THREE.Quaternion() }, start = { p: V(0, 0, 0), q: new THREE.Quaternion() };

  function show(i, source) {
    held = i;
    from = source;
    if (source !== 'lens') state.sound?.play('paper');
    clock = 0;
    leaving = 0;
    front.map = front.emissiveMap = faces[i];
    front.needsUpdate = true;
    loose.visible = true;
    const [x, y, r] = PRINTS[i];
    if (source === 'lens') { start.p.copy(LENS); start.q.identity(); } else { start.p.copy(B(x, y, TOP + 0.003)); start.q.copy(lying(r)); }
    $go.textContent = `Go inside ${names[i]}`;
    $say.textContent = `Photo of ${names[i]}`;
    wake();
  }
  const putBack = () => { if (held >= 0 && !leaving) { state.sound?.play('paper'); leaving = 1e-6; pose.p.copy(loose.position); pose.q.copy(loose.quaternion); wake(); } };
  function shoot() {
    press = 0;
    state.sound?.play('shutter');
    const i = next;
    next = (next + 1) % names.length;
    show(i, 'lens');
  }
  const setDial = () => {
    me.touched = true;
    state.sound?.play('dial');
    me.time = ((me.time ?? 0) + 1) % 3;
    dialWant += 0.7;
    $say.textContent = ['Morning', 'Golden hour', 'Night'][me.time];
    wake();
  };
  const turn = (a, z = 1) => { me.touched = true; rest = 0; want.yaw += a; want.zoom = clamp(want.zoom * z, 0.42, 1.12); wake(); };

  const tilt = a => { me.touched = true; rest = 0; want.pitch = clamp(want.pitch + a, LOW, HIGH); wake(); };
  me.nudge = key => ({ ArrowLeft: () => turn(-0.35), ArrowRight: () => turn(0.35), ArrowUp: () => tilt(0.25), ArrowDown: () => tilt(-0.25) })[key]();

  // ---- controls on the page ----
  const $ = s => document.querySelector(s);
  // What can be touched, as plain boxes: searching the real meshes cost several milliseconds for each move of the mouse
  const wall = await board({ room, profile, faces, state, wake, open: id => { document.getElementById(id).showModal(); state.paused = true; } });
  const boxOf = o => new THREE.Box3().setFromObject(o);
  const flat = (x, y, w, h) => new THREE.Box3().setFromCenterAndSize(B(x, y, TOP + 0.004), V(w, 0.012, h));
  const CARDS = [[-0.21, -0.165], [-0.44, -0.16], [-0.21, 0], [-0.44, 0.01]]; // must match tools/room.py
  const parts = [[boxOf(body.shutter).expandByScalar(0.006), { name: 'Take a photo', run: () => spots[1].run() }], [boxOf(dial).expandByScalar(0.006), { name: 'Change the light', run: setDial }]];
  const machineBox = boxOf(body.group), openIt = { name: 'Open the camera', run: () => state.open(1) }, looseBox = new THREE.Box3();
  const touchables = [
    [machineBox, openIt],
    [new THREE.Box3().setFromCenterAndSize(B(0.34, 0.125, 0.785), V(0.52, 0.045, 0.52)), { name: 'Spin the turntable', run: () => { me.touched = true; rest = 0; spin = 6.4; wake(); } }],
    ...PRINTS.map(([x, y], i) => [flat(x, y, W, H), { name: names[i], run: () => show(i, 'desk') }]),
    ...profile.cards.map((c, i) => [flat(...CARDS[i], 0.21, 0.14), { name: c.lines[0], run: () => state.go(c.chapter) }]),
    ...wall.things.map(t => [t.box, t]),
    [wall.box, { name: 'See the board', run: () => state.go(7) }],
  ], pinned = wall.items.map(t => [t.box, t]);
  me.wall = wall;
  const $say = $('#say'), $go = $('#held [data-go]'), box = $('#toys'), $held = $('#held');
  const spots = [
    { el: $('#spot-lens'), at: LENS.clone().add(V(0, 0, 0.01)), run: () => state.open(1) },
    { el: $('#spot-shutter'), at: placeOf(body.shutter).add(V(0, 0.008, 0)), run: () => { me.touched = true; shoot(); } },
    { el: $('#spot-dial'), at: placeOf(dial).add(V(0, 0.02, 0)), run: setDial },
    { el: $('#spot-board'), at: wall.at.clone().add(V(-0.05, 0.445, 0.03)), run: () => state.go(7) },
    { el: $('#spot-mug'), at: B(0.700, 0.012, 0.862), run: wall.things[0].run },
    { el: $('#spot-photos'), at: B(0.60, -0.285, 0.735), run: () => show(held < 0 ? next : (held + 1) % names.length, 'desk') },
  ];
  spots.forEach(s => s.el.addEventListener('click', s.run));
  $('#left').addEventListener('click', () => turn(-0.6));
  $('#right').addEventListener('click', () => turn(0.6));
  $('#up').addEventListener('click', () => tilt(0.35));
  $('#down').addEventListener('click', () => tilt(-0.35));
  $('#in').addEventListener('click', () => turn(0, 0.78));
  $('#out').addEventListener('click', () => turn(0, 1.28));
  $go.addEventListener('click', () => { const i = held; putBack(); state.go(i + 1); });
  $('#held [data-back]').addEventListener('click', putBack);

  // ---- fingers and mouse ----
  const ray = new THREE.Raycaster(), spot = new THREE.Vector2(), fingers = new Map(), at = V(0, 0, 0);
  const nearest = list => { let best = null, far = Infinity; for (const [box, what] of list) if (ray.ray.intersectBox(box, at)) { const d = at.distanceToSquared(ray.ray.origin); if (d < far) { far = d; best = what; } } return best; };
  let clockOn = 0, moved = 0, gap = 0, stamp = 0, camera = null;
  const mine = e => (inView || onBoard) && !e.target.closest?.('.panel, header, #bar, dialog, #toys button, #held');
  function hit(e) {
    if (!camera) return null;
    spot.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    ray.setFromCamera(spot, camera);
    if (onBoard) return nearest(pinned);
    if (loose.visible && ray.ray.intersectBox(looseBox.setFromObject(loose), at)) return { name: `Go inside ${names[held]}`, run: () => $go.click() };
    const found = nearest(touchables);
    return found === openIt ? nearest(parts) || openIt : found;
  }
  addEventListener('pointerdown', e => {
    if (!mine(e) || e.button > 0) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (onBoard && e.pointerType !== 'mouse') over = hit(e);
    moved = 0; gap = 0; spin = 0; tip = 0; stamp = e.timeStamp;
  });
  addEventListener('pointermove', e => {
    const was = fingers.get(e.pointerId);
    if (!was) {
      if (e.pointerType === 'mouse') { over = mine(e) ? hit(e) : null; document.body.classList.toggle('pointing', !!over); document.body.classList.toggle('turning', inView && mine(e) && !over); $('#tip').textContent = over?.name || ''; $('#tip').style.transform = `translate(${Math.min(e.clientX + 16, innerWidth - 220)}px, ${e.clientY + 18}px)`; }
      return;
    }
    const dx = e.clientX - was[0], dy = e.clientY - was[1];
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    moved += Math.abs(dx) + Math.abs(dy);
    if (onBoard) return;
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (gap) turn(0, gap / d);
      gap = d;
    } else if (moved > 6) {
      const a = -dx * 4.4 / Math.max(innerWidth, 700);
      turn(a);
      const past = want.pitch < LOW ? LOW - want.pitch : Math.max(0, want.pitch - HIGH), b = dy * 2.6 / innerHeight / (1 + past * 14);
      const ms = Math.max(8, e.timeStamp - stamp), v = a * 1000 / ms;
      stamp = e.timeStamp;
      spin = clamp(spin * 0.6 + v * 0.4, -7, 7); tip = clamp(tip * 0.6 + b * 400 / ms, -3, 3); // how fast it keeps turning after the hand lets go
      want.pitch += b;
    }
  });
  const lift = e => {
    if (!fingers.delete(e.pointerId)) return;
    if (e.timeStamp - stamp > 90) spin = tip = 0; // it was held still before letting go
    if (e.type === 'pointerup' && moved <= 6 && !state.opening()) { me.touched = true; const h = hit(e); if (h) h.run(); else putBack(); if (onBoard && e.pointerType !== 'mouse') over = null; }
    wake();
  };
  addEventListener('pointerup', lift);
  addEventListener('pointercancel', lift);
  // pinch on a laptop touchpad arrives as a wheel event with ctrl
  addEventListener('wheel', e => { if (inView && e.ctrlKey) { e.preventDefault(); turn(0, Math.exp(e.deltaY * 0.01)); } }, { passive: false });

  /** Before the camera is placed. `near` is 1 at the desk and 0 at the lens. */
  me.move = (dt, now, near) => {
    if (fingers.size === 0 && Math.abs(spin) > 0.01) { want.yaw += spin * dt; spin *= Math.exp(-dt * 1.98); } // half the speed is gone after 350 ms
    if (fingers.size === 0) {
      if (Math.abs(tip) > 0.01) { want.pitch += tip * dt; tip *= Math.exp(-dt * 4); }
      const inside = clamp(want.pitch, LOW, HIGH);
      want.pitch += (inside - want.pitch) * (1 - Math.exp(-dt * 8));
      rest += dt;
      if (rest > 4 && Math.abs(spin) < 0.05 && !state.calm) { // left alone, it goes back to the composed picture
        const back = Math.exp(-dt * 1.7);
        want.yaw = Math.atan2(Math.sin(want.yaw), Math.cos(want.yaw)); me.yaw -= Math.round((me.yaw - want.yaw) / (2 * Math.PI)) * 2 * Math.PI;
        want.yaw *= back; want.pitch *= back;
      }
    } else rest = 0;
    if (near < 0.98) { // on the way in, everything turns back to the front by the shortest way
      want.yaw = Math.atan2(Math.sin(want.yaw), Math.cos(want.yaw));
      if (Math.abs(me.yaw - want.yaw) > Math.PI) me.yaw = Math.atan2(Math.sin(me.yaw), Math.cos(me.yaw));
      if (near < 0.02) want.yaw = want.pitch = me.yaw = me.pitch = spin = tip = 0, want.zoom = me.zoom = 1;
    }
    if (fingers.size === 0 && Math.abs(state.orbit - me.orbit) > 0.004) { // scrolling takes the view back from the hand
      want.yaw = Math.atan2(Math.sin(want.yaw), Math.cos(want.yaw)) * Math.exp(-dt * 3); want.pitch *= Math.exp(-dt * 3); want.zoom += (1 - want.zoom) * (1 - Math.exp(-dt * 3));
    }
    const k = state.calm ? 1 : 1 - Math.exp(-dt * (fingers.size ? 45 : 9)); // held: no lag
    const sway = me.touched || state.calm ? 0 : 0.07 * Math.sin(now * 0.55) * Math.max(0, 1 - me.orbit * 12); // shows that it can be turned
    const notch = Math.round(me.yaw / 0.26);
    me.yaw += (want.yaw + sway - me.yaw) * k;
    if (me.touched && notch !== Math.round(me.yaw / 0.26)) state.sound?.play('tick'); // the turntable clicks every 15 degrees
    me.pitch += (want.pitch - me.pitch) * k;
    me.zoom += (want.zoom - me.zoom) * k;
  };

  /** After the camera is placed. */
  me.update = (dt, cam, near, visible, atBoard) => {
    onBoard = visible && atBoard;
    wall.update(dt, clockOn += dt, over, lens.look.exposure.value, state.calm);
    camera = cam;
    inView = visible && near > 0.9;
    document.body.classList.toggle('desk', inView);
    if (!inView) { document.body.classList.remove('turning'); if (!onBoard) { document.body.classList.remove('pointing'); over = null; $('#tip').textContent = ''; } if (held >= 0 && !leaving) putBack(); }
    if (near === 0 && held >= 0) { held = -1; loose.visible = false; }
    // the tour begins with a photo
    wait = state.touring && inView ? wait + dt : 0;
    if (wait > 1.2 && wait - dt <= 1.2) press = 0; // only the flash: the view is about to move
    press += dt;
    const down = Math.max(0, 1 - Math.abs(press - 0.09) / 0.09);
    body.shutter.position.y = buttonHome - 0.004 * down;
    me.flash = press > 0.1 && press < 1.2 ? Math.exp(-(press - 0.1) * 9) : 0;
    bulb.emissive.setScalar(1);
    bulb.emissiveIntensity = 0.12 + me.flash * 60;
    dial.rotation.y += (dialHome + dialWant - dial.rotation.y) * (1 - Math.exp(-dt * 10));

    me.focus = null;
    if (held >= 0) {
      clock += state.calm ? 9 : dt;
      const out = from === 'lens' ? 0.25 : 0; // after the flash
      const tan = Math.tan(cam.fov * Math.PI / 360), tall = innerWidth < 760;
      const away = H / ((tall ? 0.42 : 0.52) * 2 * tan);
      const ndc = V(tall ? 0 : 0.36, tall ? 0.16 : 0.10, 0.5).unproject(cam).sub(cam.position).normalize();
      const dir = V(0, 0, -1).applyQuaternion(cam.quaternion);
      const target = ndc.multiplyScalar(away / Math.max(0.3, ndc.dot(dir))).add(cam.position);
      if (leaving) {
        leaving += state.calm ? 9 : dt * 1.7;
        const t = ease(leaving), [x, y, r] = PRINTS[held];
        loose.position.lerpVectors(pose.p, B(x, y, TOP + 0.003), t);
        loose.position.y += 0.05 * Math.sin(Math.PI * t);
        loose.quaternion.slerpQuaternions(pose.q, lying(r), t);
        if (t >= 1) { held = -1; loose.visible = false; }
        me.focus = [loose.position.distanceTo(cam.position), 1 - ease(leaving * 2)];
      } else {
        const t = ease((clock - out) / 0.85);
        const a = start.p.clone();
        loose.position.lerpVectors(a, target, t);
        loose.position.y += 0.03 * Math.sin(Math.PI * t);
        loose.quaternion.slerpQuaternions(start.q, cam.quaternion, t);
        loose.scale.setScalar(from === 'lens' ? Math.max(0.02, t) : 1);
        if (t > 0.5 && !state.calm) loose.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05 * Math.sin(clock * 0.9), 0.09 * Math.sin(clock * 0.7), -0.03)));
        me.focus = [loose.position.distanceTo(cam.position), t];
      }
      const shownBy = from === 'lens' ? ease((clock - 0.7) / 1.8) : 1; // the picture appears slowly
      veil.material.opacity = 1 - shownBy;
      veil.visible = shownBy < 0.99;
      const lit = leaving ? 1 - ease(leaving * 2) : ease((clock - out) / 0.8);
      front.emissiveIntensity = (0.10 + 0.08 * me.now) * lit / lens.look.exposure.value; // readable at night too
      sheet.castShadow = lit < 0.1;
    }
    const holding = held >= 0 && !leaving && clock > (from === 'lens' ? 1.2 : 0.6);
    $held.classList.toggle('on', holding && inView);
    document.body.classList.toggle('holding', held >= 0 && !leaving && inView);
    if (holding) {
      const p = loose.position.clone().add(V(0, -H * 0.58, 0).applyQuaternion(cam.quaternion)).project(cam);
      $held.style.transform = `translate(${(p.x + 1) / 2 * innerWidth}px, ${(1 - p.y) / 2 * innerHeight}px) translate(-50%, 0)`;
    }
    box.classList.toggle('quiet', (held >= 0 && !leaving) || me.orbit > 0.05 || state.opening());
    if (me.orbit > 0.05 && held >= 0 && !leaving) putBack();
    if (inView) for (const s of spots) {
      const to = cam.position.clone().sub(s.at).normalize(), p = s.at.clone().project(cam);
      const seen = s.el.id === 'spot-photos' ? to.z > 0 : to.z > 0.35;
      s.el.style.transform = `translate(${((p.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - p.y) / 2 * innerHeight).toFixed(1)}px)`;
      s.el.classList.toggle('on', seen && Math.abs(p.x) < 0.98 && Math.abs(p.y) < 0.9);
    }
    me.busy = held >= 0 || press < 1.3 || fingers.size > 0 || Math.abs(spin) > 0.01 || Math.abs(dial.rotation.y - dialHome - dialWant) > 0.01 || wall.busy;
  };
  return me;
}
