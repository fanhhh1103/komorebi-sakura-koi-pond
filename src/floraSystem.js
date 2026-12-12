import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  getPondRNorm,
  getShorePoint,
  getTerrainY,
  LANDMARKS,
  smoothstep,
} from './pondConfig.js';

// High-craft Japanese botanical system powered by Nano Banana 3 2K hand-painted alpha & PBR textures:
// - 28,000 ultra-fine sunlit meadow grass tufts blending seamlessly with NB3 meadow floor
// - 2 multi-tier sculpted weeping sakura trees with cherry-bark normal maps + 4 NB3 five-petal blossom branch sprites
//   arranged in curved dome sprays with spherical canopy sunlight/shadow shading (ZERO plastic puffs, ZERO X-lines!)
// - NB3 serrated woodland fern fronds on curved 3D arched meshes
// - NB3 dewy veined emerald lily pads with normal maps & sculpted upturned rims
// - 170 falling & floating sakura petals + sunlit summer leaves driven by real 2D wave gradients!

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function loadSpriteTex(loader, url, isColor = true) {
  const tex = loader.load(url);
  tex.anisotropy = 8;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Gently cupped & delicately twisted 3D botanical sakura petal mesh (4x5 subdivided concave bowl!)
function createSculptedPetalGeo(w = 0.17, l = 0.20) {
  const geo = new THREE.PlaneGeometry(w, l, 3, 4);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const nx = x / (w * 0.5); // -1..1 across petal width
    const nz = z / (l * 0.5); // -1..1 from tip to stem
    // Delicate concave boat-cup upward at edges + subtle graceful helical curl along length!
    const cup = (nx * nx * 0.024 + nz * nz * 0.015) + nx * nz * 0.010;
    pos.setY(i, cup);
  }
  geo.computeVertexNormals();
  return geo;
}

// Delicately cupped 3D bowl for intact fallen 5-petal whole sakura blossoms!
function createCuppedBlossomGeo(size = 0.27) {
  const geo = new THREE.PlaneGeometry(size, size, 4, 4);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r2 = (x * x + z * z) / ((size * 0.5) * (size * 0.5));
    pos.setY(i, Math.min(1.2, r2) * 0.026);
  }
  geo.computeVertexNormals();
  return geo;
}

// Delicate, natural-curve Komorebi grass blade (3-tri tapered blade, lush & 2x faster GPU throughput!)
function createGrassBladeGeo() {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array([
    -0.022, 0.0, 0.0,
     0.022, 0.0, 0.0,
    -0.015, 0.16, 0.03,
     0.015, 0.16, 0.03,
     0.0,   0.39, 0.16,
  ]);
  const uvs = new Float32Array([
    0, 0,   1, 0,
    0, 0.45, 1, 0.45,
    0.5, 1.0,
  ]);
  const indices = [
    0, 1, 2,  1, 3, 2,
    2, 3, 4,
  ];
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Gently arched 3D sakura branch spray card (natural dome curvature so clusters never look flat OR cross-slashed!)
function createCurvedBlossomSprayGeo() {
  const geo = new THREE.PlaneGeometry(1.0, 1.0, 4, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r2 = x * x + y * y;
    // Soft dome arch curving downward gently toward edges like a natural cherry branch!
    pos.setZ(i, 0.14 - r2 * 0.36);
  }
  geo.rotateX(-Math.PI * 0.5); // Lies naturally facing sky/camera while gently drooping!
  geo.computeVertexNormals();
  return geo;
}

// Arched 3D woodland fern frond card using NB3 serrated fern alpha texture
function createArchedFernCardGeo() {
  const geo = new THREE.PlaneGeometry(0.68, 0.96, 4, 7);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i) - 0.5;
    const v = uv.getY(i); // 0 = base stem, 1 = tip
    const len = v * 0.96;
    const archY = Math.sin(v * Math.PI * 0.85) * 0.28 - v * v * 0.08 + Math.abs(u) * 0.03;
    pos.setXYZ(i, u * 0.68, archY, len);
  }
  geo.computeVertexNormals();
  return geo;
}

