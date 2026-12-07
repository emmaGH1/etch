import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { hull, ribbon } from './kit';
import { brushedTex, glowTex, PAL, rng } from './textures';
import type { PlayerPhase } from './types';

export interface HeroPose {
  /** Horizontal speed in metres/second; physics owns all values in this pose. */
  speed: number;
  leanAngle: number;
  squashY: number;
  phase: PlayerPhase;
  grounded: boolean;
  boosting: boolean;
  /** Orbiting bit-nodes to show (0..4), e.g. cleared bus gates. */
  nodes?: number;
  /** Bus bits; bit i lights node i lime (1) or gold (0). */
  nodeBits?: number;
}

export interface Hero {
  group: THREE.Group;
  update(t: number, pose: HeroPose, groundY: number): void;
}

/** Smoothed 0..1 blend weights per phase so silhouettes cross-fade instead of popping. */
interface Weights { high: number; low: number; clock: number; speed: number; air: number; dt: number }
type V = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);
const PHASE_COLOR = {
  SIGNAL: new THREE.Color('#b9ff39'),
  GROUND: new THREE.Color('#ffb838'),
  CLOCK: new THREE.Color('#38f5ff'),
};

/* ───────────── cel ramp & comic-ink materials ───────────── */
const celRamp = new THREE.DataTexture(new Uint8Array([84, 172, 255]), 3, 1, THREE.RedFormat);
celRamp.minFilter = celRamp.magFilter = THREE.NearestFilter;
celRamp.generateMipmaps = false;
celRamp.needsUpdate = true;

const jacketLime = new THREE.MeshToonMaterial({ color: '#b9ff39', gradientMap: celRamp });
const jacketObsidian = new THREE.MeshToonMaterial({ color: '#171c28', gradientMap: celRamp });
const panelSlate = new THREE.MeshToonMaterial({ color: '#273142', gradientMap: celRamp });
const pants = new THREE.MeshToonMaterial({ color: '#1a2338', gradientMap: celRamp });
const sneakerCream = new THREE.MeshToonMaterial({ color: '#fbfaf2', gradientMap: celRamp });
const punkHair = new THREE.MeshToonMaterial({ color: '#ff3c88', gradientMap: celRamp });
const visor = new THREE.MeshPhysicalMaterial({ color: '#070a10', roughness: 0.04, metalness: 0.65, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.8 });
const obsidian = new THREE.MeshPhysicalMaterial({ color: '#141720', roughness: 0.25, metalness: 0.35, clearcoat: 0.85, clearcoatRoughness: 0.14 });
const copper = new THREE.MeshStandardMaterial({ map: brushedTex('#5a2a15', '#b86c40', '#f4b88e', 21), color: '#e6a57c', metalness: 0.92, roughness: 0.28 });
const goldPin = new THREE.MeshStandardMaterial({ map: brushedTex('#8a6526', '#deb664', '#fff2c8', 9), color: '#ffe5a3', metalness: 0.95, roughness: 0.22 });
const tealGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color('#38f5ff').multiplyScalar(1.8) });
const glint = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(2.4) });

function part(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, p: V = [0, 0, 0], r?: V, cast = true, outline = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...p);
  if (r) m.rotation.set(...r);
  m.castShadow = cast;
  parent.add(m);
  if (outline > 0) hull(m, outline);
  return m;
}
const joint = (parent: THREE.Object3D, p: V = [0, 0, 0], r?: V) => {
  const g = new THREE.Group();
  g.position.set(...p);
  if (r) g.rotation.set(...r);
  parent.add(g);
  return g;
};
const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, r);

/** Two-bone IK in a shared space: returns the mid joint for root→target with a bend pole. */
function solveIK(root: THREE.Vector3, target: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3) {
  const dir = target.clone().sub(root);
  const d = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.999);
  dir.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const bend = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return out.copy(root).addScaledVector(dir, a).addScaledVector(bend, h);
}

/** A capsule limb segment re-aimed every frame between two joints, inked for comic readability. */
class Segment {
  readonly mesh: THREE.Mesh;
  constructor(parent: THREE.Object3D, radius: number, readonly length: number, mat: THREE.Material, radiusEnd = radius, outline = 0.015) {
    const geo = new THREE.CapsuleGeometry(1, 1, 4, 12);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), k = THREE.MathUtils.lerp(radius, radiusEnd, THREE.MathUtils.clamp(y + 0.5, 0, 1));
      const ny = y > 0.5 ? 0.5 * length + (y - 0.5) * radiusEnd : y < -0.5 ? -0.5 * length + (y + 0.5) * radius : y * length;
      pos.setXYZ(i, pos.getX(i) * k, ny, pos.getZ(i) * k);
    }
    geo.computeVertexNormals();
    this.mesh = part(parent, geo, mat, [0, 0, 0], undefined, true, outline);
  }
  aim(a: THREE.Vector3, b: THREE.Vector3) {
    this.mesh.position.copy(a).lerp(b, 0.5);
    this.mesh.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  }
}

