import * as THREE from 'three';
import { GRID_W, GRID_D, CELL } from './config.js';

// One texel per grid square: green = 255 where the square is raised or sunk, and the flat build grid
// hides itself there.
const data = new Uint8Array(GRID_W * GRID_D * 4);
export const maskTexture = new THREE.DataTexture(data, GRID_W, GRID_D, THREE.RGBAFormat, THREE.UnsignedByteType);
maskTexture.magFilter = maskTexture.minFilter = THREE.NearestFilter;
maskTexture.generateMipmaps = false;
maskTexture.needsUpdate = true;

// The outline of sunken ground, HOLE_RES texels to a square, written by ground.js: how far each spot
// lies past the lip of the bank (128 = on it, 255 = 2 ft or more past). Ground surfaces open up
// where it is over half. A distance blends well between texels, so the cut is a clean curve.
export const HOLE_RES = 8;
export const holeData = new Uint8Array(GRID_W * GRID_D * HOLE_RES * HOLE_RES);
export const holeTexture = new THREE.DataTexture(holeData, GRID_W * HOLE_RES, GRID_D * HOLE_RES, THREE.RedFormat, THREE.UnsignedByteType);
holeTexture.magFilter = holeTexture.minFilter = THREE.LinearFilter;
holeTexture.generateMipmaps = false;
holeTexture.needsUpdate = true;

export function updateMask(state) {
  data.fill(0);
  for (const [k, v] of Object.entries(state.data.heights || {})) {
    const [i, j] = k.split(',').map(Number);
    if (i < 0 || j < 0 || i >= GRID_W || j >= GRID_D || !v) continue;
    const o = (j * GRID_W + i) * 4;
    data[o + 1] = 255;
    data[o + 3] = 255;
  }
  maskTexture.needsUpdate = true;
}

// GLSL: true when a world-space xz point lies over a square whose mask channel is set
export const MASK_GLSL = /* glsl */ `
uniform sampler2D uHeightMask;
float heightMask(vec2 wxz) {
  vec2 c = wxz / ${CELL.toFixed(1)} + vec2(${(GRID_W / 2).toFixed(1)}, ${(GRID_D / 2).toFixed(1)});
  if (c.x < 0.0 || c.y < 0.0 || c.x >= ${GRID_W.toFixed(1)} || c.y >= ${GRID_D.toFixed(1)}) return 0.0;
  vec4 t = texture2D(uHeightMask, (floor(c) + 0.5) / vec2(${GRID_W.toFixed(1)}, ${GRID_D.toFixed(1)}));
  return t.g;
}
`;

// GLSL: over half where the ground is open at a world-space xz point
export const HOLE_GLSL = /* glsl */ `
uniform sampler2D uHoles;
float groundHole(vec2 wxz) {
  vec2 c = wxz / vec2(${(GRID_W * CELL).toFixed(1)}, ${(GRID_D * CELL).toFixed(1)}) + 0.5;
  if (c.x < 0.0 || c.y < 0.0 || c.x >= 1.0 || c.y >= 1.0) return 0.0;
  return texture2D(uHoles, c).r;
}
`;

// Make a ground-like material (terrain, water, lava, battle mat, table) open up over sunken squares.
export function cutHoles(material) {
  if (!material || material.userData.holes) return material;
  material.userData.holes = true;
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    prev?.call(material, shader, renderer);
    shader.uniforms.uHoles = { value: holeTexture };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHoleXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHoleXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHoleXZ;\n' + HOLE_GLSL)
      .replace('void main() {', 'void main() {\n  if (groundHole(vHoleXZ) > 0.5) discard;');
  };
  const key = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => (key ? key() : '') + '|holes';
  material.needsUpdate = true;
  return material;
}
