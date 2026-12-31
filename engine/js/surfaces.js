// Materials. Still objects are lit by light maps baked in Blender; moving objects by the room they stand in.
import * as THREE from 'three';

const loader = new THREE.TextureLoader();
export const cache = new Map();
export function texture(url, { color = false, repeat = 0 } = {}) {
  const key = url + repeat + color;
  if (!cache.has(key)) {
    cache.set(key, loader.loadAsync(url).then(t => {
      t.flipY = false;
      t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(1 / repeat); }
      t.anisotropy = 8;
      return t;
    }));
  }
  return cache.get(key);
}
const TEX = 'engine/assets/tex/';

// Values here must match MATS in tools/kit.py, so the baked light fits the surface.
const LOOKS = {
  travertine: { tex: 'travertine', color: 0xffffff, roughness: 1, tile: 1.4, bump: 0.5 },
  plaster: { tex: 'plaster', color: [0.8, 0.775, 0.735], roughness: 1, tile: 2.2, bump: 0.35 },
  concrete: { tex: 'plaster', color: [0.42, 0.415, 0.41], roughness: 0.62, tile: 2.6, bump: 0.3 },
  graphite: { tex: 'plaster', color: [0.075, 0.076, 0.08], roughness: 0.62, tile: 1.2, bump: 0.22 },
  ceramic: { tex: 'plaster', color: [0.86, 0.845, 0.815], roughness: 0.6, tile: 0.9, bump: 0.12 },
  wood: { tex: 'plaster', color: [0.26, 0.16, 0.095], roughness: 0.7, tile: 0.6, bump: 0.3 },
  paper: { tex: 'paper', color: [0.93, 0.915, 0.88], roughness: 0.95, tile: 0.25, bump: 0.3, noRough: true },
  alu: { tex: 'brushed', color: [0.80, 0.80, 0.79], roughness: 1, metalness: 1, tile: 0.3, bump: 0.12, noMap: true },
  anodised: { tex: 'brushed', color: [0.40, 0.405, 0.41], roughness: 1.25, metalness: 0.6, tile: 0.6, bump: 0.12, noMap: true },
  copper: { tex: 'brushed', color: [0.85, 0.50, 0.32], roughness: 0.9, metalness: 1, tile: 0.3, bump: 0.1, noMap: true },
  leather: { tex: 'leather', color: [0.30, 0.125, 0.05], roughness: 1, tile: 0.055, bump: 0.55, noMap: true },
  cream: { color: [0.80, 0.745, 0.64], roughness: 0.4 },
  black: { color: [0.022, 0.022, 0.024], roughness: 0.42 },
  button: { color: [0.85, 0.20, 0.02], roughness: 0.3 },
  dark: { color: [0.02, 0.02, 0.022], roughness: 0.38 },
  accent: { color: [0.89, 0.36, 0.004], roughness: 0.4 },
};
const linear = c => (Array.isArray(c) ? new THREE.Color().setRGB(...c, THREE.LinearSRGBColorSpace) : new THREE.Color(c));

/** A physically based material with its textures. `tile` is the size of one texture tile in metres. */
export async function surface(name, over = {}) {
  const look = { ...LOOKS[name], ...over };
  const m = new THREE.MeshStandardMaterial({ color: linear(look.color), roughness: look.roughness, metalness: look.metalness || 0 });
  if (look.map) m.map = look.map;
  if (look.glow) { m.emissive.setScalar(1); m.emissiveMap = look.map; m.emissiveIntensity = look.glow; }
  if (look.tex) {
    const [map, normal, rough] = await Promise.all([
      look.noMap ? null : texture(`${TEX}${look.tex}.webp`, { color: true, repeat: look.tile }),
      texture(`${TEX}${look.tex}_n.webp`, { repeat: look.tile }),
      look.noRough ? null : texture(`${TEX}${look.tex}_r.webp`, { repeat: look.tile }),
    ]);
    Object.assign(m, { map, normalMap: normal, roughnessMap: rough });
    m.normalScale.set(look.bump, -look.bump);
  }
  return m;
}

// Uniforms shared by all baked surfaces of one world.
export const bakedUniforms = () => ({
  mixA: { value: 0 }, mixB: { value: 0 }, // from day to golden hour, from golden hour to night
  peaks: { value: new THREE.Vector3(1, 1, 1) }, tint: { value: new THREE.Color(1, 1, 1) },
  shade: { value: 0 }, // how strongly moving objects darken baked light
  gloss: { value: 1 },
  mirror: { value: null }, mirrorMatrix: { value: new THREE.Matrix4() }, mirrorHeight: { value: 0 }, mirrorOn: { value: 0 },
});