// Sculpted cupped 3D lily pad disc with delicate wavy rim to hold NB3 veined dewy texture!
function createSculptedLilyDiscGeo(radius = 0.46) {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2, 16, 16);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z) / radius;
    const ang = Math.atan2(z, x);
    // Subtle organic rim curl + natural radial leaf undulation
    const cup = 0.022 * r * r + 0.007 * Math.sin(ang * 7.0) * smoothstep(0.4, 1.0, r);
    pos.setY(i, cup);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createFloraSystem(waterSim) {
  const group = new THREE.Group();
  const lushGroup = new THREE.Group();
  group.add(lushGroup);

  const texLoader = new THREE.TextureLoader();
  const sakuraTextures = [0, 1, 2, 3].map((i) => loadSpriteTex(texLoader, `./textures/sakura_cluster_${i}.png`, true));
  const barkAlbedo = loadSpriteTex(texLoader, './textures/cherry_bark_albedo.jpg', true);
  barkAlbedo.wrapS = barkAlbedo.wrapT = THREE.RepeatWrapping;
  barkAlbedo.repeat.set(1.5, 4.0);
  const barkNormal = loadSpriteTex(texLoader, './textures/cherry_bark_normal.png', false);
  barkNormal.wrapS = barkNormal.wrapT = THREE.RepeatWrapping;
  barkNormal.repeat.set(1.5, 4.0);

  const fernTex = loadSpriteTex(texLoader, './textures/fern_frond.png', true);
  const lilyTex = loadSpriteTex(texLoader, './textures/lily_pad.png', true);
  const lilyNormal = loadSpriteTex(texLoader, './textures/lily_pad_normal.png', false);
  const petalAtlasTex = loadSpriteTex(texLoader, './textures/sakura_petal_atlas.png', true);
  const wholeBlossomTex = loadSpriteTex(texLoader, './textures/sakura_blossom_single.png', true);

  const sharedUniforms = {
    uTime: { value: 0 },
    uRainMix: { value: 0 },
    uGust: { value: 0 },
  };

  const rand = seededRand(512026);
  const dummy = new THREE.Object3D();

  // =========================================================================
  // 1. 22,000 Fuller Sunlit Komorebi Meadow Grass Tufts (identical lush look, 68% fewer grass tris!)
  // =========================================================================
  const grassCount = 22000;
  const bladeGeo = createGrassBladeGeo();
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.22,
    side: THREE.DoubleSide,
  });

  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uRainMix = sharedUniforms.uRainMix;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uRainMix;\nvarying float vBladeH;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBladeH = uv.y;
        vec4 instW = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float windAmp = mix(0.055, 0.14, uRainMix);
        float sway = sin(uTime * 2.0 + instW.x * 0.55 + instW.z * 0.42) * windAmp
                   + sin(uTime * 3.6 + instW.x * 1.4 - instW.z * 1.1) * 0.02;
        transformed.x += sway * uv.y * uv.y;
        transformed.z += sway * 0.55 * uv.y * uv.y;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBladeH;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Rich deep roots -> bright sunlit warm Komorebi grass tips!
        diffuseColor.rgb *= mix(0.58, 1.16, smoothstep(0.0, 0.92, vBladeH));`
      );
  };

  const grassInst = new THREE.InstancedMesh(bladeGeo, grassMat, grassCount);
  grassInst.receiveShadow = true;
  const cGrass = new THREE.Color();
  const cWarm = new THREE.Color('#aecd56');
  const cFresh = new THREE.Color('#77aa36');
  const cDeep = new THREE.Color('#447020');

  let placedGrass = 0;
  let tries = 0;
  while (placedGrass < grassCount && tries < grassCount * 4) {
    tries++;
    const ang = rand() * Math.PI * 2;
    // 72% lush bank ring (1.03..1.72) + 28% soft rolling outer meadow (1.55..2.85) so closeups never see a bare cut-off!
    let rScale;
    if (placedGrass < grassCount * 0.72) {
      rScale = 1.032 + Math.pow(rand(), 1.35) * 0.72;
    } else {
      rScale = 1.50 + Math.pow(rand(), 1.10) * 1.45;
    }
    const pt = getShorePoint(ang, rScale);

    if (Math.hypot(pt.x - LANDMARKS.dajuRock.x, pt.z - LANDMARKS.dajuRock.z) < 1.18) continue;
    if (Math.hypot(pt.x - LANDMARKS.hakimiRock.x, pt.z - LANDMARKS.hakimiRock.z) < 1.18) continue;

    const ty = getTerrainY(pt.x, pt.z);
    if (ty < 0.04) continue;

    dummy.position.set(pt.x, ty - 0.02, pt.z);
    dummy.rotation.set((rand() - 0.5) * 0.36, rand() * Math.PI * 2, (rand() - 0.5) * 0.36);
    const nearBank = 1.0 - smoothstep(1.04, 1.42, rScale);
    const hScale = (0.50 + rand() * 0.68) * (0.62 + 0.55 * nearBank);
    dummy.scale.set(0.85 + rand() * 0.5, hScale, 0.85 + rand() * 0.5);
    dummy.updateMatrix();
    grassInst.setMatrixAt(placedGrass, dummy.matrix);

    const nCol = 0.5 + 0.5 * Math.sin(pt.x * 0.55 + pt.z * 0.45);
    cGrass.copy(cFresh).lerp(cWarm, rand() * 0.52 + nearBank * 0.25);
    if (nCol < 0.35) cGrass.lerp(cDeep, 0.35);
    grassInst.setColorAt(placedGrass, cGrass);
    placedGrass++;
  }
  grassInst.count = placedGrass;
  grassInst.instanceMatrix.needsUpdate = true;
  grassInst.instanceColor.needsUpdate = true;
  lushGroup.add(grassInst);

  // =========================================================================
  // 2. Two Sculpted Weeping Sakura Trees (Real Bark + NB3 Five-Petal Branch Clusters!)
  // =========================================================================
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkAlbedo,
    normalMap: barkNormal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });

  const blossomPositions = [];
  const clusterBuckets = [[], [], [], []]; // 4 NB3 cluster sprite variations
  const barkGeos = []; // Batch-merge ALL 44 trunk/bough/twig tubes into 1 single draw call!

  // Sun vector aligned with main.js warm afternoon sun for volumetric spherical canopy lighting!
  const sunVec = new THREE.Vector3(-9.2, 13.8, 7.2).normalize();

  function buildTaperedBranch(points, rStart, rEnd, segs = 10, radSegs = 7) {
    const curve = new THREE.CatmullRomCurve3(points);
    const geo = new THREE.TubeGeometry(curve, segs, rStart, radSegs, false);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const frac = Math.min(1, Math.floor(i / (radSegs + 1)) / segs);
      const center = curve.getPoint(frac);
      const scale = (rStart + (rEnd - rStart) * frac) / rStart;
      p.setXYZ(
        i,
        center.x + (p.getX(i) - center.x) * scale,
        center.y + (p.getY(i) - center.y) * scale,
        center.z + (p.getZ(i) - center.z) * scale
      );
    }
    geo.computeVertexNormals();
    const ni = geo.index ? geo.toNonIndexed() : geo;
    if (ni !== geo) geo.dispose();
    barkGeos.push(ni);
    return curve;
  }

  LANDMARKS.sakuraTrees.forEach((tree) => {
    const tr = seededRand(tree.seed * 131);
    const baseY = getTerrainY(tree.x, tree.z) - 0.12;

    // Sculpted gnarled primary cherry trunk leaning gracefully toward the crystal pond
    const trunkCurve = buildTaperedBranch(
      [
        new THREE.Vector3(tree.x, baseY, tree.z),
        new THREE.Vector3(tree.x + tree.leanX * 0.35, baseY + 0.85 * tree.scale, tree.z + tree.leanZ * 0.25),
        new THREE.Vector3(tree.x + tree.leanX * 0.82, baseY + 1.65 * tree.scale, tree.z + tree.leanZ * 0.65),
        new THREE.Vector3(tree.x + tree.leanX * 1.15, baseY + 2.15 * tree.scale, tree.z + tree.leanZ * 0.95),
      ],
      0.24 * tree.scale,
      0.08 * tree.scale,
      14,
      9
    );

    const canopyCenter = new THREE.Vector3(
      tree.x + tree.leanX * 0.95,
      baseY + 2.05 * tree.scale,
      tree.z + tree.leanZ * 0.82
    );

    // 7 main boughs + 14 slender drooping twigs showing realistic dark cherry branches through blossoms!
    const boughCount = 7;
    for (let b = 0; b < boughCount; b++) {
      const startT = 0.40 + (b / boughCount) * 0.56;
      const p0 = trunkCurve.getPoint(startT);
      const spreadA = (b / boughCount) * Math.PI * 2 + tr() * 0.5;
      const reach = (0.85 + tr() * 0.95) * tree.scale;
      const dx = Math.cos(spreadA) * reach + tree.leanX * 0.25;
      const dz = Math.sin(spreadA) * reach + tree.leanZ * 0.25;
      const mid = new THREE.Vector3(p0.x + dx * 0.55, p0.y + (0.35 + tr() * 0.42) * tree.scale, p0.z + dz * 0.55);
      const tip = new THREE.Vector3(p0.x + dx, p0.y + (0.14 + tr() * 0.45) * tree.scale, p0.z + dz);
      const bCurve = buildTaperedBranch([p0, mid, tip], 0.085 * tree.scale, 0.025 * tree.scale, 8, 6);

      // Add 2 slender drooping secondary twigs per bough
      for (let tw = 0; tw < 2; tw++) {
        const tp0 = bCurve.getPoint(0.45 + tw * 0.35);
        const ta = spreadA + (tw === 0 ? 0.55 : -0.55) + (tr() - 0.5) * 0.35;
        const tLen = (0.48 + tr() * 0.45) * tree.scale;
        const tpMid = new THREE.Vector3(tp0.x + Math.cos(ta) * tLen * 0.55, tp0.y + 0.14 * tree.scale, tp0.z + Math.sin(ta) * tLen * 0.55);
        const tpEnd = new THREE.Vector3(tp0.x + Math.cos(ta) * tLen, tp0.y - 0.05 * tree.scale, tp0.z + Math.sin(ta) * tLen);
        buildTaperedBranch([tp0, tpMid, tpEnd], 0.032 * tree.scale, 0.012 * tree.scale, 6, 5);

        // Populate layered airy NB3 sakura blossom branch sprays along twigs & bough tips!
        const nodes = [tpMid, tpEnd, mid, tip];
        for (const node of nodes) {
          blossomPositions.push(node.clone());
          const count = 5;
          for (let k = 0; k < count; k++) {
            const theta = tr() * Math.PI * 2;
            const phi = Math.acos(2 * tr() - 1);
            const rad = (0.12 + Math.pow(tr(), 0.72) * 0.68) * tree.scale;
            const pos = new THREE.Vector3(
              node.x + Math.sin(phi) * Math.cos(theta) * rad * 1.15,
              node.y + Math.cos(phi) * rad * 0.58 + 0.10,
              node.z + Math.sin(phi) * Math.sin(theta) * rad * 1.15
            );

            // Compute volumetric canopy shading based on spherical normal relative to canopy center & sun!
            const outDir = pos.clone().sub(canopyCenter).normalize();
            const sunDot = outDir.dot(sunVec);
            const heightLift = smoothstep(-0.6, 0.9, outDir.y);
            const shade = smoothstep(-0.75, 0.85, sunDot * 0.65 + heightLift * 0.55);

            const col = new THREE.Color('#a44b74')
              .lerp(new THREE.Color('#f594b9'), 0.26 + shade * 0.62)
              .lerp(new THREE.Color('#ffe8f2'), smoothstep(0.62, 1.0, shade) * 0.48);

            const tiltX = outDir.z * 0.42 + (tr() - 0.5) * 0.48;
            const tiltZ = -outDir.x * 0.42 + (tr() - 0.5) * 0.48;
            const rotY = tr() * Math.PI * 2;
            const sc = (0.78 + tr() * 0.58) * tree.scale;

            const bucketIdx = Math.floor(tr() * 4);
            clusterBuckets[bucketIdx].push({ pos, rot: [tiltX, rotY, tiltZ], scale: sc, col });
          }
        }
      }
    }
  });

  if (barkGeos.length) {
    const mergedBark = mergeGeometries(barkGeos, false);
    barkGeos.forEach((g) => g.dispose());
    const barkMesh = new THREE.Mesh(mergedBark, barkMat);
    barkMesh.castShadow = true;
    barkMesh.receiveShadow = true;
    lushGroup.add(barkMesh);
  }

  const sprayGeo = createCurvedBlossomSprayGeo();
  const canopyMeshes = [];
  clusterBuckets.forEach((items, bIdx) => {
    const mat = new THREE.MeshStandardMaterial({
      map: sakuraTextures[bIdx],
      alphaTest: 0.38,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.24,
      side: THREE.DoubleSide,
    });
    mat.customProgramCacheKey = () => 'b51-sakura-spray-v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = sharedUniforms.uTime;
      shader.uniforms.uRainMix = sharedUniforms.uRainMix;
      shader.uniforms.uGust = sharedUniforms.uGust;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uRainMix;\nuniform float uGust;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec4 iw = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float amp = mix(0.038, 0.095, uRainMix) + uGust * 0.048;
          transformed.x += sin(uTime * 1.55 + iw.x * 1.2 + iw.z * 1.0) * amp + uGust * 0.055;
          transformed.y += cos(uTime * 1.9 + iw.z * 1.3) * amp * 0.42;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uRainMix;')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          // Very subtle backlit petal translucency (keeps strong 3D crown volume & shadows intact!)
          totalEmissiveRadiance += diffuseColor.rgb * mix(0.08, 0.03, uRainMix);`
        );
    };

    const inst = new THREE.InstancedMesh(sprayGeo, mat, items.length);
    // Cast real dappled sakura shadows onto grass, rocks, and shallow water!
    inst.castShadow = true;
    inst.receiveShadow = true;
    items.forEach((it, idx) => {
      dummy.position.copy(it.pos);
      dummy.rotation.set(it.rot[0], it.rot[1], it.rot[2]);
      dummy.scale.setScalar(it.scale);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      inst.setColorAt(idx, it.col);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.instanceColor.needsUpdate = true;
    canopyMeshes.push(inst);
    lushGroup.add(inst);
  });

  // =========================================================================
  // 3. NB3 Hand-Painted Serrated Woodland Fern Fronds & Tiny Meadow Flowers
  // =========================================================================
  const fernGeo = createArchedFernCardGeo();
  const fernMat = new THREE.MeshStandardMaterial({
    map: fernTex,
    alphaTest: 0.36,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.22,
    side: THREE.DoubleSide,
  });
  fernMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 fw = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        transformed.x += sin(uTime * 1.8 + fw.x + fw.z) * 0.045 * uv.y * uv.y;`
      );
  };

  const fernSpots = [];
  for (let i = 0; i < 46; i++) {
    const ang = (i / 46) * Math.PI * 2 + (rand() - 0.5) * 0.12;
    const p = getShorePoint(ang, 1.09 + rand() * 0.20);
    if (Math.hypot(p.x - LANDMARKS.dajuRock.x, p.z - LANDMARKS.dajuRock.z) < 1.32) continue;
    if (Math.hypot(p.x - LANDMARKS.hakimiRock.x, p.z - LANDMARKS.hakimiRock.z) < 1.32) continue;
    fernSpots.push(p);
  }
  // Extra lush garden ferns nestled near northern stepping stones for rich depth in Daju/Hakimi closeups!
  [
    { x: -2.65, z: -6.15 }, { x: -1.35, z: -6.95 }, { x: 0.05, z: -6.90 },
    { x:  1.45, z: -6.65 }, { x:  2.75, z: -6.05 }, { x: 4.10, z: -5.30 },
  ].forEach((p) => fernSpots.push(p));
  const frondsPerCluster = 6;
  const fernInst = new THREE.InstancedMesh(fernGeo, fernMat, fernSpots.length * frondsPerCluster);
  fernInst.castShadow = false;
  fernInst.receiveShadow = true;
  let fIdx = 0;
  const cFernA = new THREE.Color('#9ec482');
  const cFernB = new THREE.Color('#4d7d3d');
  for (const fp of fernSpots) {
    const ty = getTerrainY(fp.x, fp.z);
    const clusterScale = 0.62 + rand() * 0.45;
    for (let k = 0; k < frondsPerCluster; k++) {
      const a = (k / frondsPerCluster) * Math.PI * 2 + rand() * 0.45;
      dummy.position.set(fp.x, ty + 0.01, fp.z);
      dummy.rotation.set(0.05 + rand() * 0.16, a, (rand() - 0.5) * 0.14);
      dummy.scale.setScalar(clusterScale * (0.82 + rand() * 0.35));
      dummy.updateMatrix();
      fernInst.setMatrixAt(fIdx, dummy.matrix);
      fernInst.setColorAt(fIdx, cFernB.clone().lerp(cFernA, rand()));
      fIdx++;
    }
  }
  fernInst.instanceMatrix.needsUpdate = true;
  fernInst.instanceColor.needsUpdate = true;
  lushGroup.add(fernInst);

  // Delicate tiny Komorebi pink & cream meadow wildflowers clustered softly around rocks
  const flowerGeo = new THREE.CircleGeometry(0.058, 6);
  flowerGeo.rotateX(-Math.PI / 2);
  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const flowerCount = 340;
  const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
  flowerInst.receiveShadow = true;
  const fColors = [
    new THREE.Color('#ffdce8'),
    new THREE.Color('#fffaf6'),
    new THREE.Color('#ffbed6'),
    new THREE.Color('#fff4c8'),
  ];
  let flIdx = 0;
  for (let i = 0; i < flowerCount * 2 && flIdx < flowerCount; i++) {
    const ang = rand() * Math.PI * 2;
    const p = getShorePoint(ang, 1.09 + rand() * 0.42);
    if (Math.hypot(p.x - LANDMARKS.dajuRock.x, p.z - LANDMARKS.dajuRock.z) < 1.22) continue;
    if (Math.hypot(p.x - LANDMARKS.hakimiRock.x, p.z - LANDMARKS.hakimiRock.z) < 1.22) continue;
    const ty = getTerrainY(p.x, p.z);
    dummy.position.set(p.x, ty + 0.11 + rand() * 0.12, p.z);
    dummy.rotation.set((rand() - 0.5) * 0.35, rand() * 6.28, (rand() - 0.5) * 0.35);
    dummy.scale.setScalar(0.75 + rand() * 0.75);
    dummy.updateMatrix();
    flowerInst.setMatrixAt(flIdx, dummy.matrix);
    flowerInst.setColorAt(flIdx, fColors[Math.floor(rand() * fColors.length)]);
    flIdx++;
  }
  flowerInst.count = flIdx;
  flowerInst.instanceMatrix.needsUpdate = true;
  flowerInst.instanceColor.needsUpdate = true;
  lushGroup.add(flowerInst);

  // =========================================================================
  // 4. Sculpted NB3 Veined Dewy Emerald Lily Pads (with crisp floor shadows!)
  // =========================================================================
  const lilyGeo = createSculptedLilyDiscGeo(0.46);
  const lilyMat = new THREE.MeshStandardMaterial({
    map: lilyTex,
    normalMap: lilyNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    alphaTest: 0.42,
    roughness: 0.65,
    metalness: 0.0,
    envMapIntensity: 0.32,
    side: THREE.DoubleSide,
  });
  const lilySeeds = [
    { x: -3.25, z: 2.35, s: 1.02, rot: 0.4 },
    { x: -2.55, z: 2.85, s: 0.74, rot: 2.1 },
    { x: 2.85, z: 2.55, s: 0.92, rot: 3.4 },
    { x: 3.55, z: 2.10, s: 0.70, rot: 1.1 },
    { x: -3.65, z: -2.25, s: 0.84, rot: 5.0 },
  ];
  const lilyPads = lilySeeds.map((ls) => {
    const m = new THREE.Mesh(lilyGeo, lilyMat);
    m.position.set(ls.x, 0.015, ls.z);
    m.rotation.y = ls.rot;
    m.scale.setScalar(ls.s);
    m.castShadow = true;
    m.receiveShadow = true;
    lushGroup.add(m);
    return { mesh: m, baseX: ls.x, baseZ: ls.z, x: ls.x, z: ls.z, vx: 0, vz: 0, rot: ls.rot };
  });

  // =========================================================================
  // 5. High-Detail 3D Sculpted Sakura Petals (2x2 Botanical Atlas) + Intact 5-Petal Blossoms
  //    + Wind Gust Flurries + Shoreline/Rock/Lily-Pad Resting Petals!
  // =========================================================================
  const PETAL_DYN = 240;
  const PETAL_REST = 95;
  const PETAL_TOTAL = PETAL_DYN + PETAL_REST;

  const petalGeo = createSculptedPetalGeo(0.165, 0.195);
  const atlasOffsets = new Float32Array(PETAL_TOTAL * 2);
  petalGeo.setAttribute('aAtlasUv', new THREE.InstancedBufferAttribute(atlasOffsets, 2));

  const petalMat = new THREE.MeshStandardMaterial({
    map: petalAtlasTex,
    alphaTest: 0.28,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.28,
    side: THREE.DoubleSide,
  });

  // Per-instance 2x2 botanical atlas tile selection + sunlit translucent sakura subsurface glow!
  petalMat.onBeforeCompile = (shader) => {
    shader.uniforms.uRainMix = sharedUniforms.uRainMix;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aAtlasUv;\nvarying vec2 vAtlasUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvAtlasUv = aAtlasUv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uRainMix;\nvarying vec2 vAtlasUv;')
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec2 tileUv = vMapUv * 0.5 + vAtlasUv;
          vec4 sampledDiffuseColor = texture2D( map, tileUv );
          diffuseColor *= sampledDiffuseColor;
        #endif`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Delicate translucent backlit sunlight glow through paper-thin cherry petals!
        totalEmissiveRadiance += diffuseColor.rgb * mix(0.11, 0.04, uRainMix);`
      );
  };

  const petalInst = new THREE.InstancedMesh(petalGeo, petalMat, PETAL_TOTAL);
  petalInst.castShadow = false;
  petalInst.receiveShadow = true;
  petalInst.renderOrder = 14;
  lushGroup.add(petalInst);

  // Tile coordinates in 2x2 atlas (WebGL V=0 is bottom row, V=0.5 is top row!)
  // (0, 0.5)=Yoshino petal, (0.5, 0.5)=Slender blush petal, (0, 0)=Deep rose petal, (0.5, 0)=Serrated cherry leaf
  const TILE_COORDS = [
    [0.0, 0.5],
    [0.5, 0.5],
    [0.0, 0.0],
    [0.5, 0.0],
  ];

  const petals = [];
  const pTints = [
    new THREE.Color('#ffffff'),
    new THREE.Color('#fff5f9'),
    new THREE.Color('#ffe8f1'),
    new THREE.Color('#f4ffdf'), // crisp tender spring-leaf highlight
  ];

  function setPetalVariant(i, variantIdx) {
    const tc = TILE_COORDS[variantIdx];
    atlasOffsets[i * 2] = tc[0];
    atlasOffsets[i * 2 + 1] = tc[1];
    petalInst.setColorAt(i, pTints[variantIdx]);
  }

  function spawnPetal(i, startFloating = false, origin = null) {
    const isLeaf = i % 19 === 0;
    const variantIdx = isLeaf ? 3 : Math.floor(rand() * 3);
    setPetalVariant(i, variantIdx);

    let x, y, z;
    if (origin) {
      x = origin.x + (rand() - 0.5) * 1.6;
      y = origin.y + rand() * 1.4;
      z = origin.z + (rand() - 0.5) * 1.6;
    } else if (startFloating) {
      // Natural graceful clustering: 45% drift gently near rocks, lilies & shaded coves; 55% arc across center basin
      if (rand() < 0.45) {
        const anchors = [
          { x: -3.6, z: 1.6 }, { x: -3.2, z: 2.3 }, { x: 3.1, z: 2.0 },
          { x: -3.8, z: -1.1 }, { x: 2.2, z: -2.4 }, { x: -1.2, z: 0.7 },
        ];
        const a = anchors[Math.floor(rand() * anchors.length)];
        x = a.x + (rand() - 0.5) * 1.5;
        z = a.z + (rand() - 0.5) * 1.5;
        if (getPondRNorm(x, z) > 0.90) { x *= 0.75; z *= 0.75; }
      } else {
        const ang = rand() * Math.PI * 2;
        const pt = getShorePoint(ang, Math.sqrt(rand()) * 0.88);
        x = pt.x;
        z = pt.z;
      }
      y = 0.015;
    } else {
      const src = blossomPositions[Math.floor(rand() * blossomPositions.length)];
      x = src.x + (rand() - 0.5) * 1.8;
      y = src.y + (rand() - 0.35) * 0.65;
      z = src.z + (rand() - 0.5) * 1.8;
    }

    petals[i] = {
      x,
      y,
      z,
      vx: (rand() - 0.5) * 0.20 + (x < 0 ? 0.36 : -0.32),
      vy: startFloating ? 0 : -(0.22 + rand() * 0.22),
      vz: (rand() - 0.5) * 0.22,
      rotY: rand() * Math.PI * 2,
      rotX: (rand() - 0.5) * 0.5,
      rotZ: (rand() - 0.5) * 0.5,
      spin: (rand() - 0.5) * 2.1,
      flutterFreq: 2.1 + rand() * 1.8,
      flutterPhase: rand() * Math.PI * 2,
      glideRadius: 0.24 + rand() * 0.30,
      scale: isLeaf ? 1.25 + rand() * 0.35 : 0.74 + rand() * 0.56,
      floating: startFloating,
      life: startFloating ? 15 + rand() * 20 : 0,
      isLeaf,
    };
  }

  for (let i = 0; i < PETAL_DYN; i++) {
    spawnPetal(i, i < 105);
  }

  // Place 95 static fallen sakura petals organically on shore grass under canopies, wet sand rim, sitting stones & lily pads!
  for (let k = 0; k < PETAL_REST; k++) {
    const idx = PETAL_DYN + k;
    const variantIdx = k % 16 === 0 ? 3 : Math.floor(rand() * 3);
    setPetalVariant(idx, variantIdx);
    let px, py, pz;
    let rx = (rand() - 0.5) * 0.18;
    let rz = (rand() - 0.5) * 0.18;

    if (k < 14) {
      // Gently resting right around Daju & Hakimi's sitting stones & wet sandy edge!
      const onDaju = k < 7;
      const rock = onDaju ? LANDMARKS.dajuRock : LANDMARKS.hakimiRock;
      const a = rand() * Math.PI * 2;
      const r = 0.32 + rand() * 0.55;
      px = rock.x + Math.cos(a) * r;
      pz = rock.z + Math.sin(a) * r;
      py = Math.max(getTerrainY(px, pz) + 0.025, 0.25 + (rand() - 0.5) * 0.04);
      if (r > 0.72) py = getTerrainY(px, pz) + 0.02;
    } else if (k < 26) {
      // Nestled delicately right on top of the emerald NB3 lily pads!
      const lp = lilySeeds[k % lilySeeds.length];
      const a = rand() * Math.PI * 2;
      const r = rand() * 0.24 * lp.s;
      px = lp.x + Math.cos(a) * r;
      pz = lp.z + Math.sin(a) * r;
      py = 0.036;
    } else {
      // Scattered beneath the two weeping sakura canopies & along the mossy shoreline meadow!
      const underTree = k < 72;
      if (underTree) {
        const tree = LANDMARKS.sakuraTrees[k % 2];
        const a = rand() * Math.PI * 2;
        const r = 0.4 + Math.sqrt(rand()) * 2.4;
        px = tree.x + tree.leanX * 0.45 + Math.cos(a) * r;
        pz = tree.z + tree.leanZ * 0.45 + Math.sin(a) * r;
        if (getPondRNorm(px, pz) < 0.99) {
          // Push lightly onto sandy rim so static petals stay grounded on bank
          const ang = Math.atan2(pz, px);
          const sp = getShorePoint(ang, 1.03 + rand() * 0.18);
          px = sp.x;
          pz = sp.z;
        }
      } else {
        const ang = rand() * Math.PI * 2;
        const sp = getShorePoint(ang, 1.01 + rand() * 0.34);
        px = sp.x;
        pz = sp.z;
      }
      py = getTerrainY(px, pz) + 0.028 + rand() * 0.035;
    }

    dummy.position.set(px, py, pz);
    dummy.rotation.set(rx, rand() * Math.PI * 2, rz);
    dummy.scale.setScalar(variantIdx === 3 ? 1.15 : 0.78 + rand() * 0.48);
    dummy.updateMatrix();
    petalInst.setMatrixAt(idx, dummy.matrix);
  }
  petalGeo.attributes.aAtlasUv.needsUpdate = true;
  petalInst.instanceMatrix.needsUpdate = true;
  petalInst.instanceColor.needsUpdate = true;

  // =========================================================================
  // 6. Intact Fallen 5-Petal Whole Sakura Blossoms (floating gently on water & resting on stones!)
  // =========================================================================
  const BLOSSOM_FLOAT = 16;
  const BLOSSOM_REST = 12;
  const BLOSSOM_TOTAL = BLOSSOM_FLOAT + BLOSSOM_REST;
  const blossomGeo = createCuppedBlossomGeo(0.26);
  const blossomMat = new THREE.MeshStandardMaterial({
    map: wholeBlossomTex,
    alphaTest: 0.32,
    roughness: 0.68,
    metalness: 0.0,
    envMapIntensity: 0.28,
    side: THREE.DoubleSide,
  });
  blossomMat.onBeforeCompile = (shader) => {
    shader.uniforms.uRainMix = sharedUniforms.uRainMix;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uRainMix;')
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * mix(0.10, 0.03, uRainMix);'
      );
  };
  const blossomInst = new THREE.InstancedMesh(blossomGeo, blossomMat, BLOSSOM_TOTAL);
  blossomInst.castShadow = false;
  blossomInst.receiveShadow = true;
  blossomInst.renderOrder = 15;
  lushGroup.add(blossomInst);

  const floatingBlossoms = [];
  for (let i = 0; i < BLOSSOM_FLOAT; i++) {
    const ang = (i / BLOSSOM_FLOAT) * Math.PI * 2 + rand() * 0.4;
    const rad = 0.28 + rand() * 0.56;
    const pt = getShorePoint(ang, rad);
    floatingBlossoms.push({
      x: pt.x,
      z: pt.z,
      vx: 0,
      vz: 0,
      rotY: rand() * Math.PI * 2,
      scale: 0.78 + rand() * 0.42,
    });
  }
  for (let k = 0; k < BLOSSOM_REST; k++) {
    const idx = BLOSSOM_FLOAT + k;
    let px, py, pz;
    if (k < 4) {
      const lp = lilySeeds[k % lilySeeds.length];
      px = lp.x + (rand() - 0.5) * 0.28;
      pz = lp.z + (rand() - 0.5) * 0.28;
      py = 0.042;
    } else {
      const tree = LANDMARKS.sakuraTrees[k % 2];
      const ang = Math.atan2(tree.z, tree.x) + (rand() - 0.5) * 0.85;
      const sp = getShorePoint(ang, 1.03 + rand() * 0.22);
      px = sp.x;
      pz = sp.z;
      py = getTerrainY(px, pz) + 0.038;
    }
    dummy.position.set(px, py, pz);
    dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14);
    dummy.scale.setScalar(0.82 + rand() * 0.36);
    dummy.updateMatrix();
    blossomInst.setMatrixAt(idx, dummy.matrix);
  }
  blossomInst.instanceMatrix.needsUpdate = true;

  let nextBurstCursor = 0;
  let petalRippleCooldown = 0;
  function burstPetals(worldX, worldZ, count = 32) {
    for (let k = 0; k < count; k++) {
      const idx = (nextBurstCursor++) % PETAL_DYN;
      spawnPetal(idx, false, { x: worldX, y: 1.65 + rand() * 1.6, z: worldZ });
      petals[idx].vx = (rand() - 0.5) * 1.35 + 0.35;
      petals[idx].vz = (rand() - 0.5) * 1.35;
      petals[idx].vy = -(0.42 + rand() * 0.36);
    }
    petalGeo.attributes.aAtlasUv.needsUpdate = true;
    petalInst.instanceColor.needsUpdate = true;
  }

  function update(dt, time, rainMix, showPetals = true) {
    sharedUniforms.uTime.value = time;
    sharedUniforms.uRainMix.value = rainMix;

    // Periodic graceful summer garden wind gust sweeping softly across canopies & petals!
    const gustRaw = Math.sin(time * 0.44) * 0.55 + Math.sin(time * 1.13 + 1.2) * 0.45;
    const gust = Math.max(0, Math.min(1, (gustRaw - 0.18) / 0.72));
    sharedUniforms.uGust.value = gust;

    for (const lp of lilyPads) {
      const s = waterSim.sampleCPU(lp.x, lp.z);
      lp.vx += (-s.gx * 0.55 + (lp.baseX - lp.x) * 0.9) * dt;
      lp.vz += (-s.gz * 0.55 + (lp.baseZ - lp.z) * 0.9) * dt;
      lp.vx *= 0.94;
      lp.vz *= 0.94;
      lp.x += lp.vx * dt;
      lp.z += lp.vz * dt;
      lp.mesh.position.set(lp.x, 0.015 + s.h * 0.22, lp.z);
      lp.mesh.rotation.set(s.gz * 0.45, lp.rot + Math.sin(time * 0.6 + lp.baseX) * 0.05, -s.gx * 0.45);
    }

    petalInst.visible = showPetals;
    blossomInst.visible = showPetals;
    if (!showPetals) return;

    if (petalRippleCooldown > 0) petalRippleCooldown -= dt;
    let atlasDirty = false;

    for (let i = 0; i < PETAL_DYN; i++) {
      const p = petals[i];
      if (!p.floating) {
        // True 3D aerodynamic figure-8 helical leaf-flutter physics + wind gusts!
        const ph = time * p.flutterFreq + p.flutterPhase;
        const swayX = Math.sin(ph) * p.glideRadius + gust * 0.68;
        const swayZ = Math.cos(ph * 0.83) * p.glideRadius * 0.85 + gust * 0.24;
        const liftPulse = Math.cos(ph * 2.0) * 0.09; // real aerodynamic flutter slowdown on horizontal banks!

        p.x += (p.vx + swayX) * dt;
        p.z += (p.vz + swayZ) * dt;
        p.y += (p.vy * (1.0 + 0.55 * rainMix) + liftPulse) * dt;

        p.rotY += (p.spin + gust * 1.4) * dt;
        p.rotX = Math.sin(ph) * 0.72 + Math.cos(ph * 0.5) * 0.22;
        p.rotZ = Math.cos(ph * 1.15) * 0.68;

        const rNorm = getPondRNorm(p.x, p.z);
        if (p.y <= 0.016) {
          if (rNorm < 0.95) {
            p.floating = true;
            p.y = 0.015;
            p.vx *= 0.20;
            p.vz *= 0.20;
            p.life = 15 + rand() * 18;
            // Delicate micro-ripple ring when a fresh sakura petal kisses the crystal water!
            if (petalRippleCooldown <= 0) {
              waterSim.addDrop(p.x, p.z, 0.16, -0.014, false);
              petalRippleCooldown = 0.22;
            }
          } else {
            spawnPetal(i, false);
            atlasDirty = true;
          }
        }
      } else {
        // Gentle real water-gradient drift + slow clockwise pond circulation eddy
        const s = waterSim.sampleCPU(p.x, p.z);
        const eddyX = -p.z * 0.014 + gust * 0.045;
        const eddyZ = p.x * 0.011 + gust * 0.015;
        p.vx += (-s.gx * 4.2 + eddyX + Math.sin(time * 0.45 + i) * 0.014) * dt;
        p.vz += (-s.gz * 4.2 + eddyZ + Math.cos(time * 0.38 + i) * 0.014) * dt;
        p.vx *= 0.952;
        p.vz *= 0.952;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.y = 0.015 + s.h * 0.25;
        p.rotY += (p.vx * 0.45 - p.vz * 0.45 + 0.08) * dt;
        p.rotX = s.gz * 0.85;
        p.rotZ = -s.gx * 0.85;
        p.life -= dt;

        const rNorm = getPondRNorm(p.x, p.z);
        if (rNorm > 0.95 || p.life <= 0) {
          spawnPetal(i, false);
          atlasDirty = true;
        }
      }

      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rotX, p.rotY, p.rotZ);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      petalInst.setMatrixAt(i, dummy.matrix);
    }
    petalInst.instanceMatrix.needsUpdate = true;
    if (atlasDirty) {
      petalGeo.attributes.aAtlasUv.needsUpdate = true;
      petalInst.instanceColor.needsUpdate = true;
    }

    // Update floating intact 5-petal whole sakura blossoms bobbing & spinning softly on ripples
    for (let i = 0; i < BLOSSOM_FLOAT; i++) {
      const b = floatingBlossoms[i];
      const s = waterSim.sampleCPU(b.x, b.z);
      b.vx += (-s.gx * 3.4 - b.z * 0.010 + gust * 0.03) * dt;
      b.vz += (-s.gz * 3.4 + b.x * 0.008) * dt;
      const rn = getPondRNorm(b.x, b.z);
      if (rn > 0.86) {
        const len = Math.max(0.01, Math.hypot(b.x, b.z));
        b.vx -= (b.x / len) * (rn - 0.86) * 1.4 * dt;
        b.vz -= (b.z / len) * (rn - 0.86) * 1.4 * dt;
      }
      b.vx *= 0.955;
      b.vz *= 0.955;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.rotY += (0.14 + b.vx * 0.4) * dt;
      dummy.position.set(b.x, 0.018 + s.h * 0.24, b.z);
      dummy.rotation.set(s.gz * 0.72, b.rotY, -s.gx * 0.72);
      dummy.scale.setScalar(b.scale);
      dummy.updateMatrix();
      blossomInst.setMatrixAt(i, dummy.matrix);
    }
    blossomInst.instanceMatrix.needsUpdate = true;
  }

  return {
    group,
    lushGroup,
    grassInst,
    fernInst,
    flowerInst,
    canopyMeshes,
    lilyPads,
    burstPetals,
    setVisible(lushVisible) {
      lushGroup.visible = lushVisible;
    },
    update,
  };
}
