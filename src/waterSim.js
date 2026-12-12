import * as THREE from 'three';
import { POND_SIM_HALF, POND_GLSL_HELPERS, getPondRNorm } from './pondConfig.js';

// Hybrid GPU (256x256 HalfFloat ping-pong FBO) + lightweight CPU (96x96) mirrored 2D wave PDE,
// upgraded with B14 (Evan Wallace) dedicated normal pass + TRUE GPU refracted-ray caustics pass!
// GPU field drives crisp high-res water normals, planar reflection distortion, refraction & live caustics;
// CPU mirror provides zero-stall height & gradient sampling for paper boats, petals, lotus & koi!

const SIM_RES = 256;
const CPU_RES = 96;
const CAUSTICS_RES = 512;

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const DROP_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tHeight;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uStrength;
varying vec2 vUv;

void main() {
  vec4 info = texture2D(tHeight, vUv);
  float d = length(vUv - uCenter) / max(uRadius, 0.0005);
  if (d < 1.0) {
    float drop = 0.5 + 0.5 * cos(d * 3.14159265);
    info.r += drop * uStrength;
  }
  gl_FragColor = info;
}
`;

// B14-calibrated crisp wave propagation pass (R=height, G=velocity, BA preserved for normal pass)
const STEP_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tHeight;
uniform vec2 uTexel;
uniform float uDamping;
varying vec2 vUv;

${POND_GLSL_HELPERS}

void main() {
  vec4 info = texture2D(tHeight, vUv);
  float h = info.r;
  float v = info.g;

  float hL = texture2D(tHeight, vUv - vec2(uTexel.x, 0.0)).r;
  float hR = texture2D(tHeight, vUv + vec2(uTexel.x, 0.0)).r;
  float hD = texture2D(tHeight, vUv - vec2(0.0, uTexel.y)).r;
  float hU = texture2D(tHeight, vUv + vec2(0.0, uTexel.y)).r;

  float avg = 0.25 * (hL + hR + hD + hU);

  // Soft shore damping near and outside pond perimeter so waves gently kiss the bank
  vec2 worldXZ = (vUv * 2.0 - 1.0) * POND_SIM_HALF;
  float rNorm = getPondRNorm(worldXZ);
  float shoreMask = 1.0 - smoothstep(0.92, 1.06, rNorm);

  // Serene Kyoto pond wave speed & gentle damping so expanding rings glide cleanly and legibly!
  v += (avg - h) * 1.05;
  v *= mix(0.84, uDamping, shoreMask);
  h += v;
  h *= mix(0.86, 0.9985, shoreMask);
  h = clamp(h, -0.75, 0.75);

  gl_FragColor = vec4(h, v, info.b, info.a);
}
`;

// B14 dedicated post-step normal computation pass (exact zero-lag tangent-cross normals stored in B/A!)
const NORMAL_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tHeight;
uniform vec2 uTexel;
varying vec2 vUv;

void main() {
  vec4 info = texture2D(tHeight, vUv);
  float hL = texture2D(tHeight, vUv - vec2(uTexel.x, 0.0)).r;
  float hR = texture2D(tHeight, vUv + vec2(uTexel.x, 0.0)).r;
  float hD = texture2D(tHeight, vUv - vec2(0.0, uTexel.y)).r;
  float hU = texture2D(tHeight, vUv + vec2(0.0, uTexel.y)).r;

  // Central-difference tangent vectors (B14 cross(dz, dx) convention: +Y up)
  float dhx = (hR - hL) * 0.5;
  float dhz = (hU - hD) * 0.5;
  vec3 dx = vec3(uTexel.x * 2.0, dhx * 0.36, 0.0);
  vec3 dz = vec3(0.0, dhz * 0.36, uTexel.y * 2.0);
  vec3 n = normalize(cross(dz, dx));

  gl_FragColor = vec4(info.r, info.g, n.x, n.z);
}
`;

// TRUE B14 / Evan Wallace GPU Refracted-Ray Caustics Vertex Shader!
// Traces every water-surface triangle through Snell refraction onto the pond bathymetry!
const CAUSTICS_VERT = /* glsl */ `
precision highp float;
uniform sampler2D tHeight;
uniform vec3 uSunDir;
uniform float uTime;

varying vec3 vOldPos;
varying vec3 vNewPos;
varying float vPondMask;

${POND_GLSL_HELPERS}

