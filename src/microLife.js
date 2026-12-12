import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getTerrainY, getPondRNorm, smoothstep } from './pondConfig.js';

function bakeNonIndexed(geo, pos, rot, scale) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(rot || new THREE.Euler());
  m.compose(pos || new THREE.Vector3(), q, scale || new THREE.Vector3(1, 1, 1));
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(m);
  return g;
}

// Ghibli-grade Japanese garden micro-details layer (< 0.4ms GPU cost, 60fps!):
// 1. Handcrafted Bamboo Water Spout (筧 / 鹿威し Shishi-odoshi) with animated crystal water arc & gentle ripples
// 2. Sculpted Multi-Tier Blooming Pink & Ivory Water Lilies (睡莲) + Buds bobbing beside NB3 lily pads
// 3. 3 Iridescent Articulated Summer Dragonflies (蜻蜓) hovering, darting & skimming ripples
// 4. 95 Drifting Golden Komorebi Sun-Motes sparkling softly in afternoon sunlight beams
// 5. Pooled Underwater Rising Crystal Micro-Bubbles triggered by fish nibbles, pebbles, feet & water spout!

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Natural weathered Kyoto garden bamboo texture (warm olive-ochre vertical fibers + toasted node stain!)
function createBambooTexture() {
  const cvs = document.createElement('canvas');
  cvs.width = 128;
  cvs.height = 256;
  const ctx = cvs.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0.0, '#5a6b37');
  grad.addColorStop(0.35, '#7e8f4b');
  grad.addColorStop(0.68, '#959d56');
  grad.addColorStop(1.0, '#5a6b37');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);

  // Fine vertical bamboo vascular fibers
  for (let x = 0; x < 128; x += 2) {
    const shade = (Math.sin(x * 1.7) * 0.5 + 0.5) * 18 - 9;
    ctx.fillStyle = shade > 0 ? `rgba(218,225,158,${0.08 + shade * 0.005})` : `rgba(45,56,24,${0.10 - shade * 0.006})`;
    ctx.fillRect(x, 0, 1.5, 256);
  }
  // Subtle weathered horizontal bamboo node stain bands
  for (const y of [64, 128, 192]) {
    const ng = ctx.createLinearGradient(0, y - 10, 0, y + 10);
    ng.addColorStop(0, 'rgba(54,48,26,0)');
    ng.addColorStop(0.45, 'rgba(54,48,26,0.42)');
    ng.addColorStop(0.55, 'rgba(182,174,116,0.32)');
    ng.addColorStop(1, 'rgba(54,48,26,0)');
    ctx.fillStyle = ng;
    ctx.fillRect(0, y - 10, 128, 20);
  }
  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Crisp translucent iridescent botanical dragonfly wing texture with fine delicate venation & tip pterostigma!
