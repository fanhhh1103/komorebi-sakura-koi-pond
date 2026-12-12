import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  getShorePoint,
  getTerrainY,
  smoothstep,
  SUBMERGED_STONES,
  LANDMARKS,
  POND_GLSL_HELPERS,
} from './pondConfig.js';

// High-craft PBR pond terrain & sculpted mossy river boulders powered by Nano Banana 3 2K textures
// + baked tangent-space normal maps + physical contact AO + clean subtle solar shimmer!

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function loadTileTex(loader, url, isColor = true, repeat = 1) {
  const tex = loader.load(url);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 8;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Sculpt a detailed natural river granite boulder (20x14 optimized segments + NB3 2K normal maps!)
function createSculptedRockGeo(rx, ry, rz, seed, mossAmount = 0.35, isFlatTop = false) {
  const geo = new THREE.SphereGeometry(1.0, 20, 14);
  const pos = geo.attributes.position;
  const rand = seededRand(seed);
  const ph1 = rand() * 6.28;
  const ph2 = rand() * 6.28;
  const ph3 = rand() * 6.28;
  const ph4 = rand() * 6.28;

  // Natural planar cleavage directions for realistic Japanese garden boulders (not smooth play-doh eggs!)
  const cutDir1 = new THREE.Vector3(rand() - 0.5, 0.35 + rand() * 0.4, rand() - 0.5).normalize();
  const cutDir2 = new THREE.Vector3(rand() - 0.5, 0.25 + rand() * 0.5, rand() - 0.5).normalize();

  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Low-freq boulder massing
    const n1 = Math.sin(v.x * 2.1 + ph1) * Math.cos(v.z * 2.0 + ph2);
    // Mid-freq weathered rock facets & mineral ridges
    const n2 = Math.sin(v.y * 4.2 + v.x * 3.1 + ph3) * Math.cos(v.z * 3.8 + ph4);
    // High-freq stone micro-crag
    const n3 = Math.sin(v.x * 8.5 + v.z * 7.9 + ph1) * Math.sin(v.y * 8.2 + ph2);
    const deform = 1.0 + 0.14 * n1 + 0.065 * n2 + 0.022 * n3;
    v.multiplyScalar(deform);

    // Subtle planar boulder cleavage planes
    const d1 = v.dot(cutDir1);
    if (d1 > 0.72) v.addScaledVector(cutDir1, -(d1 - 0.72) * 0.42);
    const d2 = v.dot(cutDir2);
    if (d2 > 0.76) v.addScaledVector(cutDir2, -(d2 - 0.76) * 0.38);

    if (isFlatTop && v.y > 0.24) {
      v.y = 0.24 + (v.y - 0.24) * 0.24;
    }
    if (v.y < -0.32) {
      v.y = -0.32 + (v.y + 0.32) * 0.36;
    }
    v.x *= rx;
    v.y *= ry;
    v.z *= rz;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();

  // Triplanar-friendly UV remap & subtle vertex AO + top moss mask tint (preserves NB3 granite texture detail!)
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const cBase = new THREE.Color('#ffffff');
  const cCrevice = new THREE.Color('#b6b0a2');
  const cMossTint = new THREE.Color('#8cb558');
  const col = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const ny = norm.getY(i);

    // Box/planar hybrid UV so stone grain never pinches awkwardly at top pole!
    const uScale = 0.72;
    uv.setXY(i, (px + py * 0.45) * uScale + ph1, (pz + py * 0.45) * uScale + ph2);

    const ao = smoothstep(-ry * 0.65, ry * 0.28, py);
    col.copy(cCrevice).lerp(cBase, 0.35 + 0.65 * ao);

    const mPatch = 0.5 + 0.5 * Math.sin(px * 4.5 + ph2) * Math.cos(pz * 4.2 + ph3);
    const mossMask = smoothstep(0.46, 0.86, ny + (mPatch - 0.48) * 0.58) * mossAmount;
    col.lerp(cMossTint, mossMask);

    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

export function createPondTerrain(waterSim) {
  const group = new THREE.Group();
  const texLoader = new THREE.TextureLoader();

  // Load Nano Banana 3 2K seamless PBR textures & baked normal maps!
  const sandAlbedo = loadTileTex(texLoader, './textures/riverbed_sand_albedo.jpg', true, 1);
  const sandNormal = loadTileTex(texLoader, './textures/riverbed_sand_normal.png', false, 1);
  const grassAlbedo = loadTileTex(texLoader, './textures/meadow_grass_albedo.jpg', true, 1);
  const grassNormal = loadTileTex(texLoader, './textures/meadow_grass_normal.png', false, 1);
  const singleStoneAlbedo = loadTileTex(texLoader, './textures/single_stone_albedo.jpg', true, 1);
  const singleStoneNormal = loadTileTex(texLoader, './textures/single_stone_normal.png', false, 1);
  const mossStoneAlbedo = loadTileTex(texLoader, './textures/moss_stone_albedo.jpg', true, 1);
  const mossStoneNormal = loadTileTex(texLoader, './textures/moss_stone_normal.png', false, 1);

  // 1. Optimized high-craft terrain mesh (116x100 = 23k tris instead of 101k -> 77% lighter, identical relief!)
  const terrainGeo = new THREE.PlaneGeometry(58, 50, 116, 100);
  terrainGeo.rotateX(-Math.PI / 2);

  const pos = terrainGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getTerrainY(x, z));
  }
  terrainGeo.computeVertexNormals();

  const sharedUniforms = {
    uTime: { value: 0 },
    uRainMix: { value: 0 },
    uCausticsEnabled: { value: 1.0 },
    tWaterSim: { value: waterSim.texture },
    tCaustics: { value: waterSim.causticsTexture },
    uRefractedLight: { value: waterSim.refractedLight },
    tSandAlbedo: { value: sandAlbedo },
    tSandNormal: { value: sandNormal },
    tGrassAlbedo: { value: grassAlbedo },
    tGrassNormal: { value: grassNormal },
  };

  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.24,
  });

  terrainMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uRainMix;
        uniform float uCausticsEnabled;
        uniform sampler2D tWaterSim;
        uniform sampler2D tCaustics;
        uniform vec3 uRefractedLight;
        uniform sampler2D tSandAlbedo;
        uniform sampler2D tSandNormal;
        uniform sampler2D tGrassAlbedo;
        uniform sampler2D tGrassNormal;
        varying vec3 vWorldPos;
        ${POND_GLSL_HELPERS}

        // B14 TRUE GPU refracted caustics sampling with subtle crystal RGB dispersion!
        vec3 sampleB14Caustics(vec3 wpos) {
          vec2 projXZ = wpos.xz - wpos.y * (uRefractedLight.xz / min(-0.15, uRefractedLight.y));
          vec2 cUv = projXZ / (POND_SIM_HALF * 2.0) + 0.5;
          vec2 disp = uRefractedLight.xz * 0.0045;
          float cR = texture2D(tCaustics, clamp(cUv + disp, 0.004, 0.996)).r;
          float cG = texture2D(tCaustics, clamp(cUv,        0.004, 0.996)).r;
          float cB = texture2D(tCaustics, clamp(cUv - disp, 0.004, 0.996)).r;
          return vec3(cR, cG, cB);
        }

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 wp = vWorldPos.xz;
        float rNorm = getPondRNorm(wp);
        float nEdge = vnoise2(wp * 1.45) - 0.5;
        float nMacro = vnoise2(wp * 0.24 + vec2(2.3, -1.7));

        // Sample NB3 2K hand-painted riverbed sand & pebbles (multi-scale anti-tiling blend!)
        vec2 sandUv1 = wp * 0.22;
        vec2 sandUv2 = vec2(wp.x * 0.14 - wp.y * 0.08, wp.x * 0.08 + wp.y * 0.14) + vec2(0.37, 0.61);
        vec3 sandTex = mix(
          texture2D(tSandAlbedo, sandUv1).rgb,
          texture2D(tSandAlbedo, sandUv2).rgb,
          0.38
        );
        // Warm golden sunlit sandy rim -> calm clean natural river floor inside basin
        sandTex *= mix(vec3(0.84, 0.88, 0.86), vec3(0.96, 0.91, 0.80), smoothstep(0.62, 1.05, rNorm));

        // Sample NB3 2K Komorebi sunlit velvety summer meadow lawn (rich grounded matcha-green, NEVER washed-out!)
        vec2 grassUv1 = wp * 0.20;
        vec2 grassUv2 = vec2(wp.x * 0.11 + wp.y * 0.07, -wp.x * 0.07 + wp.y * 0.11) + vec2(0.51, 0.29);
        vec3 grassTex = mix(
          texture2D(tGrassAlbedo, grassUv1).rgb,
          texture2D(tGrassAlbedo, grassUv2).rgb,
          0.42
        );
        // Rich saturated sunlit Japanese summer garden meadow (matches Komorebi depth & warmth!)
        grassTex *= vec3(0.95, 0.99, 0.72);
        grassTex *= mix(0.84, 1.06, smoothstep(0.22, 0.82, nMacro));
        float bankWarm = 1.0 - smoothstep(1.04, 1.58, rNorm);
        grassTex = mix(grassTex, grassTex * vec3(1.12, 1.06, 0.88), bankWarm * 0.50);

        float sandToGrass = smoothstep(1.00, 1.12, rNorm + nEdge * 0.09);
        vec3 baseCol = mix(sandTex, grassTex, sandToGrass);

        // Komorebi (木漏れ日): warm afternoon sunbeam pool centered on the pond + gentle swaying canopy leaf-dapple around outer garden!
        float dappleA = vnoise2(wp * 0.52 + vec2(sin(uTime * 0.35) * 0.28, cos(uTime * 0.28) * 0.22));
        float dappleB = vnoise2(wp * 1.18 - vec2(cos(uTime * 0.42) * 0.18, sin(uTime * 0.38) * 0.16));
        float leafDapple = smoothstep(0.28, 0.76, dappleA * 0.65 + dappleB * 0.35);
        float outerShadeRing = smoothstep(1.15, 2.05, rNorm);
        // Keep central pond radiant in direct sun; paint soft swaying forest-canopy shade patches on outer lawn!
        float komorebiFactor = mix(1.0, mix(0.72, 1.05, leafDapple), outerShadeRing * (1.0 - 0.6 * uRainMix));
        baseCol *= komorebiFactor;

        // Grounding rich Contact AO beneath sakura tree roots & rocky bank perimeter!
        float dTree1 = length(wp - vec2(-5.5, -1.6));
        float dTree2 = length(wp - vec2(5.4, 1.5));
        float treeAO = 1.0 - 0.48 * (smoothstep(3.4, 0.5, dTree1) + smoothstep(3.5, 0.5, dTree2));
        // Subtle shoreline crease AO grounding rocks into bank
        float shoreCrease = exp(-pow((rNorm - 1.04) * 9.5, 2.0));
        baseCol *= clamp(treeAO, 0.48, 1.0) * (1.0 - 0.14 * shoreCrease);

        // Dampen wet sand rim & cool down during rainstorm
        float wetRim = 1.0 - smoothstep(0.95, 1.08, rNorm);
        baseCol *= mix(1.0, 0.84, wetRim * 0.65);
        baseCol = mix(baseCol, baseCol * vec3(0.76, 0.84, 0.90), uRainMix * 0.55);

        diffuseColor.rgb = baseCol;`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // B14 TRUE physical refracted-ray caustics applied directly to sunlit directDiffuse!
        // Respects ALL 4096x4096 koi/boat/tree shadows automatically (ZERO light leak inside shadows!)
        if (vWorldPos.y < 0.02 && uCausticsEnabled > 0.01) {
          float depthC = max(0.0, -vWorldPos.y);
          float cMask = smoothstep(0.015, 0.20, depthC) * (1.0 - smoothstep(1.38, 1.85, depthC));
          cMask *= uCausticsEnabled * (1.0 - 0.85 * uRainMix);
          vec3 cRaw = sampleB14Caustics(vWorldPos);
          // Diverging rays slightly deepen troughs (0.82), converging lacy filaments blaze crisp B14 golden-cyan light!
          vec3 trough = mix(vec3(0.80, 0.86, 0.91), vec3(1.0), smoothstep(0.10, 0.31, cRaw));
          vec3 filament = max(vec3(0.0), cRaw - 0.29);
          filament = pow(filament * 2.15, vec3(1.12));
          vec3 causticGain = trough + filament * vec3(1.52, 1.62, 1.48);
          reflectedLight.directDiffuse *= mix(vec3(1.0), causticGain, cMask);
          // Subtle luminous crystal caustic sparkle on sunlit pond floor (scaled cleanly by direct sun visibility!)
          float sunVis = clamp(dot(reflectedLight.directDiffuse, vec3(0.33)) * 1.4, 0.0, 1.0);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * filament * vec3(0.24, 0.38, 0.42) * cMask * sunVis;
        }`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 wpN = vWorldPos.xz;
        float rN = getPondRNorm(wpN);
        float blendN = smoothstep(1.00, 1.12, rN);
        vec3 sN = texture2D(tSandNormal, wpN * 0.22).xyz * 2.0 - 1.0;
        vec3 gN = texture2D(tGrassNormal, wpN * 0.20).xyz * 2.0 - 1.0;
        vec3 pN = mix(sN * 0.65, gN * 0.55, blendN);
        normal = normalize(normal + vec3(pN.x, 0.0, pN.y) * 0.45);`
      );
  };

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. Sculpted river rock materials with real NB3 2K granite albedo + baked normal maps!
  function buildStoneMaterial(albedoTex, normalTex, normalStrength = 1.25) {
    const mat = new THREE.MeshStandardMaterial({
      map: albedoTex,
      normalMap: normalTex,
      normalScale: new THREE.Vector2(normalStrength, normalStrength),
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.24,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRainMix = sharedUniforms.uRainMix;
      shader.uniforms.uCausticsEnabled = sharedUniforms.uCausticsEnabled;
      shader.uniforms.tCaustics = sharedUniforms.tCaustics;
      shader.uniforms.uRefractedLight = sharedUniforms.uRefractedLight;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uRainMix;
          uniform float uCausticsEnabled;
          uniform sampler2D tCaustics;
          uniform vec3 uRefractedLight;
          varying vec3 vWPos;
          const float ROCK_SIM_HALF = 7.4;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // Realistic wet darkened splash zone right above & below waterline (y in [-0.08, +0.16])
          float wetBand = 1.0 - smoothstep(-0.08, 0.16, vWPos.y);
          diffuseColor.rgb *= mix(1.0, 0.66, wetBand * 0.72);
          diffuseColor.rgb *= mix(1.0, 0.84, uRainMix * 0.55);
          if (vWPos.y < 0.0) {
            float sub = clamp(-vWPos.y * 1.15, 0.0, 1.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.58, 0.56), sub * 0.26);
          }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          // Wet stone glistening splash-zone sheen near waterline & in summer rain!
          float wetGloss = (1.0 - smoothstep(0.0, 0.15, vWPos.y)) * smoothstep(-0.06, 0.03, vWPos.y);
          roughnessFactor = mix(roughnessFactor, 0.24, clamp(wetGloss * 0.82 + uRainMix * 0.45, 0.0, 0.88));`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          // Project B14 physical GPU caustics right onto submerged rocks & river boulders!
          if (vWPos.y < 0.01 && uCausticsEnabled > 0.01) {
            float depthR = max(0.0, -vWPos.y);
            float rMask = smoothstep(0.01, 0.14, depthR) * uCausticsEnabled * (1.0 - 0.85 * uRainMix);
            vec2 projXZ = vWPos.xz - vWPos.y * (uRefractedLight.xz / min(-0.15, uRefractedLight.y));
            vec2 cUv = clamp(projXZ / (ROCK_SIM_HALF * 2.0) + 0.5, 0.004, 0.996);
            float cVal = texture2D(tCaustics, cUv).r;
            float fil = pow(max(0.0, cVal - 0.29) * 2.1, 1.12);
            reflectedLight.directDiffuse *= mix(1.0, 0.86 + fil * 1.75, rMask);
          }`
        );
    };
    mat.customProgramCacheKey = () => 'b51-wet-caustic-stone-v1';
    return mat;
  }

  const singleRockMat = buildStoneMaterial(singleStoneAlbedo, singleStoneNormal, 1.35);
  singleRockMat.color.set('#c7ba9d'); // Grounded warm Japanese sandstone-gray harmony!
  const mossRockMat = buildStoneMaterial(mossStoneAlbedo, mossStoneNormal, 1.45);
  mossRockMat.color.set('#dcd3be');

  const rand = seededRand(5101);
  const stoneGroup = new THREE.Group();

  // Batch-merge ALL 58 static shoreline, companion, submerged & stepping boulders into just 2 draw calls!
  const singleGeos = [];
  const mossGeos = [];
  const rockDummy = new THREE.Object3D();
  function pushRock(geo, useMoss, x, y, z, rx = 0, ry = 0, rz = 0) {
    rockDummy.position.set(x, y, z);
    rockDummy.rotation.set(rx, ry, rz);
    rockDummy.scale.set(1, 1, 1);
    rockDummy.updateMatrix();
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(rockDummy.matrix);
    if (g !== geo) geo.dispose();
    (useMoss ? mossGeos : singleGeos).push(g);
  }

  // Two sculpted flat-top granite sitting boulders for Daju & Hakimi
  pushRock(createSculptedRockGeo(0.98, 0.36, 0.78, 901, 0.26, true), false, LANDMARKS.dajuRock.x, 0.05, LANDMARKS.dajuRock.z, 0, 0.22, 0);
  pushRock(createSculptedRockGeo(0.96, 0.36, 0.76, 902, 0.26, true), false, LANDMARKS.hakimiRock.x, 0.05, LANDMARKS.hakimiRock.z, 0, -0.45, 0);

  const clusterAngles = [
    -2.96, -2.58, -2.20, -1.46, -1.16, -0.42,
    0.04, 0.62, 1.02, 1.44, 1.82, 2.18, 2.52, 2.84,
  ];

  clusterAngles.forEach((ang, idx) => {
    const p = getShorePoint(ang, 1.03 + (rand() - 0.45) * 0.06);
    if (Math.hypot(p.x - LANDMARKS.dajuRock.x, p.z - LANDMARKS.dajuRock.z) < 1.28) return;
    if (Math.hypot(p.x - LANDMARKS.hakimiRock.x, p.z - LANDMARKS.hakimiRock.z) < 1.28) return;

    const rx = 0.34 + rand() * 0.36;
    const ry = 0.22 + rand() * 0.18;
    const rz = 0.28 + rand() * 0.30;
    const useMossTex = idx % 2 === 0;
    const geo = createSculptedRockGeo(rx, ry, rz, 1000 + idx * 17, useMossTex ? 0.16 : 0.34, false);
    const ty = getTerrainY(p.x, p.z);
    pushRock(geo, useMossTex, p.x, ty + ry * 0.20, p.z, (rand() - 0.5) * 0.2, rand() * Math.PI * 2, (rand() - 0.5) * 0.2);

    const subs = rand() > 0.35 ? 2 : 1;
    for (let s = 0; s < subs; s++) {
      const p2 = getShorePoint(ang + (rand() - 0.5) * 0.19, 0.99 + rand() * 0.10);
      const sz = 0.14 + rand() * 0.19;
      const g2 = createSculptedRockGeo(sz * 1.18, sz * 0.72, sz, 2000 + idx * 31 + s * 7, 0.24, false);
      pushRock(g2, false, p2.x, getTerrainY(p2.x, p2.z) + sz * 0.18, p2.z, 0, rand() * Math.PI * 2, 0);
    }
  });

  SUBMERGED_STONES.forEach((st, idx) => {
    const geo = createSculptedRockGeo(st.rx, st.ry, st.rz, 3000 + idx * 31, st.moss * 0.65, false);
    const floorY = getTerrainY(st.x, st.z);
    pushRock(geo, idx < 3, st.x, Math.max(floorY + st.ry * 0.36, st.yOff - st.ry * 0.42), st.z, 0.05 * idx, idx * 1.1, -0.04 * idx);
  });

  const stepStones = [
    { x: -1.95, z: -6.35, rx: 0.58, rz: 0.44, rot: 0.32 },
    { x: -0.78, z: -6.75, rx: 0.52, rz: 0.40, rot: -0.22 },
    { x:  0.48, z: -6.58, rx: 0.56, rz: 0.42, rot: 0.45 },
    { x:  1.72, z: -6.10, rx: 0.50, rz: 0.38, rot: -0.35 },
    { x:  3.05, z: -5.45, rx: 0.54, rz: 0.42, rot: 0.18 },
  ];
  stepStones.forEach((st, idx) => {
    const geo = createSculptedRockGeo(st.rx, 0.16, st.rz, 4200 + idx * 23, 0.30, true);
    const ty = getTerrainY(st.x, st.z);
    pushRock(geo, idx % 2 === 0, st.x, ty + 0.025, st.z, 0, st.rot, 0);
  });

  if (singleGeos.length) {
    const mergedSingle = mergeGeometries(singleGeos, false);
    singleGeos.forEach((g) => g.dispose());
    const m = new THREE.Mesh(mergedSingle, singleRockMat);
    m.castShadow = true;
    m.receiveShadow = true;
    stoneGroup.add(m);
  }
  if (mossGeos.length) {
    const mergedMoss = mergeGeometries(mossGeos, false);
    mossGeos.forEach((g) => g.dispose());
    const m = new THREE.Mesh(mergedMoss, mossRockMat);
    m.castShadow = true;
    m.receiveShadow = true;
    stoneGroup.add(m);
  }

  // Scattered tactile river pebbles half-buried in the sandy shallows (skip shadow casting for speed!)
  const pebGeo = new THREE.SphereGeometry(0.075, 8, 6);
  const pebMat = new THREE.MeshStandardMaterial({
    map: singleStoneAlbedo,
    normalMap: singleStoneNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.86,
    envMapIntensity: 0.24,
  });
  const pebCount = 155;
  const pebInst = new THREE.InstancedMesh(pebGeo, pebMat, pebCount);
  pebInst.castShadow = false;
  pebInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  for (let i = 0; i < pebCount; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 0.64 + rand() * 0.42;
    const p = getShorePoint(ang, rad);
    const y = getTerrainY(p.x, p.z);
    dummy.position.set(p.x, y + 0.015, p.z);
    dummy.rotation.set(rand() * 3, rand() * 6, rand() * 3);
    dummy.scale.set(0.6 + rand() * 1.15, 0.32 + rand() * 0.42, 0.6 + rand() * 1.05);
    dummy.updateMatrix();
    pebInst.setMatrixAt(i, dummy.matrix);
    cTmp.setHSL(0.09 + rand() * 0.05, 0.14 + rand() * 0.12, 0.74 + rand() * 0.22);
    pebInst.setColorAt(i, cTmp);
  }
  pebInst.instanceMatrix.needsUpdate = true;
  pebInst.instanceColor.needsUpdate = true;
  stoneGroup.add(pebInst);

  group.add(stoneGroup);

  return {
    group,
    terrainMesh,
    stoneGroup,
    uniforms: sharedUniforms,
    update(time, rainMix, causticsEnabled = 1.0) {
      sharedUniforms.uTime.value = time;
      sharedUniforms.uRainMix.value = rainMix;
      sharedUniforms.uCausticsEnabled.value = causticsEnabled;
      sharedUniforms.tWaterSim.value = waterSim.texture;
      sharedUniforms.tCaustics.value = waterSim.causticsTexture;
    },
  };
}