/** Elliptical chamfered DIP-wafer hover-deck outline. */
function boardShape(scale: number) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const z = 0.88 * Math.sign(s) * Math.abs(s) ** 0.82;
    const nose = z > 0 ? 1 - 0.3 * (z / 0.88) ** 2 : 1 + 0.08 * (-z / 0.88);
    const x = 0.35 * Math.sign(c) * Math.abs(c) ** 0.62 * nose;
    pts.push(new THREE.Vector2(x * scale, -z * scale));
  }
  return new THREE.Shape(pts);
}
function boardSlab(scale: number, depth: number, bevel: number) {
  const g = new THREE.ExtrudeGeometry(boardShape(scale), { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 4 });
  g.rotateX(-Math.PI / 2);
  return g;
}

function buildBoard(parent: THREE.Group, phaseMat: THREE.MeshBasicMaterial, phaseGlowMat: THREE.MeshBasicMaterial) {
  const board = joint(parent);
  // Obsidian wafer body with crisp ink hull
  part(board, boardSlab(1, 0.075, 0.022), obsidian, [0, -0.075, 0], undefined, true, 0.018);
  // Glowing phase edge trim sandwiched into the deck
  part(board, boardSlab(1.06, 0.02, 0), phaseMat, [0, -0.044, 0], undefined, false);
  // Brushed copper top IC die plate
  part(board, boardSlab(0.9, 0.014, 0.014), copper, [0, 0.002, 0], undefined, true, 0.01);
  // Protruding gold DIP-chip pins along both left & right rails (unmistakable silicon-chip hoverboard)
  const pinGeo = rbox(0.095, 0.024, 0.048, 0.006);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = -0.46 + i * 0.184;
      const taper = 1 - Math.abs(z) * 0.18;
      part(board, pinGeo, goldPin, [side * (0.37 * taper), -0.036, z], [0, 0, -side * 0.36], true, 0.008);
    }
  }
  // Center grip strip + footpads
  part(board, rbox(0.12, 0.014, 1.08, 0.006), obsidian, [0, 0.032, -0.02]);
  for (const z of [0.36, -0.38]) {
    part(board, rbox(0.42, 0.022, 0.24, 0.008), obsidian, [0.02, 0.035, z]);
    part(board, rbox(0.44, 0.008, 0.026, 0.003), phaseGlowMat, [0.02, 0.048, z + 0.12], undefined, false);
  }
  // Twin rear thruster cans
  const flames: THREE.Mesh[] = [];
  const flameMat = new THREE.MeshBasicMaterial({ color: PHASE_COLOR.SIGNAL.clone().multiplyScalar(2.6), transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false });
  const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(2.6) });
  for (const x of [-0.15, 0.15]) {
    const pod = joint(board, [x, -0.035, -0.78]);
    part(pod, new THREE.CylinderGeometry(0.068, 0.088, 0.25, 14), obsidian, [0, 0, 0], [Math.PI / 2, 0, 0], true, 0.012);
    part(pod, new THREE.TorusGeometry(0.07, 0.014, 6, 18), copper, [0, 0, -0.125]);
    part(pod, new THREE.CircleGeometry(0.056, 16), coreMat, [0, 0, -0.128], [0, Math.PI, 0], false);
    const flame = part(pod, new THREE.ConeGeometry(0.066, 0.56, 12, 1, true).rotateX(Math.PI).translate(0, 0.28, 0), flameMat, [0, 0, -0.12], [-Math.PI / 2, 0, 0], false);
    flame.renderOrder = 3;
    flames.push(flame);
  }
  const under = new THREE.MeshBasicMaterial({ map: glowTex(), color: PHASE_COLOR.SIGNAL.clone(), transparent: true, opacity: 0.84, blending: THREE.AdditiveBlending, depthWrite: false });
  const underGlow = part(board, new THREE.PlaneGeometry(1.15, 2.15), under, [0, -0.1, 0], [-Math.PI / 2, 0, 0], false);
  underGlow.renderOrder = 2;
  return { board, flames, flameMat, under };
}

function shoe(parent: THREE.Object3D, phaseGlowMat: THREE.MeshBasicMaterial) {
  const g = joint(parent);
  // Chunky stylized street sneakers with ink outlines & glowing heel sole
  part(g, rbox(0.155, 0.058, 0.34, 0.022), sneakerCream, [0, 0.029, 0.02], undefined, true, 0.014);
  part(g, rbox(0.14, 0.09, 0.29, 0.036), jacketObsidian, [0, 0.09, 0.0], undefined, true, 0.014);
  part(g, rbox(0.148, 0.018, 0.305, 0.006), phaseGlowMat, [0, 0.058, 0.02], undefined, false);
  part(g, rbox(0.12, 0.068, 0.095, 0.024), sneakerCream, [0, 0.135, -0.075], undefined, true, 0.012);
  return g;
}

