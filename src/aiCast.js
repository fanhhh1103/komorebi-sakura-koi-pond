import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { LANDMARKS, getPondRNorm, SUBMERGED_STONES } from './pondConfig.js';

// High-craft AI Cast module:
// 1. TRUE plastic-glare elimination on Tripo GLBs: unbinds embedded low-roughness maps (roughnessMap/metalnessMap),
//    softens noisy scan normalScale to 0.14, applies velvety matte bisque-clay Nendoroid shading with warm peach shadow wrap!
// 2. Refined classical Japanese Washi Origami Paper Boat using NB3 handmade mulberry paper albedo + normal map,
//    slender double-folded origami hull & raised sail backrest + ceramic rice bowl with mini bamboo chopsticks!
// 3. True NB3 veined emerald lotus-leaf umbrellas that pop open cleanly inside frame during summer rain!

const sharedTexLoader = new THREE.TextureLoader();
let _washiAlbedo = null;
let _washiNormal = null;
let _lilyTex = null;
let _lilyNormal = null;
let _petalAtlas = null;

function getSharedCraftTextures() {
  if (!_washiAlbedo) {
    _washiAlbedo = sharedTexLoader.load('./textures/washi_paper_albedo.jpg');
    _washiAlbedo.colorSpace = THREE.SRGBColorSpace;
    _washiAlbedo.wrapS = _washiAlbedo.wrapT = THREE.RepeatWrapping;
    _washiAlbedo.repeat.set(1.4, 1.4);

    _washiNormal = sharedTexLoader.load('./textures/washi_paper_normal.png');
    _washiNormal.wrapS = _washiNormal.wrapT = THREE.RepeatWrapping;
    _washiNormal.repeat.set(1.4, 1.4);

    _lilyTex = sharedTexLoader.load('./textures/lily_pad.png');
    _lilyTex.colorSpace = THREE.SRGBColorSpace;
    _lilyNormal = sharedTexLoader.load('./textures/lily_pad_normal.png');

    _petalAtlas = sharedTexLoader.load('./textures/sakura_petal_atlas.png');
    _petalAtlas.colorSpace = THREE.SRGBColorSpace;
  }
  return {
    washiAlbedo: _washiAlbedo,
    washiNormal: _washiNormal,
    lilyTex: _lilyTex,
    lilyNormal: _lilyNormal,
    petalAtlas: _petalAtlas,
  };
}

