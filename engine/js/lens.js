// The camera's glass and film: bloom, depth of field, haze, ACES tone mapping and one colour grade.
import * as THREE from 'three';

const vertex = 'varying vec2 uv0; void main(){ uv0 = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
const LEVELS = 5;

export class Lens {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.down = pass(`varying vec2 uv0; uniform sampler2D src; uniform vec2 px; uniform float cut;
      vec3 s(vec2 o){ return min(texture2D(src, uv0 + o * px).rgb, vec3(40.)); }
      void main(){
        vec3 c = s(vec2(0.)) * .125 + (s(vec2(-1.,-1.)) + s(vec2(1.,-1.)) + s(vec2(-1.,1.)) + s(vec2(1.,1.))) * .125
          + (s(vec2(-2.,0.)) + s(vec2(2.,0.)) + s(vec2(0.,-2.)) + s(vec2(0.,2.))) * .0625 + (s(vec2(-2.,-2.)) + s(vec2(2.,-2.)) + s(vec2(-2.,2.)) + s(vec2(2.,2.))) * .03125;
        if (cut > 0.) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(cut, cut * 2.2, l); }
        gl_FragColor = vec4(c, 1.);
      }`, { src: { value: null }, px: { value: new THREE.Vector2() }, cut: { value: 0 } });
    this.up = pass(`varying vec2 uv0; uniform sampler2D src; uniform vec2 px;
      void main(){ vec3 c = vec3(0.);
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += texture2D(src, uv0 + vec2(x, y) * px).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.);
        gl_FragColor = vec4(c / 16. * .85, 1.); }`, { src: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.final = pass(`varying vec2 uv0;
      uniform sampler2D src, glow, depth; uniform vec2 px; uniform float near, far, focus, aperture, maxBlur, exposure, hazeAmount, bloom, saturation; uniform vec3 haze, lift, gain; uniform float neon, side, low;
      float z(vec2 u){ float d = texture2D(depth, u).x; return near * far / (far - d * (far - near)); }
      float coc(float d){ return clamp(aperture * abs(d - focus) / max(d, .001), 0., maxBlur); }
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      vec3 aces(vec3 c){
        const mat3 a = mat3(.59719,.07600,.02840, .35458,.90834,.13383, .04823,.01566,.83777);
        const mat3 b = mat3(1.60475,-.10208,-.00327, -.53108,1.10813,-.07276, -.07367,-.00605,1.07602);
        c = a * (c / .6); c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081); return clamp(b * c, 0., 1.);
      }
      void main(){
        float d0 = z(uv0);
        vec2 q = uv0 - .5, ca = q * dot(q, q) * .009 * neon; // the edge of the glass splits colour a little
        vec3 c = min(vec3(texture2D(src, uv0 - ca).r, texture2D(src, uv0).g, texture2D(src, uv0 + ca).b), vec3(30.));
        #ifdef BLUR
          float r0 = coc(d0), total = 1.;
          float turn = hash(gl_FragCoord.xy) * 6.283;
          for (int i = 1; i < 30; i++) {
            float k = sqrt(float(i) / 30.), a = float(i) * 2.39996 + turn;
            vec2 at = uv0 + vec2(cos(a), sin(a)) * k * maxBlur * px;
            float d = z(at), r = coc(d);
            if (d > d0) r = min(r, r0 * 1.5); // a sharp thing in front does not collect the blur behind it
            float w = smoothstep(k * maxBlur - 1., k * maxBlur + .5, r);
            c += min(texture2D(src, at).rgb, vec3(30.)) * w; total += w;
          }
          c /= total;
        #endif
        c = mix(c, haze, 1. - exp(-min(d0, 60.) * hazeAmount));
        c += texture2D(glow, uv0).rgb * bloom;
        #ifdef GLOW
          vec3 s = vec3(0.); // light smears sideways, as in an anamorphic lens
          for (int i = -6; i <= 6; i++) s += texture2D(glow, uv0 + vec2(float(i) * .017, 0.)).rgb * exp(-abs(float(i)) * .42);
          c += max(s - .25, 0.) * vec3(.25, .72, 1.) * .012 * neon;
        #endif
        c *= exposure;
        c *= 1. - dot(q, q) * mix(.55, 1.05, neon);
        c = aces(c);
        c = pow(c, vec3(1. / 2.2));
        c = c * (gain - lift) + lift;
        float l = dot(c, vec3(.2126, .7152, .0722));
        c = mix(c, c * mix(vec3(.70, 1.0, 1.20), vec3(1.07, 1.0, .92), smoothstep(.08, .72, l)), .8 * neon); // cold shadows, warm lights
        c = mix(c, c * c * (3. - 2. * c), .35 * neon);
        c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, saturation);
        float shade = low > .5 ? smoothstep(.62, .12, uv0.y) * .80 : mix(smoothstep(.60, .06, uv0.x), smoothstep(.40, .94, uv0.x), side) * .84;
        c = mix(c, vec3(.012, .022, .038), shade);
        gl_FragColor = vec4(c, 1.);
      }`, {
      side: { value: 0 }, low: { value: 0 }, src: { value: null }, glow: { value: null }, depth: { value: null }, px: { value: new THREE.Vector2() }, near: { value: 0.1 }, far: { value: 60 }, focus: { value: 3 }, aperture: { value: 20 }, maxBlur: { value: 10 },
      exposure: { value: 1 }, haze: { value: new THREE.Color() }, hazeAmount: { value: 0 }, time: { value: 0 }, bloom: { value: 0.09 }, neon: { value: 1 }, fade: { value: 1 }, saturation: { value: 1 },
      lift: { value: new THREE.Vector3() }, gain: { value: new THREE.Vector3(1, 1, 1) },
    });
    this.look = this.final.uniforms;
    // smooths the remaining hard steps along bright edges, then adds film grain
    this.edges = pass(`varying vec2 uv0; uniform sampler2D src; uniform vec2 px; uniform float time, fade;
      float l(vec2 o){ return dot(texture2D(src, uv0 + o * px).rgb, vec3(.299, .587, .114)); }
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec3 c = texture2D(src, uv0).rgb;
        float m = dot(c, vec3(.299, .587, .114)), nw = l(vec2(-1.,1.)), ne = l(vec2(1.,1.)), sw = l(vec2(-1.,-1.)), se = l(vec2(1.,-1.));
        float lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se)));
        if (hi - lo > max(.03, hi * .09)) {
          vec2 d = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se));
          d = clamp(d / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * .03, .008)), -8., 8.) * px;
          vec3 a = .5 * (texture2D(src, uv0 - d / 6.).rgb + texture2D(src, uv0 + d / 6.).rgb);
          vec3 b = a * .5 + .25 * (texture2D(src, uv0 - d * .5).rgb + texture2D(src, uv0 + d * .5).rgb);
          float lb = dot(b, vec3(.299, .587, .114));
          c = lb < lo || lb > hi ? a : b;
        }
        c += (hash(gl_FragCoord.xy + fract(time) * 91.) - .5) * .014;
        gl_FragColor = vec4(c * fade, 1.);
      }`, { src: { value: null }, px: this.look.px, time: this.look.time, fade: this.look.fade });
  }

  setSize(w, h, { samples, blur, glow }) {
    this.targets?.forEach(t => t.dispose());
    this.main?.depthTexture.dispose();
    this.main?.dispose();
    this.main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    this.graded?.dispose();
    this.graded = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
    this.targets = glow ? Array.from({ length: LEVELS }, (_, i) => new THREE.WebGLRenderTarget(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)), { type: THREE.HalfFloatType, depthBuffer: false })) : [];
    this.final.defines = { ...(blur && { BLUR: 1 }), ...(glow && { GLOW: 1 }) };
    this.final.needsUpdate = true;
    this.look.px.value.set(1 / w, 1 / h);
    this.height = h;
  }

  draw(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  render(scene, camera) {
    const r = this.renderer, t = this.targets;
    r.setRenderTarget(this.main);
    r.clear();
    r.render(scene, camera);
    r.autoClear = false;
    const shadows = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    let from = this.main;
    t.forEach((to, i) => {
      this.down.uniforms.src.value = from.texture;
      this.down.uniforms.px.value.set(1 / from.width, 1 / from.height);
      this.down.uniforms.cut.value = i ? 0 : 1.5 / this.look.exposure.value;
      this.draw(this.down, to);
      from = to;
    });
    for (let i = t.length - 1; i > 0; i--) {
      this.up.uniforms.src.value = t[i].texture;
      this.up.uniforms.px.value.set(1 / t[i].width, 1 / t[i].height);
      this.draw(this.up, t[i - 1]);
    }
    const u = this.look;
    u.src.value = this.main.texture;
    u.depth.value = this.main.depthTexture;
    u.glow.value = t[0]?.texture || null;
    u.near.value = camera.near;
    u.far.value = camera.far;
    this.draw(this.final, this.graded);
    this.edges.uniforms.src.value = this.graded.texture;
    this.draw(this.edges, null);
    r.shadowMap.autoUpdate = shadows;
  }
}