/** Multi-segment phase-reactive scarf streaming behind the rider (carve space). */
function scarf(parent: THREE.Object3D) {
  const n = 24, pos = new Float32Array((n + 1) * 6), idx: number[] = [];
  for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  const geo = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', attr);
  geo.setIndex(idx);
  const silk = new THREE.MeshStandardMaterial({ color: PAL.lime, emissive: PAL.lime, emissiveIntensity: 0.95, roughness: 0.42, side: THREE.DoubleSide });
  const tail = part(parent, geo, silk);
  tail.frustumCulled = false;
  return (anchor: THREE.Vector3, t: number, speed: number, whip: number, phaseColor: THREE.Color) => {
    silk.color.copy(phaseColor);
    silk.emissive.copy(phaseColor);
    silk.emissiveIntensity = 0.78 + 1.15 * whip;
    const freq = 7.5 + speed * 5.2 + whip * 7.2, len = 0.95 + speed * 0.8 + whip * 0.35;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const wave = Math.sin(t * freq - u * (7.5 + 3 * whip));
      const flutter = (0.05 + 0.045 * whip) * Math.sin(t * (11 + 12 * whip) - u * 13);
      const x = anchor.x + 0.06 * u + u * wave * 0.12;
      const y = anchor.y - 0.3 * u * (1 - speed * 0.62) + (wave * 0.11 + flutter) * u;
      const z = anchor.z - u * len;
      const w = 0.088 * (1 - 0.42 * u) * (i === n ? 0.15 : 1);
      const twist = 0.7 + 0.4 * Math.sin(t * 6 - u * 4.5);
      attr.setXYZ(i * 2, x - w * Math.cos(twist), y + w * Math.sin(twist), z);
      attr.setXYZ(i * 2 + 1, x + w * Math.cos(twist), y - w * Math.sin(twist), z);
    }
    attr.needsUpdate = true;
    geo.computeVertexNormals();
  };
}

/** Expressive floating X-Bit shoulder buddy reacting to active logic phase. */
function bitBuddy(parent: THREE.Group, phaseMat: THREE.MeshBasicMaterial) {
  const faces: Record<PlayerPhase, THREE.CanvasTexture> = {
    SIGNAL: makeBitFace('1', '#b9ff39', '#0e131b'),
    GROUND: makeBitFace('0', '#ffb838', '#14110b'),
    CLOCK: makeBitFace('||', '#38f5ff', '#0b151a'),
  };
  const g = joint(parent, [-0.68, 1.54, -0.05]);
  // Dark silicon body with crisp ink hull
  part(g, rbox(0.28, 0.28, 0.14, 0.045), obsidian, [0, 0, 0], undefined, true, 0.015);
  part(g, rbox(0.30, 0.05, 0.15, 0.015), panelSlate, [0, -0.1, 0], undefined, false);
  // Copper antennae / pins sticking out top & bottom
  for (const x of [-0.075, 0.075]) {
    part(g, new THREE.CylinderGeometry(0.018, 0.018, 0.11, 8), goldPin, [x, 0.18, 0], undefined, false);
    part(g, new THREE.CylinderGeometry(0.016, 0.016, 0.07, 8), goldPin, [x, -0.17, 0], undefined, false);
    part(g, new THREE.SphereGeometry(0.026, 8, 8), phaseMat, [x, 0.24, 0], undefined, false);
  }
  const faceMat = new THREE.MeshBasicMaterial({ map: faces.SIGNAL, toneMapped: false });
  // Screen faces both camera (-z) and forward (+z)
  part(g, new THREE.PlaneGeometry(0.22, 0.22), faceMat, [0, 0.005, -0.072], [0, Math.PI, 0], false);
  part(g, new THREE.PlaneGeometry(0.22, 0.22), faceMat, [0, 0.005, 0.072], [0, 0, 0], false);

  let spin = 0;
  let lastPhase: PlayerPhase = 'SIGNAL';
  const cur = new THREE.Vector3(-0.68, 1.54, -0.05);
  const tgt = new THREE.Vector3();

  return (t: number, dt: number, pose: HeroPose, torsoY: number, pulse: number) => {
    if (pose.phase !== lastPhase || pulse > 0) {
      if (pose.phase !== lastPhase) spin = 1;
      lastPhase = pose.phase;
    }
    if (pulse > 0.9) spin = 1;
    faceMat.map = faces[pose.phase];
    spin = Math.max(0, spin - dt * 2.8);
    const orbit = pose.boosting ? Math.sin(t * 9) * 0.1 : 0;
    tgt.set(-0.66 + Math.cos(t * 2.2) * 0.05, torsoY + 0.56 + Math.sin(t * 3.4) * 0.075 + orbit, -0.06 - pose.speed * 0.004);
    cur.lerp(tgt, 1 - Math.exp(-10 * Math.max(0.001, dt)));
    g.position.copy(cur);
    g.rotation.set(0.08 * Math.sin(t * 2.7), Math.sin(t * 1.9) * 0.22 + (spin > 0 ? (1 - spin) * Math.PI * 2 : 0), -pose.leanAngle * 0.35);
  };
}