// Refined slender classical folded Japanese Washi Origami Paper Boat (double-folded gunwale & crisp paper fibers!)
export function createOrigamiBoatMesh(scale = 1.0, paperTint = '#fffdf8', accentColor = '#2d75cf') {
  const boat = new THREE.Group();
  const { washiAlbedo, washiNormal } = getSharedCraftTextures();

  const paperOuterMat = new THREE.MeshStandardMaterial({
    map: washiAlbedo,
    normalMap: washiNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: paperTint,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.25,
    flatShading: true,
    side: THREE.DoubleSide,
  });

  const paperInnerMat = new THREE.MeshStandardMaterial({
    map: washiAlbedo,
    normalMap: washiNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: '#e6dcc8',
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.22,
    flatShading: true,
    side: THREE.DoubleSide,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    map: washiAlbedo,
    color: accentColor,
    roughness: 0.90,
    metalness: 0.0,
    flatShading: true,
    side: THREE.DoubleSide,
  });

  // Slender elegant diamond-pointed origami hull (far sleeker than a bathtub, classic folded paper proportions!)
  const verts = new Float32Array([
    // Bottom keel diamond (0..5)
    0.0,   0.02,  0.96, // 0 bow keel
    0.34,  0.02,  0.30, // 1 right-fore bottom
    0.34,  0.02, -0.30, // 2 right-aft bottom
    0.0,   0.02, -0.96, // 3 stern keel
   -0.34,  0.02, -0.30, // 4 left-aft bottom
   -0.34,  0.02,  0.30, // 5 left-fore bottom
    // Upper crisp flared origami rim (6..11)
    0.0,   0.52,  1.38, // 6 high pointed bow peak
    0.56,  0.30,  0.36, // 7 right-fore rim
    0.56,  0.30, -0.36, // 8 right-aft rim
    0.0,   0.52, -1.38, // 9 high pointed stern peak
   -0.56,  0.30, -0.36, // 10 left-aft rim
   -0.56,  0.30,  0.36, // 11 left-fore rim
  ]);

  const uvs = new Float32Array([
    0.5, 1.0,  0.8, 0.7,  0.8, 0.3,  0.5, 0.0,  0.2, 0.3,  0.2, 0.7,
    0.5, 1.0,  1.0, 0.7,  1.0, 0.3,  0.5, 0.0,  0.0, 0.3,  0.0, 0.7,
  ]);

  const outerIdx = [
    0, 1, 5,  1, 2, 5,  2, 4, 5,  2, 3, 4,
    0, 6, 7,  0, 7, 1,
    1, 7, 8,  1, 8, 2,
    2, 8, 9,  2, 9, 3,
    0, 11, 6, 0, 5, 11,
    5, 10, 11, 5, 4, 10,
    4, 9, 10,  4, 3, 9,
  ];

  const hullGeo = new THREE.BufferGeometry();
  hullGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  hullGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  hullGeo.setIndex(outerIdx);
  hullGeo.computeVertexNormals();

  const hullMesh = new THREE.Mesh(hullGeo, paperOuterMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  boat.add(hullMesh);

  // Double-folded outer origami cuff lip (gives unmistakable handcrafted paper-fold thickness!)
  const cuffGeo = new THREE.BufferGeometry();
  cuffGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        // Right folded paper brim
        0.01, 0.52, 1.38,   0.59, 0.29, 0.36,   0.52, 0.16, 0.34,
        0.59, 0.29, 0.36,   0.59, 0.29, -0.36,  0.52, 0.16, 0.34,
        0.59, 0.29, -0.36,  0.52, 0.16, -0.34,  0.52, 0.16, 0.34,
        0.59, 0.29, -0.36,  0.01, 0.52, -1.38,  0.52, 0.16, -0.34,
        // Left folded paper brim
       -0.01, 0.52, 1.38,  -0.52, 0.16, 0.34,  -0.59, 0.29, 0.36,
       -0.59, 0.29, 0.36,  -0.52, 0.16, 0.34,  -0.59, 0.29, -0.36,
       -0.59, 0.29, -0.36, -0.52, 0.16, 0.34,  -0.52, 0.16, -0.34,
       -0.59, 0.29, -0.36, -0.52, 0.16, -0.34, -0.01, 0.52, -1.38,
      ]),
      3
    )
  );
  cuffGeo.computeVertexNormals();
  const cuffMesh = new THREE.Mesh(cuffGeo, paperOuterMat);
  cuffMesh.castShadow = true;
  cuffMesh.receiveShadow = true;
  boat.add(cuffMesh);

  // Raised dry inner floor cushion pad + subtle indigo sash border
  const padGeo = new THREE.BufferGeometry();
  padGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        0.0, 0.11, 0.86,   0.33, 0.11, 0.28,   0.33, 0.11, -0.28,
        0.0, 0.11, -0.86, -0.33, 0.11, -0.28, -0.33, 0.11, 0.28,
      ]),
      3
    )
  );
  padGeo.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array([0.5, 1, 1, 0.7, 1, 0.3, 0.5, 0, 0, 0.3, 0, 0.7]), 2)
  );
  padGeo.setIndex([0, 5, 1, 1, 5, 2, 2, 5, 4, 2, 4, 3]);
  padGeo.computeVertexNormals();
  const padMesh = new THREE.Mesh(padGeo, paperInnerMat);
  padMesh.receiveShadow = true;
  boat.add(padMesh);

  // Iconic folded triangular origami center-peak backrest behind Dafeiyu!
  const sailGeo = new THREE.BufferGeometry();
  sailGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        -0.42, 0.28, -0.32,   0.42, 0.28, -0.32,   0.0, 0.82, -0.68,
        -0.42, 0.28, -0.32,   0.0, 0.82, -0.68,    0.0, 0.52, -1.38,
         0.42, 0.28, -0.32,   0.0, 0.52, -1.38,    0.0, 0.82, -0.68,
      ]),
      3
    )
  );
  sailGeo.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0.5, 1, 0, 0, 0.5, 1, 0, 1, 1, 0, 1, 1, 0.5, 1]), 2)
  );
  sailGeo.computeVertexNormals();
  const sailMesh = new THREE.Mesh(sailGeo, paperOuterMat);
  sailMesh.castShadow = true;
  sailMesh.receiveShadow = true;
  boat.add(sailMesh);

  // Delicate Japanese indigo ribbon stripe along the bow fold
  const stripeGeo = new THREE.BufferGeometry();
  stripeGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        0.008, 0.525, 1.385,  0.48, 0.33, 0.62,  0.43, 0.25, 0.60,
       -0.008, 0.525, 1.385, -0.43, 0.25, 0.60, -0.48, 0.33, 0.62,
      ]),
      3
    )
  );
  stripeGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0.5, 1, 1, 0, 0.8, 0, 0.5, 1, 0.2, 0, 0, 0]), 2));
  stripeGeo.computeVertexNormals();
  boat.add(new THREE.Mesh(stripeGeo, accentMat));

  boat.scale.setScalar(scale);
  return boat;
}