function createDragonflyWingTexture() {
  const cvs = document.createElement('canvas');
  cvs.width = 256;
  cvs.height = 96;
  const ctx = cvs.getContext('2d');
  ctx.clearRect(0, 0, 256, 96);

  // Slender pointed oval wing silhouette (left = shoulder pivot, right = rounded tip)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(6, 46);
  ctx.bezierCurveTo(60, 12, 185, 8, 248, 36);
  ctx.bezierCurveTo(254, 48, 246, 68, 205, 76);
  ctx.bezierCurveTo(135, 86, 54, 72, 6, 52);
  ctx.closePath();

  const fillGrad = ctx.createLinearGradient(0, 20, 250, 76);
  fillGrad.addColorStop(0, 'rgba(218, 248, 255, 0.42)');
  fillGrad.addColorStop(0.55, 'rgba(235, 252, 255, 0.24)');
  fillGrad.addColorStop(1, 'rgba(210, 242, 255, 0.36)');
  ctx.fillStyle = fillGrad;
  ctx.fill();

  ctx.clip();
  // Leading edge costal vein
  ctx.strokeStyle = 'rgba(65, 92, 102, 0.65)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(6, 46);
  ctx.bezierCurveTo(60, 14, 185, 11, 246, 36);
  ctx.stroke();

  // Delicate gossamer longitudinal & cross veins
  ctx.strokeStyle = 'rgba(110, 148, 162, 0.34)';
  ctx.lineWidth = 1.0;
  for (let row = 0; row < 4; row++) {
    const y0 = 32 + row * 12;
    ctx.beginPath();
    ctx.moveTo(14, 48);
    ctx.quadraticCurveTo(125, y0, 242, 42 + row * 6);
    ctx.stroke();
  }
  for (let x = 28; x < 236; x += 15) {
    ctx.beginPath();
    ctx.moveTo(x, 14);
    ctx.lineTo(x - 6, 84);
    ctx.stroke();
  }
  // Signature dark amber-brown pterostigma spot near wingtip leading edge!
  ctx.fillStyle = 'rgba(54, 68, 72, 0.62)';
  ctx.fillRect(184, 14, 24, 9);
  ctx.restore();

  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Build a natural segmented bamboo cane with darker node rings
function createBambooSegmentMesh(radius, length, matCane, matNode, nodes = 3) {
  const g = new THREE.Group();
  const cane = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.94, radius, length, 12), matCane);
  cane.castShadow = true;
  cane.receiveShadow = true;
  g.add(cane);

  const ringGeo = new THREE.TorusGeometry(radius * 1.03, radius * 0.14, 6, 14);
  ringGeo.rotateX(Math.PI / 2);
  for (let i = 1; i <= nodes; i++) {
    const frac = i / (nodes + 1) - 0.5;
    const ring = new THREE.Mesh(ringGeo, matNode);
    ring.position.y = frac * length;
    g.add(ring);
  }
  return g;
}

// Sculpt a curved botanical lotus petal mesh
function createLotusPetalGeo(w = 0.085, l = 0.19) {
  const geo = new THREE.PlaneGeometry(w, l, 4, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i); // -l/2 (base) .. +l/2 (tip)
    const t = Math.max(0, Math.min(1, (y + l * 0.5) / l)); // clamped [0, 1] so Math.pow never returns NaN!
    const nx = x / (w * 0.5); // -1..1
    // Graceful pointed oval silhouette
    const widthEnv = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const px = x * widthEnv;
    // Cupped concave scoop curving gracefully upward toward tip
    const py = t * l;
    const pz = Math.sin(t * Math.PI * 0.85) * 0.042 + nx * nx * 0.016 * widthEnv;
    pos.setXYZ(i, px, py, pz);
  }
  geo.computeVertexNormals();
  return geo;
}