function makeBitFace(symbol: string, accent: string, bg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 112, 112);
  ctx.fillStyle = accent;
  ctx.font = '700 66px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(symbol, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRider(carve: THREE.Group, phaseMat: THREE.MeshBasicMaterial, phaseGlowMat: THREE.MeshBasicMaterial) {
  const body = joint(carve, [0, 0.05, 0]);
  const pelvis = joint(body);
  part(pelvis, new THREE.SphereGeometry(1, 18, 12).scale(0.21, 0.145, 0.155), pants, [0, 0, 0], undefined, true, 0.015);
  const torso = joint(pelvis, [0, 0.02, 0]);

  // Stylized color-blocked bomber jacket: obsidian core + vivid acid-lime yoke + crisp ink shell
  const prof = [[0.0, -0.11], [0.22, -0.11], [0.242, -0.04], [0.21, 0.1], [0.225, 0.3], [0.238, 0.45], [0.20, 0.56], [0.115, 0.64], [0.0, 0.655]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const jacket = new THREE.LatheGeometry(prof, 22);
  jacket.scale(1.13, 1, 0.76);
  part(torso, jacket, jacketObsidian, [0, 0, 0], undefined, true, 0.018);

  // Acid-lime cropped upper yoke/chest panel for striking contrast against sky/sea
  const yokeGeo = new THREE.LatheGeometry([
    [0.215, 0.28], [0.238, 0.45], [0.20, 0.56], [0.118, 0.64], [0.0, 0.656],
  ].map(([r, y]) => new THREE.Vector2(r * 1.015, y)), 22);
  yokeGeo.scale(1.13, 1, 0.76);
  part(torso, yokeGeo, jacketLime, [0, 0, 0], undefined, true);

  // Copper collar, phase waist belt, and front zip trim
  part(torso, new THREE.TorusGeometry(0.23, 0.02, 6, 26).scale(1.13, 0.76, 1), phaseGlowMat, [0, -0.06, 0], [Math.PI / 2, 0, 0], false);
  part(torso, rbox(0.018, 0.44, 0.018, 0.005), copper, [0, 0.28, 0.178], [0.12, 0, 0], false);
  part(torso, new THREE.CylinderGeometry(0.068, 0.078, 0.14, 12), obsidian, [0, 0.66, 0.01]);
  part(torso, new THREE.TorusGeometry(0.115, 0.038, 8, 20), copper, [0, 0.625, 0.0], [Math.PI / 2, 0, 0], true, 0.01);

  // Large iconic X Layer X|| backpack unit on the back (-z facing the camera)
  part(torso, rbox(0.34, 0.26, 0.075, 0.03), obsidian, [0, 0.36, -0.17], undefined, true, 0.015);
  part(torso, rbox(0.3, 0.22, 0.022, 0.02), panelSlate, [0, 0.36, -0.205], undefined, false);
  for (const [x, y] of [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]]) {
    part(torso, new THREE.BoxGeometry(0.036, 0.036, 0.014), phaseGlowMat, [(x - 1.48) * 0.042, 0.405 - y * 0.042, -0.218], undefined, false);
  }
  part(torso, new THREE.BoxGeometry(0.018, 0.12, 0.014), phaseGlowMat, [0.068, 0.362, -0.218], undefined, false);
  part(torso, new THREE.BoxGeometry(0.01, 0.12, 0.014), tealGlow, [0.095, 0.362, -0.218], undefined, false);

  // Expressive Street-Courier Helmet + Coral-Magenta Hair Tufts + Oversized Copper Headphones
  const head = joint(torso, [0, 0.77, 0.02]);
  const hood = new THREE.SphereGeometry(0.18, 22, 16);
  hood.scale(1.02, 1.08, 1.12);
  part(head, hood, jacketObsidian, [0, 0, 0], undefined, true, 0.018);

  // Spiky coral-magenta anime hair tufts bursting out of top/back of helmet
  part(head, new THREE.ConeGeometry(0.075, 0.24, 6).rotateX(-1.95), punkHair, [0, 0.06, -0.16], undefined, true, 0.012);
  part(head, new THREE.ConeGeometry(0.06, 0.21, 6).rotateX(-1.55).rotateZ(0.42), punkHair, [-0.07, 0.15, -0.12], undefined, true, 0.011);
  part(head, new THREE.ConeGeometry(0.062, 0.22, 6).rotateX(-1.4).rotateZ(-0.38), punkHair, [0.07, 0.16, -0.1], undefined, true, 0.011);
  part(head, new THREE.ConeGeometry(0.055, 0.19, 6).rotateX(-0.9), punkHair, [0, 0.22, -0.04], undefined, true, 0.011);

  // Glossy dark visor + glowing phase-reactive visor slit + bright specular glint
  part(head, new THREE.SphereGeometry(0.158, 22, 14, Math.PI * 0.08, Math.PI * 0.84, Math.PI * 0.24, Math.PI * 0.5).scale(1, 0.92, 1.05), visor, [0, -0.01, 0.048]);
  part(head, new THREE.TorusGeometry(0.145, 0.02, 6, 24, Math.PI * 1.05).scale(1, 1.06, 1), panelSlate, [0, -0.0, 0.105], [0, 0, -Math.PI * 0.025]);
  part(head, rbox(0.16, 0.018, 0.02, 0.005), phaseMat, [0, 0.0, 0.185], [0, 0, 0], false);
  part(head, rbox(0.09, 0.012, 0.012, 0.005), glint, [-0.03, 0.055, 0.20], [0.35, 0, 0.25], false);

  // Oversized copper headphones with ink outline & phase trim ring
  part(head, new THREE.TorusGeometry(0.188, 0.024, 6, 24, Math.PI).rotateZ(0), copper, [0, 0.02, 0.0], undefined, true, 0.01);
  for (const s of [-1, 1]) {
    part(head, new THREE.CylinderGeometry(0.072, 0.072, 0.068, 18), copper, [s * 0.185, -0.01, 0.0], [0, 0, Math.PI / 2], true, 0.012);
    part(head, new THREE.TorusGeometry(0.054, 0.011, 6, 18), phaseMat, [s * 0.222, -0.01, 0.0], [0, Math.PI / 2, 0], false);
  }

  // Arms: shoulder pads + inked jacket sleeves + gloved cuffs
  const shoulders = [new THREE.Vector3(-0.245, 0.5, 0), new THREE.Vector3(0.245, 0.5, 0)];
  for (const s of shoulders) part(torso, new THREE.SphereGeometry(0.082, 14, 10), jacketLime, s.toArray() as V, undefined, true, 0.012);
  const arms = shoulders.map(() => ({
    upper: new Segment(torso, 0.066, 0.29, jacketLime, 0.058, 0.014),
    fore: new Segment(torso, 0.054, 0.27, jacketObsidian, 0.045, 0.014),
    elbow: part(torso, new THREE.SphereGeometry(0.06, 12, 8), panelSlate, [0, 0, 0], undefined, true, 0.01),
    hand: part(torso, new THREE.SphereGeometry(1, 12, 8).scale(0.055, 0.048, 0.07), obsidian, [0, 0, 0], undefined, true, 0.01),
    cuff: part(torso, new THREE.TorusGeometry(0.05, 0.012, 6, 16), phaseMat, [0, 0, 0], undefined, false),
  }));

  // Legs: inked tapered surf pants locked to chunky cel sneakers
  const legs = [0, 1].map(() => ({
    thigh: new Segment(body, 0.09, 0.45, pants, 0.076, 0.015),
    shin: new Segment(body, 0.068, 0.43, pants, 0.054, 0.015),
    knee: part(body, new THREE.SphereGeometry(0.076, 12, 8), panelSlate, [0, 0, 0], undefined, true, 0.012),
    cuff: part(body, new THREE.CylinderGeometry(0.062, 0.062, 0.045, 14), phaseGlowMat, [0, 0, 0], undefined, false),
    shoe: shoe(body, phaseGlowMat),
  }));
  return { body, pelvis, torso, head, arms, legs, shoulders };
}

