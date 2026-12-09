// Picture looks (Scene panel → Look). Each look is one full-screen shader at the very end of the
// composer chain, after bloom, tone mapping and the grade, so it works in display colours.
// Ink and wash, Old map and Blueprint draw ink lines where the depth of the scene jumps or
// bends; for those the RenderPass draws into a target of our own that keeps its depth, then
// copies the colour on (one cheap full-screen copy, no second drawing of the scene).
// The look is one setting for the whole app, saved in this browser (main.js setLook).
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';

// [id, name]; the first is the plain picture
export const LOOKS = [
  ['painted', 'Painted'],
  ['ink', 'Ink and wash'],
  ['oldmap', 'Old map'],
  ['tilt', 'Tilt-shift'],
  ['grim', 'Grim'],
  ['blueprint', 'Blueprint'],
];
const NEEDS_DEPTH = new Set(['ink', 'oldmap', 'blueprint']);
const EDITOR_ONLY = new Set(['tilt']); // looks that only suit the editor (the game is played in the same view, so none do today)

const COMMON = /* glsl */ `
uniform sampler2D tDiffuse, tDepth;
uniform vec2 uRes; uniform float uTime, uLine; uniform mat4 uProjInv;
varying vec2 vUv;
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
// Ink goes where the depth jumps (silhouettes) or the surface turns (a wall meeting the floor).
// Each point is rebuilt in view space from the depth; along a flat surface the steps to the
// neighbours on either side point the same way, at a crease they bend, at a silhouette they leap.
vec3 viewPos(vec2 uv) {
  vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).x * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
float edges(vec2 uv) {
  vec2 t = uLine / uRes;
  vec3 c = viewPos(uv);
  vec3 l = viewPos(uv - vec2(t.x, 0.0)), r = viewPos(uv + vec2(t.x, 0.0));
  vec3 d = viewPos(uv - vec2(0.0, t.y)), u = viewPos(uv + vec2(0.0, t.y));
  // 1 / distance changes evenly across a flat surface, so its second difference only shows a jump
  float ic = 1.0 / c.z;
  float jump = max(abs(1.0 / l.z + 1.0 / r.z - 2.0 * ic), abs(1.0 / d.z + 1.0 / u.z - 2.0 * ic)) / abs(ic);
  float bend = max(1.0 - dot(normalize(c - l), normalize(r - c)), 1.0 - dot(normalize(c - d), normalize(u - c)));
  return max(smoothstep(0.02, 0.06, jump), smoothstep(0.1, 0.3, bend));
}
`;

const SHADERS = {
  ink: /* glsl */ `void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    float l = luma(c);
    vec3 col = mix(vec3(l), c, 0.72);
    col = mix(col, vec3(0.95, 0.91, 0.82), 0.2);                     // towards the paper
    col = mix(col, floor(col * 6.0 + 0.5) / 6.0, 0.35);              // colour pools like a wash
    col *= (0.9 + 0.12 * fbm(vUv * uRes / 3.0)) * (0.94 + 0.12 * fbm(vUv * 5.0));
    col = mix(col, vec3(0.13, 0.10, 0.08), edges(vUv) * 0.9);
    gl_FragColor = vec4(col, 1.0);
  }`,

  oldmap: /* glsl */ `void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    float l = pow(luma(c), 0.8);
    vec3 dark = vec3(0.24, 0.15, 0.08), mid = vec3(0.68, 0.52, 0.33), light = vec3(0.97, 0.90, 0.73);
    vec3 col = l < 0.5 ? mix(dark, mid, l * 2.0) : mix(mid, light, l * 2.0 - 1.0);
    vec2 asp = vec2(uRes.x / uRes.y, 1.0);
    col *= 0.84 + 0.26 * fbm(vUv * asp * 3.0);                         // stains
    col *= 0.93 + 0.1 * hash(floor(vUv * uRes));                       // grain
    col = mix(col, dark * 0.8, edges(vUv) * 0.6);
    float v = length((vUv - 0.5) * asp) + 0.14 * fbm(vUv * 7.0);
    col = mix(col, vec3(0.17, 0.08, 0.03), smoothstep(0.62, 1.0, v));  // burnt edges
    gl_FragColor = vec4(col, 1.0);
  }`,

  tilt: /* glsl */ `void main() {
    float b = smoothstep(0.1, 0.42, abs(vUv.y - 0.52)) * uLine;      // sharp band across the middle
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 24; i++) {
      float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 24.0);
      acc += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * r * b * 14.0 / uRes).rgb;
    }
    vec3 col = acc / 24.0;
    col = mix(vec3(luma(col)), col, 1.4);
    col = (col - 0.5) * 1.1 + 0.5;
    gl_FragColor = vec4(col, 1.0);
  }`,

  grim: /* glsl */ `void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    float l = luma(c);
    float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    // only orange and red light (fire, embers, lava) keeps its colour
    float warm = smoothstep(0.1, 0.3, c.r - c.b) * smoothstep(0.02, 0.12, c.r - c.g) * smoothstep(0.15, 0.4, sat);
    vec3 col = mix(vec3(l) * vec3(0.9, 0.95, 1.04), c * vec3(1.2, 0.98, 0.8), warm);
    col = col * 1.25 / (col + 0.25);                                  // lift the shadows a little
    col += (hash(vUv * uRes + fract(uTime) * 91.0) - 0.5) * 0.08;      // film grain
    vec2 d = vUv - 0.5;
    col *= 1.0 - dot(d, d) * 1.3;
    gl_FragColor = vec4(col, 1.0);
  }`,

  blueprint: /* glsl */ `void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    vec3 bg = vec3(0.07, 0.23, 0.47);
    vec2 gp = mod(vUv * uRes / uLine, 40.0);
    float grid = (gp.x < 1.2 || gp.y < 1.2) ? 1.0 : 0.0;
    vec3 col = bg * (0.8 + 0.35 * luma(c)) + vec3(0.05, 0.08, 0.1) * grid;
    col = mix(col, vec3(0.9, 0.95, 1.0), edges(vUv));
    col *= 0.95 + 0.08 * fbm(vUv * 5.0);
    gl_FragColor = vec4(col, 1.0);
  }`,
};