// Matte terracotta-clay voxel Clawd crab companion beside Daju
function createPixelClawd() {
  const g = new THREE.Group();
  const matOrange = new THREE.MeshStandardMaterial({ color: '#e3774c', roughness: 0.92, metalness: 0.0 });
  const matEye = new THREE.MeshStandardMaterial({ color: '#1b1715', roughness: 0.55 });
  const box = (w, h, d, x, y, z, m = matOrange) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  box(0.24, 0.14, 0.16, 0, 0.11, 0);
  box(0.05, 0.07, 0.05, -0.14, 0.11, 0.02);
  box(0.05, 0.07, 0.05,  0.14, 0.11, 0.02);
  box(0.036, 0.06, 0.036, -0.09, 0.03, 0.03);
  box(0.036, 0.06, 0.036, -0.035, 0.03, 0.03);
  box(0.036, 0.06, 0.036,  0.035, 0.03, 0.03);
  box(0.036, 0.06, 0.036,  0.09, 0.03, 0.03);
  box(0.032, 0.038, 0.02, -0.055, 0.125, 0.082, matEye);
  box(0.032, 0.038, 0.02,  0.055, 0.125, 0.082, matEye);
  return g;
}

// Refined porcelain rice bowl with glazed cobalt ring, sculpted fluffy rice & resting bamboo chopsticks!
function createRiceBowlProp() {
  const g = new THREE.Group();
  const bowlGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.11, 0.0),
      new THREE.Vector2(0.12, 0.04),
      new THREE.Vector2(0.20, 0.14),
      new THREE.Vector2(0.22, 0.20),
      new THREE.Vector2(0.20, 0.20),
      new THREE.Vector2(0.17, 0.12),
      new THREE.Vector2(0.0, 0.08),
    ],
    22
  );
  const bowlMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.42, metalness: 0.0 });
  const bowl = new THREE.Mesh(bowlGeo, bowlMat);
  bowl.castShadow = true;
  bowl.receiveShadow = true;
  g.add(bowl);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.21, 0.012, 8, 24),
    new THREE.MeshStandardMaterial({ color: '#2765b0', roughness: 0.45 })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.195;
  g.add(rim);

  const rice = new THREE.Mesh(
    new THREE.SphereGeometry(0.19, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    new THREE.MeshStandardMaterial({ color: '#fffefb', roughness: 0.96 })
  );
  rice.position.y = 0.14;
  rice.scale.set(1, 0.80, 1);
  rice.castShadow = true;
  g.add(rice);

  // Pair of tiny warm bamboo chopsticks resting across the bowl rim!
  const chopMat = new THREE.MeshStandardMaterial({ color: '#cfa366', roughness: 0.84 });
  const chopGeo = new THREE.CylinderGeometry(0.007, 0.011, 0.46, 6);
  chopGeo.rotateZ(Math.PI / 2);
  const c1 = new THREE.Mesh(chopGeo, chopMat);
  c1.position.set(0.02, 0.21, 0.11);
  c1.rotation.y = 0.18;
  c1.castShadow = true;
  const c2 = new THREE.Mesh(chopGeo, chopMat);
  c2.position.set(0.02, 0.21, 0.15);
  c2.rotation.y = 0.10;
  c2.castShadow = true;
  g.add(c1, c2);

  return g;
}

