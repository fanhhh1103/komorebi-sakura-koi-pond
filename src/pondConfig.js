// Shared pond shape, bathymetry, shoreline stones & landmark anchors.
// Both CPU simulation and GLSL shaders use the exact same SDF math!

export const POND_RX = 5.95;
export const POND_RZ = 4.65;
export const POND_SIM_HALF = 7.4; // water sim covers [-7.4, +7.4] in X and Z

export function pondWobble(ang) {
  return (
    1.0 +
    0.072 * Math.sin(ang * 2.0 + 0.55) +
    0.050 * Math.cos(ang * 3.0 - 0.85) +
    0.028 * Math.sin(ang * 4.0 + 1.85) +
    0.016 * Math.cos(ang * 5.0 + 0.25)
  );
}

// Normalized radial coordinate: < 1.0 inside water, 1.0 shoreline, > 1.0 bank & meadow
export function getPondRNorm(x, z) {
  const nx = x / POND_RX;
  const nz = z / POND_RZ;
  const ang = Math.atan2(nz, nx);
  const w = pondWobble(ang);
  return Math.hypot(nx, nz) / w;
}

export function getShorePoint(ang, scale = 1.0) {
  const w = pondWobble(ang) * scale;
  return {
    x: Math.cos(ang) * POND_RX * w,
    z: Math.sin(ang) * POND_RZ * w,
  };
}

function hash2(x, z) {
  const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

function vnoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Terrain surface elevation Y (water plane is at y = 0.0)
export function getTerrainY(x, z) {
  const r = getPondRNorm(x, z);
  const sandRipple =
    0.018 * Math.sin(x * 2.1 + z * 1.4) +
    0.014 * (vnoise(x * 0.9, z * 0.9) - 0.5);

  if (r < 1.0) {
    // Gentle sunlit sandy shallows curving smoothly into crystal turquoise basin
    const inward = 1.0 - r;
    const shallowCurve = smoothstep(0.0, 0.34, inward);
    const deepCurve = smoothstep(0.18, 0.95, inward);
    const depth = 0.34 * shallowCurve + 0.94 * deepCurve;
    return -depth + sandRipple * smoothstep(0.02, 0.25, inward);
  } else {
    const out = r - 1.0;
    const rim = 0.16 * smoothstep(0.0, 0.22, out);
    const hill =
      0.12 * smoothstep(0.14, 0.9, out) +
      0.06 * (vnoise(x * 0.24 + 3.1, z * 0.24 - 1.7) - 0.5) * smoothstep(0.08, 0.5, out);
    return rim + hill;
  }
}

export function getWaterDepth(x, z) {
  return Math.max(0, -getTerrainY(x, z));
}

// Exact GLSL twin of getPondRNorm & depth
export const POND_GLSL_HELPERS = /* glsl */ `
const float POND_RX = 5.95;
const float POND_RZ = 4.65;
const float POND_SIM_HALF = 7.4;

float pondWobble(float ang) {
  return 1.0
    + 0.072 * sin(ang * 2.0 + 0.55)
    + 0.050 * cos(ang * 3.0 - 0.85)
    + 0.028 * sin(ang * 4.0 + 1.85)
    + 0.016 * cos(ang * 5.0 + 0.25);
}

float getPondRNorm(vec2 xz) {
  vec2 n = vec2(xz.x / POND_RX, xz.y / POND_RZ);
  float ang = atan(n.y, n.x);
  return length(n) / pondWobble(ang);
}

float getPondDepthApprox(vec2 xz) {
  float r = getPondRNorm(xz);
  if (r >= 1.0) return 0.0;
  float inward = 1.0 - r;
  float shallowCurve = smoothstep(0.0, 0.34, inward);
  float deepCurve = smoothstep(0.18, 0.95, inward);
  return 0.34 * shallowCurve + 0.94 * deepCurve;
}
`;

// Refined smaller, natural-scale submerged mossy river stones (leaving spacious open water!)
export const SUBMERGED_STONES = [
  { x: -4.10, z: -0.45, rx: 0.62, ry: 0.36, rz: 0.54, yOff: 0.04, moss: 0.55 },
  { x: -4.25, z: 0.95, rx: 0.68, ry: 0.40, rz: 0.58, yOff: 0.08, moss: 0.62 },
  { x: 3.65, z: 1.55, rx: 0.64, ry: 0.38, rz: 0.56, yOff: 0.06, moss: 0.58 },
  { x: -2.65, z: -2.65, rx: 0.32, ry: 0.24, rz: 0.28, yOff: -0.28, moss: 0.38 },
  { x: 1.55, z: -2.95, rx: 0.30, ry: 0.22, rz: 0.28, yOff: -0.32, moss: 0.36 },
  { x: 2.95, z: -1.85, rx: 0.32, ry: 0.24, rz: 0.30, yOff: -0.28, moss: 0.38 },
  { x: -0.75, z: 3.35, rx: 0.40, ry: 0.26, rz: 0.36, yOff: -0.18, moss: 0.45 },
];

// Golden-triangle AI girl composition: ALL THREE cute faces clearly visible & sunlit in overview!
export const LANDMARKS = {
  // Daju sits on a smooth flat mossy river stone on the north-west bank dangling feet in water
  dajuRock: (() => {
    const p = getShorePoint(-Math.PI * 0.58, 1.01);
    return { x: p.x, z: p.z, yaw: 0.24 };
  })(),
  // Hakimi sits on a sunlit stone on the north-east bank facing the viewer & pond koi!
  hakimiRock: (() => {
    const p = getShorePoint(-Math.PI * 0.27, 1.02);
    return { x: p.x, z: p.z, yaw: -0.58 };
  })(),
  // Dafeiyu's origami paper boat floats gracefully in the luminous turquoise central basin
  dafeiyuBoatStart: { x: -0.85, z: 0.38, yaw: 0.35 },
  // Two graceful Japanese courtyard sakura trees framing the LEFT-UPPER & RIGHT-LOWER pond wings
  // (Leaving 85%+ of the turquoise pond, koi & AI cast completely open to sunshine!)
  sakuraTrees: [
    { x: -6.35, z: -1.85, leanX: 1.15, leanZ: 0.25, scale: 0.88, seed: 11 },
    { x: 6.15, z: 1.85, leanX: -1.18, leanZ: -0.28, scale: 0.92, seed: 29 },
  ],
};