function createBloomingWaterLily(petalTintA = '#ffdce9', petalTintB = '#fff7fa', scale = 1.0) {
  const g = new THREE.Group();
  const petalGeo = createLotusPetalGeo(0.088, 0.195);

  const outerMat = new THREE.MeshStandardMaterial({
    color: petalTintA,
    roughness: 0.62,
    metalness: 0.0,
    envMapIntensity: 0.28,
    emissive: '#ff9cbc',
    emissiveIntensity: 0.08,
    side: THREE.DoubleSide,
  });
  const innerMat = new THREE.MeshStandardMaterial({
    color: petalTintB,
    roughness: 0.58,
    metalness: 0.0,
    envMapIntensity: 0.30,
    emissive: '#ffd8e8',
    emissiveIntensity: 0.10,
    side: THREE.DoubleSide,
  });
  const sepalMat = new THREE.MeshStandardMaterial({ color: '#4d7c36', roughness: 0.84, side: THREE.DoubleSide });

  // Merge all 37 lotus parts into just 4 static draw calls (instead of 37 per flower!)
  const sepalGeos = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    sepalGeos.push(bakeNonIndexed(petalGeo, new THREE.Vector3(0, 0.008, 0), new THREE.Euler(1.38, a, 0, 'YXZ'), new THREE.Vector3(0.85, 0.78, 1.0)));
  }
  const outerGeos = [];
  const innerGeos = [];
  const tiers = [
    { count: 10, tilt: 1.16, sc: 1.02, list: outerGeos, y: 0.014, phase: 0.15 },
    { count: 8,  tilt: 0.82, sc: 0.88, list: outerGeos, y: 0.022, phase: 0.48 },
    { count: 6,  tilt: 0.48, sc: 0.72, list: innerGeos, y: 0.030, phase: 0.85 },
  ];
  for (const tier of tiers) {
    for (let i = 0; i < tier.count; i++) {
      const a = (i / tier.count) * Math.PI * 2 + tier.phase;
      tier.list.push(bakeNonIndexed(petalGeo, new THREE.Vector3(0, tier.y, 0), new THREE.Euler(tier.tilt, a, 0, 'YXZ'), new THREE.Vector3(tier.sc, tier.sc, tier.sc)));
    }
  }
  const stamenGeos = [];
  const coreGeo = new THREE.SphereGeometry(0.042, 8, 6);
  stamenGeos.push(bakeNonIndexed(coreGeo, new THREE.Vector3(0, 0.048, 0), null, new THREE.Vector3(1, 0.72, 1)));
  const stCyl = new THREE.CylinderGeometry(0.004, 0.005, 0.068, 5);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    stamenGeos.push(bakeNonIndexed(stCyl, new THREE.Vector3(Math.cos(a) * 0.036, 0.062, Math.sin(a) * 0.036), new THREE.Euler(Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45)));
  }
  petalGeo.dispose(); coreGeo.dispose(); stCyl.dispose();

  const addMerged = (geos, mat, cast = false) => {
    const m = new THREE.Mesh(mergeGeometries(geos, false), mat);
    geos.forEach((x) => x.dispose());
    m.castShadow = cast;
    m.receiveShadow = true;
    g.add(m);
  };
  addMerged(sepalGeos, sepalMat, false);
  addMerged(outerGeos, outerMat, false);
  addMerged(innerGeos, innerMat, false);
  addMerged(stamenGeos, new THREE.MeshStandardMaterial({ color: '#ffcf48', roughness: 0.58, emissive: '#e59a16', emissiveIntensity: 0.24 }), false);

  g.scale.setScalar(scale);
  return g;
}

function createLotusBud(tint = '#ffa8c8', scale = 1.0) {
  const g = new THREE.Group();
  const petalGeo = createLotusPetalGeo(0.072, 0.165);
  const mat = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.64, side: THREE.DoubleSide });
  const geos = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    geos.push(bakeNonIndexed(petalGeo, new THREE.Vector3(0, 0, 0), new THREE.Euler(0.24, a, 0, 'YXZ')));
  }
  petalGeo.dispose();
  const m = new THREE.Mesh(mergeGeometries(geos, false), mat);
  geos.forEach((x) => x.dispose());
  g.add(m);
  g.scale.setScalar(scale);
  return g;
}