// True NB3 veined emerald lotus-leaf umbrella (with raindrops & curved radial veins!)
function createLotusUmbrella(scale = 1.0) {
  const g = new THREE.Group();
  const { lilyTex, lilyNormal } = getSharedCraftTextures();

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.020, 0.90, 8),
    new THREE.MeshStandardMaterial({ color: '#3b7e34', roughness: 0.88 })
  );
  stem.position.y = 0.45;
  stem.castShadow = true;
  g.add(stem);

  // Domed umbrella geometry mapped with NB3 veined dewy lotus leaf!
  const canopyGeo = new THREE.PlaneGeometry(1.38, 1.38, 18, 18);
  canopyGeo.rotateX(-Math.PI / 2);
  const pos = canopyGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z) / 0.69;
    const ang = Math.atan2(z, x);
    // Gentle curved umbrella dome drooping organically toward scalloped rim
    pos.setY(i, 0.94 - r * r * 0.18 + Math.sin(ang * 7.0) * 0.018 * r);
  }
  canopyGeo.computeVertexNormals();
  const canopy = new THREE.Mesh(
    canopyGeo,
    new THREE.MeshStandardMaterial({
      map: lilyTex,
      normalMap: lilyNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      alphaTest: 0.40,
      roughness: 0.72,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  g.add(canopy);
  g.scale.setScalar(scale);
  return g;
}

function normalizeModel(gltf, targetHeight) {
  const wrap = new THREE.Group();
  const model = gltf.scene;
  wrap.add(model);

  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = targetHeight / Math.max(0.001, size.y);
  model.scale.setScalar(scale);
  model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

  const materials = [];
  model.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m) return;
        // Back up Tripo's embedded glossy maps so v02 comparison can still show raw plastic look!
        m.userData._origRoughness = m.roughness ?? 0.42;
        m.userData._origMetalness = m.metalness ?? 0.12;
        m.userData._origRoughMap = m.roughnessMap || null;
        m.userData._origMetalMap = m.metalnessMap || null;
        m.userData._origNormalScale = m.normalScale ? m.normalScale.clone() : new THREE.Vector2(1, 1);
        if (m.map) {
          m.map.colorSpace = THREE.SRGBColorSpace;
          m.map.anisotropy = 8;
        }
        materials.push(m);
      });
    }
  });

  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const clip of gltf.animations || []) {
    actions[clip.name] = mixer.clipAction(clip);
  }
  return { wrap, model, mixer, actions, materials };
}

