import * as THREE from 'three';
import { getPondRNorm, getWaterDepth, SUBMERGED_STONES } from './pondConfig.js';

// High-craft underwater swimming koi & DeepSeek mini blue-whale school!
// Combines articulated 3D curved spine silhouettes + NB3 2K hand-painted watercolor koi & baby whale
// dorsal art projected cleanly onto undulating 3D sculpted fish forms, casting razor-sharp Prussian-blue
// floor shadows through the crystal turquoise spring!

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Sculpted high-detail 3D fish shell with domed dorsal relief + natural translucent silk fins
// UV-mapped cleanly to top-down NB3 koi / mini-whale art (head at +Z -> v=1, tail at -Z -> v=0)!
function createSculptedFishArtGeo(width = 1.05, length = 1.12, domeHeight = 0.14) {
  const segX = 10;
  const segZ = 14;
  const geo = new THREE.PlaneGeometry(width, length, segX, segZ);
  geo.rotateX(-Math.PI / 2); // now X is width, Z is -len/2 (head at -Z before flip) -> let's orient head at +Z!
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const zOrig = pos.getZ(i);
    // Flip Z so v=1 (top of image = fish head) sits at +Z (forward travel direction!)
    const z = -zOrig;
    const u = uv.getX(i); // 0..1 left-right
    const v = uv.getY(i); // 1 = nose, 0 = tail tip

    // Sculpt authentic 3D rounded back spine volume thickest across shoulders (v ~ 0.65) tapering toward fins & tail
    const nx = (u - 0.5) * 2.0; // -1..1
    const bodyWidthProfile = Math.sin(Math.pow(1.0 - v, 0.72) * Math.PI);
    const across = Math.max(0, 1.0 - Math.pow(nx / Math.max(0.24, 0.42 * bodyWidthProfile + 0.12), 2.0));
    const along = Math.sin(Math.pow(1.0 - v, 0.68) * Math.PI);
    const y = domeHeight * across * along;

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

// Complementary plump 3D lower body core under the dorsal shell so side/low-angle closeups have full 3D volume
// AND cast a solid, crisp dark shadow on the sandy pond floor!
function createFishVolumeCoreGeo(isWhale = false) {
  const segsLen = 12;
  const segsRad = 8;
  const positions = [];
  const indices = [];

  for (let i = 0; i <= segsLen; i++) {
    const t = i / segsLen; // 0 = nose, 1 = tail base (kept neatly tucked inside dorsal shell!)
    const z = (isWhale ? 0.36 : 0.40) - t * (isWhale ? 0.62 : 0.66);
    const u = Math.sin(Math.pow(t, isWhale ? 0.50 : 0.62) * Math.PI);
    const rx = u * (isWhale ? 0.155 : 0.082);
    const ry = u * (isWhale ? 0.115 : 0.072);

    for (let j = 0; j <= segsRad; j++) {
      const a = (j / segsRad) * Math.PI * 2;
      const x = Math.cos(a) * rx;
      // Keep top slightly recessed inside dorsal shell, plump white belly underneath!
      const y = Math.sin(a) * ry - (isWhale ? 0.025 : 0.02);
      positions.push(x, y, z);
    }
  }
  const stride = segsRad + 1;
  for (let i = 0; i < segsLen; i++) {
    for (let j = 0; j < segsRad; j++) {
      const a = i * stride + j;
      const b = a + stride;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function attachSwimShader(mat, swimUniforms, sharedCaustics, isWhale = false, applyCaustics = true) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSwimPhase = swimUniforms.uSwimPhase;
    shader.uniforms.uSwimAmp = swimUniforms.uSwimAmp;
    shader.uniforms.tCaustics = sharedCaustics.tCaustics;
    shader.uniforms.uRefractedLight = sharedCaustics.uRefractedLight;
    shader.uniforms.uRainMix = sharedCaustics.uRainMix;
    shader.uniforms.uCausticsEnabled = sharedCaustics.uCausticsEnabled;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uSwimPhase;\nuniform float uSwimAmp;\nvarying vec3 vFishWPos;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float along = clamp((0.46 - transformed.z) / 1.02, 0.0, 1.0);
        float bend = along * along * uSwimAmp;
        float wave = sin(uSwimPhase - along * 5.0);
        ${isWhale
          ? 'transformed.y += wave * bend * 0.36; transformed.x += wave * bend * 0.56;'
          : 'transformed.x += wave * bend;'}
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvFishWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
    if (applyCaustics) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D tCaustics;
          uniform vec3 uRefractedLight;
          uniform float uRainMix;
          uniform float uCausticsEnabled;
          varying vec3 vFishWPos;`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          // Project live B14 physical caustics right onto swimming koi & mini-whale backs!
          if (vFishWPos.y < 0.0 && uCausticsEnabled > 0.01) {
            vec2 projXZ = vFishWPos.xz - vFishWPos.y * (uRefractedLight.xz / min(-0.15, uRefractedLight.y));
            vec2 cUv = clamp(projXZ / 14.8 + 0.5, 0.004, 0.996);
            float cVal = texture2D(tCaustics, cUv).r;
            float fil = pow(max(0.0, cVal - 0.32) * 1.45, 1.15);
            float mask = uCausticsEnabled * (1.0 - 0.80 * uRainMix);
            reflectedLight.directDiffuse *= mix(1.0, 0.92 + fil * 1.35, mask);
            reflectedLight.indirectDiffuse += vec3(0.45, 0.88, 0.96) * fil * 0.14 * mask;
          }`
        );
    }
  };
  mat.customProgramCacheKey = () => `b51-swim-${isWhale ? 'w' : 'k'}-${applyCaustics ? 'c' : 'n'}`;
}