/** Twin energy wake ribbons + motes trailing behind the wafer board. */
function wake(parent: THREE.Group) {
  const curves = [-1, 1].map(s => new THREE.CatmullRomCurve3([
    new THREE.Vector3(s * 0.15, 0.0, 0.8), new THREE.Vector3(s * 0.2, -0.04, 1.5), new THREE.Vector3(s * 0.14, -0.08, 2.6), new THREE.Vector3(s * 0.05, -0.12, 3.8),
  ]));
  const ribbons = curves.map(curve => {
    const r = ribbon(curve, 0.058, PAL.lime, { intensity: 1.65, taper: 0.85, segments: 24 });
    parent.add(r);
    return (r.material as THREE.ShaderMaterial).uniforms.uColor as { value: THREE.Color };
  });
  const random = rng(606), geo = new THREE.OctahedronGeometry(0.044);
  const moteMat = new THREE.MeshBasicMaterial({ color: PHASE_COLOR.SIGNAL.clone().multiplyScalar(2.4) });
  const motes = Array.from({ length: 14 }, (_, i) => ({
    mesh: part(parent, geo, moteMat, [0, 0, 0], undefined, false), curve: curves[i % 2], phase: random(), size: 0.65 + random() * 0.75,
    dx: random() - 0.5, dy: random(), spin: 2 + random() * 5,
  }));
  return (t: number, pose: HeroPose, color: THREE.Color) => {
    parent.visible = pose.speed > 1.1;
    if (!parent.visible) return;
    parent.scale.z = 0.2 + Math.min(pose.speed / 20, 1.55);
    for (const u of ribbons) u.value.copy(color).multiplyScalar(pose.boosting ? 2.6 : 1.7);
    moteMat.color.copy(color).multiplyScalar(2.4);
    for (const m of motes) {
      const u = (m.phase + t * 0.75) % 1;
      m.curve.getPoint(u, m.mesh.position);
      m.mesh.position.x += m.dx * (0.1 + u * 0.7);
      m.mesh.position.y += m.dy * (0.08 + 0.16 * u) + 0.05 * Math.sin(u * 13 + m.spin);
      m.mesh.rotation.set(t * m.spin, t * 2 + m.phase * 6, u * 3);
      const fade = Math.min(1, u * 14, (1 - u) * 6) * m.size;
      m.mesh.scale.set(fade, fade, fade * (pose.boosting ? 3 : 1.5));
    }
  };
}