// Slow, serene multi-directional Kyoto pond breeze wavelets -> crystal-clear, lazy dancing caustics!
vec2 breezeSlope(vec2 xz, float t) {
  float a1 = xz.x * 1.75 + xz.y * 1.15 - t * 0.42;
  float a2 = xz.x * -1.45 + xz.y * 2.05 - t * 0.50;
  float a3 = xz.x * 2.65 - xz.y * 1.90 + t * 0.58;
  float a4 = xz.x * -2.25 - xz.y * 2.55 - t * 0.38;
  float a5 = xz.x * 3.40 + xz.y * 2.85 - t * 0.68;
  float sx = cos(a1) * 0.068 - cos(a2) * 0.060 + cos(a3) * 0.044 - cos(a4) * 0.036 + cos(a5) * 0.022;
  float sz = cos(a1) * 0.050 + cos(a2) * 0.072 - cos(a3) * 0.036 - cos(a4) * 0.044 + cos(a5) * 0.020;
  return vec2(sx, sz);
}

void main() {
  // position.xy spans [-1, 1] across the entire water simulation grid
  vec2 uv = position.xy * 0.5 + 0.5;
  vec2 worldXZ = position.xy * POND_SIM_HALF;

  float rNorm = getPondRNorm(worldXZ);
  float depth = max(0.30, getPondDepthApprox(worldXZ));
  vPondMask = 1.0 - smoothstep(0.95, 1.06, rNorm);

  vec4 info = texture2D(tHeight, uv);

  // Combine real interactive B14 wave normal with natural capillary breeze wavelets
  vec2 breeze = breezeSlope(worldXZ, uTime) * smoothstep(0.0, 0.22, depth);
  vec2 ba = clamp(info.ba * 0.85 + breeze, vec2(-0.68), vec2(0.68));
  vec3 normal = vec3(ba.x, sqrt(max(0.05, 1.0 - dot(ba, ba))), ba.y);

  const float IOR_RATIO = 1.0 / 1.333;
  vec3 lightDir = normalize(uSunDir);
  vec3 refractedLight = refract(-lightDir, vec3(0.0, 1.0, 0.0), IOR_RATIO);
  vec3 ray = refract(-lightDir, normal, IOR_RATIO);

  // Project flat-water reference ray & wave-refracted ray onto real pond bathymetry (y = -depth)
  // Calibrated optical depth focuses crisp, sparkling B14/Evan-Wallace lacy caustic filaments!
  float opticalDepth = depth * 2.15;
  float tOld = (-opticalDepth) / min(-0.15, refractedLight.y);
  vOldPos = vec3(worldXZ.x, 0.0, worldXZ.y) + refractedLight * tOld;

  float hSurf = info.r * 0.26;
  float tNew = (-opticalDepth - hSurf) / min(-0.15, ray.y);
  vNewPos = vec3(worldXZ.x, hSurf, worldXZ.y) + ray * tNew;

  // Inverse-project along refractedLight back to y=0 caustic texture space (matches receiver lookup exactly!)
  vec2 projectedXZ = vNewPos.xz - vNewPos.y * (refractedLight.xz / refractedLight.y);
  gl_Position = vec4(projectedXZ / POND_SIM_HALF, 0.0, 1.0);
}
`;

// TRUE B14 / Evan Wallace GPU Caustics Fragment Shader (dFdx/dFdy area convergence ratio!)
const CAUSTICS_FRAG = /* glsl */ `
precision highp float;
varying vec3 vOldPos;
varying vec3 vNewPos;
varying float vPondMask;