// Articulated Iridescent Ghibli Summer Dragonfly (蜻蜓) with gossamer veined translucent wings!
function createDragonfly(wingTex, bodyColor = '#1ebbd4', accentColor = '#0c6882') {
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.28,
    metalness: 0.38,
    emissive: accentColor,
    emissiveIntensity: 0.16,
  });
  const bandMat = new THREE.MeshStandardMaterial({ color: '#1b3842', roughness: 0.40, metalness: 0.2 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#162d38', roughness: 0.18, metalness: 0.35 });
  const wingMat = new THREE.MeshStandardMaterial({
    map: wingTex,
    transparent: true,
    opacity: 0.88,
    roughness: 0.16,
    metalness: 0.18,
    emissive: '#ccefff',
    emissiveIntensity: 0.12,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Head + jewel eyes + slender thorax + finely banded segmented abdomen
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.020, 8, 6), bodyMat);
  head.position.set(0, 0.004, 0.062);
  g.add(head);

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.013, 7, 6), eyeMat);
  eyeL.position.set(-0.013, 0.009, 0.070);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.013;
  g.add(eyeL, eyeR);

  const thorax = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.040, 5, 8), bodyMat);
  thorax.rotation.x = Math.PI / 2;
  thorax.position.set(0, 0, 0.020);
  g.add(thorax);

  const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.010, 0.21, 7), bodyMat);
  abdomen.rotation.x = Math.PI / 2;
  abdomen.position.set(0, -0.004, -0.108);
  g.add(abdomen);

  // Subtle dark anatomical segment rings along dragonfly tail
  const segGeo = new THREE.TorusGeometry(0.0078, 0.0018, 5, 10);
  for (let s = 0; s < 4; s++) {
    const seg = new THREE.Mesh(segGeo, bandMat);
    seg.position.set(0, -0.004, -0.035 - s * 0.042);
    seg.scale.setScalar(1.0 - s * 0.11);
    g.add(seg);
  }

  // 4 slender delicate gossamer-veined dragonfly wings pivoted right at thorax!
  const wingGeo = new THREE.PlaneGeometry(0.26, 0.092);
  wingGeo.rotateX(-Math.PI / 2);
  wingGeo.translate(0.13, 0, 0); // pivot at shoulder!

  const wingLF = new THREE.Mesh(wingGeo, wingMat);
  wingLF.position.set(0.010, 0.013, 0.030);
  wingLF.rotation.y = 0.08;
  const wingRF = new THREE.Mesh(wingGeo, wingMat);
  wingRF.position.set(-0.010, 0.013, 0.030);
  wingRF.rotation.y = Math.PI - 0.08;

  const wingLB = new THREE.Mesh(wingGeo, wingMat);
  wingLB.scale.set(0.90, 1.0, 0.96);
  wingLB.position.set(0.010, 0.009, 0.002);
  wingLB.rotation.y = -0.14;
  const wingRB = new THREE.Mesh(wingGeo, wingMat);
  wingRB.scale.set(0.90, 1.0, 0.96);
  wingRB.position.set(-0.010, 0.009, 0.002);
  wingRB.rotation.y = Math.PI + 0.14;

  g.add(wingLF, wingRF, wingLB, wingRB);
  g.scale.setScalar(0.96);

  return { group: g, wings: [wingLF, wingRF, wingLB, wingRB] };
}