export class Looks {
  constructor({ renderer, camera, composer, renderPass }) {
    this.renderer = renderer;
    this.id = 'painted';
    this.mode = 'edit';
    this.t0 = performance.now();
    this.size = new THREE.Vector2();
    this.depthRT = null; // made when a look first needs depth

    // the scene drawn into a target that keeps its depth, then copied on to the composer
    const copy = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, opacity: { value: 1 } },
      vertexShader: CopyShader.vertexShader, fragmentShader: CopyShader.fragmentShader,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    }));
    const drawScene = renderPass.render.bind(renderPass);
    renderPass.render = (r, writeBuffer, readBuffer, dt, mask) => {
      if (!this.needsDepth() || renderPass.renderToScreen) return drawScene(r, writeBuffer, readBuffer, dt, mask);
      const rt = this.depthTarget(readBuffer.width, readBuffer.height);
      drawScene(r, writeBuffer, rt, dt, mask);
      copy.material.uniforms.tDiffuse.value = rt.texture;
      r.setRenderTarget(readBuffer);
      copy.render(r);
    };

    this.passes = {};
    for (const [id, body] of Object.entries(SHADERS)) {
      const pass = new ShaderPass({
        uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) },
          uProjInv: { value: camera.projectionMatrixInverse }, uTime: { value: 0 }, uLine: { value: 1 } },
        vertexShader: CopyShader.vertexShader,
        fragmentShader: COMMON + body,
      });
      const draw = pass.render.bind(pass);
      pass.render = (r, writeBuffer, readBuffer, dt, mask) => {
        const u = pass.uniforms;
        r.getDrawingBufferSize(this.size);
        u.uRes.value.copy(this.size);
        u.uTime.value = (performance.now() - this.t0) / 1000;
        u.uLine.value = Math.max(1, r.getPixelRatio() * 0.8); // ink lines keep about the same width on sharp screens
        u.tDepth.value = this.depthRT ? this.depthRT.depthTexture : null;
        draw(r, writeBuffer, readBuffer, dt, mask);
      };
      pass.enabled = false;
      composer.addPass(pass);
      this.passes[id] = pass;
    }
  }

  depthTarget(w, h) {
    if (!this.depthRT || this.depthRT.width !== w || this.depthRT.height !== h) {
      this.depthRT?.dispose();
      // made afresh at each size: a depth texture does not follow setSize reliably
      this.depthRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(w, h) });
    }
    return this.depthRT;
  }

  active() { return this.id !== 'painted' && !(EDITOR_ONLY.has(this.id) && this.mode === 'walk'); }
  needsDepth() { return this.active() && NEEDS_DEPTH.has(this.id); }

  set(id) {
    this.id = SHADERS[id] ? id : 'painted';
    this.apply();
    if (!this.needsDepth() && this.depthRT) { this.depthRT.dispose(); this.depthRT = null; }
  }

  // 'edit' or 'walk'
  setMode(mode) { this.mode = mode; this.apply(); }

  apply() {
    const on = this.active();
    for (const [id, p] of Object.entries(this.passes)) p.enabled = on && id === this.id;
  }
}