export function createAICast(waterSim, onDajuSplash = null) {
  const group = new THREE.Group();
  const loader = new GLTFLoader();

  // 1. Dafeiyu's slender handmade Japanese Washi Origami Paper Boat
  const boatPivot = new THREE.Group();
  const boatMesh = createOrigamiBoatMesh(1.16, '#fffdf7', '#2b75cf');
  boatPivot.add(boatMesh);

  // 3 tiny sculpted fallen sakura petals resting delicately on Dafeiyu's paper boat floor & rim!
  const { petalAtlas } = getSharedCraftTextures();
  const boatPetalGeo = new THREE.PlaneGeometry(0.14, 0.16, 2, 2);
  boatPetalGeo.rotateX(-Math.PI / 2);
  const bpUv = boatPetalGeo.attributes.uv;
  for (let i = 0; i < bpUv.count; i++) {
    bpUv.setXY(i, bpUv.getX(i) * 0.5, bpUv.getY(i) * 0.5 + 0.5);
  }
  const bpPos = boatPetalGeo.attributes.position;
  for (let i = 0; i < bpPos.count; i++) {
    const px = bpPos.getX(i);
    bpPos.setY(i, px * px * 2.2);
  }
  boatPetalGeo.computeVertexNormals();
  const boatPetalMat = new THREE.MeshStandardMaterial({
    map: petalAtlas,
    alphaTest: 0.30,
    roughness: 0.72,
    side: THREE.DoubleSide,
  });
  [
    { x: -0.26, y: 0.135, z: 0.36, ry: 0.9, rx: 0.05 },
    { x:  0.22, y: 0.135, z: 0.48, ry: 2.4, rx: -0.04 },
    { x:  0.54, y: 0.355, z: 0.12, ry: 1.5, rx: 0.25 },
  ].forEach((bp) => {
    const m = new THREE.Mesh(boatPetalGeo, boatPetalMat);
    m.position.set(bp.x, bp.y, bp.z);
    m.rotation.set(bp.rx, bp.ry, 0);
    m.castShadow = true;
    boatPivot.add(m);
  });

  const boatRiceBowl = createRiceBowlProp();
  boatRiceBowl.scale.setScalar(0.66);
  boatRiceBowl.position.set(0.0, 0.13, 0.66);
  boatPivot.add(boatRiceBowl);

  const boatUmbrella = createLotusUmbrella(0.94);
  boatUmbrella.position.set(0.36, 0.24, -0.18);
  boatUmbrella.rotation.z = -0.10;
  boatUmbrella.scale.setScalar(0.001);
  boatPivot.add(boatUmbrella);

  boatPivot.position.set(LANDMARKS.dafeiyuBoatStart.x, 0.0, LANDMARKS.dafeiyuBoatStart.z);
  boatPivot.rotation.y = LANDMARKS.dafeiyuBoatStart.yaw;
  group.add(boatPivot);

  const boatState = {
    x: LANDMARKS.dafeiyuBoatStart.x,
    z: LANDMARKS.dafeiyuBoatStart.z,
    vx: 0,
    vz: 0,
    yaw: LANDMARKS.dafeiyuBoatStart.yaw,
    vyaw: 0,
    pitch: 0,
    roll: 0,
    wakeTimer: 0,
  };

  // 2. Daju sitting on the NW sculpted granite stone dangling feet into water + Pixel Clawd
  const dajuAnchor = new THREE.Group();
  dajuAnchor.position.set(LANDMARKS.dajuRock.x + 0.08, 0.28, LANDMARKS.dajuRock.z + 0.34);
  dajuAnchor.rotation.y = LANDMARKS.dajuRock.yaw;
  group.add(dajuAnchor);

  const clawd = createPixelClawd();
  clawd.position.set(LANDMARKS.dajuRock.x + 0.86, 0.31, LANDMARKS.dajuRock.z + 0.06);
  clawd.scale.setScalar(1.18);
  clawd.rotation.y = -0.25;
  group.add(clawd);

  // Slightly compact lotus umbrella stem so Daju's umbrella stays 100% unclipped inside overview frame!
  const dajuUmbrella = createLotusUmbrella(0.96);
  dajuUmbrella.position.set(0.28, 0.32, 0.04);
  dajuUmbrella.rotation.z = -0.10;
  dajuUmbrella.scale.setScalar(0.001);
  dajuAnchor.add(dajuUmbrella);

  // 3. Hakimi sitting on sunlit NE granite rock watching koi + porcelain rice bowl + lotus umbrella
  const hakimiAnchor = new THREE.Group();
  hakimiAnchor.position.set(LANDMARKS.hakimiRock.x - 0.14, 0.29, LANDMARKS.hakimiRock.z + 0.14);
  hakimiAnchor.rotation.y = LANDMARKS.hakimiRock.yaw;
  group.add(hakimiAnchor);

  const shoreBowl = createRiceBowlProp();
  shoreBowl.scale.setScalar(0.88);
  shoreBowl.position.set(LANDMARKS.hakimiRock.x - 0.72, 0.28, LANDMARKS.hakimiRock.z + 0.32);
  group.add(shoreBowl);

  const hakimiUmbrella = createLotusUmbrella(1.0);
  hakimiUmbrella.position.set(0.32, 0.52, -0.14);
  hakimiUmbrella.rotation.z = -0.10;
  hakimiUmbrella.scale.setScalar(0.001);
  hakimiAnchor.add(hakimiUmbrella);

  const cast = {
    dafeiyu: null,
    daju: null,
    hakimi: null,
    loaded: false,
    allMaterials: [],
  };

  let matteMode = true;
  const matteUniforms = { uMatteStrength: { value: 1.0 }, uRainMix: { value: 0.0 } };

  function styleCharacterMaterials(mats) {
    mats.forEach((m) => {
      cast.allMaterials.push(m);
      // Bespoke matte bisque/Nendoroid clay figurine shader:
      // Warm peach subsurface shadow tint + soft sunlit Fresnel rim, ZERO flat emissive washout & ZERO plastic specular!
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uMatteStrength = matteUniforms.uMatteStrength;
        shader.uniforms.uRainMix = matteUniforms.uRainMix;
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform float uMatteStrength;
            uniform float uRainMix;`
          )
          .replace(
            '#include <lights_fragment_end>',
            `#include <lights_fragment_end>
            if (uMatteStrength > 0.5) {
              // Suppress harsh white GGX plastic specular spike completely -> velvety hand-painted clay finish!
              reflectedLight.directSpecular *= 0.06;
              reflectedLight.indirectSpecular *= 0.14;
              // Soft warm peach-ivory ambient wrap in shadowed crevices so chibi faces stay warm & sculptural!
              vec3 warmWrap = diffuseColor.rgb * vec3(1.05, 0.96, 0.90) * mix(0.11, 0.08, uRainMix);
              reflectedLight.indirectDiffuse += warmWrap;
            }`
          );
      };
      m.customProgramCacheKey = () => 'b51-matte-clay-v1';
      m.needsUpdate = true;
    });
    applyLookMode(matteMode);
  }

  function applyLookMode(useMatteFigurine) {
    matteMode = useMatteFigurine;
    matteUniforms.uMatteStrength.value = useMatteFigurine ? 1.0 : 0.0;
    for (const m of cast.allMaterials) {
      if (useMatteFigurine) {
        // CRITICAL FIX: Physically unbind Tripo's glossy roughnessMap/metalnessMap!
        // Previously roughness * roughnessMap.g stayed ~0.22 causing plastic glare!
        m.roughnessMap = null;
        m.metalnessMap = null;
        m.roughness = 0.96;
        m.metalness = 0.0;
        m.envMapIntensity = 0.20;
        if (m.normalScale) m.normalScale.set(0.14, 0.14);
      } else {
        // Restore raw Tripo glossy plastic maps for v02 before/after comparison!
        m.roughnessMap = m.userData._origRoughMap;
        m.metalnessMap = m.userData._origMetalMap;
        m.roughness = Math.min(0.32, m.userData._origRoughness);
        m.metalness = 0.14;
        m.envMapIntensity = 1.0;
        if (m.normalScale) m.normalScale.copy(m.userData._origNormalScale);
      }
      m.needsUpdate = true;
    }
  }

  function playClip(actor, name, fade = 0.35) {
    if (!actor || !actor.actions[name]) return;
    if (actor.currentClip === name) return;
    const next = actor.actions[name];
    next.reset().fadeIn(fade).play();
    if (actor.currentAction && actor.currentAction !== next) {
      actor.currentAction.fadeOut(fade);
    }
    actor.currentAction = next;
    actor.currentClip = name;
  }

  const loadPromise = Promise.all([
    loader.loadAsync('./models/dafeiyu_swimsuit_rigged.glb'),
    loader.loadAsync('./models/daju_swimsuit_rigged.glb'),
    loader.loadAsync('./models/hakimi_swimsuit_rigged.glb'),
  ]).then(([gDafeiyu, gDaju, gHakimi]) => {
    const daf = normalizeModel(gDafeiyu, 1.44);
    daf.wrap.position.set(0.0, 0.13, -0.02);
    boatPivot.add(daf.wrap);
    styleCharacterMaterials(daf.materials);
    playClip(daf, 'idle', 0.0);
    cast.dafeiyu = daf;

    const daju = normalizeModel(gDaju, 1.48);
    daju.wrap.position.set(0.0, -0.34, 0.28);
    dajuAnchor.add(daju.wrap);
    styleCharacterMaterials(daju.materials);
    playClip(daju, 'sit_dangle', 0.0);
    cast.daju = daju;

    const hak = normalizeModel(gHakimi, 1.46);
    hak.wrap.position.set(0.0, 0.02, 0.0);
    hakimiAnchor.add(hak.wrap);
    styleCharacterMaterials(hak.materials);
    playClip(hak, 'wave', 0.0);
    cast.hakimi = hak;

    cast.loaded = true;
  });

  let dajuKickTimer = 0;
  let dajuStartleTimer = 0;
  let dafeiyuExciteTimer = 0;
  let hakimiWaveTimer = 0;
  let umbrellaScale = 0;

  function triggerExcitement(worldX, worldZ, kind = 'wave') {
    const dBoat = Math.hypot(worldX - boatState.x, worldZ - boatState.z);
    if (dBoat < 2.8 || kind === 'rice') dafeiyuExciteTimer = 2.6;
    const dDaju = Math.hypot(worldX - LANDMARKS.dajuRock.x, worldZ - LANDMARKS.dajuRock.z);
    if (dDaju < 3.0) dajuStartleTimer = 2.0;
    const dHak = Math.hypot(worldX - LANDMARKS.hakimiRock.x, worldZ - LANDMARKS.hakimiRock.z);
    if (dHak < 3.4 || kind === 'rice') hakimiWaveTimer = 2.8;
  }

  function update(dt, time, rainMix, ricePellets = []) {
    matteUniforms.uRainMix.value = rainMix;

    const cosY = Math.cos(boatState.yaw);
    const sinY = Math.sin(boatState.yaw);
    const bow = waterSim.sampleCPU(boatState.x + sinY * 0.9, boatState.z + cosY * 0.9);
    const stern = waterSim.sampleCPU(boatState.x - sinY * 0.9, boatState.z - cosY * 0.9);
    const right = waterSim.sampleCPU(boatState.x + cosY * 0.55, boatState.z - sinY * 0.55);
    const left = waterSim.sampleCPU(boatState.x - cosY * 0.55, boatState.z + sinY * 0.55);
    const center = waterSim.sampleCPU(boatState.x, boatState.z);

    boatState.vx += -center.gx * 2.1 * dt;
    boatState.vz += -center.gz * 2.1 * dt;

    if (ricePellets.length > 0) {
      let best = null;
      let bestD = 99;
      for (const r of ricePellets) {
        if (r.eaten) continue;
        const d = Math.hypot(r.x - boatState.x, r.z - boatState.z);
        if (d < bestD) { bestD = d; best = r; }
      }
      if (best && bestD > 1.25 && bestD < 5.5) {
        boatState.vx += ((best.x - boatState.x) / bestD) * 0.62 * dt;
        boatState.vz += ((best.z - boatState.z) / bestD) * 0.62 * dt;
        dafeiyuExciteTimer = Math.max(dafeiyuExciteTimer, 0.8);
      }
    }

    boatState.vx += (LANDMARKS.dafeiyuBoatStart.x - boatState.x) * 0.08 * dt;
    boatState.vz += (LANDMARKS.dafeiyuBoatStart.z - boatState.z) * 0.08 * dt;

    for (const st of SUBMERGED_STONES) {
      const dx = boatState.x - st.x;
      const dz = boatState.z - st.z;
      const minD = Math.max(st.rx, st.rz) + 1.15;
      const d = Math.hypot(dx, dz);
      if (d < minD && d > 0.001) {
        boatState.vx += (dx / d) * (minD - d) * 1.8 * dt;
        boatState.vz += (dz / d) * (minD - d) * 1.8 * dt;
      }
    }
    const rNorm = getPondRNorm(boatState.x, boatState.z);
    if (rNorm > 0.60) {
      const len = Math.max(0.01, Math.hypot(boatState.x, boatState.z));
      boatState.vx -= (boatState.x / len) * (rNorm - 0.60) * 4.0 * dt;
      boatState.vz -= (boatState.z / len) * (rNorm - 0.60) * 4.0 * dt;
    }

    boatState.vx *= 0.965;
    boatState.vz *= 0.965;
    boatState.x += boatState.vx * dt;
    boatState.z += boatState.vz * dt;

    const torque = (right.h - left.h) * 0.65 + Math.sin(time * 0.45) * 0.06;
    boatState.vyaw = (boatState.vyaw + torque * dt) * 0.95;
    boatState.yaw += boatState.vyaw * dt;

    const targetPitch = Math.max(-0.22, Math.min(0.22, (stern.h - bow.h) * 0.95 + Math.sin(time * 1.45) * 0.03));
    const targetRoll = Math.max(-0.24, Math.min(0.24, (left.h - right.h) * 1.15 + Math.cos(time * 1.15) * 0.035));
    boatState.pitch += (targetPitch - boatState.pitch) * Math.min(1, dt * 6.5);
    boatState.roll += (targetRoll - boatState.roll) * Math.min(1, dt * 6.5);

    const avgH = (center.h * 2 + bow.h + stern.h + left.h + right.h) / 6;
    boatPivot.position.set(boatState.x, 0.02 + avgH * 0.34 + Math.sin(time * 1.8) * 0.018, boatState.z);
    boatPivot.rotation.set(boatState.pitch, boatState.yaw, boatState.roll);

    boatState.wakeTimer -= dt;
    const speed = Math.hypot(boatState.vx, boatState.vz);
    if ((speed > 0.12 || Math.abs(avgH) > 0.05) && boatState.wakeTimer <= 0) {
      waterSim.addDrop(boatState.x - sinY * 0.75, boatState.z - cosY * 0.75, 0.34, -0.028, false);
      boatState.wakeTimer = 0.22;
    }

    dajuKickTimer += dt;
    if (dajuKickTimer >= 0.62) {
      dajuKickTimer = 0;
      const footSide = Math.sin(time * 4.2) > 0 ? 0.16 : -0.16;
      const fx = LANDMARKS.dajuRock.x + 0.14 + footSide;
      const fz = LANDMARKS.dajuRock.z + 0.78;
      waterSim.addDrop(fx, fz, 0.26, -0.042, false);
      if (onDajuSplash) onDajuSplash(fx, fz);
    }

    clawd.position.y = 0.31 + Math.abs(Math.sin(time * 2.8)) * 0.032;
    clawd.rotation.z = Math.sin(time * 2.8) * 0.05;

    const targetUmb = rainMix > 0.15 ? 1.0 : 0.001;
    umbrellaScale += (targetUmb - umbrellaScale) * Math.min(1, dt * 5.2);
    hakimiUmbrella.scale.setScalar(umbrellaScale * 1.0);
    hakimiUmbrella.visible = umbrellaScale > 0.02;
    dajuUmbrella.scale.setScalar(umbrellaScale * 0.96);
    dajuUmbrella.visible = umbrellaScale > 0.02;
    boatUmbrella.scale.setScalar(umbrellaScale * 0.94);
    boatUmbrella.visible = umbrellaScale > 0.02;

    if (dafeiyuExciteTimer > 0) dafeiyuExciteTimer = Math.max(0, dafeiyuExciteTimer - dt);
    if (dajuStartleTimer > 0) dajuStartleTimer = Math.max(0, dajuStartleTimer - dt);
    if (hakimiWaveTimer > 0) hakimiWaveTimer = Math.max(0, hakimiWaveTimer - dt);

    if (cast.dafeiyu) {
      playClip(cast.dafeiyu, dafeiyuExciteTimer > 0 ? 'wave' : 'idle', 0.35);
      cast.dafeiyu.mixer.update(dt);
    }
    if (cast.daju) {
      playClip(cast.daju, dajuStartleTimer > 0 ? 'sit_startle' : 'sit_dangle', 0.3);
      cast.daju.mixer.update(dt);
    }
    if (cast.hakimi) {
      playClip(cast.hakimi, hakimiWaveTimer > 0 || rainMix > 0.3 ? 'wave' : 'idle', 0.35);
      cast.hakimi.mixer.update(dt);
    }
  }

  return {
    group,
    cast,
    boatState,
    boatPivot,
    loadPromise,
    applyLookMode,
    triggerExcitement,
    update,
  };
}