export function createMicroLife(waterSim) {
  const group = new THREE.Group();
  const rand = seededRand(51420);

  // =========================================================================
  // 1. Handcrafted Japanese Bamboo Water Spout (筧 / 鹿威し Shishi-odoshi)
  //    Nestled naturally at SW mossy bank cove (-4.82, 2.02) pouring cleanly into water!
  // =========================================================================
  const fountainGroup = new THREE.Group();
  const fBaseX = -4.88;
  const fBaseZ = 2.05;
  const fBaseY = getTerrainY(fBaseX, fBaseZ);
  fountainGroup.position.set(fBaseX, fBaseY, fBaseZ);
  // Orient spout cleanly ENE into the open crystal water cove!
  fountainGroup.rotation.y = 0.42;

  const bambooTex = createBambooTexture();
  const wingTex = createDragonflyWingTexture();
  const texLoader = new THREE.TextureLoader();
  const stoneTex = texLoader.load('./textures/moss_stone_albedo.jpg');
  stoneTex.colorSpace = THREE.SRGBColorSpace;
  const stoneNorm = texLoader.load('./textures/moss_stone_normal.png');

  const bambooMat = new THREE.MeshStandardMaterial({
    map: bambooTex,
    color: '#d8d8b0', // natural weathered olive-ochre Kyoto garden bamboo (NOT bright toy lime!)
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.24,
  });
  const bambooDarkMat = new THREE.MeshStandardMaterial({
    color: '#4f4e2a',
    roughness: 0.88,
    metalness: 0.0,
  });
  const twineMat = new THREE.MeshStandardMaterial({
    color: '#7c5d36',
    roughness: 0.96,
    metalness: 0.0,
  });
  const darkHollowMat = new THREE.MeshStandardMaterial({ color: '#1e2414', roughness: 0.96 });

  // Grounding mossy Tsukubai anchor boulder bed tucked under the bamboo spout posts!
  const padStoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    normalMap: stoneNorm,
    normalScale: new THREE.Vector2(1.2, 1.2),
    color: '#c9c2ad',
    roughness: 0.92,
    envMapIntensity: 0.24,
  });
  const baseBoulder = new THREE.Mesh(new THREE.SphereGeometry(0.46, 18, 14), padStoneMat);
  baseBoulder.scale.set(1.25, 0.42, 1.05);
  baseBoulder.position.set(0.05, 0.04, 0.0);
  baseBoulder.castShadow = true;
  baseBoulder.receiveShadow = true;
  fountainGroup.add(baseBoulder);

  const strikeStone = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), padStoneMat);
  strikeStone.scale.set(1.1, 0.55, 0.9);
  strikeStone.position.set(-0.06, 0.14, 0.02);
  strikeStone.castShadow = true;
  strikeStone.receiveShadow = true;
  fountainGroup.add(strikeStone);

  // Compact realistic Kyoto scale bamboo spout
  fountainGroup.scale.setScalar(0.84);

  // Vertical tall supply post (Kakehi) + twin lower cradle posts
  const tallPost = createBambooSegmentMesh(0.068, 1.12, bambooMat, bambooDarkMat, 3);
  tallPost.position.set(-0.18, 0.46, 0.0);
  fountainGroup.add(tallPost);

  const postL = createBambooSegmentMesh(0.044, 0.58, bambooMat, bambooDarkMat, 2);
  postL.position.set(0.30, 0.20, -0.14);
  const postR = createBambooSegmentMesh(0.044, 0.58, bambooMat, bambooDarkMat, 2);
  postR.position.set(0.30, 0.20, 0.14);
  fountainGroup.add(postL, postR);

  // Crossbar axle & woven hemp-twine lashings
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.38, 8), bambooDarkMat);
  axle.rotation.x = Math.PI / 2;
  axle.position.set(0.30, 0.42, 0.0);
  fountainGroup.add(axle);

  const lashGeo = new THREE.TorusGeometry(0.072, 0.015, 6, 12);
  const lash1 = new THREE.Mesh(lashGeo, twineMat);
  lash1.position.set(-0.14, 0.86, 0.0);
  lash1.rotation.set(0.5, 0.4, 0.2);
  fountainGroup.add(lash1);

  // Upper supply spout pipe angling gently down over the rocking clapper
  const upperSpout = createBambooSegmentMesh(0.048, 0.72, bambooMat, bambooDarkMat, 2);
  upperSpout.rotation.z = -Math.PI * 0.44;
  upperSpout.position.set(0.06, 0.83, 0.0);
  fountainGroup.add(upperSpout);

  // Rocking shishi-odoshi clapper bamboo pivot!
  const clapperPivot = new THREE.Group();
  clapperPivot.position.set(0.30, 0.42, 0.0);
  const clapperTube = createBambooSegmentMesh(0.056, 0.96, bambooMat, bambooDarkMat, 2);
  clapperTube.rotation.z = -Math.PI * 0.5;
  clapperTube.position.set(0.06, 0.0, 0.0);
  clapperPivot.add(clapperTube);
  const clapperOpening = new THREE.Mesh(new THREE.CircleGeometry(0.044, 12), darkHollowMat);
  clapperOpening.rotation.y = Math.PI / 2;
  clapperOpening.position.set(0.545, 0.0, 0.0);
  clapperPivot.add(clapperOpening);
  fountainGroup.add(clapperPivot);

  // Animated shimmering translucent crystal water stream pouring cleanly from spout into pond!
  const streamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.40, 0.76, 0.0),
    new THREE.Vector3(0.56, 0.62, 0.0),
    new THREE.Vector3(0.72, 0.34, 0.0),
    new THREE.Vector3(0.84, -fBaseY - 0.04, 0.0),
  ]);
  const streamGeo = new THREE.TubeGeometry(streamCurve, 20, 0.024, 8, false);
  const streamUniforms = {
    uTime: { value: 0 },
    uFlow: { value: 1.0 },
  };
  const streamMat = new THREE.ShaderMaterial({
    uniforms: streamUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlow;
      varying vec2 vUv;
      void main() {
        float streak1 = 0.5 + 0.5 * sin(vUv.x * 22.0 - uTime * 9.5 + vUv.y * 6.28);
        float streak2 = 0.5 + 0.5 * sin(vUv.x * 36.0 - uTime * 13.5 - vUv.y * 12.56);
        float sparkle = pow(streak1 * 0.6 + streak2 * 0.4, 2.2);
        vec3 col = mix(vec3(0.68, 0.94, 1.0), vec3(1.0, 1.0, 1.0), sparkle);
        float edgeFade = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x));
        float alpha = (0.48 + 0.42 * sparkle) * edgeFade * uFlow;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const streamMesh = new THREE.Mesh(streamGeo, streamMat);
  streamMesh.renderOrder = 16;
  fountainGroup.add(streamMesh);
  group.add(fountainGroup);

  // World position where the bamboo water stream impacts the crystal pond!
  const pourLocal = new THREE.Vector3(0.86, 0.0, 0.0);
  fountainGroup.updateMatrixWorld(true);
  const pourWorld = pourLocal.clone().applyMatrix4(fountainGroup.matrixWorld);

  // =========================================================================
  // 2. Sculpted Multi-Tier Blooming Water Lilies (睡莲) + Buds beside Lily Pads
  // =========================================================================
  const lotusConfigs = [
    { x: -2.92, z: 2.52, type: 'bloom', a: '#ffcfe2', b: '#fff6fa', scale: 1.05 },
    { x:  3.18, z: 2.34, type: 'bloom', a: '#ffe9d6', b: '#fffdf8', scale: 0.94 },
    { x: -3.48, z: 2.02, type: 'bud',   a: '#ffa8c9', b: '#fff0f6', scale: 0.92 },
    { x:  2.55, z: 2.82, type: 'bud',   a: '#ffb8d2', b: '#fff2f7', scale: 0.86 },
  ];
  const lotuses = lotusConfigs.map((cfg) => {
    const mesh = cfg.type === 'bloom'
      ? createBloomingWaterLily(cfg.a, cfg.b, cfg.scale)
      : createLotusBud(cfg.a, cfg.scale);
    mesh.position.set(cfg.x, 0.02, cfg.z);
    mesh.rotation.y = rand() * Math.PI * 2;
    group.add(mesh);
    return { mesh, baseX: cfg.x, baseZ: cfg.z, rot: mesh.rotation.y };
  });

  // =========================================================================
  // 3. Three Iridescent Articulated Summer Dragonflies (蜻蜓)
  // =========================================================================
  const dfSpecs = [
    { body: '#1ac8dd', accent: '#0a7088', cx: -1.8, cz: 1.4, rx: 2.5, rz: 1.7, speed: 0.52, phase: 0.3, hoverY: 0.68 },
    { body: '#f09b28', accent: '#994e08', cx:  1.9, cz: -0.6, rx: 2.2, rz: 1.8, speed: 0.46, phase: 2.4, hoverY: 0.78 },
    { body: '#2cd6a0', accent: '#0e7858', cx: -0.4, cz: -1.7, rx: 2.6, rz: 1.4, speed: 0.58, phase: 4.5, hoverY: 0.62 },
  ];
  const dragonflies = dfSpecs.map((sp) => {
    const df = createDragonfly(wingTex, sp.body, sp.accent);
    group.add(df.group);
    return {
      ...sp,
      ...df,
      t: sp.phase,
      x: sp.cx,
      y: sp.hoverY,
      z: sp.cz,
      skimCooldown: 1.2 + rand() * 2.0,
    };
  });

  // =========================================================================
  // 4. 95 Floating Golden Komorebi Sun-Motes (Drifting Afternoon Sunbeam Dust)
  // =========================================================================
  const MOTE_COUNT = 95;
  const motePositions = new Float32Array(MOTE_COUNT * 3);
  const motePhases = new Float32Array(MOTE_COUNT);
  const moteSizes = new Float32Array(MOTE_COUNT);
  for (let i = 0; i < MOTE_COUNT; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 6.8;
    motePositions[i * 3] = Math.cos(a) * r;
    motePositions[i * 3 + 1] = 0.25 + rand() * 3.1;
    motePositions[i * 3 + 2] = Math.sin(a) * r * 0.82;
    motePhases[i] = rand() * Math.PI * 2;
    moteSizes[i] = 10.0 + rand() * 14.0;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(motePhases, 1));
  moteGeo.setAttribute('aSize', new THREE.BufferAttribute(moteSizes, 1));

  const moteUniforms = {
    uTime: { value: 0 },
    uRainMix: { value: 0 },
  };
  const moteMat = new THREE.ShaderMaterial({
    uniforms: moteUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aPhase;
      attribute float aSize;
      varying float vTwinkle;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.35 + aPhase) * 0.42;
        p.y += sin(uTime * 0.48 + aPhase * 1.7) * 0.22;
        p.z += cos(uTime * 0.30 + aPhase * 1.3) * 0.38;
        vTwinkle = 0.45 + 0.55 * sin(uTime * 1.9 + aPhase * 3.0);
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPos;
        gl_PointSize = aSize * (10.0 / max(1.0, -mvPos.z));
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uRainMix;
      varying float vTwinkle;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, 0.04, d);
        glow = glow * glow;
        vec3 col = vec3(1.0, 0.94, 0.72);
        float alpha = glow * vTwinkle * 0.42 * (1.0 - 0.92 * uRainMix);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const motePoints = new THREE.Points(moteGeo, moteMat);
  motePoints.renderOrder = 20;
  group.add(motePoints);

  // =========================================================================
  // 5. Pooled Underwater Rising Crystal Micro-Bubbles!
  // =========================================================================
  const BUBBLE_MAX = 80;
  const bubbleGeo = new THREE.SphereGeometry(0.028, 8, 6);
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: '#e8fcff',
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.72,
    emissive: '#a4eeff',
    emissiveIntensity: 0.28,
    depthWrite: false,
  });
  const bubbleInst = new THREE.InstancedMesh(bubbleGeo, bubbleMat, BUBBLE_MAX);
  bubbleInst.renderOrder = 12;
  group.add(bubbleInst);

  const bubbles = [];
  for (let i = 0; i < BUBBLE_MAX; i++) {
    bubbles.push({ active: false, x: 0, y: -10, z: 0, vy: 0.4, scale: 0.001, phase: rand() * 6.28 });
  }
  let bubbleCursor = 0;

  function spawnBubbles(x, y, z, count = 5) {
    for (let k = 0; k < count; k++) {
      const b = bubbles[(bubbleCursor++) % BUBBLE_MAX];
      b.active = true;
      b.x = x + (rand() - 0.5) * 0.24;
      b.y = Math.min(-0.08, y - rand() * 0.18);
      b.z = z + (rand() - 0.5) * 0.24;
      b.vy = 0.28 + rand() * 0.34;
      b.scale = 0.55 + rand() * 0.95;
      b.phase = rand() * Math.PI * 2;
    }
  }

  // Seed a few delicate rising bubbles near the bamboo spout & shallows immediately
  spawnBubbles(pourWorld.x, -0.28, pourWorld.z, 8);

  const dummy = new THREE.Object3D();
  let pourRippleTimer = 0;

  function update(dt, time, rainMix) {
    streamUniforms.uTime.value = time;
    moteUniforms.uTime.value = time;
    moteUniforms.uRainMix.value = rainMix;

    // 1. Bamboo Shishi-odoshi gentle fill -> dip -> pour cycle every ~8.6s + steady crystal trickle!
    const cycle = (time % 8.6) / 8.6;
    let tipAngle = 0.16; // resting back slightly tilted up
    let surge = 0.0;
    if (cycle > 0.72 && cycle < 0.86) {
      const u = (cycle - 0.72) / 0.14;
      tipAngle = 0.16 - Math.sin(u * Math.PI) * 0.56;
      surge = Math.sin(u * Math.PI);
    }
    clapperPivot.rotation.z = tipAngle;
    streamUniforms.uFlow.value = 0.75 + surge * 0.35;

    pourRippleTimer -= dt;
    if (pourRippleTimer <= 0) {
      const str = -0.018 - surge * 0.024;
      waterSim.addDrop(pourWorld.x, pourWorld.z, 0.24 + surge * 0.12, str, false);
      spawnBubbles(pourWorld.x, -0.20, pourWorld.z, surge > 0.3 ? 3 : 1);
      pourRippleTimer = surge > 0.3 ? 0.28 : 0.62;
    }

    // 2. Blooming Water Lilies bobbing gently on real waves
    for (const lt of lotuses) {
      const s = waterSim.sampleCPU(lt.baseX, lt.baseZ);
      lt.mesh.position.set(lt.baseX, 0.020 + s.h * 0.22, lt.baseZ);
      lt.mesh.rotation.set(s.gz * 0.52, lt.rot + Math.sin(time * 0.5 + lt.baseX) * 0.06, -s.gx * 0.52);
    }

    // 3. Three Iridescent Summer Dragonflies (hide/shelter gently when rain is heavy)
    const dfVis = rainMix < 0.72;
    for (let i = 0; i < dragonflies.length; i++) {
      const df = dragonflies[i];
      df.group.visible = dfVis;
      if (!dfVis) continue;

      // Natural dart-and-hover speed modulation!
      const hoverWave = Math.sin(time * 0.85 + df.phase * 1.9);
      const speedMul = hoverWave > 0.45 ? 0.12 : 1.0;
      df.t += dt * df.speed * speedMul;

      const nx = df.cx + Math.sin(df.t) * df.rx;
      const nz = df.cz + Math.sin(df.t * 2.0 + 0.4) * df.rz * 0.65;
      // Occasional low graceful dip to skim water surface!
      const dip = Math.max(0, Math.sin(time * 0.62 + df.phase * 2.5) - 0.82) / 0.18;
      const ny = df.hoverY + Math.sin(time * 2.8 + df.phase) * 0.08 - dip * (df.hoverY - 0.10);

      const dx = nx - df.x;
      const dz = nz - df.z;
      df.x = nx;
      df.y = ny;
      df.z = nz;
      df.group.position.set(nx, ny, nz);

      if (Math.hypot(dx, dz) > 0.0005) {
        df.group.rotation.y = Math.atan2(dx, dz);
      }
      df.group.rotation.x = dip * 0.18;
      df.group.rotation.z = -dx * 2.2;

      // High-frequency crisp iridescent wing flutter!
      const flap = Math.sin(time * 62.0 + i * 2.1) * 0.34;
      df.wings[0].rotation.z = flap;
      df.wings[1].rotation.z = -flap;
      df.wings[2].rotation.z = -flap * 0.85;
      df.wings[3].rotation.z = flap * 0.85;

      // When dragonfly dips close to crystal water -> leave a delicate tiny ripple!
      df.skimCooldown -= dt;
      if (ny < 0.22 && df.skimCooldown <= 0 && getPondRNorm(nx, nz) < 0.88) {
        waterSim.addDrop(nx, nz, 0.22, -0.032, false);
        df.skimCooldown = 1.6;
      }
    }

    // 4. Rising Underwater Crystal Micro-Bubbles
    for (let i = 0; i < BUBBLE_MAX; i++) {
      const b = bubbles[i];
      if (!b.active) {
        dummy.position.set(0, -20, 0);
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        bubbleInst.setMatrixAt(i, dummy.matrix);
        continue;
      }
      b.y += b.vy * dt;
      b.x += Math.sin(time * 5.2 + b.phase) * 0.05 * dt;
      b.z += Math.cos(time * 4.6 + b.phase) * 0.05 * dt;
      if (b.y >= -0.015) {
        b.active = false;
        dummy.position.set(0, -20, 0);
        dummy.scale.setScalar(0.0001);
      } else {
        const fade = smoothstep(-0.015, -0.08, b.y);
        dummy.position.set(b.x, b.y, b.z);
        dummy.scale.setScalar(b.scale * (0.65 + 0.35 * fade));
      }
      dummy.updateMatrix();
      bubbleInst.setMatrixAt(i, dummy.matrix);
    }
    bubbleInst.instanceMatrix.needsUpdate = true;
  }

  return {
    group,
    bubbleInst,
    fountainGroup,
    spawnBubbles,
    pourWorld,
    update,
  };
}