const chunk = THREE.ShaderChunk;
/** Switches a standard material to baked light, with a rough planar reflection on level surfaces. */
export function baked(material, shared, maps) {
  const m = material;
  m.lightMap = maps[0];
  m.lightMap.channel = 1;
  const states = maps.length;
  m.userData.maps = { map1: { value: maps[1] || null }, map2: { value: maps[2] || null } }; // can be filled in later without a new program
  m.defines = { ...m.defines, STATES: states };
  m.customProgramCacheKey = () => `baked${states}`;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, m.userData.maps);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;\nvarying vec4 vMirror;\nuniform mat4 mirrorMatrix;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.)).xyz;\nvMirror = mirrorMatrix * vec4(vWorld, 1.);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWorld; varying vec4 vMirror;
        uniform float mixA, mixB, shade, gloss, mirrorHeight, mirrorOn; uniform vec3 peaks, tint;
        uniform sampler2D map1, map2, mirror;
        vec3 decode(vec4 t, float p) { return pow(t.rgb, vec3(2.2)) * p; }`)
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${chunk.shadowmask_pars_fragment}`)
      // baked surfaces take no light directly from lamps: it is already in the light map
      .replace('#include <lights_fragment_begin>', chunk.lights_fragment_begin.replaceAll('NUM_DIR_LIGHTS > 0', 'NUM_DIR_LIGHTS > 99'))
      .replace('#include <lights_fragment_maps>', `
        vec3 light = decode(texture2D(lightMap, vLightMapUv), peaks.x);
        #if STATES > 1
          light = mix(light, decode(texture2D(map1, vLightMapUv), peaks.y), mixA);
          light = mix(light, decode(texture2D(map2, vLightMapUv), peaks.z), mixB);
        #endif
        light *= tint * mix(1., getShadowMask(), shade);
        irradiance += light * PI;
        float seen = clamp(dot(light, vec3(.333)) * gloss, .04, 1.); // dark corners reflect less
        vec3 worldNormal = inverseTransformDirection(geometryNormal, viewMatrix);
        #ifdef USE_ENVMAP
          radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * seen;
        #endif
        if (mirrorOn > .5 && worldNormal.y > .8 && abs(vWorld.y - mirrorHeight) < .06) {
          vec2 at = vMirror.xy / vMirror.w + worldNormal.xz * .03;
          radiance = textureLod(mirror, at, material.roughness * 6.5).rgb;
        }`);
  };
  return m;
}

/** Renders the scene upside down below a level surface, for reflections that blur with roughness. */
export class Mirror {
  constructor(size) {
    this.target = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 0 });
    this.camera = new THREE.PerspectiveCamera();
  }
  render(renderer, scene, camera, uniforms, height) {
    const v = this.camera;
    v.projectionMatrix.copy(camera.projectionMatrix);
    const flip = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * height, 0, 0, 1, 0, 0, 0, 0, 1);
    // mirrored view, turned back to a normal camera by also flipping its own y axis
    v.matrixAutoUpdate = false;
    v.matrixWorldAutoUpdate = false;
    v.matrixWorld.multiplyMatrices(flip, camera.matrixWorld).multiply(new THREE.Matrix4().makeScale(1, -1, 1));
    v.matrixWorldInverse.copy(v.matrixWorld).invert();
    v.projectionMatrix.elements[9] *= -1; // the view offset flips as well
    // clip everything below the surface
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -height - 0.002).applyMatrix4(v.matrixWorldInverse);
    const clip = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = v.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    p[2] = clip.x; p[6] = clip.y; p[10] = clip.z + 1; p[14] = clip.w;
    v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
    uniforms.mirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    uniforms.mirrorHeight.value = height;
    uniforms.mirrorOn.value = 0;
    uniforms.mirror.value = null;
    const auto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, v);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = auto;
    uniforms.mirror.value = this.target.texture;
    uniforms.mirrorOn.value = 1;
  }
}

/** Light of a place as seen from one point, used for reflections on moving objects. */
export function captureLight(renderer, scene, point, uniforms, hide = []) {
  const pmrem = (captureLight.pmrem ||= new THREE.PMREMGenerator(renderer));
  const was = scene.position.clone();
  const on = uniforms.mirrorOn.value;
  uniforms.mirrorOn.value = 0;
  hide.forEach(o => (o.visible = false));
  scene.position.copy(point).negate();
  scene.updateMatrixWorld(true);
  const target = pmrem.fromScene(scene, 0.01, 0.05, 60);
  scene.position.copy(was);
  scene.updateMatrixWorld(true);
  hide.forEach(o => (o.visible = true));
  uniforms.mirrorOn.value = on;
  return target;
}
