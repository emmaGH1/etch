import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { toon, glow, hull, ribbon } from './kit';
import { PAL, rng, toTex } from './textures';
import type { PlayerPhase } from './types';

export interface HeroPose {
  /** Horizontal speed in metres/second; physics owns all values in this pose. */
  speed: number;
  leanAngle: number;
  squashY: number;
  phase: PlayerPhase;
  grounded: boolean;
  boosting: boolean;
}

export interface Hero {
  group: THREE.Group;
  update(t: number, pose: HeroPose, groundY: number): void;
}

type V = [number, number, number];
/** Smoothed 0..1 blend weights per morph state, so HIGH/LOW/CLOCK cross-fade instead of popping. */
interface StateWeights { high: number; low: number; clock: number; speed: number; dt: number }
type Rig = { root: THREE.Group; animate(t: number, pose: HeroPose, w: StateWeights): void };
const v = (p: V) => new THREE.Vector3(...p);
const up = new THREE.Vector3(0, 1, 0);
const ceramic = toon({ color: PAL.cream });
const fabric = toon({ color: '#e1ddcd' });
const black = toon({ color: PAL.obsidian });
const charcoal = toon({ color: '#333043' });
const purple = toon({ color: '#242338' });
const glass = toon({ color: '#19262f', emissive: '#263649', emissiveIntensity: 0.28 });
const glassGlint = toon({ color: '#456274', emissive: '#344758', emissiveIntensity: 0.45 });
const silver = toon({ color: '#a9a2a0' });
const lime = glow(PAL.lime, 1.65);
const limeDim = glow('#83be25', 0.95);
const gold = glow('#ffca73', 1.38);

function joint(parent: THREE.Object3D, p: V = [0, 0, 0]) {
  const g = new THREE.Group();
  g.position.set(...p);
  parent.add(g);
  return g;
}

function part(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, p: V, ink = 0.015) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...p);
  m.castShadow = ink > 0;
  if (ink) hull(m, ink);
  parent.add(m);
  return m;
}

function box(parent: THREE.Object3D, p: V, size: V, radius: number, mat: THREE.Material, ink = 0.015) {
  return part(parent, new RoundedBoxGeometry(...size, 2, radius), mat, p, ink);
}

function orb(parent: THREE.Object3D, p: V, size: V, mat: THREE.Material, ink = 0.015, detail = 16) {
  const geo = new THREE.SphereGeometry(1, detail, Math.max(6, detail / 2));
  geo.scale(...size);
  return part(parent, geo, mat, p, ink);
}

function bone(parent: THREE.Object3D, a: V, b: V, r0: number, r1: number, mat: THREE.Material, ink = 0.012, sides = 9) {
  const start = v(a), delta = v(b).sub(start);
  const center = start.clone().addScaledVector(delta, 0.5);
  const m = part(parent, new THREE.CylinderGeometry(r1, r0, delta.length(), sides), mat, center.toArray(), ink);
  m.quaternion.setFromUnitVectors(up, delta.normalize());
  return m;
}

/** A flat, real-geometry badge; still crisp when the camera catches it edge-on. */
function mark(parent: THREE.Object3D, pitch: number, xMat: THREE.Material, barMat: THREE.Material) {
  for (const [x, y] of [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]]) {
    box(parent, [(x - 1.49) * pitch, (1 - y) * pitch, 0], [pitch * 0.87, pitch * 0.87, 0.012], 0.005, xMat, 0);
  }
  for (const [x, w] of [[1.76, 0.40], [2.27, 0.28]]) {
    box(parent, [x * pitch, 0, 0], [pitch * w, pitch * 2.87, 0.012], 0.005, barMat, 0);
  }
}

