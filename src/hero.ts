import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ribbon } from './kit';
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
const PHASE_COLOR = { SIGNAL: new THREE.Color('#b9ff39'), GROUND: new THREE.Color('#ffcf73'), CLOCK: new THREE.Color('#66fbd8') };

/* ───────────── materials (one hero per page) ───────────── */
const ceramic = new THREE.MeshStandardMaterial({ color: '#e4dfd3', roughness: 0.5, metalness: 0, envMapIntensity: 0.9 });
const panel = new THREE.MeshStandardMaterial({ color: '#dedad0', roughness: 0.62, metalness: 0 });
const pants = new THREE.MeshStandardMaterial({ color: '#1a2236', roughness: 0.7, metalness: 0.05 });
const obsidian = new THREE.MeshPhysicalMaterial({ color: '#14161c', roughness: 0.28, metalness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 });
const visor = new THREE.MeshPhysicalMaterial({ color: '#05080c', roughness: 0.04, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.8 });
const sole = new THREE.MeshStandardMaterial({ color: '#fbfaf5', roughness: 0.55 });
const copper = new THREE.MeshStandardMaterial({ map: brushedTex('#5a2a15', '#b06a42', '#f0b48a', 21), color: '#e3a47e', metalness: 0.95, roughness: 0.3 });
const lime = new THREE.MeshBasicMaterial({ color: new THREE.Color(PAL.lime).multiplyScalar(2.2) });
const limeSoft = new THREE.MeshBasicMaterial({ color: new THREE.Color(PAL.lime).multiplyScalar(1.3) });
const glint = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(2.4) });

function part(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, p: V = [0, 0, 0], r?: V, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...p);
  if (r) m.rotation.set(...r);
  m.castShadow = cast;
  parent.add(m);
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

/** A capsule limb segment re-aimed every frame between two joints. */
class Segment {
  readonly mesh: THREE.Mesh;
  constructor(parent: THREE.Object3D, radius: number, readonly length: number, mat: THREE.Material, radiusEnd = radius) {
    const geo = new THREE.CapsuleGeometry(1, 1, 4, 12);
    // Taper: scale top ring to radiusEnd, bottom to radius, then normalize the length.
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), k = THREE.MathUtils.lerp(radius, radiusEnd, THREE.MathUtils.clamp(y + 0.5, 0, 1));
      const ny = y > 0.5 ? 0.5 * length + (y - 0.5) * radiusEnd : y < -0.5 ? -0.5 * length + (y + 0.5) * radius : y * length;
      pos.setXYZ(i, pos.getX(i) * k, ny, pos.getZ(i) * k);
    }
    geo.computeVertexNormals();
    this.mesh = part(parent, geo, mat);
  }
  aim(a: THREE.Vector3, b: THREE.Vector3) {
    this.mesh.position.copy(a).lerp(b, 0.5);
    this.mesh.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  }
}

/** Elliptical chamfered wing-deck outline (x across, y = -forward). */
function boardShape(scale: number) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const z = 0.86 * Math.sign(s) * Math.abs(s) ** 0.82;
    const nose = z > 0 ? 1 - 0.32 * (z / 0.86) ** 2 : 1 + 0.08 * (-z / 0.86);
    const x = 0.33 * Math.sign(c) * Math.abs(c) ** 0.62 * nose;
    pts.push(new THREE.Vector2(x * scale, -z * scale));
  }
  return new THREE.Shape(pts);
}
function boardSlab(scale: number, depth: number, bevel: number) {
  const g = new THREE.ExtrudeGeometry(boardShape(scale), { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 4 });
  g.rotateX(-Math.PI / 2);
  return g;
}