export function createKoiSchool(waterSim, onNibble = null) {
  const group = new THREE.Group();
  const rand = seededRand(5199);
  const texLoader = new THREE.TextureLoader();

  const sharedCaustics = {
    tCaustics: { value: waterSim.causticsTexture },
    uRefractedLight: { value: waterSim.refractedLight },
    uRainMix: { value: 0.0 },
    uCausticsEnabled: { value: 1.0 },
  };

  const loadFishTex = (url) => {
    const t = texLoader.load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };

  const sankeTex = loadFishTex('./textures/koi_dorsal.png');
  const goldTex = loadFishTex('./textures/koi_gold_dorsal.png');
  const whaleTex = loadFishTex('./textures/mini_whale_dorsal.png');

  const koiShellGeo = createSculptedFishArtGeo(1.06, 1.14, 0.13);
  const whaleShellGeo = createSculptedFishArtGeo(0.96, 1.02, 0.16);
  const koiCoreGeo = createFishVolumeCoreGeo(false);
  const whaleCoreGeo = createFishVolumeCoreGeo(true);
  const ahogeGeo = new THREE.TorusGeometry(0.05, 0.014, 6, 12, Math.PI * 1.25);

  const specs = [
    // 7 museum-grade NB3 hand-painted Japanese koi with subtle natural hue variations!
    { type: 'koi', tex: sankeTex, tint: '#ffffff', scale: 1.04, depth: -0.32 },
    { type: 'koi', tex: sankeTex, tint: '#fff2ec', scale: 0.94, depth: -0.40 },
    { type: 'koi', tex: goldTex,  tint: '#ffffff', scale: 0.98, depth: -0.36 },
    { type: 'koi', tex: sankeTex, tint: '#ffeae6', scale: 0.90, depth: -0.30 },
    { type: 'koi', tex: goldTex,  tint: '#ffdfbe', scale: 0.92, depth: -0.44 },
    { type: 'koi', tex: sankeTex, tint: '#ffffff', scale: 0.86, depth: -0.38 },
    { type: 'koi', tex: goldTex,  tint: '#fff6d8', scale: 0.84, depth: -0.34 },
    // 5 adorable chubby hand-painted watercolor DeepSeek mini blue whales!
    { type: 'whale', tex: whaleTex, tint: '#ffffff', scale: 0.94, depth: -0.28 },
    { type: 'whale', tex: whaleTex, tint: '#eef7ff', scale: 0.84, depth: -0.36 },
    { type: 'whale', tex: whaleTex, tint: '#ffffff', scale: 0.88, depth: -0.32 },
    { type: 'whale', tex: whaleTex, tint: '#e4f3ff', scale: 0.78, depth: -0.42 },
    { type: 'whale', tex: whaleTex, tint: '#ffffff', scale: 0.82, depth: -0.30 },
  ];

  const fishes = [];

  specs.forEach((sp, idx) => {
    const isWhale = sp.type === 'whale';
    const root = new THREE.Group();
    const swimUniforms = {
      uSwimPhase: { value: rand() * Math.PI * 2 },
      uSwimAmp: { value: 0.13 },
    };

    // High-craft watercolor dorsal shell (alphaTest cleanly preserves silk veil fins & tail!)
    const shellMat = new THREE.MeshStandardMaterial({
      map: sp.tex,
      color: sp.tint,
      alphaTest: 0.32,
      roughness: 0.52,
      metalness: 0.0,
      emissive: isWhale ? '#16468a' : '#4a2612',
      emissiveIntensity: isWhale ? 0.16 : 0.22,
      side: THREE.DoubleSide,
    });
    attachSwimShader(shellMat, swimUniforms, sharedCaustics, isWhale, true);

    const shellMesh = new THREE.Mesh(isWhale ? whaleShellGeo : koiShellGeo, shellMat);
    shellMesh.castShadow = true;
    shellMesh.receiveShadow = true;
    root.add(shellMesh);

    // Solid sculpted underside core for rich 3D closeup girth & razor-sharp crisp pool-floor shadow!
    const coreMat = new THREE.MeshStandardMaterial({
      color: isWhale ? '#3f76b3' : '#f2ede4',
      roughness: 0.72,
      metalness: 0.0,
    });
    attachSwimShader(coreMat, swimUniforms, sharedCaustics, isWhale, false);
    const coreMesh = new THREE.Mesh(isWhale ? whaleCoreGeo : koiCoreGeo, coreMat);
    coreMesh.castShadow = true;
    root.add(coreMesh);

    if (isWhale) {
      // Adorable tiny DeepSeek curved blue ahoge hair sprout on baby whale forehead!
      const ahogeMat = new THREE.MeshStandardMaterial({ color: '#275ea8', roughness: 0.72 });
      const ahoge = new THREE.Mesh(ahogeGeo, ahogeMat);
      ahoge.position.set(0, 0.15, 0.16);
      ahoge.rotation.set(0.2, Math.PI * 0.5, -0.3);
      root.add(ahoge);
    }

    root.scale.setScalar(sp.scale);
    group.add(root);

    const ang = (idx / specs.length) * Math.PI * 2 + rand() * 0.4;
    const rad = 1.2 + rand() * 2.1;
    const x = Math.cos(ang) * rad * 1.15;
    const z = Math.sin(ang) * rad * 0.88;
    const heading = ang + Math.PI * 0.5 + (rand() - 0.5) * 0.7;

    fishes.push({
      root,
      isWhale,
      swimUniforms,
      x,
      z,
      y: sp.depth,
      baseDepth: sp.depth,
      heading,
      speed: 0.62 + rand() * 0.34,
      baseSpeed: 0.62 + rand() * 0.34,
      wanderPhase: rand() * 100,
      panicTimer: 0,
      nibbleCooldown: 0,
      rippleTimer: rand() * 1.2,
    });
  });

  function update(dt, time, ricePellets = [], boatPos = null, rainMix = 0, causticsEnabled = 1.0) {
    sharedCaustics.tCaustics.value = waterSim.causticsTexture;
    sharedCaustics.uRainMix.value = rainMix;
    sharedCaustics.uCausticsEnabled.value = causticsEnabled;
    const impulses = waterSim.recentImpulses;

    for (let i = 0; i < fishes.length; i++) {
      const f = fishes[i];
      f.wanderPhase += dt * (0.7 + (i % 3) * 0.18);
      if (f.panicTimer > 0) f.panicTimer = Math.max(0, f.panicTimer - dt);
      if (f.nibbleCooldown > 0) f.nibbleCooldown = Math.max(0, f.nibbleCooldown - dt);

      let steerX = Math.sin(f.heading) * 0.6;
      let steerZ = Math.cos(f.heading) * 0.6;
      let targetSpeed = f.baseSpeed;
      let targetY = f.baseDepth;

      let panickedNow = false;
      for (const imp of impulses) {
        if (imp.age > 0.32 || imp.strength < 0.045) continue;
        const dx = f.x - imp.x;
        const dz = f.z - imp.z;
        const d = Math.hypot(dx, dz);
        if (d < 2.65 && d > 0.001) {
          const push = (1.0 - d / 2.65) * 6.5;
          steerX += (dx / d) * push;
          steerZ += (dz / d) * push;
          f.panicTimer = Math.max(f.panicTimer, 0.95);
          panickedNow = true;
        }
      }

      if (f.panicTimer > 0) {
        targetSpeed = f.baseSpeed * (1.8 + 1.35 * f.panicTimer);
      }

      let nearestRice = null;
      let nearestRiceDist = 99;
      if (ricePellets.length > 0 && !panickedNow) {
        for (const r of ricePellets) {
          if (r.eaten) continue;
          const d = Math.hypot(r.x - f.x, r.z - f.z);
          if (d < nearestRiceDist) {
            nearestRiceDist = d;
            nearestRice = r;
          }
        }
      }

      if (nearestRice && nearestRiceDist < 7.2) {
        const dx = nearestRice.x - f.x;
        const dz = nearestRice.z - f.z;
        const d = Math.max(0.01, nearestRiceDist);
        const eagerness = f.isWhale ? 4.4 : 3.2;
        steerX += (dx / d) * eagerness;
        steerZ += (dz / d) * eagerness;
        targetSpeed = f.baseSpeed * (f.isWhale ? 2.45 : 2.05);
        targetY = -0.14;

        if (d < 0.42 && f.nibbleCooldown <= 0) {
          nearestRice.bites = (nearestRice.bites || 0) + 1;
          f.nibbleCooldown = 0.55;
          waterSim.addDrop(nearestRice.x, nearestRice.z, 0.30, -0.095, false);
          if (onNibble) onNibble(nearestRice.x, nearestRice.z, f.y);
          if (nearestRice.bites >= 2) {
            nearestRice.eaten = true;
          }
        }
      } else {
        steerX += Math.sin(f.wanderPhase) * 0.42;
        steerZ += Math.cos(f.wanderPhase * 0.77) * 0.42;

        for (let j = 0; j < fishes.length; j++) {
          if (i === j) continue;
          const o = fishes[j];
          const dx = f.x - o.x;
          const dz = f.z - o.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.98 && d > 0.001) {
            steerX += (dx / d) * (1.0 - d / 0.98) * 1.48;
            steerZ += (dz / d) * (1.0 - d / 0.98) * 1.48;
          } else if (d < 2.2) {
            steerX += Math.sin(o.heading) * 0.14;
            steerZ += Math.cos(o.heading) * 0.14;
          }
        }
      }

      for (const st of SUBMERGED_STONES) {
        const dx = f.x - st.x;
        const dz = f.z - st.z;
        const rad = Math.max(st.rx, st.rz) + 0.58;
        const d = Math.hypot(dx, dz);
        if (d < rad && d > 0.001) {
          const push = ((rad - d) / rad) * 4.5;
          steerX += (dx / d) * push;
          steerZ += (dz / d) * push;
        }
      }

      if (boatPos) {
        const dx = f.x - boatPos.x;
        const dz = f.z - boatPos.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.15 && d > 0.001) {
          targetY = Math.min(targetY, -0.45);
          steerX += (dx / d) * 0.8;
          steerZ += (dz / d) * 0.8;
        }
      }

      const rNorm = getPondRNorm(f.x, f.z);
      if (rNorm > 0.74) {
        const pull = (rNorm - 0.74) * 9.0;
        const len = Math.max(0.01, Math.hypot(f.x, f.z));
        steerX -= (f.x / len) * pull;
        steerZ -= (f.z / len) * pull;
      }

      const desiredHeading = Math.atan2(steerX, steerZ);
      let diff = desiredHeading - f.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turnRate = f.panicTimer > 0 ? 7.5 : 3.2;
      f.heading += Math.max(-turnRate * dt, Math.min(turnRate * dt, diff * turnRate * dt));

      f.speed += (targetSpeed - f.speed) * Math.min(1, dt * 4.2);
      f.x += Math.sin(f.heading) * f.speed * dt;
      f.z += Math.cos(f.heading) * f.speed * dt;

      const depthHere = getWaterDepth(f.x, f.z);
      const clampedY = Math.max(-(depthHere - 0.18), Math.min(-0.14, targetY));
      f.y += (clampedY - f.y) * Math.min(1, dt * 3.0);

      f.swimUniforms.uSwimPhase.value += dt * (4.6 + f.speed * 4.8);
      f.swimUniforms.uSwimAmp.value = 0.11 + Math.min(0.14, f.speed * 0.05);

      f.root.position.set(f.x, f.y, f.z);
      f.root.rotation.set(0, f.heading, -diff * 0.16);

      f.rippleTimer -= dt;
      if ((f.panicTimer > 0.3 || f.y > -0.22) && f.rippleTimer <= 0) {
        waterSim.addDrop(f.x, f.z, 0.24, -0.028, false);
        f.rippleTimer = 0.28;
      }
    }
  }

  return {
    group,
    fishes,
    update,
  };
}
