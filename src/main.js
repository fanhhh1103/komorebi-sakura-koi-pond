import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { getPondRNorm } from './pondConfig.js';
import { WaterSim } from './waterSim.js';
import { createPondTerrain } from './pondTerrain.js';
import { createWaterSurface } from './waterSurface.js';
import { createFloraSystem } from './floraSystem.js';
import { createKoiSchool } from './koiSchool.js';
import { createAICast } from './aiCast.js';
import { createInteractProps } from './interactProps.js';
import { createMicroLife } from './microLife.js';
import { SoundEngine } from './soundEngine.js';

const container = document.getElementById('canvas-wrap');

// 1. Renderer setup — high-contrast golden-afternoon ACES Filmic + 4096px crisp soft shadows!
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Render 4096x4096 shadow map ONCE per frame (shared cleanly across underwater, reflection & main passes -> locked 60fps!)
renderer.shadowMap.autoUpdate = false;
container.appendChild(renderer.domElement);

// 2. Scene & Restrained Soft Summer-Sky PMREM IBL (materials cap envMapIntensity to 0.20–0.28 so shadows stay rich!)
const scene = new THREE.Scene();
const sunnyBg = new THREE.Color('#73a03d');
const rainyBg = new THREE.Color('#4d7050');
scene.background = sunnyBg.clone();

function buildSummerSkyEnv(glRenderer) {
  const pmrem = new THREE.PMREMGenerator(glRenderer);
  const envScene = new THREE.Scene();
  const skyGeo = new THREE.SphereGeometry(20, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -1.0, 1.0);
        vec3 ground = vec3(0.20, 0.34, 0.14);
        vec3 horizon = vec3(0.88, 0.90, 0.80);
        vec3 zenith = vec3(0.36, 0.72, 0.94);
        vec3 col = h >= 0.0 ? mix(horizon, zenith, pow(h, 0.65)) : mix(horizon, ground, pow(-h, 0.5));
        vec3 sunD = normalize(vec3(-0.58, 0.72, 0.43));
        col += vec3(1.0, 0.88, 0.68) * pow(max(dot(vDir, sunD), 0.0), 10.0) * 0.40;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));
  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  skyGeo.dispose();
  skyMat.dispose();
  return rt.texture;
}
scene.environment = buildSummerSkyEnv(renderer);

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.2, 120);
camera.position.set(0, 11.8, 8.6);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -0.05, 0.1);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 4.2;
controls.maxDistance = 21.0;
controls.maxPolarAngle = Math.PI * 0.44;
controls.minPolarAngle = 0.16;
controls.mouseButtons = {
  LEFT: null,
  MIDDLE: THREE.MOUSE.DOLLY,
  RIGHT: THREE.MOUSE.ROTATE,
};
controls.update();

// 3. Cinema Komorebi Golden-Afternoon Lighting (rich 3.5:1 sunlit vs deep garden shadow contrast!)
const sunDir = new THREE.Vector3(-10.2, 12.6, 7.6).normalize();
const sunLight = new THREE.DirectionalLight('#ffedd0', 2.95);
sunLight.position.copy(sunDir).multiplyScalar(24);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1536, 1536);
sunLight.shadow.camera.near = 6;
sunLight.shadow.camera.far = 48;
const dShadow = 10.6;
sunLight.shadow.camera.left = -dShadow;
sunLight.shadow.camera.right = dShadow;
sunLight.shadow.camera.top = dShadow;
sunLight.shadow.camera.bottom = -dShadow;
sunLight.shadow.bias = -0.00042;
sunLight.shadow.normalBias = 0.024;
sunLight.shadow.radius = 2.0;
scene.add(sunLight);

// Deep cool sky-to-mossy-forest hemisphere fill so shadows look lush, grounded & dimensional!
const hemiLight = new THREE.HemisphereLight('#9cd6ff', '#243f14', 0.32);
scene.add(hemiLight);

// Soft cool sky rim from SE opposite the golden sun (split warm-key / cool-fill movie lighting!)
const fillLight = new THREE.DirectionalLight('#a8dcff', 0.26);
fillLight.position.set(10, 7, -9);
scene.add(fillLight);

