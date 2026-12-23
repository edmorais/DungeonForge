import * as THREE from 'three';
import { hash2, mulberry } from './config.js';
import { fbm, voronoiPts, voronoi } from './textures.js';

// What a landscape's ground looks like up close. One small picture per kind of land is laid so that
// it never lines up with itself: the plane is cut into hexagons, each takes the picture at its own
// random offset (and turn), and neighbours melt together. Broad tone, tint and the bare patches come
// from noise at three unrelated scales, worked out per pixel. The terrain (environment.js) and the
// skin over raised and sunken earth (ground.js) share this code, so they always match.

const SIZE = 512;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

// A tileable canvas of short marks on mid grey. draw(ctx, x, y, rand) paints one mark round (x, y).
function marks(n, seed, reach, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.lineCap = 'round';
  const rand = mulberry(seed);
  for (let k = 0; k < n; k++) {
    const x = rand() * SIZE, y = rand() * SIZE, s = 1 + Math.floor(rand() * 1e6);
    const xs = x < reach ? [x, x + SIZE] : x > SIZE - reach ? [x, x - SIZE] : [x];
    const ys = y < reach ? [y, y + SIZE] : y > SIZE - reach ? [y, y - SIZE] : [y];
    for (const a of xs) for (const b of ys) draw(ctx, a, b, mulberry(s));
  }
  const d = ctx.getImageData(0, 0, SIZE, SIZE).data, out = new Float32Array(SIZE * SIZE);
  for (let k = 0; k < out.length; k++) out[k] = d[k * 4] / 255 - 0.5;
  return out;
}
const grey = (v, a = 1) => { const g = Math.round(clamp01(v) * 255); return `rgba(${g},${g},${g},${a})`; };

// blades of grass seen from above: dark ones underneath, lighter ones over them
const blades = (n, seed, len, wide) => marks(n, seed, len * 1.5, (c, x, y, r) => {
  const a = r() * Math.PI * 2, l = len * (0.5 + r()), bend = (r() - 0.5) * 0.9;
  c.strokeStyle = grey(0.24 + r() * 0.56, 0.75);
  c.lineWidth = wide * (0.6 + r() * 0.8);
  c.beginPath();
  c.moveTo(x, y);
  c.quadraticCurveTo(x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5, x + Math.cos(a + bend) * l, y + Math.sin(a + bend) * l);
  c.stroke();
});
// small stones, leaves or clods: a dark foot and a paler top
const lumps = (n, seed, size, flat = 0.7) => marks(n, seed, size * 3, (c, x, y, r) => {
  const s = size * (0.35 + r() * r()), a = r() * Math.PI, f = flat + r() * (1 - flat), v = r();
  c.fillStyle = grey(0.2, 0.55);
  c.beginPath(); c.ellipse(x + s * 0.2, y + s * 0.25, s * 1.08, s * f * 1.08, a, 0, 7); c.fill();
  c.fillStyle = grey(0.46 + v * 0.3, 0.9);
  c.beginPath(); c.ellipse(x, y, s, s * f, a, 0, 7); c.fill();
});