/** CLOCK speed aura: elongated fresnel shell streaming behind the rider. */
function speedAura(parent: THREE.Group) {
  const geo = new THREE.SphereGeometry(1, 20, 14);
  geo.scale(0.75, 1.05, 1.6);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: PHASE_COLOR.CLOCK.clone().multiplyScalar(2) }, uOpacity: { value: 0 }, uTime: { value: 0 } },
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
        float rim = pow(max(0.0001, 1.0 - abs(dot(vN, vV))), 2.4);
        float streak = 0.55 + 0.45 * sin(vP.z * 9.0 - uTime * 26.0 + sin(atan(vP.x, vP.y) * 6.0) * 1.5);
        float tail = smoothstep(-1.2, 1.4, vP.z);
        gl_FragColor = vec4(uColor, rim * streak * tail * uOpacity);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const shell = new THREE.Mesh(geo, mat);
  shell.position.set(0, 0.75, 0.35);
  shell.renderOrder = 4;
  parent.add(shell);
  return (t: number, w: Weights) => {
    const k = w.clock * Math.min(1, 0.25 + w.speed * 1.1);
    shell.visible = k > 0.02;
    mat.uniforms.uOpacity.value = 0.7 * k;
    mat.uniforms.uTime.value = t;
    shell.scale.set(1, 1, 1 + 0.35 * w.speed + 0.05 * Math.sin(t * 31));
  };
}

