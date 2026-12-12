import * as THREE from 'three';
import { getPondRNorm, getTerrainY } from './pondConfig.js';
import { createOrigamiBoatMesh } from './aiCast.js';

// Interactive physics props & summer rainstorm system:
// - Pebbles (parabolic toss -> water splash droplets -> sinking to sandy floor)
// - White Rice Pellets (buoyant fluffy grains attracting koi & Dafeiyu whales to nibble!)
// - Extra colorful mini origami paper boats floating on ripples
// - Summer Rainstorm (diagonal silver rain streaks + high-frequency pond ripple drops + crown rings!)

export function createInteractProps(waterSim, onBubble = null) {
  const group = new THREE.Group();

  // 1. Falling & submerged pebbles
  const pebbleGeo = new THREE.DodecahedronGeometry(0.14, 1);
  const pebbleMat = new THREE.MeshStandardMaterial({ color: '#9c927d', roughness: 0.82 });
  const pebbles = [];

  // 2. Splash water droplets (tiny bright white-cyan beads)
  const dropGeo = new THREE.SphereGeometry(0.036, 6, 6);
  const dropMat = new THREE.MeshBasicMaterial({ color: '#ecfbff', transparent: true, opacity: 0.85 });
  const droplets = [];

  // 3. Delicate fluffy white rice grains floating on surface (natural subtle ivory, ZERO neon blowout!)
  const riceGeo = new THREE.SphereGeometry(0.026, 8, 6);
  riceGeo.scale(0.80, 0.58, 1.52);
  const riceMat = new THREE.MeshStandardMaterial({
    color: '#ece6d4',
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  const ricePellets = [];

  // 4. Extra mini origami boats placed by user
  const extraBoats = [];
  const boatPalettes = [
    ['#ffe6ef', '#ec6f9d'],
    ['#e8f6ff', '#2d92e0'],
    ['#fff7dc', '#f0a630'],
    ['#f4ecff', '#8b65d9'],
  ];

  // 5. Summer Rainstorm streaks + surface splash crown rings!
  const rainGroup = new THREE.Group();
  group.add(rainGroup);

  const RAIN_COUNT = 240;
  const streakGeo = new THREE.CylinderGeometry(0.0028, 0.0042, 0.72, 4);
  const streakMat = new THREE.MeshBasicMaterial({
    color: '#e8f7ff',
    transparent: true,
    opacity: 0.30,
    depthWrite: false,
  });
  const rainInst = new THREE.InstancedMesh(streakGeo, streakMat, RAIN_COUNT);
  rainInst.renderOrder = 22;
  rainGroup.add(rainInst);

  const rainDrops = [];
  for (let i = 0; i < RAIN_COUNT; i++) {
    rainDrops.push({
      x: (Math.random() - 0.5) * 20,
      y: Math.random() * 11,
      z: (Math.random() - 0.5) * 16,
      speed: 14 + Math.random() * 6,
    });
  }

  // Ultra-delicate feathered radial shader ripple rings (ZERO-ALLOCATION pooled InstancedMesh!)
  const RING_MAX = 64;
  const ringQuadGeo = new THREE.PlaneGeometry(0.32, 0.32);
  ringQuadGeo.rotateX(-Math.PI / 2);
  const ringProgressArr = new Float32Array(RING_MAX);
  ringProgressArr.fill(1.0);
  ringQuadGeo.setAttribute('aProgress', new THREE.InstancedBufferAttribute(ringProgressArr, 1));

  const ringSharedMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aProgress;
      varying vec2 vUv;
      varying float vProgress;
      void main() {
        vUv = uv;
        vProgress = aProgress;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vProgress;
      void main() {
        if (vProgress >= 0.99) discard;
        float d = length(vUv - vec2(0.5)) * 2.0;
        float r1 = exp(-pow((d - 0.82) / 0.055, 2.0));
        float r2 = exp(-pow((d - 0.56) / 0.065, 2.0)) * 0.42;
        float fade = 1.0 - vProgress;
        float alpha = (r1 + r2) * fade * fade * 0.44;
        if (alpha < 0.01) discard;
        vec3 col = mix(vec3(0.76, 0.95, 1.0), vec3(1.0, 1.0, 1.0), r1 * 0.65);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const ringInst = new THREE.InstancedMesh(ringQuadGeo, ringSharedMat, RING_MAX);
  ringInst.renderOrder = 18;
  ringInst.frustumCulled = false;
  group.add(ringInst);

  const rings = [];
  const ringDummy = new THREE.Object3D();
  for (let i = 0; i < RING_MAX; i++) {
    rings.push({ active: false, x: 0, z: 0, age: 1, maxAge: 0.56, maxScale: 1.5 });
    ringDummy.position.set(0, -20, 0);
    ringDummy.scale.setScalar(0.0001);
    ringDummy.updateMatrix();
    ringInst.setMatrixAt(i, ringDummy.matrix);
  }
  ringInst.instanceMatrix.needsUpdate = true;
  let ringCursor = 0;

  function spawnSplashRing(x, z, maxScale = 1.6) {
    const r = rings[(ringCursor++) % RING_MAX];
    r.active = true;
    r.x = x;
    r.z = z;
    r.age = 0;
    r.maxAge = 0.56;
    r.maxScale = maxScale;
  }

  function spawnDroplets(x, z, count = 12, power = 1.0) {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(dropGeo, dropMat);
      const a = Math.random() * Math.PI * 2;
      const spd = (0.7 + Math.random() * 1.45) * power;
      m.position.set(x, 0.05, z);
      m.renderOrder = 20;
      group.add(m);
      droplets.push({
        mesh: m,
        vx: Math.cos(a) * spd,
        vy: (1.8 + Math.random() * 1.9) * power,
        vz: Math.sin(a) * spd,
        life: 0.55 + Math.random() * 0.25,
      });
    }
  }

  function tossPebble(targetX, targetZ) {
    const m = new THREE.Mesh(pebbleGeo, pebbleMat);
    m.scale.set(1.1, 0.68, 0.95);
    m.castShadow = true;
    m.receiveShadow = true;
    m.position.set(targetX, 2.8, targetZ + 0.55);
    group.add(m);
    pebbles.push({
      mesh: m,
      x: targetX,
      y: 2.8,
      z: targetZ + 0.55,
      vx: 0,
      vy: -1.8,
      vz: -1.3,
      splashed: false,
      settled: false,
      floorY: getTerrainY(targetX, targetZ) + 0.06,
    });
    if (pebbles.length > 26) {
      const old = pebbles.shift();
      group.remove(old.mesh);
    }
  }

  function scatterRice(targetX, targetZ, count = 7) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 0.72;
      const px = targetX + Math.cos(a) * r;
      const pz = targetZ + Math.sin(a) * r;
      if (getPondRNorm(px, pz) > 0.90) continue;
      const m = new THREE.Mesh(riceGeo, riceMat);
      m.position.set(px, 0.9 + Math.random() * 0.45, pz);
      m.rotation.y = Math.random() * Math.PI * 2;
      m.castShadow = true;
      m.renderOrder = 15;
      group.add(m);
      ricePellets.push({
        mesh: m,
        x: px,
        y: m.position.y,
        z: pz,
        vy: -2.2 - Math.random() * 0.6,
        vx: 0,
        vz: 0,
        landed: false,
        bites: 0,
        eaten: false,
        life: 18,
      });
    }
    if (ricePellets.length > 48) {
      const rm = ricePellets.splice(0, ricePellets.length - 48);
      rm.forEach((p) => group.remove(p.mesh));
    }
  }

  function launchPaperBoat(x, z) {
    if (getPondRNorm(x, z) > 0.85) return;
    const pal = boatPalettes[extraBoats.length % boatPalettes.length];
    const m = createOrigamiBoatMesh(0.48, pal[0], pal[1]);
    m.position.set(x, 0.0, z);
    const yaw = Math.random() * Math.PI * 2;
    m.rotation.y = yaw;
    group.add(m);
    waterSim.addDrop(x, z, 0.38, -0.11, true);
    spawnSplashRing(x, z, 2.2);
    extraBoats.push({
      mesh: m,
      x,
      z,
      vx: (Math.random() - 0.5) * 0.25,
      vz: (Math.random() - 0.5) * 0.25,
      yaw,
    });
    if (extraBoats.length > 8) {
      const old = extraBoats.shift();
      group.remove(old.mesh);
    }
  }

  const dummy = new THREE.Object3D();
  let rainRippleAccum = 0;

  function update(dt, time, rainMix) {
    // 1. Update tossed pebbles
    for (const p of pebbles) {
      if (p.settled) continue;
      if (!p.splashed) {
        p.vy -= 14.5 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.y <= 0.0) {
          p.splashed = true;
          p.vy = -1.1;
          p.vz *= 0.15;
          p.floorY = getTerrainY(p.x, p.z) + 0.06;
          waterSim.addDrop(p.x, p.z, 0.52, -0.34, true);
          spawnDroplets(p.x, p.z, 13, 1.0);
          spawnSplashRing(p.x, p.z, 1.85);
          if (onBubble) onBubble(p.x, -0.18, p.z, 8);
        }
      } else {
        // Sinking smoothly in clear water
        p.vy = Math.max(-1.2, p.vy - 1.5 * dt);
        p.y += p.vy * dt;
        if (p.y <= p.floorY) {
          p.y = p.floorY;
          p.settled = true;
        }
      }
      p.mesh.position.set(p.x, p.y, p.z);
    }

    // 2. Update splash droplets
    for (let i = droplets.length - 1; i >= 0; i--) {
      const d = droplets[i];
      d.life -= dt;
      d.vy -= 11.5 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      if (d.life <= 0 || d.mesh.position.y < -0.02) {
        group.remove(d.mesh);
        droplets.splice(i, 1);
      }
    }

    // 3. Update floating rice pellets
    for (let i = ricePellets.length - 1; i >= 0; i--) {
      const r = ricePellets[i];
      r.life -= dt;
      if (r.eaten || r.life <= 0) {
        if (r.eaten) spawnSplashRing(r.x, r.z, 1.8);
        group.remove(r.mesh);
        ricePellets.splice(i, 1);
        continue;
      }
      if (!r.landed) {
        r.vy -= 9.5 * dt;
        r.y += r.vy * dt;
        if (r.y <= 0.015) {
          r.landed = true;
          r.y = 0.015;
          waterSim.addDrop(r.x, r.z, 0.24, -0.065, false);
          spawnSplashRing(r.x, r.z, 1.3);
        }
      } else {
        const s = waterSim.sampleCPU(r.x, r.z);
        r.vx = (r.vx - s.gx * 2.2 * dt) * 0.94;
        r.vz = (r.vz - s.gz * 2.2 * dt) * 0.94;
        r.x += r.vx * dt;
        r.z += r.vz * dt;
        r.y = 0.018 + s.h * 0.24;
      }
      r.mesh.position.set(r.x, r.y, r.z);
    }

    // 4. Update extra mini paper boats
    for (const b of extraBoats) {
      const s = waterSim.sampleCPU(b.x, b.z);
      b.vx = (b.vx - s.gx * 2.6 * dt) * 0.96;
      b.vz = (b.vz - s.gz * 2.6 * dt) * 0.96;
      const rn = getPondRNorm(b.x, b.z);
      if (rn > 0.78) {
        const len = Math.max(0.01, Math.hypot(b.x, b.z));
        b.vx -= (b.x / len) * (rn - 0.78) * 3.5 * dt;
        b.vz -= (b.z / len) * (rn - 0.78) * 3.5 * dt;
      }
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.yaw += (b.vx * 0.2 - b.vz * 0.2 + Math.sin(time + b.x) * 0.08) * dt;
      b.mesh.position.set(b.x, -0.02 + s.h * 0.28, b.z);
      b.mesh.rotation.set(s.gz * 0.85, b.yaw, -s.gx * 0.85);
    }

    // 5. Summer Rainstorm streaks + constant pond ripple drops!
    rainGroup.visible = rainMix > 0.02;
    if (rainMix > 0.02) {
      streakMat.opacity = 0.44 * rainMix;
      const activeCount = Math.floor(RAIN_COUNT * Math.min(1, rainMix * 1.15));
      for (let i = 0; i < RAIN_COUNT; i++) {
        const rd = rainDrops[i];
        rd.y -= rd.speed * dt;
        rd.x -= 2.2 * dt;
        if (rd.y < 0.0) {
          rd.x = (Math.random() - 0.5) * 20;
          rd.y = 8.5 + Math.random() * 4.5;
          rd.z = (Math.random() - 0.5) * 16;
        }
        dummy.position.set(rd.x, rd.y, rd.z);
        dummy.rotation.set(0, 0, -0.14);
        dummy.scale.setScalar(i < activeCount ? 1.0 : 0.0001);
        dummy.updateMatrix();
        rainInst.setMatrixAt(i, dummy.matrix);
      }
      rainInst.instanceMatrix.needsUpdate = true;

      // Inject 15 crisp, legible raindrop ripples per second right onto the tranquil glass surface!
      rainRippleAccum += dt * 15 * rainMix;
      while (rainRippleAccum >= 1.0) {
        rainRippleAccum -= 1.0;
        const a = Math.random() * Math.PI * 2;
        const rad = Math.sqrt(Math.random()) * 0.92;
        const rx = Math.cos(a) * 5.6 * rad;
        const rz = Math.sin(a) * 4.3 * rad;
        if (getPondRNorm(rx, rz) < 0.94) {
          waterSim.addDrop(rx, rz, 0.26, -0.052 - Math.random() * 0.036, false);
          if (Math.random() < 0.50) spawnSplashRing(rx, rz, 1.45);
        }
      }
    }

    // 6. Update pooled feathered splash ripple rings (zero per-frame material allocation!)
    for (let i = 0; i < RING_MAX; i++) {
      const r = rings[i];
      if (!r.active) {
        ringProgressArr[i] = 1.0;
        continue;
      }
      r.age += dt;
      const t = r.age / r.maxAge;
      if (t >= 1.0) {
        r.active = false;
        ringProgressArr[i] = 1.0;
        ringDummy.position.set(0, -20, 0);
        ringDummy.scale.setScalar(0.0001);
        ringDummy.updateMatrix();
        ringInst.setMatrixAt(i, ringDummy.matrix);
      } else {
        ringProgressArr[i] = t;
        ringDummy.position.set(r.x, 0.022, r.z);
        ringDummy.scale.setScalar(0.35 + t * r.maxScale);
        ringDummy.updateMatrix();
        ringInst.setMatrixAt(i, ringDummy.matrix);
      }
    }
    ringInst.instanceMatrix.needsUpdate = true;
    ringQuadGeo.attributes.aProgress.needsUpdate = true;
  }

  return {
    group,
    ricePellets,
    tossPebble,
    scatterRice,
    launchPaperBoat,
    spawnSplashRing,
    update,
  };
}