function buildBoard(parent: THREE.Group) {
  const board = joint(parent);
  part(board, boardSlab(1, 0.06, 0.022), obsidian, [0, -0.07, 0]);
  const rim = new THREE.MeshBasicMaterial({ color: PHASE_COLOR.SIGNAL.clone().multiplyScalar(2.4) });
  part(board, boardSlab(1.05, 0.018, 0), rim, [0, -0.045, 0], undefined, false);
  part(board, boardSlab(0.92, 0.012, 0.016), copper, [0, 0.0, 0]);
  // Grip strip + footpads.
  part(board, rbox(0.1, 0.012, 1.05, 0.005), obsidian, [0, 0.03, -0.02]);
  for (const z of [0.36, -0.38]) {
    part(board, rbox(0.42, 0.02, 0.24, 0.008), obsidian, [0.02, 0.034, z]);
    part(board, rbox(0.44, 0.006, 0.02, 0.003), limeSoft, [0.02, 0.046, z + 0.12], undefined, false);
  }
  // Twin rear thrusters.
  const flames: THREE.Mesh[] = [];
  const flameMat = new THREE.MeshBasicMaterial({ color: PHASE_COLOR.SIGNAL.clone().multiplyScalar(2.6), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(2.6) });
  for (const x of [-0.15, 0.15]) {
    const pod = joint(board, [x, -0.035, -0.76]);
    part(pod, new THREE.CylinderGeometry(0.065, 0.085, 0.24, 14), obsidian, [0, 0, 0], [Math.PI / 2, 0, 0]);
    part(pod, new THREE.TorusGeometry(0.068, 0.012, 6, 18), copper, [0, 0, -0.12]);
    part(pod, new THREE.CircleGeometry(0.055, 16), coreMat, [0, 0, -0.123], [0, Math.PI, 0], false);
    const flame = part(pod, new THREE.ConeGeometry(0.06, 0.5, 12, 1, true).rotateX(Math.PI).translate(0, 0.25, 0), flameMat, [0, 0, -0.12], [-Math.PI / 2, 0, 0], false);
    flame.renderOrder = 3;
    flames.push(flame);
  }
  // Under-glow.
  const under = new THREE.MeshBasicMaterial({ map: glowTex(), color: PHASE_COLOR.SIGNAL.clone(), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  const underGlow = part(board, new THREE.PlaneGeometry(1.0, 2.0), under, [0, -0.1, 0], [-Math.PI / 2, 0, 0], false);
  underGlow.renderOrder = 2;
  return { board, rim, flames, flameMat, under };
}

function shoe(parent: THREE.Object3D) {
  const g = joint(parent);
  part(g, rbox(0.13, 0.05, 0.3, 0.02), sole, [0, 0.025, 0.02]);
  part(g, rbox(0.12, 0.08, 0.26, 0.035), ceramic, [0, 0.08, 0.0]);
  part(g, rbox(0.124, 0.014, 0.27, 0.006), lime, [0, 0.052, 0.02], undefined, false);
  part(g, rbox(0.1, 0.06, 0.08, 0.02), obsidian, [0, 0.12, -0.07]);
  return g;
}

/** Multi-segment acid-lime silk scarf streaming behind the rider (carve space). */
function scarf(parent: THREE.Object3D) {
  const n = 24, pos = new Float32Array((n + 1) * 6), idx: number[] = [];
  for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  const geo = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', attr);
  geo.setIndex(idx);
  const silk = new THREE.MeshStandardMaterial({ color: PAL.lime, emissive: '#7fbf1c', emissiveIntensity: 0.9, roughness: 0.45, side: THREE.DoubleSide });
  const tail = part(parent, geo, silk);
  tail.frustumCulled = false;
  return (anchor: THREE.Vector3, t: number, speed: number, whip: number) => {
    silk.emissiveIntensity = 0.9 + 1.2 * whip;
    const freq = 7 + speed * 5 + whip * 7, len = 0.85 + speed * 0.75 + whip * 0.35;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const wave = Math.sin(t * freq - u * (7.5 + 3 * whip));
      const flutter = (0.05 + 0.04 * whip) * Math.sin(t * (11 + 12 * whip) - u * 13);
      const x = anchor.x + 0.06 * u + u * wave * 0.11;
      const y = anchor.y - 0.32 * u * (1 - speed * 0.6) + (wave * 0.1 + flutter) * u;
      const z = anchor.z - u * len;
      const w = 0.075 * (1 - 0.45 * u) * (i === n ? 0.15 : 1);
      const twist = 0.7 + 0.4 * Math.sin(t * 6 - u * 4.5);
      attr.setXYZ(i * 2, x - w * Math.cos(twist), y + w * Math.sin(twist), z);
      attr.setXYZ(i * 2 + 1, x + w * Math.cos(twist), y - w * Math.sin(twist), z);
    }
    attr.needsUpdate = true;
    geo.computeVertexNormals();
  };
}

function buildRider(carve: THREE.Group) {
  const body = joint(carve, [0, 0.05, 0]);
  const pelvis = joint(body);
  part(pelvis, new THREE.SphereGeometry(1, 18, 12).scale(0.2, 0.14, 0.15), pants);
  const torso = joint(pelvis, [0, 0.02, 0]);
  // Ceramic tech jacket: lathe torso with a flared hem that covers the pelvis (no seam clipping).
  const prof = [[0.0, -0.1], [0.215, -0.1], [0.232, -0.04], [0.2, 0.1], [0.215, 0.3], [0.225, 0.44], [0.19, 0.55], [0.11, 0.63], [0.0, 0.645]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const jacket = new THREE.LatheGeometry(prof, 22);
  jacket.scale(1.12, 1, 0.74);
  part(torso, jacket, ceramic);
  part(torso, new THREE.TorusGeometry(0.22, 0.018, 6, 26).scale(1.12, 0.74, 1), limeSoft, [0, -0.06, 0], [Math.PI / 2, 0, 0], false);
  part(torso, rbox(0.012, 0.42, 0.012, 0.005), lime, [0, 0.27, 0.17], [0.12, 0, 0], false);
  part(torso, rbox(0.3, 0.18, 0.05, 0.03), panel, [0, 0.38, -0.155]);
  for (const [x, y] of [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]]) part(torso, new THREE.BoxGeometry(0.03, 0.03, 0.008), obsidian, [(x - 1.4) * 0.034, 0.42 - y * 0.034, -0.183], undefined, false);
  part(torso, new THREE.CylinderGeometry(0.06, 0.07, 0.14, 12), obsidian, [0, 0.66, 0.01]);
  part(torso, new THREE.TorusGeometry(0.1, 0.035, 8, 20), ceramic, [0, 0.62, 0.0], [Math.PI / 2, 0, 0]);

  const head = joint(torso, [0, 0.76, 0.02]);
  const hood = new THREE.SphereGeometry(0.17, 22, 16);
  hood.scale(1, 1.06, 1.1);
  part(head, hood, ceramic);
  part(head, new THREE.ConeGeometry(0.09, 0.2, 10).rotateX(-2.2), ceramic, [0, -0.06, -0.17]);
  part(head, new THREE.SphereGeometry(0.15, 22, 14, Math.PI * 0.08, Math.PI * 0.84, Math.PI * 0.24, Math.PI * 0.5).scale(1, 0.92, 1.04), visor, [0, -0.01, 0.045]);
  part(head, new THREE.TorusGeometry(0.135, 0.018, 6, 24, Math.PI * 1.05).scale(1, 1.05, 1), panel, [0, -0.0, 0.1], [0, 0, -Math.PI * 0.025]);
  part(head, rbox(0.1, 0.012, 0.012, 0.005), glint, [-0.03, 0.05, 0.19], [0.35, 0, 0.25], false);
  for (const s of [-1, 1]) {
    part(head, new THREE.CylinderGeometry(0.06, 0.06, 0.06, 18), copper, [s * 0.172, -0.01, 0.0], [0, 0, Math.PI / 2]);
    part(head, new THREE.TorusGeometry(0.045, 0.008, 6, 18), lime, [s * 0.205, -0.01, 0.0], [0, Math.PI / 2, 0], false);
  }

  // Arms: shoulder balls + IK'd sleeves (torso space).
  const shoulders = [new THREE.Vector3(-0.235, 0.5, 0), new THREE.Vector3(0.235, 0.5, 0)];
  for (const s of shoulders) part(torso, new THREE.SphereGeometry(0.075, 14, 10), ceramic, s.toArray() as V);
  const arms = shoulders.map(() => ({
    upper: new Segment(torso, 0.062, 0.29, ceramic, 0.055),
    fore: new Segment(torso, 0.05, 0.27, ceramic, 0.042),
    elbow: part(torso, new THREE.SphereGeometry(0.056, 12, 8), panel),
    hand: part(torso, new THREE.SphereGeometry(1, 12, 8).scale(0.05, 0.045, 0.065), obsidian),
    cuff: part(torso, new THREE.TorusGeometry(0.046, 0.01, 6, 16), lime, [0, 0, 0], undefined, false),
  }));
  // Legs: IK'd tapered surf pants locked to the footpads (body space).
  const legs = [0, 1].map(() => ({
    thigh: new Segment(body, 0.085, 0.45, pants, 0.072),
    shin: new Segment(body, 0.064, 0.43, pants, 0.05),
    knee: part(body, new THREE.SphereGeometry(0.072, 12, 8), pants),
    cuff: part(body, new THREE.CylinderGeometry(0.058, 0.058, 0.04, 14), limeSoft, [0, 0, 0], undefined, false),
    shoe: shoe(body),
  }));
  return { body, pelvis, torso, head, arms, legs, shoulders };
}

/** Twin energy wake ribbons + motes, built in hero-group space (+z trails behind). */
function wake(parent: THREE.Group) {
  const curves = [-1, 1].map(s => new THREE.CatmullRomCurve3([
    new THREE.Vector3(s * 0.15, 0.0, 0.8), new THREE.Vector3(s * 0.2, -0.04, 1.5), new THREE.Vector3(s * 0.14, -0.08, 2.6), new THREE.Vector3(s * 0.05, -0.12, 3.8),
  ]));
  const ribbons = curves.map(curve => {
    const r = ribbon(curve, 0.05, PAL.lime, { intensity: 1.5, taper: 0.85, segments: 24 });
    parent.add(r);
    return (r.material as THREE.ShaderMaterial).uniforms.uColor as { value: THREE.Color };
  });
  const random = rng(606), geo = new THREE.OctahedronGeometry(0.04);
  const moteMat = new THREE.MeshBasicMaterial({ color: PHASE_COLOR.SIGNAL.clone().multiplyScalar(2.4) });
  const motes = Array.from({ length: 14 }, (_, i) => ({
    mesh: part(parent, geo, moteMat, [0, 0, 0], undefined, false), curve: curves[i % 2], phase: random(), size: 0.6 + random() * 0.7,
    dx: random() - 0.5, dy: random(), spin: 2 + random() * 5,
  }));
  return (t: number, pose: HeroPose, color: THREE.Color) => {
    parent.visible = pose.speed > 1.1;
    if (!parent.visible) return;
    parent.scale.z = 0.2 + Math.min(pose.speed / 20, 1.5);
    for (const u of ribbons) u.value.copy(color).multiplyScalar(pose.boosting ? 2.6 : 1.6);
    moteMat.color.copy(color).multiplyScalar(2.4);
    for (const m of motes) {
      const u = (m.phase + t * 0.7) % 1;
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
        float rim = pow(1.0 - abs(dot(vN, vV)), 2.4);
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

/** Glowing ground shadow disc + phase halo ring, pinned to the deck under the rider. */
function groundDisc(parent: THREE.Group) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const fade = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  fade.addColorStop(0, 'rgba(20,16,24,.55)'); fade.addColorStop(0.55, 'rgba(20,16,24,.22)'); fade.addColorStop(1, 'rgba(20,16,24,0)');
  ctx.fillStyle = fade; ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const shadowMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const shadow = part(parent, new THREE.PlaneGeometry(1.3, 2.3), shadowMat, [0, 0, 0], [-Math.PI / 2, 0, 0], false);
  const ringMat = new THREE.MeshBasicMaterial({ color: PHASE_COLOR.SIGNAL.clone(), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const ring = part(parent, new THREE.RingGeometry(0.86, 0.94, 56).scale(0.8, 1.3, 1), ringMat, [0, 0, 0], [-Math.PI / 2, 0, 0], false);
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
    ringMat.color.copy(color).multiplyScalar(1.4 + 0.8 * pulse);
    ringMat.opacity = (0.35 + 0.35 * w.low + 0.5 * pulse) * near;
  };
}

/** Up to four orbiting bit-nodes tracking cleared bus gates. */
function bitNodes(parent: THREE.Group) {
  const geo = new THREE.OctahedronGeometry(0.075, 0);
  const halo = glowTex();
  const nodes = [0, 1, 2, 3].map(() => {
    const mat = new THREE.MeshBasicMaterial({ color: PHASE_COLOR.SIGNAL.clone().multiplyScalar(2.6) });
    const m = part(parent, geo, mat, [0, 0, 0], undefined, false);
    const spriteMat = new THREE.SpriteMaterial({ map: halo, color: PHASE_COLOR.SIGNAL.clone(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.setScalar(0.5);
    m.add(sprite);
    m.visible = false;
    return { m, mat, spriteMat, show: 0 };
  });
  const lime = new THREE.Color('#b9ff39'), gold = new THREE.Color('#ffcf73');
  return (t: number, pose: HeroPose, dt: number) => {
    const count = Math.max(0, Math.min(4, pose.nodes ?? 0)), bits = pose.nodeBits ?? 0;
    nodes.forEach((n, i) => {
      n.show = THREE.MathUtils.damp(n.show, i < count ? 1 : 0, 6, dt);
      n.m.visible = n.show > 0.02;
      if (!n.m.visible) return;
      const a = t * 1.6 + i * Math.PI / 2;
      n.m.position.set(Math.cos(a) * 0.95, 1.0 + 0.16 * Math.sin(t * 2.2 + i * 1.7), Math.sin(a) * 0.95);
      n.m.rotation.set(t * 3, t * 2 + i, 0);
      n.m.scale.setScalar(n.show * (1 + 0.15 * Math.sin(t * 6 + i)));
      const c = (bits >> i) & 1 ? lime : gold;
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
  const { board, rim, flames, flameMat, under } = buildBoard(carve);
  const rider = buildRider(carve);
  const updateScarf = scarf(carve);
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

      // Carve bank (group space) + nose pitch with speed; the board leans a touch further than the body.
      lean.rotation.z = THREE.MathUtils.damp(lean.rotation.z, pose.leanAngle * 1.25, 10, dt);
      lean.rotation.x = -0.04 * w.speed + 0.08 * w.air;
      const bob = 0.02 * Math.sin(t * (3 + 3 * w.clock)) * (1 - w.air);
      carve.position.y = bob + 0.05 * w.high * (0.5 + 0.5 * Math.sin(t * 2.4)) - 0.03 * w.low;
      board.rotation.z = -pose.leanAngle * 0.2;

      // Athletic crouch: GROUND sits low, CLOCK pumps, landings compress, air extends.
      const pump = w.clock * (0.5 + 0.5 * Math.sin(t * (6 + 4 * w.speed)));
      const target = 0.34 + 0.2 * w.low + 0.32 * w.clock + 0.12 * pump + Math.max(0, 1 - pose.squashY) * 1.6 - Math.max(0, pose.squashY - 1) * 1.2 - 0.08 * w.air + 0.08 * w.speed;
      crouchS = THREE.MathUtils.damp(crouchS, THREE.MathUtils.clamp(target, -0.1, 0.85), 12, dt);
      const c = crouchS;
      hip.set(-0.07 + 0.13 * c, 0.97 - 0.4 * c, -0.01 + 0.03 * w.clock);
      rider.pelvis.position.copy(hip);
      rider.pelvis.rotation.set(0, Math.PI / 2 - 0.26, -0.1 * pose.leanAngle);
      rider.torso.rotation.set(0.22 + 0.42 * c + 0.12 * w.clock, -0.36 + 0.1 * Math.sin(t * 1.7) * (1 - w.clock), -0.05 + 0.5 * pose.leanAngle);
      rider.torso.scale.set(1, 1 + (pose.squashY - 1) * 0.4, 1);
      // Head: re-aim along travel, counter the torso pitch so the visor holds the line.
      rider.torso.updateWorldMatrix(true, false);
      rider.torso.getWorldQuaternion(qTorso);
      carve.getWorldQuaternion(qCarve);
      qHead.setFromEuler(eHead.set(0.1 + 0.05 * w.clock, 0.2 * pose.leanAngle + 0.06 * Math.sin(t * 1.3), -0.4 * pose.leanAngle, 'YXZ'));
      rider.head.quaternion.copy(qTorso.invert()).multiply(qCarve).multiply(qHead);

      // Legs (body space).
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

      // Arms (torso space): front reaches ahead & low; rear bent back/up; air opens both for balance.
      const breathe = Math.sin(t * 2.6);
      handFront.set(0.22 + 0.18 * w.air, 1.0 + 0.48 * w.air - 0.16 * w.clock - 0.2 * c + 0.03 * breathe, 0.62 - 0.1 * w.clock);
      handRear.set(-0.02 + 0.2 * w.air, 1.34 + 0.24 * w.air - 0.28 * w.clock - 0.12 * c - 0.03 * breathe, -0.56 - 0.12 * w.air);
      rider.body.updateWorldMatrix(true, false);
      rider.torso.updateWorldMatrix(true, false);
      for (let i = 0; i < 2; i++) {
        const arm = rider.arms[i];
        const shoulder = rider.shoulders[i];
        // Front arm = torso -x (leading shoulder).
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

      // Scarf anchored at the nape (carve space).
      rider.head.getWorldPosition(anchor);
      carve.worldToLocal(anchor);
      anchor.y -= 0.12; anchor.z -= 0.08;
      updateScarf(anchor, t, w.speed, w.clock * (0.5 + 0.5 * w.speed));

      // Board glow: rim + under-glow + thrusters track phase.
      rim.color.copy(color).multiplyScalar(2.2 + 0.8 * w.clock * w.speed + 0.4 * Math.sin(t * 8) * w.clock);
      under.color.copy(color).multiplyScalar(0.9 + 0.5 * w.speed);
      under.opacity = 0.55 + 0.3 * w.speed;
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