/** A ring-built crystal taper with deliberately flat, cut facets. */
function crystal(rings: [number, number][], sides: number, depth = 1, firstRing = 0) {
  const verts: number[] = [];
  const point = (i: number, k: number) => {
    const [y, r] = rings[i];
    const a = (k + 0.5 + ((i + firstRing) % 2) * 0.25) * 2 * Math.PI / sides;
    return [Math.sin(a) * r, y, Math.cos(a) * r * depth];
  };
  for (let i = 1; i < rings.length; i++) {
    for (let k = 0; k < sides; k++) {
      const a = point(i - 1, k), b = point(i - 1, k + 1), c = point(i, k), d = point(i, k + 1);
      if (rings[i - 1][1] > 0) verts.push(...a, ...b, ...c);
      if (rings[i][1] > 0) verts.push(...b, ...d, ...c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

function brushedCopper() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 256, 128);
  grad.addColorStop(0, '#713922');
  grad.addColorStop(0.44, '#e5a571');
  grad.addColorStop(1, '#985432');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);
  const random = rng(42);
  for (let i = 0; i < 620; i++) {
    ctx.fillStyle = random() > 0.55 ? 'rgba(255,222,176,.23)' : 'rgba(64,19,8,.14)';
    ctx.fillRect(random() * 256, random() * 128, random() * 72 + 5, 1);
  }
  return toon({ map: toTex(canvas) });
}

function scarfTail(parent: THREE.Object3D) {
  const n = 22;
  const pos = new Float32Array((n + 1) * 6);
  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  const geo = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', attr);
  geo.setIndex(indices);
  const silk = toon({ color: PAL.lime, emissive: '#557e1b', emissiveIntensity: 0.67, side: THREE.DoubleSide });
  const tail = part(parent, geo, silk, [-0.16, -0.11, -0.21], 0);
  tail.frustumCulled = false;
  tail.castShadow = true;
  return (t: number, action: boolean, whip = 0) => {
    // CLOCK whip: high-frequency, longer, flatter streaming; the silk glows hotter too.
    silk.emissiveIntensity = 0.67 + 1.1 * whip;
    const freq = (action ? 11 : 7.2) + 9 * whip;
    for (let i = 0; i < n + 1; i++) {
      const u = i / n;
      const wave = Math.sin(t * freq - u * (8.0 + 4 * whip));
      const twitch = (0.04 + 0.05 * whip) * Math.sin(t * (10 + 16 * whip) - u * 13);
      const x = -0.59 * u + u * wave * (0.10 - 0.03 * whip);
      const y = 0.09 * Math.sin(Math.PI * u) - 0.25 * u + (wave * (0.13 - 0.05 * whip) + twitch) * u + 0.12 * whip * u;
      const z = -u * ((action ? 1.37 : 1.02) + 0.55 * whip);
      const w = 0.09 * (1 - 0.36 * u) * (i === n ? 0.05 : 1);
      const twist = 0.62 + 0.31 * Math.sin(t * 6 - u * 4.5);
      attr.setXYZ(i * 2, x - w * Math.cos(twist), y + w * Math.sin(twist), z);
      attr.setXYZ(i * 2 + 1, x + w * Math.cos(twist), y - w * Math.sin(twist), z);
    }
    attr.needsUpdate = true;
    geo.computeVertexNormals();
  };
}

function discRider(): Rig {
  const root = new THREE.Group();
  const carve = joint(root, [0, 0.34, 0]);
  const deck = joint(carve, [0, -0.014, 0]);
  deck.scale.set(0.82, 1, 1.13);
  const copper = brushedCopper();
  const cyl = (y: number, rt: number, rb: number, h: number, mat: THREE.Material, ink = 0.015) =>
    part(deck, new THREE.CylinderGeometry(rt, rb, h, 32), mat, [0, y, 0], ink);
  cyl(-0.060, 0.875, 0.755, 0.148, black, 0.022);
  // Under-disc trim owns its material so its colour can track state + speed.
  const trim = glow(PAL.lime, 1.65);
  cyl(-0.049, 0.895, 0.874, 0.050, trim, 0);
  cyl(0.040, 0.795, 0.882, 0.099, copper, 0.012);
  cyl(0.09, 0.695, 0.708, 0.023, charcoal, 0.011);
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * Math.PI / 4;
    const screw = part(deck, new THREE.CylinderGeometry(0.026, 0.026, 0.012, 7), i % 2 ? limeDim : silver, [Math.sin(a) * 0.736, 0.095, Math.cos(a) * 0.736], 0);
    screw.rotation.y = a;
  }
  cyl(-0.132, 0.57, 0.47, 0.052, copper);
  cyl(-0.167, 0.386, 0.352, 0.026, trim, 0);

  // State halo: a ring floating under the disc that blooms/compresses with the morph.
  const haloMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.04, 6, 56), haloMat);
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -0.24;
  halo.renderOrder = 2;
  carve.add(halo);
  const halo2 = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.018, 5, 56), haloMat);
  halo2.rotation.x = Math.PI / 2;
  halo2.position.y = -0.3;
  halo2.renderOrder = 2;
  carve.add(halo2);

  // Opposing feet and open knees sell the longboard stance, rather than a seated figure.
  const hips = joint(carve, [0.014, 0.99, -0.105]);
  orb(hips, [0, 0.014, 0], [0.305, 0.212, 0.232], purple, 0.016, 10);
  const legs: { hip: V; knee: V; ankle: V; yaw: number }[] = [
    { hip: [-0.185, 0.98, -0.155], knee: [-0.42, 0.69, 0.35], ankle: [-0.28, 0.27, 0.56], yaw: -0.68 },
    { hip: [0.208, 0.98, -0.135], knee: [0.46, 0.66, -0.19], ankle: [0.25, 0.27, -0.53], yaw: 0.50 },
  ];
  for (const { hip, knee, ankle, yaw } of legs) {
    bone(carve, hip, knee, 0.166, 0.132, purple);
    orb(carve, knee, [0.137, 0.136, 0.137], purple, 0.011, 10);
    bone(carve, knee, ankle, 0.127, 0.087, charcoal);
    const shoe = joint(carve, [ankle[0], 0.173, ankle[2]]);
    shoe.rotation.y = yaw;
    box(shoe, [0, -0.022, 0.059], [0.232, 0.089, 0.425], 0.042, ceramic, 0.012);
    box(shoe, [0, 0.047, 0.056], [0.224, 0.13, 0.401], 0.059, black);
    box(shoe, [0, 0.100, 0.093], [0.145, 0.018, 0.088], 0.008, limeDim, 0);
  }

  const torso = joint(carve, [0.012, 1.035, -0.105]);
  torso.rotation.set(0.27, -0.19, -0.15);
  part(torso, crystal([[-0.07, 0], [-0.045, 0.286], [0.20, 0.317], [0.52, 0.409], [0.61, 0.255], [0.649, 0]], 10, 0.66), ceramic, [0, 0, 0], 0.019);
  box(torso, [0, 0.002, 0], [0.528, 0.102, 0.405], 0.046, fabric, 0.01);
  const patch = joint(torso, [0.006, 0.355, -0.255]);
  patch.rotation.y = Math.PI;
  patch.rotation.x = -0.075;
  box(patch, [0, 0, 0], [0.476, 0.392, 0.065], 0.048, fabric, 0.007);
  mark(joint(patch, [0, 0.009, 0.037]), 0.098, black, limeDim);

  const arms = [-1, 1].map(s => {
    const arm = joint(torso, [s * 0.32, 0.5, 0.01]);
    const elbow: V = [s * (s < 0 ? 0.25 : 0.36), -0.24, s < 0 ? 0.12 : -0.115];
    const wrist: V = [s * (s < 0 ? 0.43 : 0.61), -0.32, s < 0 ? 0.31 : -0.23];
    orb(arm, [0, 0, 0], [0.14, 0.145, 0.135], ceramic, 0.014, 10);
    bone(arm, [0, 0, 0], elbow, 0.138, 0.116, ceramic, 0.014);
    orb(arm, elbow, [0.117, 0.117, 0.115], ceramic, 0.01, 10);
    bone(arm, elbow, wrist, 0.107, 0.073, fabric, 0.012);
    orb(arm, wrist, [0.11, 0.071, 0.101], black, 0.012, 10);
    return arm;
  });
  bone(torso, [0, 0.55, 0.015], [0, 0.759, 0.021], 0.157, 0.14, charcoal);
  const collar = part(torso, new THREE.TorusGeometry(0.186, 0.044, 8, 24), toon({ color: PAL.lime, emissive: '#608418', emissiveIntensity: 0.5 }), [0, 0.639, 0.025], 0.01);
  collar.rotation.x = Math.PI / 2;
  const scarf = scarfTail(joint(torso, [0.025, 0.75, 0.007]));

  const head = joint(torso, [0, 0.883, 0.059]);
  const hoodGeo = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0.89, Math.PI - 0.89);
  hoodGeo.rotateX(Math.PI / 2);
  hoodGeo.scale(0.306, 0.351, 0.325);
  const hoodVerts = hoodGeo.getAttribute('position');
  for (let i = 0; i < hoodVerts.count; i++) {
    // Drop the fabric into a draped point around the back of the collar.
    const back = Math.max(0, -hoodVerts.getZ(i) / 0.325);
    const low = Math.max(0, -hoodVerts.getY(i) / 0.351);
    hoodVerts.setY(i, hoodVerts.getY(i) - 0.18 * back * low);
    hoodVerts.setZ(i, hoodVerts.getZ(i) - 0.06 * back * low);
  }
  hoodGeo.computeVertexNormals();
  part(head, hoodGeo, ceramic, [0, 0.03, -0.037], 0.019);
  const seam = new THREE.TorusGeometry(1, 0.047, 7, 26);
  seam.scale(0.239, 0.274, 0.26);
  part(head, seam, fabric, [0, 0.03, 0.167], 0.009);
  orb(head, [0, -0.006, 0.041], [0.235, 0.263, 0.248], black, 0.012, 14);
  box(head, [0, -0.019, 0.219], [0.416, 0.2, 0.155], 0.072, glass, 0.01);
  box(head, [0, 0.003, 0.295], [0.332, 0.046, 0.019], 0.008, glassGlint, 0);
  for (const s of [-1, 1]) {
    bone(head, [s * 0.242, -0.014, 0.034], [s * 0.323, -0.014, 0.034], 0.14, 0.123, charcoal, 0.014, 14);
    bone(head, [s * 0.323, -0.014, 0.034], [s * 0.339, -0.014, 0.034], 0.092, 0.092, copper, 0, 14);
    box(head, [s * 0.343, -0.014, 0.034], [0.014, 0.089, 0.044], 0.006, lime, 0);
  }

  const trimColor = new THREE.Color(), haloColor = new THREE.Color();
  return { root, animate(t, pose, w) {
    const { speed, leanAngle, squashY, grounded, boosting } = pose;
    const effort = Math.min(speed / 18, 1);
    // Stance cross-fades with the morph weights (HIGH tall, LOW crouched, CLOCK tucked).
    const stance = 1.03 * w.high + 0.86 * w.low + 0.95 * w.clock;
    const height = squashY * stance;
    const bank = leanAngle * (1 + 0.45 * w.low + 0.15 * w.clock);
    const hover = 0.085 * w.high * (1 + 0.35 * Math.sin(t * 2.4)) - 0.045 * w.low;
    carve.position.y = (grounded ? 0.36 : 0.39) + 0.025 * Math.sin(t * (3.2 + 2.4 * w.clock)) + hover;
    carve.rotation.set(0.035 + 0.075 * effort + 0.07 * w.clock * effort - (grounded ? 0 : 0.11), Math.PI, bank);
    carve.scale.set(1 + (1 - height) * 0.24, height, 1);
    // CLOCK: deep aerodynamic surf tuck; head lifts to keep the visor on the line.
    torso.rotation.x = 0.22 + 0.14 * effort + 0.045 * Math.cos(t * 3.2) + 0.34 * w.clock + 0.06 * w.low;
    torso.rotation.z = -0.15 + 0.22 * bank + 0.033 * Math.cos(t * 3.2);
    const open = 0.32 * w.high, swept = 0.22 * w.clock;
    arms[0].rotation.z = -0.06 - 0.10 * Math.sin(t * 3.2) - (grounded ? 0 : 0.19) - open + swept * 0.4;
    arms[1].rotation.z = 0.08 + 0.10 * Math.sin(t * 3.2 + 0.5) + (grounded ? 0 : 0.19) + open - swept * 0.4;
    arms[0].rotation.x = -0.5 * swept * 2;
    arms[1].rotation.x = -0.5 * swept * 2;
    head.rotation.y = 0.18 + leanAngle * 0.75 + 0.14 * Math.cos(t * 2.0) * (1 - 0.6 * w.clock);
    head.rotation.x = -0.09 + 0.035 * Math.sin(t * 2.7) - 0.26 * w.clock;
    scarf(t, boosting || effort > 0.65, w.clock * (0.55 + 0.45 * effort));

    // Under-disc trim: lime-white when HIGH, copper-gold when LOW, hot acid-lime with CLOCK speed.
    trimColor.setRGB(0.80 * w.high + 0.85 * w.low + 0.73 * w.clock, 1.0 * w.high + 0.62 * w.low + 1.0 * w.clock, 0.72 * w.high + 0.22 * w.low + 0.22 * w.clock);
    trim.color.copy(trimColor).multiplyScalar(1.25 + 0.6 * w.high + 0.9 * w.clock * (0.5 + w.speed) + 0.5 * Math.sin(t * 9) * w.clock * w.speed);

    // Halo: expanded + bright (HIGH), compressed copper-gold (LOW), strobing lime (CLOCK).
    haloColor.setRGB(0.88 * w.high + 0.85 * w.low + 0.73 * w.clock, 1.0 * w.high + 0.66 * w.low + 1.0 * w.clock, 0.78 * w.high + 0.25 * w.low + 0.22 * w.clock);
    haloMat.color.copy(haloColor).multiplyScalar(1.6 + 0.9 * w.clock);
    const breathe = Math.sin(t * (2.4 + 8 * w.clock));
    const hr = 1.08 * w.high + 0.74 * w.low + 0.96 * w.clock + 0.05 * breathe * (w.high + w.clock);
    halo.scale.set(hr, hr, 1 + 0.6 * w.high);
    halo2.scale.setScalar(hr * (1.0 + 0.08 * breathe * w.high));
    halo.position.y = -0.24 - 0.05 * w.high * (1 + breathe * 0.4) + 0.08 * w.low;
    halo2.position.y = halo.position.y - 0.06 - 0.04 * w.high;
    haloMat.opacity = Math.min(1, 0.55 * w.high + 0.4 * w.low + (0.45 + 0.4 * w.speed) * w.clock);
  } };
}

