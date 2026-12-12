import * as THREE from 'three';
import { POND_SIM_HALF, POND_GLSL_HELPERS } from './pondConfig.js';

// B14 (Evan Wallace / webgpu-water) × Komorebi crystal spring optics:
// - 4-step iterative parallax wave normal lookup from B14's zero-lag normal pass
// - Crisp Snell refraction with subtle RGB chromatic dispersion on active waves
// - Real-time planar reflection pass (tReflection) mirroring pink sakura, Shinkai summer sky & AI cast!
// - Physical Schlick Fresnel + razor-sharp B14 solar diamond glints + soft waterline meniscus around stones & boat!

const WATER_VERT = /* glsl */ `
uniform sampler2D tWaterSim;
varying vec3 vWorldPos;
varying vec2 vSimUv;
varying vec4 vClipPos;

${POND_GLSL_HELPERS}

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 simUv = wp.xz / (POND_SIM_HALF * 2.0) + 0.5;
  vec4 sim = texture2D(tWaterSim, clamp(simUv, 0.01, 0.99));

  float depth = getPondDepthApprox(wp.xz);
  float mask = smoothstep(0.0, 0.16, depth);
  wp.y += sim.r * 0.25 * mask;

  vWorldPos = wp.xyz;
  vSimUv = simUv;
  vClipPos = projectionMatrix * viewMatrix * wp;
  gl_Position = vClipPos;
}
`;

const WATER_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tUnderwater;
uniform sampler2D tReflection;
uniform sampler2D tWaterSim;
uniform vec2 uResolution;
uniform vec3 uSunDir;
uniform vec3 uBoatPos;
uniform float uTime;
uniform float uRainMix;
uniform float uPolish;

varying vec3 vWorldPos;
varying vec2 vSimUv;
varying vec4 vClipPos;

${POND_GLSL_HELPERS}

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

// Slow, tranquil summer-breeze capillary wave normal matching waterSim caustics breeze (crystal clear!)
vec2 breezeNormal(vec2 xz, float t) {
  float a1 = xz.x * 1.75 + xz.y * 1.15 - t * 0.42;
  float a2 = xz.x * -1.45 + xz.y * 2.05 - t * 0.50;
  float a3 = xz.x * 2.65 - xz.y * 1.90 + t * 0.58;
  float a4 = xz.x * -2.25 - xz.y * 2.55 - t * 0.38;
  float sx = cos(a1) * 0.012 - cos(a2) * 0.010 + cos(a3) * 0.007 - cos(a4) * 0.006;
  float sz = cos(a1) * 0.009 + cos(a2) * 0.013 - cos(a3) * 0.006 - cos(a4) * 0.007;
  return vec2(sx, sz);
}