void main() {
  if (vPondMask < 0.01) discard;

  // Light converges where refracted triangles shrink -> razor-sharp caustic filaments!
  float oldArea = length(dFdx(vOldPos)) * length(dFdy(vOldPos));
  float newArea = length(dFdx(vNewPos)) * length(dFdy(vNewPos));
  float ratio = oldArea / max(newArea, 1e-6);

  // Baseline flat water == 0.30; converged ridges spike cleanly up to 2.6+ with additive blending!
  float intensity = clamp(ratio * 0.30, 0.0, 2.8) * vPondMask;
  gl_FragColor = vec4(intensity, intensity, intensity, 1.0);
}
`;

export class WaterSim {
  constructor(renderer) {
    this.renderer = renderer;

    const isWebGL2 = renderer.capabilities.isWebGL2;
    const type = isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const opts = {
      type,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
    };

    this.rtA = new THREE.WebGLRenderTarget(SIM_RES, SIM_RES, opts);
    this.rtB = new THREE.WebGLRenderTarget(SIM_RES, SIM_RES, opts);
    this.causticsRT = new THREE.WebGLRenderTarget(CAUSTICS_RES, CAUSTICS_RES, opts);

    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);

    this.dropMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: DROP_FRAG,
      uniforms: {
        tHeight: { value: null },
        uCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uRadius: { value: 0.03 },
        uStrength: { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.stepMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: STEP_FRAG,
      uniforms: {
        tHeight: { value: null },
        uTexel: { value: new THREE.Vector2(1 / SIM_RES, 1 / SIM_RES) },
        uDamping: { value: 0.988 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.normalMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: NORMAL_FRAG,
      uniforms: {
        tHeight: { value: null },
        uTexel: { value: new THREE.Vector2(1 / SIM_RES, 1 / SIM_RES) },
      },
      depthTest: false,
      depthWrite: false,
    });

    // B14 subdivided refracted-ray mesh (96x96 grid with additive blending — razor-sharp & ultra-fast!)
    const causticsGeo = new THREE.PlaneGeometry(2, 2, 96, 96);
    this.causticsMat = new THREE.ShaderMaterial({
      vertexShader: CAUSTICS_VERT,
      fragmentShader: CAUSTICS_FRAG,
      uniforms: {
        tHeight: { value: null },
        uSunDir: { value: new THREE.Vector3(-10.2, 12.6, 7.6).normalize() },
        uTime: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.dropScene = new THREE.Scene();
    this.dropScene.add(new THREE.Mesh(quadGeo, this.dropMat));
    this.stepScene = new THREE.Scene();
    this.stepScene.add(new THREE.Mesh(quadGeo, this.stepMat));
    this.normalScene = new THREE.Scene();
    this.normalScene.add(new THREE.Mesh(quadGeo, this.normalMat));
    this.causticsScene = new THREE.Scene();
    this.causticsScene.add(new THREE.Mesh(causticsGeo, this.causticsMat));

    // Shared refracted sun direction for receiver UV alignment (exact B14 Snell formula)
    this.refractedLight = new THREE.Vector3(0, -1, 0);
    this._updateRefractedLight(this.causticsMat.uniforms.uSunDir.value);

    // Clear initial render targets
    const prevTarget = renderer.getRenderTarget();
    const prevColor = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.rtA);
    renderer.clear();
    renderer.setRenderTarget(this.rtB);
    renderer.clear();
    renderer.setRenderTarget(this.causticsRT);
    renderer.clear();
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevColor, prevAlpha);

    // Lightweight CPU wave mirror for buoyant physics (boats, petals, lotus, koi impulse)
    this.cpuH = new Float32Array(CPU_RES * CPU_RES);
    this.cpuV = new Float32Array(CPU_RES * CPU_RES);
    this.cpuShore = new Float32Array(CPU_RES * CPU_RES);
    for (let j = 0; j < CPU_RES; j++) {
      const z = ((j / (CPU_RES - 1)) * 2 - 1) * POND_SIM_HALF;
      for (let i = 0; i < CPU_RES; i++) {
        const x = ((i / (CPU_RES - 1)) * 2 - 1) * POND_SIM_HALF;
        const r = getPondRNorm(x, z);
        this.cpuShore[j * CPU_RES + i] = 1.0 - Math.max(0, Math.min(1, (r - 0.92) / 0.14));
      }
    }

    this.recentImpulses = [];
  }

  _updateRefractedLight(sunDir) {
    // Snell's law: refract(-sunDir, (0, 1, 0), eta = 1 / 1.333)
    const eta = 1.0 / 1.333;
    const ix = -sunDir.x;
    const iy = -sunDir.y;
    const iz = -sunDir.z;
    const cosI = -iy; // dot(N, -I) = -iy > 0
    const k = 1.0 - eta * eta * (1.0 - cosI * cosI);
    const ry = k >= 0 ? eta * iy - (eta * cosI + Math.sqrt(k)) : -1.0;
    this.refractedLight.set(eta * ix, ry, eta * iz).normalize();
  }

  get texture() {
    return this.rtA.texture;
  }

  get causticsTexture() {
    return this.causticsRT.texture;
  }

  worldToUv(x, z) {
    return {
      u: x / (POND_SIM_HALF * 2) + 0.5,
      v: z / (POND_SIM_HALF * 2) + 0.5,
    };
  }

  addDrop(worldX, worldZ, radiusWorld = 0.42, strength = 0.16, notifyActors = true) {
    const { u, v } = this.worldToUv(worldX, worldZ);
    if (u < 0.02 || u > 0.98 || v < 0.02 || v > 0.98) return;

    const rUv = radiusWorld / (POND_SIM_HALF * 2);

    const prevTarget = this.renderer.getRenderTarget();
    this.dropMat.uniforms.tHeight.value = this.rtA.texture;
    this.dropMat.uniforms.uCenter.value.set(u, v);
    this.dropMat.uniforms.uRadius.value = rUv;
    this.dropMat.uniforms.uStrength.value = strength;

    this.renderer.setRenderTarget(this.rtB);
    this.renderer.render(this.dropScene, this.orthoCam);
    this.renderer.setRenderTarget(prevTarget);
    this._swap();

    // CPU mirror drop
    const cx = u * (CPU_RES - 1);
    const cz = v * (CPU_RES - 1);
    const cr = Math.max(1.2, rUv * CPU_RES);
    const iMin = Math.max(1, Math.floor(cx - cr));
    const iMax = Math.min(CPU_RES - 2, Math.ceil(cx + cr));
    const jMin = Math.max(1, Math.floor(cz - cr));
    const jMax = Math.min(CPU_RES - 2, Math.ceil(cz + cr));
    for (let j = jMin; j <= jMax; j++) {
      for (let i = iMin; i <= iMax; i++) {
        const d = Math.hypot(i - cx, j - cz) / cr;
        if (d < 1.0) {
          this.cpuH[j * CPU_RES + i] += (0.5 + 0.5 * Math.cos(d * Math.PI)) * strength;
        }
      }
    }

    if (notifyActors) {
      this.recentImpulses.push({ x: worldX, z: worldZ, strength: Math.abs(strength), age: 0 });
      if (this.recentImpulses.length > 24) this.recentImpulses.shift();
    }
  }

  step(dt = 1 / 60, substeps = 1, time = 0, sunDir = null) {
    const prevTarget = this.renderer.getRenderTarget();
    const prevColor = this.renderer.getClearColor(new THREE.Color());
    const prevAlpha = this.renderer.getClearAlpha();

    // 1. B14 Wave Propagation Substeps
    for (let s = 0; s < substeps; s++) {
      this.stepMat.uniforms.tHeight.value = this.rtA.texture;
      this.renderer.setRenderTarget(this.rtB);
      this.renderer.render(this.stepScene, this.orthoCam);
      this._swap();
    }

    // 2. B14 Dedicated Zero-Lag Surface Normal Pass
    this.normalMat.uniforms.tHeight.value = this.rtA.texture;
    this.renderer.setRenderTarget(this.rtB);
    this.renderer.render(this.normalScene, this.orthoCam);
    this._swap();

    // 3. B14 TRUE GPU Refracted-Ray Caustics Pass (additive area-ratio convergence!)
    if (sunDir) {
      this.causticsMat.uniforms.uSunDir.value.copy(sunDir).normalize();
      this._updateRefractedLight(this.causticsMat.uniforms.uSunDir.value);
    }
    this.causticsMat.uniforms.tHeight.value = this.rtA.texture;
    this.causticsMat.uniforms.uTime.value = time;
    this.renderer.setRenderTarget(this.causticsRT);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.causticsScene, this.orthoCam);

    this.renderer.setRenderTarget(prevTarget);
    this.renderer.setClearColor(prevColor, prevAlpha);

    // 4. CPU mirror step
    const H = this.cpuH;
    const V = this.cpuV;
    const S = this.cpuShore;
    for (let s = 0; s < substeps; s++) {
      for (let j = 1; j < CPU_RES - 1; j++) {
        const row = j * CPU_RES;
        for (let i = 1; i < CPU_RES - 1; i++) {
          const idx = row + i;
          const avg = 0.25 * (H[idx - 1] + H[idx + 1] + H[idx - CPU_RES] + H[idx + CPU_RES]);
          const m = S[idx];
          const damp = 0.84 + (0.985 - 0.84) * m;
          V[idx] = (V[idx] + (avg - H[idx]) * 0.95) * damp;
        }
      }
      for (let j = 1; j < CPU_RES - 1; j++) {
        const row = j * CPU_RES;
        for (let i = 1; i < CPU_RES - 1; i++) {
          const idx = row + i;
          const m = S[idx];
          H[idx] = Math.max(-0.85, Math.min(0.85, (H[idx] + V[idx]) * (0.86 + 0.138 * m)));
        }
      }
    }

    for (let i = this.recentImpulses.length - 1; i >= 0; i--) {
      this.recentImpulses[i].age += dt;
      if (this.recentImpulses[i].age > 0.7) {
        this.recentImpulses.splice(i, 1);
      }
    }
  }

  sampleCPU(worldX, worldZ) {
    const { u, v } = this.worldToUv(worldX, worldZ);
    const fx = Math.max(1, Math.min(CPU_RES - 2.001, u * (CPU_RES - 1)));
    const fz = Math.max(1, Math.min(CPU_RES - 2.001, v * (CPU_RES - 1)));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const H = this.cpuH;
    const idx = j * CPU_RES + i;
    const h00 = H[idx];
    const h10 = H[idx + 1];
    const h01 = H[idx + CPU_RES];
    const h11 = H[idx + CPU_RES + 1];
    const h =
      h00 * (1 - tx) * (1 - tz) +
      h10 * tx * (1 - tz) +
      h01 * (1 - tx) * tz +
      h11 * tx * tz;
    const gx = (H[idx + 1] - H[idx - 1]) * 0.5;
    const gz = (H[idx + CPU_RES] - H[idx - CPU_RES]) * 0.5;
    return { h, gx, gz };
  }

  _swap() {
    const tmp = this.rtA;
    this.rtA = this.rtB;
    this.rtB = tmp;
  }
}