// Each kind: main(u, v, k) is the ordinary ground and bare(u, v, k) what shows in the patches, both
// as light and dark round zero. `scale` is the width of the picture in feet, `turn` how far each
// hexagon may turn (none where the pattern has a direction), `tone` how much the broad light and
// dark varies, `patch` how much of the land is patches, `edge` how softly they end and `cover` how
// strongly they take their own colour.
const soil = (seed, size = 5) => { const m = lumps(1100, seed, size); return (u, v, k) => m[k] * 0.55 + (fbm(u, v, 9, 4, seed) - 0.5) * 0.5; };
const KINDS = {
  turf: { scale: 11, turn: 6.28, tone: 0.5, patch: 0.4, edge: 0.07, cover: 0.7, make() {
    const a = blades(15000, 301, 17, 1.9), b = blades(2600, 302, 24, 2.4);
    return { main: (u, v, k) => a[k] * 0.78 + b[k] * 0.25 + (fbm(u, v, 5, 5, 303) - 0.5) * 0.22, bare: soil(304) };
  } },
  heath: { scale: 11, turn: 6.28, tone: 0.55, patch: 0.42, edge: 0.13, cover: 0.62, make() {
    const a = blades(11000, 311, 15, 2), b = lumps(1900, 312, 9, 0.8), c = blades(5000, 313, 7, 2.4);
    return { main: (u, v, k) => a[k] * 0.62 + (fbm(u, v, 5, 5, 314) - 0.5) * 0.22, bare: (u, v, k) => b[k] * 0.5 + c[k] * 0.5 };
  } },
  litter: { scale: 11, turn: 6.28, tone: 0.6, patch: 0.45, edge: 0.13, cover: 0.65, make() {
    const a = blades(9000, 321, 12, 2.1), b = lumps(2600, 322, 6.5, 0.35);
    return { main: (u, v, k) => a[k] * 0.62 + (fbm(u, v, 5, 5, 323) - 0.5) * 0.3, bare: (u, v, k) => b[k] * 0.75 + (fbm(u, v, 10, 3, 324) - 0.5) * 0.4 };
  } },
  mud: { scale: 13, turn: 6.28, tone: 0.6, patch: 0.52, edge: 0.1, cover: 0.8, make() {
    const a = blades(8000, 331, 15, 2.2), b = lumps(260, 332, 6);
    return { main: (u, v, k) => a[k] * 0.58 + (fbm(u, v, 5, 5, 333) - 0.5) * 0.36, bare: (u, v, k) => b[k] * 0.3 + (fbm(u, v, 7, 4, 334) - 0.5) * 0.75 };
  } },
  sand: { scale: 17, turn: 0.5, tone: 0.34, patch: 0.44, edge: 0.2, cover: 0.55, make() {
    const b = lumps(1500, 342, 4.2);
    return {
      // wind ripples: crests that wander, fork and fade
      main(u, v) {
        const w = (fbm(u, v, 3, 2, 341) - 0.5) * 4 + (fbm(u, v, 9, 2, 343) - 0.5) * 1.1;
        const s = Math.sin((v * 22 + w) * Math.PI * 2), fade = clamp01((fbm(u, v, 4, 3, 344) - 0.3) * 2.4);
        return (s * 0.5 + s * Math.abs(s) * 0.3) * 0.16 * fade + (fbm(u, v, 110, 2, 345) - 0.5) * 0.28 + (fbm(u, v, 8, 3, 346) - 0.5) * 0.16;
      },
      bare: (u, v, k) => b[k] * 0.42 + (fbm(u, v, 60, 2, 347) - 0.5) * 0.25,
    };
  } },
  snow: { scale: 19, turn: 0.6, tone: 0.2, patch: 0.42, edge: 0.2, cover: 0.6, make() {
    return {
      // low drifts with a soft shaded side, and a fine crust
      main(u, v) {
        const h = (a, b) => fbm(a + (fbm(a, b, 4, 2, 351) - 0.5) * 0.12, b, 6, 4, 352);
        return (h(u, v) - h(u + 0.012, v + 0.016)) * 1.5 + (fbm(u, v, 120, 1, 353) - 0.5) * 0.08;
      },
      bare: (u, v) => (Math.abs(fbm(u, v, 7, 4, 354) - 0.5) < 0.014 ? -0.1 : 0) + (fbm(u, v, 12, 4, 355) - 0.5) * 0.35,
    };
  } },
  rock: { scale: 21, turn: 6.28, tone: 0.65, patch: 0.42, edge: 0.17, cover: 0.45, make() {
    const big = voronoiPts(mulberry(361), 34), fine = voronoiPts(mulberry(362), 150), a = lumps(900, 363, 5);
    return {
      // broken plates: uneven tones and cracks that open and close instead of a full net of lines
      main(u, v, k) {
        const wu = u + (fbm(u, v, 9, 3, 364) - 0.5) * 0.09, wv = v + (fbm(u, v, 9, 3, 365) - 0.5) * 0.09;
        const [p, e] = voronoi(big, ((wu % 1) + 1) % 1, ((wv % 1) + 1) % 1), [q, f] = voronoi(fine, ((wu % 1) + 1) % 1, ((wv % 1) + 1) % 1);
        const open = clamp01((fbm(u, v, 5, 3, 366) - 0.38) * 5);
        const crack = 1 - clamp01(e / (0.004 + open * 0.011)), hair = (1 - clamp01(f / 0.005)) * open;
        return (p[2] - 0.5) * 0.16 + (q[2] - 0.5) * 0.12 + (fbm(u, v, 24, 4, 367) - 0.5) * 0.45 - crack * open * 0.34 - hair * 0.14 + a[k] * 0.18;
      },
      bare: soil(368, 4),
    };
  } },
};