void main() {
  float rNorm = getPondRNorm(vWorldPos.xz);
  if (rNorm > 1.032) discard;

  float depth = getPondDepthApprox(vWorldPos.xz);
  float edgeAlpha = 1.0 - smoothstep(0.955, 1.026, rNorm);

  // B14 4-step iterative parallax-refined wave normal lookup -> crisp 3D liquid-glass waves!
  vec2 uv = clamp(vSimUv, 0.008, 0.992);
  vec4 info = texture2D(tWaterSim, uv);
  for (int i = 0; i < 4; i++) {
    uv += info.ba * 0.0036;
    info = texture2D(tWaterSim, clamp(uv, 0.008, 0.992));
  }

  // Combine B14 exact physical wave normal with gentle drifting Komorebi micro-ripples
  vec2 breeze = breezeNormal(vWorldPos.xz, uTime) * smoothstep(0.0, 0.20, depth);
  vec2 ba = clamp(info.ba * 0.92 + breeze, vec2(-0.78), vec2(0.78));
  vec3 N = normalize(vec3(ba.x, sqrt(max(0.08, 1.0 - dot(ba, ba))), ba.y));
  float waveSlope = length(info.ba);

  // Screen UV
  vec2 screenUV = (vClipPos.xy / vClipPos.w) * 0.5 + 0.5;

  // 1. B14 Snell-refracted underwater view with crystal clarity & subtle prism RGB dispersion across wave slopes!
  float refractAmt = mix(0.014, 0.030, uPolish) * smoothstep(0.0, 0.22, depth);
  vec2 refrOffset = N.xz * refractAmt;
  vec2 refrUV = clamp(screenUV + refrOffset, vec2(0.002), vec2(0.998));
  vec3 underCol = texture2D(tUnderwater, refrUV).rgb;

  if ((waveSlope > 0.018 || length(breeze) > 0.015) && uPolish > 0.2) {
    vec2 disp = N.xz * refractAmt * 0.22;
    underCol.r = texture2D(tUnderwater, clamp(refrUV + disp, vec2(0.002), vec2(0.998))).r;
    underCol.b = texture2D(tUnderwater, clamp(refrUV - disp, vec2(0.002), vec2(0.998))).b;
  }

  // 2. TRUE LINEAR-SPACE Komorebi jewel-cerulean Beer-Lambert water body optics
  // Preserves B14 GPU caustics & crisp Prussian-blue underwater fish/boat shadows!
  vec3 absorbCoeff = mix(vec3(2.65, 0.78, 0.28), vec3(2.55, 1.04, 0.46), uRainMix);
  vec3 transmittance = exp(-depth * absorbCoeff * 1.08);

  // Protect vivid vermilion koi markings cleanly without touching warm golden sand
  float vermilion = clamp(underCol.r - underCol.g - 0.06, 0.0, 1.0);
  float koiProtect = smoothstep(0.05, 0.22, vermilion);
  vec3 koiPreservedTrans = mix(transmittance, vec3(0.96, 0.87, 0.78), koiProtect * 0.84);

  // Preserve bright razor-sharp physical B14 caustic highlights inside the crystal water!
  float underLum = clamp(dot(underCol, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.6);
  vec3 shallowJewel = mix(vec3(0.010, 0.34, 0.50), vec3(0.008, 0.19, 0.32), uRainMix);
  vec3 deepJewel    = mix(vec3(0.003, 0.16, 0.36), vec3(0.003, 0.10, 0.23), uRainMix);
  vec3 bodyCol = mix(shallowJewel, deepJewel, smoothstep(0.16, 1.05, depth));
  vec3 litBody = bodyCol * (0.14 + 0.94 * smoothstep(0.02, 0.68, underLum));
  float depthMix = (1.0 - exp(-depth * 1.24)) * (1.0 - koiProtect * 0.72);

  // Let bright refracted caustics shine straight through crystal water without dulling
  float causticPunch = smoothstep(0.55, 1.20, underLum) * 0.35;
  vec3 refractedCol = mix(underCol * koiPreservedTrans, litBody, depthMix * (0.68 - causticPunch));

  // 3. B14 REAL PLANAR REFLECTION + Physical Schlick Fresnel!
  // Mirrors overhanging pink sakura canopies, Shinkai summer sky, mossy rocks & AI cast across ripples!
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 R = reflect(-V, N);
  float ndv = max(dot(N, V), 0.0);
  // Crisp physical Fresnel: glass-clear looking straight down, rich mirror reflection at grazing angles & wave slopes!
  float schlick = pow(1.0 - ndv, 3.3);
  float waveBoost = waveSlope * mix(0.22, 0.15, uRainMix);
  float fresnel = clamp(mix(0.06, 0.86, schlick) + waveBoost, 0.0, 0.72) * mix(0.25, 0.56, uPolish);
  // Gently soften reflection right at the shallowest 6cm sandy edge so bank blends organically
  fresnel *= smoothstep(0.02, 0.24, depth);

  vec2 reflBaseUV = vec2(screenUV.x, 1.0 - screenUV.y);
  vec2 reflDistort = vec2(N.x, -N.z) * mix(0.022, 0.044, uPolish);
  vec2 reflUV = clamp(reflBaseUV + reflDistort, vec2(0.002), vec2(0.998));
  vec3 planarRefl = texture2D(tReflection, reflUV).rgb;
  // Soft silk-glass reflection tint (avoids metallic chrome blowout during heavy rain!)
  planarRefl *= mix(vec3(0.96, 0.99, 1.02), vec3(0.76, 0.84, 0.90), uRainMix);

  vec3 col = mix(refractedCol, planarRefl, fresnel);

  // 4. B14 Razor-Sharp Dual Sun Specular Glints (pinpoint liquid-diamond sparkle on ripple crests!)
  vec3 L = normalize(uSunDir);
  float rDotL = max(dot(R, L), 0.0);
  float sunTight = pow(rDotL, 1400.0) * 3.4;
  float sunMid   = pow(rDotL, 180.0)  * 0.42;
  float sunSoft  = pow(rDotL, 32.0)   * 0.07;
  vec3 sunCol = mix(vec3(1.0, 0.96, 0.86), vec3(0.76, 0.86, 0.96), uRainMix);
  col += sunCol * (sunTight + sunMid + sunSoft) * (1.0 - 0.62 * uRainMix) * uPolish;

  // Crisp backlit silver-aqua sheen on expanding ripple fronts (silky & balanced in rain!)
  float rippleRim = smoothstep(0.035, 0.46, waveSlope);
  col += mix(vec3(0.62, 0.92, 1.0), vec3(0.70, 0.84, 0.92), uRainMix) * rippleRim * (0.18 + 0.11 * uRainMix);

  // 5. Delicate organic water-contact meniscus around shore, semi-emerged stones & Dafeiyu's boat hull!
  float nMeniscus = noise2(vWorldPos.xz * 5.2 + vec2(uTime * 0.25, -uTime * 0.18));
  float shoreMeniscus = smoothstep(0.935, 0.978, rNorm) * (1.0 - smoothstep(0.978, 1.015, rNorm));

  // Soft meniscus rings hugging the 3 semi-emerged mossy stones
  float dRock1 = abs(length((vWorldPos.xz - vec2(-4.10, -0.45)) / vec2(0.62, 0.54)) - 1.0);
  float dRock2 = abs(length((vWorldPos.xz - vec2(-4.25,  0.95)) / vec2(0.68, 0.58)) - 1.0);
  float dRock3 = abs(length((vWorldPos.xz - vec2( 3.65,  1.55)) / vec2(0.64, 0.56)) - 1.0);
  float rockMeniscus = (1.0 - smoothstep(0.0, 0.14, dRock1))
                     + (1.0 - smoothstep(0.0, 0.14, dRock2))
                     + (1.0 - smoothstep(0.0, 0.14, dRock3));

  // Gentle water-hug shimmer around Dafeiyu's paper boat hull
  float dBoat = abs(length(vWorldPos.xz - uBoatPos.xz) - 0.78);
  float boatMeniscus = (1.0 - smoothstep(0.0, 0.16, dBoat)) * 0.45;

  float totalMeniscus = clamp(shoreMeniscus * 0.75 + rockMeniscus * 0.65 + boatMeniscus, 0.0, 1.0);
  col = mix(col, vec3(0.90, 0.97, 0.99), totalMeniscus * (0.14 + 0.14 * nMeniscus) * uPolish);

  gl_FragColor = vec4(col, edgeAlpha);
}
`;

export function createWaterSurface(waterSim, underwaterRT, reflectionRT, sunDir) {
  const geo = new THREE.PlaneGeometry(POND_SIM_HALF * 2, POND_SIM_HALF * 2, 128, 128);
  geo.rotateX(-Math.PI / 2);

  const uniforms = {
    tUnderwater: { value: underwaterRT.texture },
    tReflection: { value: reflectionRT.texture },
    tWaterSim: { value: waterSim.texture },
    uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    uSunDir: { value: sunDir.clone().normalize() },
    uBoatPos: { value: new THREE.Vector3(-0.85, 0, 0.38) },
    uTime: { value: 0 },
    uRainMix: { value: 0 },
    uPolish: { value: 1.0 },
  };

  const mat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    uniforms,
    transparent: true,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.0;
  mesh.renderOrder = 10;

  return {
    mesh,
    uniforms,
    update(time, rainMix, polish = 1.0, underwaterTex = null, reflectionTex = null, boatPos = null) {
      uniforms.uTime.value = time;
      uniforms.uRainMix.value = rainMix;
      uniforms.uPolish.value = polish;
      uniforms.tWaterSim.value = waterSim.texture;
      if (underwaterTex) uniforms.tUnderwater.value = underwaterTex;
      if (reflectionTex) uniforms.tReflection.value = reflectionTex;
      if (boatPos) uniforms.uBoatPos.value.set(boatPos.x, 0, boatPos.z);
    },
  };
}