/** Glowing ground shadow disc + phase halo ring pinned beneath the board. */
function groundDisc(parent: THREE.Group) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const fade = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  fade.addColorStop(0, 'rgba(18,14,24,.62)'); fade.addColorStop(0.55, 'rgba(18,14,24,.24)'); fade.addColorStop(1, 'rgba(18,14,24,0)');
  ctx.fillStyle = fade; ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const shadowMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const shadow = part(parent, new THREE.PlaneGeometry(1.4, 2.4), shadowMat, [0, 0, 0], [-Math.PI / 2, 0, 0], false);
  const ringMat = new THREE.MeshBasicMaterial({ color: PHASE_COLOR.SIGNAL.clone(), transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const ring = part(parent, new THREE.RingGeometry(0.88, 0.96, 56).scale(0.82, 1.32, 1), ringMat, [0, 0, 0], [-Math.PI / 2, 0, 0], false);
  shadow.renderOrder = ring.renderOrder = 1;
  let pulse = 0, wasGrounded = true;
  return (t: number, pose: HeroPose, w: Weights, altitude: number, color: THREE.Color) => {
    if (pose.grounded && !wasGrounded && pose.squashY < 0.8) pulse = 1;
    wasGrounded = pose.grounded;
    pulse = Math.max(0, pulse - w.dt * 3);
    const y = 0.03 - altitude;
    shadow.position.y = y;
    ring.position.y = y + 0.004;
    const near = Math.max(0, 1 - altitude * 0.32);
    shadowMat.opacity = near;
    shadow.scale.setScalar(1 + Math.min(1, altitude * 0.12));
    const s = 1 + 0.04 * Math.sin(t * 5) + 0.6 * pulse * (1 - pulse) * 2 + 0.12 * w.low;
    ring.scale.setScalar(s);
    ringMat.color.copy(color).multiplyScalar(1.5 + 0.85 * pulse);
    ringMat.opacity = (0.38 + 0.36 * w.low + 0.5 * pulse) * near;
  };
}

/** Up to four orbiting bit-nodes tracking cleared bus gates. */
function bitNodes(parent: THREE.Group) {
  const geo = new THREE.OctahedronGeometry(0.085, 0);
  const halo = glowTex();
  const nodes = [0, 1, 2, 3].map(() => {
    const mat = new THREE.MeshBasicMaterial({ color: PHASE_COLOR.SIGNAL.clone().multiplyScalar(2.6) });
    const m = part(parent, geo, mat, [0, 0, 0], undefined, false);
    const spriteMat = new THREE.SpriteMaterial({ map: halo, color: PHASE_COLOR.SIGNAL.clone(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.setScalar(0.55);
    m.add(sprite);
    m.visible = false;
    return { m, mat, spriteMat, show: 0 };
  });
  const limeCol = new THREE.Color('#b9ff39'), goldCol = new THREE.Color('#ffcf73');
  return (t: number, pose: HeroPose, dt: number) => {
    const count = Math.max(0, Math.min(4, pose.nodes ?? 0)), bits = pose.nodeBits ?? 0;
    nodes.forEach((n, i) => {
      n.show = THREE.MathUtils.damp(n.show, i < count ? 1 : 0, 6, dt);
      n.m.visible = n.show > 0.02;
      if (!n.m.visible) return;
      const a = t * 1.7 + i * Math.PI / 2;
      n.m.position.set(Math.cos(a) * 1.0, 1.05 + 0.16 * Math.sin(t * 2.2 + i * 1.7), Math.sin(a) * 1.0);
      n.m.rotation.set(t * 3, t * 2 + i, 0);
      n.m.scale.setScalar(n.show * (1 + 0.15 * Math.sin(t * 6 + i)));
      const c = (bits >> i) & 1 ? limeCol : goldCol;
      n.mat.color.copy(c).multiplyScalar(2.6);
      n.spriteMat.color.copy(c);
    });
  };
}

export function buildHero(): Hero {
  const group = new THREE.Group();
  group.name = 'hero';
  const lean = joint(group);
  const model = joint(lean, [0, 0, 0], [0, Math.PI, 0]);
  const carve = joint(model);

  const phaseMat = new THREE.MeshBasicMaterial({ color: PHASE_COLOR.SIGNAL.clone().multiplyScalar(2.2) });
  const phaseGlowMat = new THREE.MeshBasicMaterial({ color: PHASE_COLOR.SIGNAL.clone().multiplyScalar(1.45) });

  const { board, flames, flameMat, under } = buildBoard(carve, phaseMat, phaseGlowMat);
  const rider = buildRider(carve, phaseMat, phaseGlowMat);
  const updateScarf = scarf(carve);
  const updateBuddy = bitBuddy(carve, phaseMat);
  const updateWake = wake(joint(group, [0, -0.05, 0]));
  const updateAura = speedAura(group);
  const updateGround = groundDisc(group);
  const updateNodes = bitNodes(group);

  const w: Weights = { high: 1, low: 0, clock: 0, speed: 0, air: 0, dt: 0 };
  const color = PHASE_COLOR.SIGNAL.clone();
  const feet = [new THREE.Vector3(0.02, 0.1, 0.36), new THREE.Vector3(0.02, 0.1, -0.38)];
  const footYaw = [Math.PI / 2 - 0.38, Math.PI / 2 + 0.12];
  const hip = new THREE.Vector3(), hipJ = new THREE.Vector3(), knee = new THREE.Vector3(), ankle = new THREE.Vector3();
  const poleFront = new THREE.Vector3(1, 0.1, 0.6).normalize(), poleRear = new THREE.Vector3(1, 0.1, -0.45).normalize();
  const tgt = new THREE.Vector3(), elbow = new THREE.Vector3(), wrist = new THREE.Vector3(), pole = new THREE.Vector3(), anchor = new THREE.Vector3();
  const handFront = new THREE.Vector3(), handRear = new THREE.Vector3();
  const qTorso = new THREE.Quaternion(), qCarve = new THREE.Quaternion(), qHead = new THREE.Quaternion(), eHead = new THREE.Euler();
  let last = -1;
  let crouchS = 0.2;
  let prevNodes = 0;
  let flipSpin = 0;

  return {
    group,
    update(t, pose, groundY) {
      const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last));
      last = t;
      w.dt = dt;
      w.high = THREE.MathUtils.damp(w.high, pose.phase === 'SIGNAL' ? 1 : 0, 14, dt);
      w.low = THREE.MathUtils.damp(w.low, pose.phase === 'GROUND' ? 1 : 0, 14, dt);
      w.clock = THREE.MathUtils.damp(w.clock, pose.phase === 'CLOCK' ? 1 : 0, 14, dt);
      const sum = w.high + w.low + w.clock || 1;
      w.high /= sum; w.low /= sum; w.clock /= sum;
      w.speed = THREE.MathUtils.damp(w.speed, Math.min(1, pose.speed / 22), 6, dt);
      w.air = THREE.MathUtils.damp(w.air, pose.grounded ? 0 : 1, 9, dt);
      color.setRGB(0, 0, 0);
      for (const [c, k] of [[PHASE_COLOR.SIGNAL, w.high], [PHASE_COLOR.GROUND, w.low], [PHASE_COLOR.CLOCK, w.clock]] as const) color.r += c.r * k, color.g += c.g * k, color.b += c.b * k;

      const nodeCount = pose.nodes ?? 0;
      let clearedNow = 0;
      if (nodeCount > prevNodes) {
        flipSpin = 1;
        clearedNow = 1;
      }
      prevNodes = nodeCount;
      flipSpin = Math.max(0, flipSpin - dt / 0.42);
      const trickEased = flipSpin > 0 ? Math.sin(flipSpin * Math.PI) : 0;

      // Update phase-reactive materials across helmet visor, headphones, sneakers, backpack & board rails
      phaseMat.color.copy(color).multiplyScalar(2.2 + 0.8 * w.clock * w.speed + 0.4 * Math.sin(t * 8) * w.clock);
      phaseGlowMat.color.copy(color).multiplyScalar(1.45);

      // Carve bank + trick hop on gate pass
      lean.rotation.z = THREE.MathUtils.damp(lean.rotation.z, pose.leanAngle * 1.25, 10, dt);
      lean.rotation.x = -0.04 * w.speed + 0.08 * w.air;
      const bob = 0.02 * Math.sin(t * (3 + 3 * w.clock)) * (1 - w.air);
      carve.position.y = bob + 0.05 * w.high * (0.5 + 0.5 * Math.sin(t * 2.4)) - 0.03 * w.low + trickEased * 0.36;
      board.rotation.z = -pose.leanAngle * 0.2;
      board.rotation.y = flipSpin > 0 ? (1 - flipSpin) * Math.PI * 2 : 0;

      // Athletic crouch
      const pump = w.clock * (0.5 + 0.5 * Math.sin(t * (6 + 4 * w.speed)));
      const target = 0.34 + 0.2 * w.low + 0.32 * w.clock + 0.12 * pump + Math.max(0, 1 - pose.squashY) * 1.6 - Math.max(0, pose.squashY - 1) * 1.2 - 0.08 * w.air + 0.08 * w.speed;
      crouchS = THREE.MathUtils.damp(crouchS, THREE.MathUtils.clamp(target, -0.1, 0.85), 12, dt);
      const c = crouchS;
      hip.set(-0.07 + 0.13 * c, 0.97 - 0.4 * c, -0.01 + 0.03 * w.clock);
      rider.pelvis.position.copy(hip);
      rider.pelvis.rotation.set(0, Math.PI / 2 - 0.26, -0.1 * pose.leanAngle);
      rider.torso.rotation.set(0.22 + 0.42 * c + 0.12 * w.clock, -0.36 + 0.1 * Math.sin(t * 1.7) * (1 - w.clock), -0.05 + 0.5 * pose.leanAngle);
      rider.torso.scale.set(1, 1 + (pose.squashY - 1) * 0.4, 1);

      rider.torso.updateWorldMatrix(true, false);
      rider.torso.getWorldQuaternion(qTorso);
      carve.getWorldQuaternion(qCarve);
      qHead.setFromEuler(eHead.set(0.1 + 0.05 * w.clock, 0.2 * pose.leanAngle + 0.06 * Math.sin(t * 1.3), -0.4 * pose.leanAngle, 'YXZ'));
      rider.head.quaternion.copy(qTorso.invert()).multiply(qCarve).multiply(qHead);

      for (let i = 0; i < 2; i++) {
        const leg = rider.legs[i];
        hipJ.set(i === 0 ? -0.105 : 0.105, -0.05, 0).applyAxisAngle(UP, rider.pelvis.rotation.y).add(hip);
        ankle.copy(feet[i]);
        solveIK(hipJ, ankle, 0.45, 0.43, i === 0 ? poleFront : poleRear, knee);
        leg.thigh.aim(hipJ, knee);
        leg.shin.aim(knee, ankle);
        leg.knee.position.copy(knee);
        leg.cuff.position.copy(ankle).y += 0.03;
        leg.shoe.position.set(ankle.x - 0.02, 0.0, ankle.z);
        leg.shoe.rotation.y = footYaw[i];
      }

      const breathe = Math.sin(t * 2.6);
      handFront.set(0.22 + 0.18 * w.air, 1.0 + 0.48 * w.air - 0.16 * w.clock - 0.2 * c + 0.03 * breathe, 0.62 - 0.1 * w.clock);
      handRear.set(-0.02 + 0.2 * w.air, 1.34 + 0.24 * w.air - 0.28 * w.clock - 0.12 * c - 0.03 * breathe, -0.56 - 0.12 * w.air);
      rider.body.updateWorldMatrix(true, false);
      rider.torso.updateWorldMatrix(true, false);
      for (let i = 0; i < 2; i++) {
        const arm = rider.arms[i];
        const shoulder = rider.shoulders[i];
        tgt.copy(i === 0 ? handFront : handRear);
        rider.body.localToWorld(tgt);
        rider.torso.worldToLocal(tgt);
        pole.set(i === 0 ? -0.35 : 0.35, -1, i === 0 ? -0.1 : -0.55).normalize();
        solveIK(shoulder, tgt, 0.29, 0.27, pole, elbow);
        wrist.copy(elbow).add(tgt.clone().sub(elbow).normalize().multiplyScalar(0.27));
        arm.upper.aim(shoulder, elbow);
        arm.fore.aim(elbow, wrist);
        arm.elbow.position.copy(elbow);
        arm.hand.position.copy(wrist);
        arm.hand.quaternion.copy(arm.fore.mesh.quaternion);
        arm.cuff.position.copy(elbow).lerp(wrist, 0.86);
        arm.cuff.quaternion.copy(arm.fore.mesh.quaternion);
        arm.cuff.rotateX(Math.PI / 2);
      }

      rider.head.getWorldPosition(anchor);
      carve.worldToLocal(anchor);
      anchor.y -= 0.12; anchor.z -= 0.08;
      updateScarf(anchor, t, w.speed, w.clock * (0.5 + 0.5 * w.speed), color);
      updateBuddy(t, dt, pose, hip.y, clearedNow);

      under.color.copy(color).multiplyScalar(0.95 + 0.5 * w.speed);
      under.opacity = 0.58 + 0.32 * w.speed;
      flameMat.color.copy(color).lerp(PHASE_COLOR.CLOCK, pose.boosting ? 0.6 : 0).multiplyScalar(2.6);
      const thrust = 0.25 + 0.75 * w.speed + (pose.boosting ? 0.9 : 0);
      for (const f of flames) f.scale.set(1 + 0.2 * Math.sin(t * 40), thrust * (0.9 + 0.2 * Math.sin(t * 33)), 1);

      const altitude = Math.max(0, group.position.y - groundY);
      updateWake(t, pose, color);
      updateAura(t, w);
      updateGround(t, pose, w, altitude, color);
      updateNodes(t, pose, dt);
    },
  };
}