function shadow(parent: THREE.Group, size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const fade = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  fade.addColorStop(0, 'rgba(35,22,31,.42)');
  fade.addColorStop(0.5, 'rgba(35,22,31,.19)');
  fade.addColorStop(1, 'rgba(35,22,31,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  const mat = new THREE.MeshBasicMaterial({ map: toTex(canvas, { repeat: false }), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  const plane = part(parent, new THREE.PlaneGeometry(size, size * 0.9), mat, [0, 0.034, 0], 0);
  plane.rotation.x = -Math.PI / 2;
  return plane;
}

function wake(parent: THREE.Group) {
  const length = 3.2;
  const altitude = 0.31;
  const curves = [-1, 1].map(s => new THREE.CatmullRomCurve3([
    v([s * 0.19, altitude, 0.25]),
    v([s * 0.22, 0.22, 0.8]),
    v([s * 0.15, 0.18, length * 0.68]),
    v([s * 0.06, 0.12, length]),
  ]));
  const ribbons = curves.map((curve, i) => {
    const r = ribbon(curve, 0.043, i === 0 ? PAL.lime : '#ffb360', { intensity: 1.45, taper: 0.82, segments: 24 });
    parent.add(r);
    const uniform = (r.material as THREE.ShaderMaterial).uniforms.uColor as { value: THREE.Color };
    return { r, uniform, base: uniform.value.clone(), clock: new THREE.Color(PAL.lime).multiplyScalar(2.6) };
  });
  const random = rng(606);
  const geo = new THREE.OctahedronGeometry(0.042);
  const motes = Array.from({ length: 18 }, (_, i) => ({
    mesh: part(parent, geo, i % 3 ? lime : gold, [0, 0, 0], 0),
    curve: curves[i % 2], phase: random(), size: 0.62 + random() * 0.66,
    dx: random() - 0.5, dy: random(), spin: 2 + random() * 5,
  }));
  return (t: number, pose: HeroPose, w: StateWeights) => {
    parent.visible = pose.speed > 1.1;
    if (!parent.visible) return;
    parent.scale.z = 0.15 + Math.min(pose.speed / 20, 1.4) * (1 + 0.35 * w.clock);
    // CLOCK: twin tails both turn bright acid-lime and widen.
    for (const rb of ribbons) {
      rb.uniform.value.copy(rb.base).lerp(rb.clock, w.clock);
      rb.r.scale.x = 1 + 0.45 * w.clock;
    }
    for (const m of motes) {
      const u = (m.phase + t * 0.65) % 1;
      m.curve.getPoint(u, m.mesh.position);
      m.mesh.position.x += m.dx * (0.11 + u * 0.72);
      m.mesh.position.y += m.dy * (0.08 + 0.17 * u) + 0.055 * Math.sin(u * 13 + m.spin);
      m.mesh.rotation.set(t * m.spin, t * 2 + m.phase * 6, u * 3);
      const fade = Math.min(1, u * 14, (1 - u) * 6) * m.size;
      m.mesh.scale.set(fade, fade, fade * (pose.boosting ? 3 : 1.5));
    }
  };
}

/** CLOCK speed aura: an elongated fresnel shell streaming behind the rider. */
function speedAura(parent: THREE.Group) {
  const geo = new THREE.SphereGeometry(1, 20, 14);
  geo.scale(0.95, 1.05, 1.75);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(PAL.lime).multiplyScalar(2.2) }, uOpacity: { value: 0 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity; uniform float uTime;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){
        float rim = pow(1.0 - abs(dot(vN, vV)), 2.4);
        float streak = 0.55 + 0.45 * sin(vP.z * 9.0 - uTime * 26.0 + sin(atan(vP.x, vP.y) * 6.0) * 1.5);
        float tail = smoothstep(-1.2, 1.4, vP.z);
        gl_FragColor = vec4(uColor, rim * streak * tail * uOpacity);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const shell = new THREE.Mesh(geo, mat);
  shell.position.set(0, 1.05, 0.35);
  shell.renderOrder = 4;
  parent.add(shell);
  return (t: number, w: StateWeights) => {
    const k = w.clock * Math.min(1, 0.25 + w.speed * 1.1);
    shell.visible = k > 0.02;
    mat.uniforms.uOpacity.value = 0.85 * k;
    mat.uniforms.uTime.value = t;
    shell.scale.set(1, 1, 1 + 0.35 * w.speed + 0.05 * Math.sin(t * 31));
  };
}

/** LOW grounding ring: a compressed obsidian + copper-gold disc pinned to the ground under the rider. */
function groundRing(parent: THREE.Group) {
  const inkMat = new THREE.MeshBasicMaterial({ color: PAL.obsidian, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const goldMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#d9b85e').multiplyScalar(1.7), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 1.02, 48), inkMat);
  const inner = new THREE.Mesh(new THREE.RingGeometry(0.92, 0.98, 48), goldMat);
  for (const m of [ring, inner]) { m.rotation.x = -Math.PI / 2; m.renderOrder = 1; parent.add(m); }
  let pulse = 0, wasGrounded = true;
  return (t: number, pose: HeroPose, w: StateWeights, altitude: number) => {
    // A ground slam re-triggers a compressive pulse.
    if (pose.grounded && !wasGrounded && pose.squashY < 0.75) pulse = 1;
    wasGrounded = pose.grounded;
    pulse = Math.max(0, pulse - w.dt * 3.2);
    const y = 0.045 - altitude;
    ring.position.y = y;
    inner.position.y = y + 0.004;
    const s = (0.92 + 0.04 * Math.sin(t * 5)) * (1 - 0.12 * pulse) + 0.5 * pulse * (1 - pulse) * 2;
    ring.scale.setScalar(s);
    inner.scale.setScalar(s);
    const fade = Math.max(0, 1 - altitude * 0.5);
    inkMat.opacity = (0.5 * w.low + 0.3 * pulse) * fade;
    goldMat.opacity = Math.min(1, 0.85 * w.low + 0.8 * pulse) * fade;
  };
}

export function buildHero(): Hero {
  const group = new THREE.Group();
  const rig = discRider();
  group.add(rig.root);
  const shadowMesh = shadow(group, 2.1);
  const updateWake = wake(joint(group));
  const updateAura = speedAura(group);
  const updateGround = groundRing(group);
  const w: StateWeights = { high: 1, low: 0, clock: 0, speed: 0, dt: 0 };
  let last = -1;
  return {
    group,
    update(t, pose, groundY) {
      const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last));
      last = t;
      // ~120 ms cross-fade between morph silhouettes.
      w.dt = dt;
      w.high = THREE.MathUtils.damp(w.high, pose.phase === 'SIGNAL' ? 1 : 0, 16, dt);
      w.low = THREE.MathUtils.damp(w.low, pose.phase === 'GROUND' ? 1 : 0, 16, dt);
      w.clock = THREE.MathUtils.damp(w.clock, pose.phase === 'CLOCK' ? 1 : 0, 16, dt);
      const sum = w.high + w.low + w.clock || 1;
      w.high /= sum; w.low /= sum; w.clock /= sum;
      w.speed = THREE.MathUtils.damp(w.speed, Math.min(1, pose.speed / 19), 6, dt);
      rig.animate(t, pose, w);
      const altitude = Math.max(0, group.position.y - groundY);
      shadowMesh.position.y = 0.035 - altitude;
      shadowMesh.material.opacity = Math.max(0, 1 - altitude * 0.37);
      updateWake(t, pose, w);
      updateAura(t, w);
      updateGround(t, pose, w, altitude);
    },
  };
}