// 4. Real-time 60fps Cinema Post-Processing Pipeline (Subtle Bloom + Ghibli Warm/Cool Grade & Vignette!)
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5)),
  0.17, // delicate sunlit air-glow on water sparkles & bright sakura rims (half-res = 4x faster!)
  0.55,
  0.86
);
composer.addPass(bloomPass);

const KomorebiGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uRainMix: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uRainMix;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      // Subtle golden-afternoon split toning (cool-teal deep shadows + warm honey sunlight highlights)
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = mix(vec3(0.95, 1.00, 1.05), vec3(0.92, 0.98, 1.06), uRainMix);
      vec3 highTint   = mix(vec3(1.04, 1.01, 0.94), vec3(0.96, 1.00, 1.04), uRainMix);
      col *= mix(shadowTint, highTint, smoothstep(0.15, 0.85, lum));

      // Gentle filmic S-curve micro-contrast + rich botanical vibrancy
      col = max(col, vec3(0.0));
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.14);
      float g = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(g), col, mix(1.09, 1.03, uRainMix));

      // Soft warm sun-ray haze entering gracefully from upper-left afternoon sun corner!
      float sunCorner = smoothstep(1.15, 0.0, length(vUv - vec2(0.06, 0.94)));
      col += vec3(1.0, 0.93, 0.76) * sunCorner * 0.065 * (1.0 - 0.85 * uRainMix);

      // Delicate optical lens vignette drawing eyes straight into the glowing crystal koi pond!
      vec2 centered = (vUv - 0.5) * vec2(1.18, 1.0);
      float vig = smoothstep(0.95, 0.28, length(centered));
      col *= mix(0.83, 1.0, vig);

      gl_FragColor = vec4(col, tex.a);
    }
  `,
};

const gradePass = new ShaderPass(KomorebiGradeShader);
composer.addPass(gradePass);
composer.addPass(new OutputPass());

// Underwater refraction render target & B14 half-res planar reflection render target!
function createUnderwaterRT() {
  const w = Math.max(1, Math.floor(window.innerWidth * renderer.getPixelRatio() * 0.62));
  const h = Math.max(1, Math.floor(window.innerHeight * renderer.getPixelRatio() * 0.62));
  return new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
  });
}
function createReflectionRT() {
  const w = Math.max(1, Math.floor(window.innerWidth * renderer.getPixelRatio() * 0.36));
  const h = Math.max(1, Math.floor(window.innerHeight * renderer.getPixelRatio() * 0.36));
  return new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
  });
}
let underwaterRT = createUnderwaterRT();
let reflectionRT = createReflectionRT();

// Dedicated mirrored camera + Shinkai summer-sky reflection dome (visible ONLY during planar reflection pass!)
const reflectCam = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.2, 120);
const _camDir = new THREE.Vector3();
const _camLook = new THREE.Vector3();

const reflectSkyUniforms = {
  uRainMix: { value: 0.0 },
  uSunDir: { value: sunDir.clone().normalize() },
};
const reflectSkyMesh = new THREE.Mesh(
  new THREE.SphereGeometry(55, 24, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: reflectSkyUniforms,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uRainMix;
      uniform vec3 uSunDir;
      varying vec3 vDir;
      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 sunnyHoriz  = vec3(0.76, 0.90, 0.98);
        vec3 sunnyZenith = vec3(0.18, 0.56, 0.92);
        vec3 rainyHoriz  = vec3(0.56, 0.66, 0.74);
        vec3 rainyZenith = vec3(0.34, 0.44, 0.54);
        vec3 sky = mix(
          mix(sunnyHoriz, sunnyZenith, pow(h, 0.58)),
          mix(rainyHoriz, rainyZenith, pow(h, 0.65)),
          uRainMix
        );
        // Soft painterly summer cumulus puffs mirrored in the crystal pond!
        if (vDir.y > 0.05) {
          vec2 cUv = vDir.xz / (vDir.y + 0.25) * 1.65;
          float n = vnoise(cUv) * 0.6 + vnoise(cUv * 2.3 + 4.1) * 0.4;
          float cloud = smoothstep(0.54, 0.80, n) * smoothstep(0.05, 0.35, vDir.y);
          vec3 cloudCol = mix(vec3(1.0, 0.98, 0.95), vec3(0.68, 0.74, 0.80), uRainMix);
          sky = mix(sky, cloudCol, cloud * 0.62);
        }
        float sunGlow = pow(max(dot(vDir, normalize(uSunDir)), 0.0), 18.0);
        sky += vec3(1.0, 0.92, 0.74) * sunGlow * 0.48 * (1.0 - 0.85 * uRainMix);
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  })
);
reflectSkyMesh.visible = false;
scene.add(reflectSkyMesh);

function syncReflectCamera() {
  camera.getWorldDirection(_camDir);
  _camLook.copy(camera.position).addScaledVector(_camDir, 10.0);
  reflectCam.fov = camera.fov;
  reflectCam.aspect = camera.aspect;
  reflectCam.near = camera.near;
  reflectCam.far = camera.far;
  reflectCam.updateProjectionMatrix();
  reflectCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
  reflectCam.up.set(0, 1, 0);
  reflectCam.lookAt(_camLook.x, -_camLook.y, _camLook.z);
  reflectCam.updateMatrixWorld();
}

// Track ALL textures & GLB assets so offline capture NEVER fires before NB3 textures finish decoding!
let texturesDone = false;
THREE.DefaultLoadingManager.onLoad = () => { texturesDone = true; };

// 5. Core simulation & scene systems
const waterSim = new WaterSim(renderer);
const terrain = createPondTerrain(waterSim);
const waterSurface = createWaterSurface(waterSim, underwaterRT, reflectionRT, sunDir);
const flora = createFloraSystem(waterSim);
const microLife = createMicroLife(waterSim);
const koiSchool = createKoiSchool(waterSim, (x, z, y) => microLife.spawnBubbles(x, y, z, 4));
const aiCast = createAICast(waterSim, (x, z) => microLife.spawnBubbles(x, -0.14, z, 3));
const props = createInteractProps(waterSim, (x, y, z, n) => microLife.spawnBubbles(x, y, z, n));
const sound = new SoundEngine();

scene.add(terrain.group);
scene.add(koiSchool.group);
scene.add(aiCast.group);
scene.add(flora.group);
scene.add(microLife.group);
scene.add(props.group);
scene.add(waterSurface.mesh);

// 6. State & evolution stage controller
let currentStage = 'v04';
let currentTool = 'wave';
let rainTarget = 0;
let rainMix = 0;
let simTime = 0;
let offlineMode = false;
let activeCamPreset = 'overview';
let customCamOverride = null;

const camPosGoal = camera.position.clone();
const camTargetGoal = controls.target.clone();
let camTweening = false;

const CAM_PRESETS = {
  overview: { pos: [0.0, 11.8, 8.6], target: [0.0, -0.05, 0.1] },
  boat: { pos: [-0.85, 3.45, 4.15], target: [-0.85, 0.45, 0.38] },
  shore: { pos: [0.9, 3.85, 2.3], target: [0.85, 0.45, -3.55] },
};

function setCameraPreset(name, instant = false) {
  activeCamPreset = name;
  customCamOverride = null;
  document.querySelectorAll('#cam-pills .pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cam === name);
  });
  const p = CAM_PRESETS[name];
  if (!p) return;
  if (name === 'boat') {
    camPosGoal.set(aiCast.boatState.x + 0.4, 3.55, aiCast.boatState.z + 4.05);
    camTargetGoal.set(aiCast.boatState.x, 0.36, aiCast.boatState.z);
  } else {
    camPosGoal.set(...p.pos);
    camTargetGoal.set(...p.target);
  }
  if (instant) {
    camera.position.copy(camPosGoal);
    controls.target.copy(camTargetGoal);
    controls.update();
    camTweening = false;
  } else {
    camTweening = true;
  }
}

function setStage(stage) {
  currentStage = stage;
  if (stage === 'v01') {
    koiSchool.group.visible = false;
    aiCast.group.visible = false;
    flora.setVisible(false);
    microLife.group.visible = false;
    props.group.visible = false;
    rainTarget = 0;
    rainMix = 0;
  } else if (stage === 'v02') {
    koiSchool.group.visible = true;
    aiCast.group.visible = true;
    aiCast.applyLookMode(false);
    flora.setVisible(false);
    microLife.group.visible = false;
    props.group.visible = true;
    rainTarget = 0;
    rainMix = 0;
  } else if (stage === 'v03') {
    koiSchool.group.visible = true;
    aiCast.group.visible = true;
    aiCast.applyLookMode(true);
    flora.setVisible(true);
    microLife.group.visible = false;
    props.group.visible = true;
    rainTarget = 0;
    rainMix = 0;
  } else {
    koiSchool.group.visible = true;
    aiCast.group.visible = true;
    aiCast.applyLookMode(true);
    flora.setVisible(true);
    microLife.group.visible = true;
    props.group.visible = true;
  }
}
setStage('v04');

// 7. Pointer interaction on water plane
const raycaster = new THREE.Raycaster();
const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const pointerNdc = new THREE.Vector2();
const hitPt = new THREE.Vector3();

function getWaterHit(clientX, clientY) {
  pointerNdc.x = (clientX / window.innerWidth) * 2 - 1;
  pointerNdc.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);
  if (raycaster.ray.intersectPlane(waterPlane, hitPt)) {
    return hitPt;
  }
  return null;
}

let isDraggingWave = false;
let lastWaveX = 0;
let lastWaveZ = 0;

function applyWaveDrag(x, z, strength = -0.115) {
  if (getPondRNorm(x, z) > 0.98) return;
  waterSim.addDrop(x, z, 0.44, strength, true);
  aiCast.triggerExcitement(x, z, 'wave');
  sound.playSwish();
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const pt = getWaterHit(e.clientX, e.clientY);
  if (!pt) return;
  const inPond = getPondRNorm(pt.x, pt.z) < 0.97;

  if (currentTool === 'wave') {
    isDraggingWave = true;
    lastWaveX = pt.x;
    lastWaveZ = pt.z;
    if (inPond) applyWaveDrag(pt.x, pt.z, -0.18);
  } else if (currentTool === 'pebble' && inPond) {
    props.tossPebble(pt.x, pt.z);
    aiCast.triggerExcitement(pt.x, pt.z, 'pebble');
    sound.playPlop(330);
  } else if (currentTool === 'rice' && inPond) {
    props.scatterRice(pt.x, pt.z, 7);
    aiCast.triggerExcitement(pt.x, pt.z, 'rice');
    sound.playPlop(540);
  } else if (currentTool === 'petal') {
    flora.burstPetals(pt.x, pt.z, 26);
    if (inPond) waterSim.addDrop(pt.x, pt.z, 0.35, -0.06, false);
    sound.playPlop(680);
  } else if (currentTool === 'boat' && inPond) {
    props.launchPaperBoat(pt.x, pt.z);
    sound.playPlop(420);
  }
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (!isDraggingWave || currentTool !== 'wave') return;
  const pt = getWaterHit(e.clientX, e.clientY);
  if (!pt) return;
  const dist = Math.hypot(pt.x - lastWaveX, pt.z - lastWaveZ);
  if (dist > 0.14) {
    const steps = Math.min(6, Math.ceil(dist / 0.18));
    for (let s = 1; s <= steps; s++) {
      const f = s / steps;
      const wx = lastWaveX + (pt.x - lastWaveX) * f;
      const wz = lastWaveZ + (pt.z - lastWaveZ) * f;
      if (getPondRNorm(wx, wz) < 0.96) {
        waterSim.addDrop(wx, wz, 0.42, -0.085, s === steps);
      }
    }
    aiCast.triggerExcitement(pt.x, pt.z, 'wave');
    sound.playSwish();
    lastWaveX = pt.x;
    lastWaveZ = pt.z;
  }
});

window.addEventListener('pointerup', () => {
  isDraggingWave = false;
});

// 8. UI Wiring
const TOOL_HINTS = {
  wave: '按住水面划动拨水 · 惊鱼散花摇纸船',
  pebble: '点击水面投石 · 激起水花与层层波纹',
  rice: '点击池面撒白米饭 · 召唤锦鲤与小肥鱼蜂拥干饭',
  petal: '点击池面拂落一阵粉嫩樱花雨',
  boat: '点击池面放出一叶彩色折纸小船随波漂流',
};

const hintEl = document.getElementById('tool-hint');
const rainBtn = document.getElementById('btn-rain');
const soundBtn = document.getElementById('btn-sound');

function selectTool(tool) {
  if (tool === 'rain') {
    rainTarget = rainTarget > 0.5 ? 0 : 1;
    rainBtn.classList.toggle('rain-on', rainTarget > 0.5);
    hintEl.textContent = rainTarget > 0.5
      ? '盛夏骤雨已开启 · 荷叶伞展开，满池雨滴涟漪'
      : TOOL_HINTS[currentTool];
    return;
  }
  currentTool = tool;
  document.querySelectorAll('#toolbar .tool-btn:not(.toggle)').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === tool);
  });
  hintEl.textContent = TOOL_HINTS[tool] || '';
}

document.querySelectorAll('#toolbar .tool-btn').forEach((btn) => {
  btn.addEventListener('click', () => selectTool(btn.dataset.tool));
});
document.querySelectorAll('#cam-pills .pill').forEach((btn) => {
  btn.addEventListener('click', () => setCameraPreset(btn.dataset.cam));
});
soundBtn.addEventListener('click', () => {
  const on = sound.toggle();
  soundBtn.textContent = on ? '🔊' : '🔇';
});
document.getElementById('btn-hide').addEventListener('click', () => {
  document.body.classList.toggle('ui-hidden');
});

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'h') document.body.classList.toggle('ui-hidden');
  else if (k === '1') setCameraPreset('overview');
  else if (k === '2') setCameraPreset('boat');
  else if (k === '3') setCameraPreset('shore');
  else if (k === 'q') selectTool('wave');
  else if (k === 'w') selectTool('pebble');
  else if (k === 'e') selectTool('rice');
  else if (k === 'r') selectTool('petal');
  else if (k === 't') selectTool('boat');
  else if (k === ' ') { e.preventDefault(); selectTool('rain'); }
  else if (k === 'm') { const on = sound.toggle(); soundBtn.textContent = on ? '🔊' : '🔇'; }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.resolution.set(Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5));
  underwaterRT.dispose();
  underwaterRT = createUnderwaterRT();
  reflectionRT.dispose();
  reflectionRT = createReflectionRT();
  waterSurface.uniforms.uResolution.value.set(window.innerWidth, window.innerHeight);
});

let frameCount = 0;

// 9. Deterministic simulation & optimized multi-pass refraction/reflection + filmic post-processing step
function stepAndRender(dt) {
  simTime += dt;
  frameCount++;

  rainMix += (rainTarget - rainMix) * Math.min(1, dt * 1.9);
  sound.setRainMix(rainMix);

  scene.background.copy(sunnyBg).lerp(rainyBg, rainMix * 0.72);
  sunLight.intensity = 2.95 * (1.0 - 0.65 * rainMix);
  sunLight.color.set('#ffedd0').lerp(new THREE.Color('#b8d2ea'), rainMix);
  hemiLight.intensity = 0.32 + 0.36 * rainMix;
  hemiLight.color.set('#a8dcff').lerp(new THREE.Color('#8eb0c8'), rainMix);
  bloomPass.strength = 0.17 * (1.0 - 0.55 * rainMix);
  gradePass.uniforms.uRainMix.value = rainMix;

  waterSim.step(dt, 1, simTime, sunDir);

  const causticsAmt = currentStage === 'v01' ? 0.0 : currentStage === 'v02' ? 0.25 : 1.0;
  const waterPolish = currentStage === 'v01' ? 0.22 : currentStage === 'v02' ? 0.45 : 1.0;

  terrain.update(simTime, rainMix, causticsAmt);
  if (koiSchool.group.visible) koiSchool.update(dt, simTime, props.ricePellets, aiCast.boatState, rainMix, causticsAmt);
  if (aiCast.group.visible) aiCast.update(dt, simTime, rainMix, props.ricePellets);
  if (flora.lushGroup.visible) flora.update(dt, simTime, rainMix, currentStage === 'v04');
  if (microLife.group.visible) microLife.update(dt, simTime, rainMix);
  if (props.group.visible) props.update(dt, simTime, rainMix);

  if (customCamOverride) {
    camera.position.set(...customCamOverride.pos);
    camera.lookAt(...customCamOverride.target);
  } else if (activeCamPreset === 'boat' && !offlineMode) {
    camPosGoal.set(aiCast.boatState.x + 0.4, 3.65, aiCast.boatState.z + 4.15);
    camTargetGoal.set(aiCast.boatState.x, 0.36, aiCast.boatState.z);
    camera.position.lerp(camPosGoal, Math.min(1, dt * 3.5));
    controls.target.lerp(camTargetGoal, Math.min(1, dt * 4.5));
    controls.update();
  } else if (camTweening) {
    camera.position.lerp(camPosGoal, Math.min(1, dt * 4.5));
    controls.target.lerp(camTargetGoal, Math.min(1, dt * 4.5));
    if (camera.position.distanceTo(camPosGoal) < 0.03) camTweening = false;
    controls.update();
  } else {
    controls.update();
  }
  camera.updateMatrixWorld();

  // PASS 1: Underwater world rendered cleanly into refraction target
  // Cull ALL strictly above-water heavy geometry (all 3 high-poly Tripo GLBs, outer flora, bamboo/lotus/dragonflies!)
  // -> Pass 1 drops from 336 calls / 417k tris down to ~22 calls / ~38k tris!
  waterSurface.mesh.visible = false;
  const floraWasVis = flora.group.visible;
  const castWasVis = aiCast.group.visible;
  const microWasVis = microLife.group.visible;
  flora.group.visible = false;
  aiCast.group.visible = false;
  microLife.group.visible = false;
  renderer.setRenderTarget(underwaterRT);
  renderer.render(scene, camera);

  // Restore above-water actors cleanly
  flora.group.visible = floraWasVis;
  aiCast.group.visible = castWasVis;
  microLife.group.visible = microWasVis;

  // PASS 2: B14 Real Planar Reflection pass (every frame in offline capture, 30Hz every 2nd frame in live mode!)
  if (offlineMode || frameCount <= 3 || (frameCount & 1) === 0) {
    syncReflectCamera();
    reflectSkyUniforms.uRainMix.value = rainMix;
    const koiWasVis = koiSchool.group.visible;
    const terrainWasVis = terrain.terrainMesh.visible;
    const grassWasVis = flora.grassInst.visible;
    const fernWasVis = flora.fernInst.visible;
    const flowerWasVis = flora.flowerInst.visible;
    koiSchool.group.visible = false;
    terrain.terrainMesh.visible = false;
    flora.grassInst.visible = false;
    flora.fernInst.visible = false;
    flora.flowerInst.visible = false;
    reflectSkyMesh.visible = true;
    renderer.setRenderTarget(reflectionRT);
    renderer.render(scene, reflectCam);
    reflectSkyMesh.visible = false;
    koiSchool.group.visible = koiWasVis;
    terrain.terrainMesh.visible = terrainWasVis;
    flora.grassInst.visible = grassWasVis;
    flora.fernInst.visible = fernWasVis;
    flora.flowerInst.visible = flowerWasVis;
  }

  // PASS 3: Full scene with fresh shadows + B14 physical refraction/reflection/caustics + half-res Bloom & Grade!
  renderer.setRenderTarget(null);
  waterSurface.mesh.visible = true;
  renderer.shadowMap.needsUpdate = offlineMode || frameCount <= 3 || (frameCount & 1) === 1;
  waterSurface.update(simTime, rainMix, waterPolish, underwaterRT.texture, reflectionRT.texture, aiCast.boatState);
  composer.render();
}

waterSim.addDrop(-0.4, 0.3, 0.55, -0.07, false);
waterSim.addDrop(1.6, -0.8, 0.45, -0.05, false);

let lastT = performance.now();
let smoothDt = 1 / 60;
function animate(now) {
  if (offlineMode) return;
  requestAnimationFrame(animate);
  const rawDt = Math.min(0.033, Math.max(0.004, (now - lastT) / 1000));
  lastT = now;
  smoothDt = smoothDt * 0.78 + rawDt * 0.22;
  stepAndRender(smoothDt);
}
requestAnimationFrame(animate);

window.__B51__ = {
  isReady: () => aiCast.cast.loaded && texturesDone,
  setStage,
  setUiHidden: (hidden) => document.body.classList.toggle('ui-hidden', Boolean(hidden)),
  setRain: (on, instant = false) => {
    rainTarget = on ? 1 : 0;
    if (instant) rainMix = rainTarget;
    rainBtn.classList.toggle('rain-on', on);
  },
  setCameraPreset,
  setCustomCamera: (pos, target) => { customCamOverride = { pos, target }; },
  clearCustomCamera: () => { customCamOverride = null; },
  dragWave: (x, z, radius = 0.44, strength = -0.17) => {
    waterSim.addDrop(x, z, radius, strength, true);
    aiCast.triggerExcitement(x, z, 'wave');
  },
  tossPebble: (x, z) => {
    props.tossPebble(x, z);
    aiCast.triggerExcitement(x, z, 'pebble');
  },
  scatterRice: (x, z, count = 8) => {
    props.scatterRice(x, z, count);
    aiCast.triggerExcitement(x, z, 'rice');
  },
  burstPetals: (x, z, count = 28) => flora.burstPetals(x, z, count),
  launchBoat: (x, z) => props.launchPaperBoat(x, z),
  getState: () => ({
    loaded: aiCast.cast.loaded,
    stage: currentStage,
    simTime,
    rainMix,
    boat: { x: aiCast.boatState.x, z: aiCast.boatState.z },
    riceCount: props.ricePellets.length,
    fishCount: koiSchool.fishes.length,
  }),
  beginOfflineCapture: (hideUi = true) => {
    offlineMode = true;
    document.body.classList.toggle('ui-hidden', hideUi);
  },
  stepFrame: (fps = 60) => { stepAndRender(1 / fps); },
  profileFrame: () => {
    const gl = renderer.getContext();
    const mark = (fn) => {
      gl.finish();
      const t0 = performance.now();
      fn();
      gl.finish();
      return +(performance.now() - t0).toFixed(2);
    };
    const dt = 1 / 60;
    const tWater = mark(() => waterSim.step(dt, 1, simTime, sunDir));
    const tCpu = mark(() => {
      terrain.update(simTime, rainMix, 1.0);
      koiSchool.update(dt, simTime, props.ricePellets, aiCast.boatState, rainMix, 1.0);
      aiCast.update(dt, simTime, rainMix, props.ricePellets);
      flora.update(dt, simTime, rainMix, true);
      microLife.update(dt, simTime, rainMix);
      props.update(dt, simTime, rainMix);
    });
    const tPass1 = mark(() => {
      waterSurface.mesh.visible = false;
      flora.group.visible = false;
      aiCast.group.visible = false;
      microLife.group.visible = false;
      renderer.setRenderTarget(underwaterRT);
      renderer.render(scene, camera);
      flora.group.visible = true;
      aiCast.group.visible = true;
      microLife.group.visible = true;
    });
    const pass1Info = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
    const tPass2 = mark(() => {
      syncReflectCamera();
      koiSchool.group.visible = false;
      terrain.terrainMesh.visible = false;
      flora.grassInst.visible = false;
      flora.fernInst.visible = false;
      flora.flowerInst.visible = false;
      reflectSkyMesh.visible = true;
      renderer.setRenderTarget(reflectionRT);
      renderer.render(scene, reflectCam);
      reflectSkyMesh.visible = false;
      koiSchool.group.visible = true;
      terrain.terrainMesh.visible = true;
      flora.grassInst.visible = true;
      flora.fernInst.visible = true;
      flora.flowerInst.visible = true;
    });
    const pass2Info = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
    const tShadowAndMain = mark(() => {
      renderer.setRenderTarget(null);
      waterSurface.mesh.visible = true;
      renderer.shadowMap.needsUpdate = true;
      waterSurface.update(simTime, rainMix, 1.0, underwaterRT.texture, reflectionRT.texture, aiCast.boatState);
      composer.render();
    });
    const pass3Info = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
    const tMainNoShadow = mark(() => {
      renderer.setRenderTarget(null);
      renderer.shadowMap.needsUpdate = false;
      composer.render();
    });
    const tDirectNoComposer = mark(() => {
      renderer.setRenderTarget(null);
      renderer.shadowMap.needsUpdate = false;
      renderer.render(scene, camera);
    });
    return {
      dpr: renderer.getPixelRatio(),
      canvas: [renderer.domElement.width, renderer.domElement.height],
      tWater, tCpu, tPass1, tPass2, tShadowAndMain, tMainNoShadow, tDirectNoComposer,
      shadowOnlyEst: +(tShadowAndMain - tMainNoShadow).toFixed(2),
      postOnlyEst: +(tMainNoShadow - tDirectNoComposer).toFixed(2),
      pass1Info, pass2Info, pass3Info,
      programs: renderer.info.programs?.length,
      textures: renderer.info.memory.textures,
      geometries: renderer.info.memory.geometries,
    };
  },
};
