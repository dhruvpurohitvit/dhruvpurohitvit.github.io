// The way from one room to the next: a lens barrel that dives or climbs, with glass and iris gates in it.
import * as THREE from 'three';
import { texture } from './surfaces.js';

const R = 1.36, BLADES = 9, GATES = [0.24, 0.5, 0.76];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };

let shared = null;
async function parts() {
  const [normal, rough] = await Promise.all(['n', 'r'].map(k => texture(`engine/assets/tex/brushed_${k}.webp`, { repeat: 0.25 })));
  const metal = (color, roughness) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.82, normalMap: normal, roughnessMap: rough, normalScale: new THREE.Vector2(0.25, 0.25), side: THREE.DoubleSide });
  // one blade: a curved leaf that hangs on the rim and swings inwards
  const leaf = new THREE.Shape();
  leaf.moveTo(0.1, 0.12);
  leaf.quadraticCurveTo(-0.9, 0.62, -1.95, 0.30);
  leaf.quadraticCurveTo(-1.15, -0.10, -0.95, -0.62);
  leaf.quadraticCurveTo(-0.35, -0.50, 0.1, 0.12);
  // the ring is turned metal with a step in it, so that it catches the light twice
  const profile = [[R - 0.03, -0.15], [R - 0.12, -0.13], [R - 0.13, -0.05], [R - 0.07, -0.03], [R - 0.07, 0.03], [R - 0.13, 0.05], [R - 0.12, 0.13], [R - 0.03, 0.15]].map(p => new THREE.Vector2(...p));
  return {
    ring: new THREE.LatheGeometry(profile, 72).rotateX(Math.PI / 2),
    line: new THREE.TorusGeometry(R - 0.075, 0.011, 6, 96),
    blade: new THREE.ShapeGeometry(leaf, 14),
    glass: new THREE.SphereGeometry(3.2, 48, 8, 0, Math.PI * 2, 0, Math.asin((R - 0.12) / 3.2)).rotateX(Math.PI / 2).translate(0, 0, -3.2),
    silver: metal(0xd9d5cd, 0.62), wall: metal(0x8f8a82, 0.85), dark: metal(0x4a4743, 0.6),
    metal,
  };
}

/** from and to: the middle of the two ports. Returns the curve, so that the camera flies along the same line. */
export function route(from, to) {
  const lead = 1.9, a = from.clone().add(new THREE.Vector3(0, 0, -lead)), b = to.clone().add(new THREE.Vector3(0, 0, lead));
  return new THREE.CubicBezierCurve3(a, a.clone().add(new THREE.Vector3(0, 0, -3.4)), b.clone().add(new THREE.Vector3(0, 0, 3.4)), b);
}

export async function barrel(from, to, tint, env) {
  shared ||= await parts();
  const curve = new THREE.CurvePath();
  const bend = route(from, to);
  curve.add(new THREE.LineCurve3(from.clone(), bend.v0.clone()));
  curve.add(bend);
  curve.add(new THREE.LineCurve3(bend.v3.clone(), to.clone()));
  const group = new THREE.Group(), length = curve.getLength(), count = Math.round(length / 0.62);
  const own = Object.fromEntries(['silver', 'wall', 'dark'].map(k => { const m = shared[k].clone(); m.envMap = env; m.envMapIntensity = k === 'wall' ? 0.75 : 1.1; return [k, m]; }));
  const light = new THREE.MeshBasicMaterial({ color: tint });

  const smoothLine = new THREE.CatmullRomCurve3(Array.from({ length: 61 }, (_, i) => curve.getPointAt(i / 60)));
  const wall = new THREE.Mesh(new THREE.TubeGeometry(smoothLine, 120, R, 56), own.wall);
  group.add(wall);

  const place = new THREE.Object3D(), at = new THREE.Vector3(), way = new THREE.Vector3();
  const stand = (o, t) => { smoothLine.getPointAt(t, at); smoothLine.getTangentAt(t, way); o.position.copy(at); o.up.set(0, 1, 0); o.lookAt(at.clone().add(way)); o.updateMatrix(); return o; };
  const rings = new THREE.InstancedMesh(shared.ring, own.silver, count), lines = new THREE.InstancedMesh(shared.line, light, Math.ceil(count / 4));
  for (let i = 0; i < count; i++) {
    stand(place, (i + 0.5) / count);
    rings.setMatrixAt(i, place.matrix);
    if (i % 4 === 0) { stand(place, clamp((i + 1) / count)); lines.setMatrixAt(i / 4, place.matrix); }
  }
  rings.frustumCulled = lines.frustumCulled = false;
  group.add(rings, lines);

  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.10, depthWrite: false, side: THREE.DoubleSide, envMap: env, envMapIntensity: 1.4,
    iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [220, 420],
  });
  const gates = GATES.map((t, k) => {
    const gate = stand(new THREE.Group(), t);
    const blades = Array.from({ length: BLADES }, (_, i) => {
      const arm = new THREE.Group(), leaf = new THREE.Mesh(shared.blade, own.dark);
      arm.rotation.z = (i / BLADES) * Math.PI * 2;
      leaf.position.set(R - 0.10, 0, i * 0.004);
      arm.add(leaf);
      gate.add(arm);
      return leaf;
    });
    const lens = new THREE.Mesh(shared.glass, glass);
    lens.position.z = 0.35;
    lens.rotation.y = k % 2 ? Math.PI : 0;
    lens.renderOrder = 7;
    gate.add(lens);
    group.add(gate);
    return { t, blades };
  });

  return {
    group, line: smoothLine,
    /** t: where the camera is, 0 at the first port and 1 at the second. The gates open just before it arrives. */
    update(t) {
      for (const g of gates) {
        const open = smooth(1 - (g.t - t - 0.05) / 0.2);
        g.blades.forEach(b => (b.rotation.z = -1.42 * open));
      }
    },
  };
}