// red: ordinary ground, green: bare ground, both 0.5 on average so no copy stands out by its tone;
// blue: which of the two shows first where they meet
const pictures = new Map();
function picture(kind) {
  let t = pictures.get(kind);
  if (t) return t;
  const { main, bare } = KINDS[kind].make(), n = SIZE * SIZE;
  const A = new Float32Array(n), B = new Float32Array(n);
  let sa = 0, sb = 0;
  for (let y = 0, k = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, k++) {
    const u = (x + 0.5) / SIZE, v = (y + 0.5) / SIZE;
    sa += A[k] = main(u, v, k);
    sb += B[k] = bare(u, v, k);
  }
  sa /= n; sb /= n;
  const px = new Uint8Array(n * 4);
  for (let k = 0; k < n; k++) {
    px[k * 4] = clamp01(0.5 + A[k] - sa) * 255;
    px[k * 4 + 1] = clamp01(0.5 + B[k] - sb) * 255;
    px[k * 4 + 2] = clamp01(0.5 + (A[k] - sa) * 1.3 - (B[k] - sb) * 0.6) * 255;
    px[k * 4 + 3] = 255;
  }
  t = dataTexture(px, SIZE, THREE.RGBAFormat);
  t.anisotropy = 8;
  pictures.set(kind, t);
  return t;
}
function dataTexture(px, size, format) {
  const t = new THREE.DataTexture(px, size, size, format, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
let noiseTex = null;
function noisePicture() {
  if (noiseTex) return noiseTex;
  const S = 256, px = new Uint8Array(S * S * 4);
  for (let y = 0, k = 0; y < S; y++) for (let x = 0; x < S; x++, k += 4) {
    const u = (x + hash2(x, y, 7)) / S, v = (y + hash2(x, y, 8)) / S;
    // stretched so that most of the range is used
    for (let c = 0; c < 2; c++) px[k + c] = clamp01(0.5 + (fbm(u, v, 5, 5, 371 + c * 9) - 0.5) * 1.7) * 255;
    px[k + 3] = 255;
  }
  return (noiseTex = dataTexture(px, S, THREE.RGBAFormat));
}

// one set of uniforms for everything that draws the landscape's ground
export const coverUniforms = {
  uCoverMap: { value: null },
  uCoverNoise: { value: null },
  uCoverLay: { value: new THREE.Vector4(1 / 11, 6.28, 0.5, 0.4) }, // pictures per foot, turn, tone, patches
  uCoverPatch: { value: new THREE.Color() },
  uCoverEdge: { value: new THREE.Vector2(0.1, 0.7) }, // how soft a patch ends, how strong it is
};
export function setCover(kind, patchColour) {
  const K = KINDS[kind];
  coverUniforms.uCoverMap.value = picture(kind);
  coverUniforms.uCoverNoise.value = noisePicture();
  coverUniforms.uCoverLay.value.set(1 / K.scale, K.turn, K.tone, K.patch);
  coverUniforms.uCoverPatch.value.copy(patchColour);
  coverUniforms.uCoverEdge.value.set(K.edge, K.cover);
}

// GLSL. scatterTap() reads any repeating picture without a visible repeat, in one to three taps
// (dx, dy: how uv changes across a pixel, so it may be called inside a branch).
export const SCATTER_GLSL = /* glsl */ `
vec3 hexHash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}
vec4 hexTap(sampler2D map, vec2 uv, vec2 dx, vec2 dy, vec2 cell, float turn) {
  vec3 h = hexHash(cell + 211.0);
  float a = (h.z - 0.5) * turn, c = cos(a), s = sin(a);
  mat2 r = mat2(c, s, -s, c);
  return textureGrad(map, r * uv + h.xy, r * dx, r * dy);
}
vec4 scatterTap(sampler2D map, vec2 uv, vec2 dx, vec2 dy, float turn, float cells) {
  vec2 st = uv * cells;
  vec2 s = vec2(st.x, st.y * 1.15470054 - st.x * 0.57735027), b = floor(s), f = s - b;
  float t = 1.0 - f.x - f.y, q = step(0.0, -t), k = 2.0 * q - 1.0;
  vec3 w = vec3(-t * k, q - f.y * k, q - f.x * k);
  // narrow seams, where the lighter picture wins, keep the blend as crisp as the picture; away from
  // them one tap is all it takes
  w = max(w, 0.0); w *= w * w; w *= w; w /= w.x + w.y + w.z;
  vec4 sum = vec4(0.0), c;
  float total = 0.0;
  if (w.x > 0.015) { c = hexTap(map, uv, dx, dy, b + q, turn); w.x *= 0.35 + c.r; sum += c * w.x; total += w.x; }
  if (w.y > 0.015) { c = hexTap(map, uv, dx, dy, b + vec2(q, 1.0 - q), turn); w.y *= 0.35 + c.r; sum += c * w.y; total += w.y; }
  if (w.z > 0.015) { c = hexTap(map, uv, dx, dy, b + vec2(1.0 - q, q), turn); w.z *= 0.35 + c.r; sum += c * w.z; total += w.z; }
  return sum / total;
}
// the same for a picture made of level layers: it only slides along them, and they rise and dip a little
vec4 layerTap(sampler2D map, vec2 uv, vec2 dx, vec2 dy) {
  float x = uv.x * 0.73 + sin(uv.y * 5.0 + uv.x * 1.3) * 0.12, i = floor(x), f = x - i;
  vec2 a = hexHash(vec2(i + 57.0, 11.0)).xy, b = hexHash(vec2(i + 58.0, 11.0)).xy;
  uv.y += sin(uv.x * 0.71) * 0.05 + sin(uv.x * 1.87 + 2.0) * 0.03;
  return mix(textureGrad(map, uv + vec2(a.x, a.y * 0.06), dx, dy), textureGrad(map, uv + vec2(b.x, b.y * 0.06), dx, dy), smoothstep(0.36, 0.64, f));
}
`;
// groundCover(place, colour, how far patches may show) gives the finished colour of the ground
export const COVER_GLSL = /* glsl */ `
uniform sampler2D uCoverMap, uCoverNoise; uniform vec4 uCoverLay; uniform vec3 uCoverPatch; uniform vec2 uCoverEdge;
vec3 groundCover(vec2 p, vec3 colour, float bare) {
  vec2 uv = p * uCoverLay.x;
  vec4 d = scatterTap(uCoverMap, uv, dFdx(uv), dFdy(uv), uCoverLay.y, 2.2);
  vec2 n1 = texture2D(uCoverNoise, mat2(0.819, 0.574, -0.574, 0.819) * p / 61.0).rg;
  vec2 n2 = texture2D(uCoverNoise, mat2(0.921, -0.391, 0.391, 0.921) * p / 167.0 + 0.37).rg;
  vec2 n3 = texture2D(uCoverNoise, mat2(0.485, 0.875, -0.875, 0.485) * p / 443.0 + 0.71).rg;
  float tone = (n1.x + n2.x * 1.2 + n3.x * 1.1) / 3.3 - 0.5, warm = (n2.y + n3.y) - 1.0;
  float place = n1.y * 0.42 + n2.y * 0.33 + n3.x * 0.25;
  float m = smoothstep(-0.4 * uCoverEdge.x, uCoverEdge.x, place - (1.0 - uCoverLay.w) + (0.5 - d.b) * 0.18) * bare;
  vec3 c = mix(colour, uCoverPatch, m * uCoverEdge.y) * (1.0 + tone * uCoverLay.z * 1.6);
  c *= mix(vec3(1.0), warm > 0.0 ? vec3(1.12, 1.02, 0.84) : vec3(0.88, 0.98, 1.08), min(abs(warm), 1.0) * uCoverLay.z);
  return c * mix(d.r, d.g, m) * 0.94;
}
`;

// a material for the landscape's own mesh: vertex colours are the base, their alpha lets patches show
export function coverMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, coverUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCoverP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoverP = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vCoverP;\n${SCATTER_GLSL}${COVER_GLSL}`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= groundCover(vCoverP, vColor.rgb, vColor.a);');
  };
  m.customProgramCacheKey = () => 'ground-cover';
  return m;
}

// Lay a flat material's picture (and its glow, the same picture) by place in the world, scattered,
// `feet` to a picture. The texture's offset still slides it along.
export function scatterByPlace(m, feet) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSlide = { value: m.map.offset };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlace;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vec4 place = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  place = instanceMatrix * place;
#endif
vPlace = (modelMatrix * place).xz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vPlace; uniform vec2 uSlide;\n${SCATTER_GLSL}`)
      .replace('#include <map_fragment>', `vec2 placeUv = vPlace / ${feet.toFixed(1)} + uSlide;
vec4 placed = scatterTap(map, placeUv, dFdx(placeUv), dFdy(placeUv), 6.28, 1.6);
diffuseColor *= placed;`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= placed.rgb;');
  };
  m.customProgramCacheKey = () => 'scatter-by-place:' + feet;
  return m;
}
