import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SUN_DIR } from './env';
import type { RiderFrame, WorldEvent } from './game';
import { createUberToonMaterial } from './shaders/uberToon';
import { GAP_END, GAP_START, RELAY_S, sampleSweeper, SiliconTrack, TRACK_LENGTH, type TrackSample } from './track';
import { PHASES, type GameHudState, type GateLane, type GateSpec } from './types';
import {
  balloonTex, brushedTex, chevronTex, creamBrickTex, fabEmblemTex, foamTex, gateMarqueeTex, glowTex, goldCircuitTex, labelTex,
  type LogicGateKind, rampMuralTex, runwayTex, sandTex, siliconDeckTex, tealTileTex, terracottaTex, travertineTex, waferTex,
} from './textures';

/**
 * Authored stylized-PBR Silicon Skyway. Every gameplay coordinate (gates, orbs, pads, sweepers, the sky gap)
 * comes from SiliconTrack/Game; this view only dresses them. Static parts are baked into a handful of merged
 * draw calls per material, while animated pieces (curtains, beacons, sails, core) stay live.
 */

type V3 = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);
const hdr = (hex: THREE.ColorRepresentation, k: number) => new THREE.Color(hex).multiplyScalar(k);
const LIME = '#b9ff39', GOLD = '#ffcf73', CYAN = '#66fbd8', CRIMSON = '#ff3d5e';
const rbox = (w: number, h: number, d: number, r = 0.08) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));

function std(p: THREE.MeshStandardMaterialParameters) { return new THREE.MeshStandardMaterial(p); }
function glow(hex: THREE.ColorRepresentation, k: number, extra: THREE.MeshBasicMaterialParameters = {}) {
  return new THREE.MeshBasicMaterial({ color: hdr(hex, k), ...extra });
}

/* ───────────── shared (cross-rebuild) materials & textures ───────────── */
function makeShared() {
  const trav = travertineTex();
  const copperMap = brushedTex('#4b2414', '#9a5634', '#e9a77a', 4);
  const goldMap = brushedTex('#8a6526', '#dcb465', '#fff1c4', 9);
  const bus = chevronTex(true), lanes = chevronTex(false), pads = chevronTex(false);
  const emblem = fabEmblemTex();
  const circuit = goldCircuitTex();
  const MURAL = rampMuralTex(22, 5.2 * Math.PI / 2);
  const s = {
    deck: std({ map: siliconDeckTex(), roughness: 0.48, metalness: 0.22, envMapIntensity: 0.65 }),
    stone: std({ map: trav, color: '#fbf1dd', roughness: 0.84, envMapIntensity: 0.5 }),
    stoneWarm: std({ map: trav, color: '#e2bf94', roughness: 0.9, envMapIntensity: 0.45 }),
    copper: std({ map: copperMap, color: '#d79a74', metalness: 0.9, roughness: 0.34 }),
    gold: std({ map: goldMap, color: '#ffe3a3', metalness: 1, roughness: 0.24 }),
    obsidian: new THREE.MeshPhysicalMaterial({ color: '#171a22', roughness: 0.24, metalness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.1 }),
    navy: new THREE.MeshPhysicalMaterial({ color: '#1c2950', roughness: 0.3, metalness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
    emerald: new THREE.MeshPhysicalMaterial({ color: '#0d5847', roughness: 0.26, metalness: 0.15, clearcoat: 0.75, clearcoatRoughness: 0.12 }),
    teal: std({ map: tealTileTex(), roughness: 0.55, metalness: 0.05 }),
    brick: std({ map: creamBrickTex(), roughness: 0.86 }),
    terracotta: std({ map: terracottaTex(), roughness: 0.78 }),
    sand: std({ map: sandTex(), roughness: 0.95 }),
    rock: std({ color: '#c9a77d', roughness: 0.92, flatShading: true }),
    trunk: std({ color: '#8b6a48', roughness: 0.9 }),
    frond: std({ color: '#3f9a45', roughness: 0.62, side: THREE.DoubleSide }),
    basket: std({ color: '#6b4a2e', roughness: 0.9 }),
    runway: std({ map: runwayTex(), roughness: 0.42, metalness: 0.55, emissive: '#ffffff', emissiveMap: runwayTex(), emissiveIntensity: 0.55 }),
    bus: new THREE.MeshBasicMaterial({ map: bus, color: hdr('#ffc46b', 1.9), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    lanes,
    pad: new THREE.MeshBasicMaterial({ map: pads, color: hdr(CYAN, 2.2), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    padBase: std({ color: '#0f3b40', roughness: 0.3, metalness: 0.6, emissive: '#0b5e5a', emissiveIntensity: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    foam: new THREE.MeshBasicMaterial({ map: foamTex(), transparent: true, depthWrite: false, opacity: 0.85 }),
    glowDisc: new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    lime: glow(LIME, 2.6),
    limeSoft: glow(LIME, 1.5),
    goldGlow: glow(GOLD, 2.4),
    cyan: glow(CYAN, 2.3),
    white: glow('#fff6e4', 1.1),
    laserCore: glow('#ffd6dc', 3.2),
    laserHalo: glow(CRIMSON, 1.3, { transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }),
    emblem: std({ map: emblem.map, emissiveMap: emblem.emissive, emissive: '#ffd27a', emissiveIntensity: 2.2, metalness: 0.9, roughness: 0.3, transparent: true, alphaTest: 0.35 }),
    door: std({ map: circuit, emissiveMap: circuit, emissive: '#ffcf73', emissiveIntensity: 0.9, metalness: 0.85, roughness: 0.3 }),
    sails: std({ map: circuit, metalness: 0.95, roughness: 0.3, emissiveMap: circuit, emissive: '#ffb84a', emissiveIntensity: 0.18, side: THREE.DoubleSide }),
    wafer: new THREE.MeshPhysicalMaterial({
      map: waferTex(), color: '#ffffff', roughness: 0.14, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05,
      iridescence: 1, iridescenceIOR: 1.65, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 720, sheen: 0.6, sheenColor: new THREE.Color('#bfe9ff'),
      emissive: '#9ef8e4', emissiveIntensity: 0.12,
    }),
    balloonX: std({ map: balloonTex('xlayer'), roughness: 0.62 }),
    mural: std({ map: MURAL, emissiveMap: MURAL, roughness: 0.62, emissive: '#ffffff', emissiveIntensity: 0.06 }),
    balloonStripe: std({ map: balloonTex('stripe'), roughness: 0.62 }),
    moss: createUberToonMaterial({
      colorA: '#57cf58',
      colorB: '#2d933f',
      patternMode: 2,
      sunDir: SUN_DIR,
      rimColor: '#d9ff70',
      rimStrength: 0.22,
      inkStrength: 0.42,
      flatShading: true,
    }),
    flower: glow('#ffe14d', 1.55),
  };
  for (const value of Object.values(s)) {
    if (value instanceof THREE.Texture) value.userData.shared = true;
    if (!(value instanceof THREE.Material)) continue;
    value.userData.shared = true;
    const m = value as THREE.MeshStandardMaterial;
    for (const tex of [m.map, m.emissiveMap]) if (tex) tex.userData.shared = true;
  }
  return s;
}
let SHARED: ReturnType<typeof makeShared> | null = null;
const shared = () => (SHARED ??= makeShared());

/* ───────────── geometry helpers ───────────── */
function add<T extends THREE.Object3D>(parent: THREE.Object3D, obj: T, p?: V3, r?: V3, s?: V3 | number) {
  if (p) obj.position.set(...p);
  if (r) obj.rotation.set(...r);
  if (s !== undefined) typeof s === 'number' ? obj.scale.setScalar(s) : obj.scale.set(...s);
  parent.add(obj);
  return obj;
}
const mesh = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, p?: V3, r?: V3, s?: V3 | number) => add(parent, new THREE.Mesh(geo, mat), p, r, s);

/** Group aligned to the track frame: local -z = forward (+s), +x = rider's right. */
function frameGroup(track: SiliconTrack, s: number, lateral = 0, height = 0, tilt = false) {
  const f = track.sample(s), g = new THREE.Group();
  track.surfacePoint(s, lateral, height, g.position, f);
  g.rotation.order = 'YXZ';
  g.rotation.set(tilt ? f.pitchRad : 0, Math.atan2(-f.tangent.x, -f.tangent.z), tilt ? f.bankRad : 0);
  return g;
}

/** Sweep a (lateral, height) profile along the banked track surface. Profile order left→right gives outward normals. */
function sweep(track: SiliconTrack, s0: number, s1: number, profile: [number, number][], opts: { step?: number; uScale?: number; vScale?: number; uLateral?: boolean; uOffset?: number } = {}) {
  const step = opts.step ?? 1, uScale = opts.uScale ?? 1, vScale = opts.vScale ?? 1;
  const n = Math.max(1, Math.ceil((s1 - s0) / step)), m = profile.length;
  const cum = [0];
  for (let j = 1; j < m; j++) cum[j] = cum[j - 1] + Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]);
  const pos = new Float32Array((n + 1) * m * 3), uv = new Float32Array((n + 1) * m * 2), idx: number[] = [];
  const frame: TrackSample = track.sample(s0), p = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    const s = THREE.MathUtils.lerp(s0, s1, i / n);
    track.sample(s, frame);
    for (let j = 0; j < m; j++) {
      track.surfacePoint(s, profile[j][0], profile[j][1], p, frame);
      const k = i * m + j;
      pos.set([p.x, p.y, p.z], k * 3);
      uv[k * 2] = ((opts.uLateral ? profile[j][0] : cum[j]) + (opts.uOffset ?? 0)) / uScale;
      uv[k * 2 + 1] = s / vScale;
      if (i < n && j < m - 1) idx.push(k, k + 1, k + m, k + 1, k + m + 1, k + m);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Arch "band": two legs of height `leg` joined by a semicircle, between radii rIn..rOut (rIn = 0 → solid arch plug). */
function archShape(rOut: number, rIn: number, leg: number) {
  const sh = new THREE.Shape();
  sh.moveTo(-rOut, 0);
  sh.lineTo(-rOut, leg);
  sh.absarc(0, leg, rOut, Math.PI, 0, true);
  sh.lineTo(rOut, 0);
  if (rIn > 0) {
    sh.lineTo(rIn, 0);
    sh.lineTo(rIn, leg);
    sh.absarc(0, leg, rIn, 0, Math.PI, false);
    sh.lineTo(-rIn, 0);
  }
  sh.closePath();
  return sh;
}
const extrude = (shape: THREE.Shape, depth: number, bevel = 0.06) => {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 28 });
  g.translate(0, 0, -depth / 2);
  return g;
};

/** Hardware billboard plane; texture aspect follows the plane. */
function signPlane(parent: THREE.Object3D, title: string, sub: string, accent: string, w: number, h: number, p: V3, ry = 0, align: 'center' | 'left' = 'center') {
  const tw = 1024, th = Math.max(32, Math.round(tw * h / w));
  const map = labelTex(title, sub, accent, { w: tw, h: th, align });
  return mesh(parent, new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, color: hdr('#ffffff', 1.05) }), p, [0, ry, 0]);
}

function gateMarqueePlane(parent: THREE.Object3D, title: string, kind: LogicGateKind, formula: string, sub: string, accent: string, w: number, h: number, p: V3, ry = 0) {
  const tw = 1024, th = Math.max(64, Math.round(tw * h / w));
  const map = gateMarqueeTex(title, kind, formula, sub, accent, tw, th);
  return mesh(parent, new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, color: hdr('#ffffff', 1.05) }), p, [0, ry, 0]);
}

/** Free-standing obsidian sign with brushed-gold posts, facing local +z after `ry`. */
function standSign(parent: THREE.Object3D, title: string, sub: string, accent: string, w: number, h: number, p: V3, ry: number, ground: number) {
  const S = shared(), g = add(parent, new THREE.Group(), p, [0, ry, 0]);
  mesh(g, rbox(w + 0.3, h + 0.3, 0.22, 0.06), S.obsidian, [0, 0, -0.12]);
  for (const x of [-w / 2 + 0.4, w / 2 - 0.4]) mesh(g, new THREE.BoxGeometry(0.16, p[1] - ground, 0.16), S.gold, [x, -(p[1] - ground) / 2, -0.12]);
  signPlane(g, title, sub, accent, w, h, [0, 0, 0.005]);
}

/* Cached procedural plant geometry. */
let FROND: THREE.BufferGeometry | null = null;
function frondGeometry() {
  if (FROND) return FROND;
  const g = new THREE.PlaneGeometry(1.1, 4.4, 2, 8);
  g.translate(0, 2.2, 0);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), t = y / 4.4, x = pos.getX(i);
    const width = Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.08)) * (1 - 0.3 * t);
    pos.setX(i, x * width);
    pos.setZ(i, -1.6 * t * t - Math.abs(x) * 0.35);
    pos.setY(i, y * (1 - 0.18 * t));
  }
  g.rotateX(-Math.PI / 2 + 0.35);
  g.computeVertexNormals();
  return (FROND = g);
}
function palm(parent: THREE.Object3D, p: V3, height: number, lean: number, seed: number) {
  const S = shared(), g = add(parent, new THREE.Group(), p, [0, seed * 2.1, 0]);
  const segs = 6;
  let prev = new THREE.Vector3(0, 0, 0);
  for (let i = 1; i <= segs; i++) {
    const t = i / segs, next = new THREE.Vector3(Math.sin(t * 1.4) * lean * height * 0.32, t * height, 0);
    const len = prev.distanceTo(next), r0 = 0.32 - 0.12 * (i - 1) / segs, r1 = 0.32 - 0.12 * i / segs;
    const seg = mesh(g, new THREE.CylinderGeometry(r1, r0 * 1.06, len, 9), S.trunk);
    seg.position.copy(prev).lerp(next, 0.5);
    seg.quaternion.setFromUnitVectors(UP, next.clone().sub(prev).normalize());
    prev = next;
  }
  const crown = add(g, new THREE.Group());
  crown.position.copy(prev);
  for (let k = 0; k < 8; k++) mesh(crown, frondGeometry(), S.frond, [0, 0, 0], [0, k * Math.PI / 4 + seed, 0], 0.9 + 0.12 * Math.sin(k * 3 + seed));
  for (let k = 0; k < 3; k++) mesh(crown, new THREE.SphereGeometry(0.17, 8, 6), S.basket, [Math.cos(k * 2.1) * 0.22, -0.2, Math.sin(k * 2.1) * 0.22]);
  return g;
}

/** Overgrown stylized moss & golden wildflower mound cluster (collapsed by Baker). */
function mossCluster(parent: THREE.Object3D, p: V3, scale = 1, seed = 1) {
  const S = shared(), g = add(parent, new THREE.Group(), p, [0, seed * 1.4, 0], scale);
  mesh(g, new THREE.IcosahedronGeometry(0.95, 1), S.moss, [0, 0.35, 0], [0, 0.3, 0], [1.15, 0.72, 1]);
  mesh(g, new THREE.IcosahedronGeometry(0.68, 1), S.moss, [0.75, 0.25, 0.28], [0, 1.1, 0], [1, 0.75, 0.9]);
  mesh(g, new THREE.IcosahedronGeometry(0.56, 1), S.moss, [-0.62, 0.22, -0.35], [0, 2.2, 0], [0.95, 0.7, 1.1]);
  mesh(g, new THREE.OctahedronGeometry(0.14, 0), S.flower, [0.18, 1.02, 0.25]);
  mesh(g, new THREE.OctahedronGeometry(0.11, 0), S.flower, [0.85, 0.74, 0.3]);
}

/** Collapses static meshes into one merged mesh per material. */
class Baker {
  private readonly buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  collapse(root: THREE.Object3D) {
    root.updateMatrixWorld(true);
    const take: THREE.Mesh[] = [];
    const visit = (o: THREE.Object3D) => {
      if (o.userData.dynamic) return;
      if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && !Array.isArray(o.material)) take.push(o);
      for (const c of o.children) visit(c);
    };
    visit(root);
    for (const m of take) {
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
      g.clearGroups();
      g.morphAttributes = {};
      g = g.applyMatrix4(m.matrixWorld);
      const list = this.buckets.get(m.material as THREE.Material) ?? [];
      list.push(g);
      this.buckets.set(m.material as THREE.Material, list);
    }
    for (const m of take) m.removeFromParent();
  }
  build(parent: THREE.Object3D) {
    for (const [mat, list] of this.buckets) {
      const merged = mergeGeometries(list, false);
      list.forEach(g => g.dispose());
      if (!merged) continue;
      const m = new THREE.Mesh(merged, mat);
      const lit = !(mat instanceof THREE.MeshBasicMaterial);
      m.castShadow = lit && !mat.transparent;
      m.receiveShadow = lit;
      m.name = 'baked';
      parent.add(m);
    }
    this.buckets.clear();
  }
}

/* ───────────── shaders ───────────── */
const FOG_UNIFORMS = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
const curtainVert = /* glsl */ `
  #include <fog_pars_vertex>
  varying vec2 vUv;
  void main(){
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const curtainFrag = /* glsl */ `
  #include <fog_pars_fragment>
  uniform vec3 uColor; uniform float uTime, uAlpha, uShatter, uScan, uSeed;
  varying vec2 vUv;
  float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1)) + uSeed) * 45758.5453); }
  void main(){
    vec2 uv = vUv;
    vec2 cell = floor(uv * vec2(5.0, 9.0) + vec2(0.0, floor(uv.x * 5.0) * 0.5));
    float h = h21(cell);
    if (uShatter > 0.0 && h < uShatter * 1.25 - 0.12) discard;
    float edgeX = smoothstep(0.86, 1.0, abs(uv.x * 2.0 - 1.0));
    float edgeY = smoothstep(0.93, 1.0, uv.y) + (1.0 - smoothstep(0.0, 0.06, uv.y));
    vec2 cellUv = fract(uv * vec2(5.0, 9.0) + vec2(0.0, floor(uv.x * 5.0) * 0.5));
    float grid = smoothstep(0.92, 1.0, max(abs(cellUv.x * 2.0 - 1.0), abs(cellUv.y * 2.0 - 1.0)));
    float scanline = 0.5 + 0.5 * sin(uv.y * 160.0 - uTime * 9.0);
    float sweep = smoothstep(0.42, 0.5, abs(fract(uv.y * 0.6 - uTime * (0.35 + uScan * 1.4)) - 0.5));
    float crack = uShatter > 0.0 ? (1.0 - smoothstep(0.0, 0.1, abs(h - (uShatter * 1.25 - 0.12)))) : 0.0;
    float a = uAlpha * (0.08 + 0.05 * scanline + 0.55 * edgeX + 0.45 * edgeY + 0.16 * grid + 0.28 * sweep + uScan * 0.1) + crack;
    vec3 col = min(uColor * (0.9 + 1.5 * edgeX + 0.7 * sweep + crack * 2.0 + uScan * 0.6), vec3(2.8));
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * (1.0 - uShatter * 0.6));
    #include <fog_fragment>
  }`;
const conduitFrag = /* glsl */ `
  #include <fog_pars_fragment>
  uniform vec3 uColor; uniform float uTime, uProgress;
  varying vec2 vUv;
  void main(){
    if (vUv.x > uProgress) discard;
    float pulse = pow(0.5 + 0.5 * sin(vUv.x * 90.0 - uTime * 7.0), 8.0);
    float head = smoothstep(uProgress - 0.05, uProgress, vUv.x) * step(uProgress, 0.995);
    gl_FragColor = vec4(uColor * (0.85 + 1.5 * pulse + 3.5 * head), 1.0);
    #include <fog_fragment>
  }`;
const beamFrag = /* glsl */ `
  #include <fog_pars_fragment>
  uniform vec3 uColor; uniform float uTime, uAlpha;
  varying vec2 vUv;
  void main(){
    float fade = (1.0 - vUv.y) * smoothstep(0.0, 0.04, vUv.y);
    float stream = 0.6 + 0.4 * sin(vUv.y * 40.0 - uTime * 3.0);
    float edge = 1.0 - abs(fract(vUv.x * 2.0) * 2.0 - 1.0);
    gl_FragColor = vec4(uColor * stream, uAlpha * fade * (0.35 + 0.65 * edge));
    #include <fog_fragment>
  }`;
function fxMaterial(frag: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) {
  return new THREE.ShaderMaterial({ uniforms: { ...FOG_UNIFORMS(), ...uniforms }, vertexShader: curtainVert, fragmentShader: frag, fog: true, ...extra });
}

interface CurtainUniforms { [k: string]: THREE.IUniform; uColor: { value: THREE.Color }; uTime: { value: number }; uAlpha: { value: number }; uShatter: { value: number }; uScan: { value: number }; uSeed: { value: number } }
interface GateVisual {
  spec: GateSpec;
  arch: THREE.MeshBasicMaterial;
  beacons: { mat: THREE.MeshBasicMaterial; color: THREE.Color }[];
  curtains: { mesh: THREE.Mesh; u: CurtainUniforms; color: THREE.Color }[];
  conduit?: { mesh: THREE.Mesh; u: { uProgress: { value: number }; uTime: { value: number } }; curve: THREE.Curve<THREE.Vector3> };
  passT: number;
  fail: number;
}

const tmpColor = new THREE.Color();
const CRIMSON_C = new THREE.Color(CRIMSON);
const LIME_C = new THREE.Color(LIME);
const CYAN_C = new THREE.Color(CYAN);

export class CourseView {
  readonly group = new THREE.Group();
  /** World-space centre of the TapeOut Wafer Globe (camera + VFX target). */
  readonly corePoint = new THREE.Vector3();
  /** World-space ground point in front of the Fab X Core facade. */
  readonly coreBase = new THREE.Vector3();
  private readonly baker = new Baker();
  private readonly gates: GateVisual[] = [];
  private readonly beams: THREE.Group[] = [];
  private readonly lens: THREE.MeshBasicMaterial;
  private readonly dummy = new THREE.Object3D();
  private readonly orbCores: THREE.InstancedMesh[] = [];
  private readonly orbRings: THREE.InstancedMesh[] = [];
  private readonly orbHalos: THREE.InstancedMesh[] = [];
  private readonly orbFloor: (THREE.Vector3 | null)[] = [];
  private readonly spinners: { obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }[] = [];
  private readonly bobbers: { obj: THREE.Object3D; base: number; amp: number; speed: number; phase: number }[] = [];
  private relayRing!: THREE.MeshBasicMaterial;
  private sails!: THREE.Group;
  private doors: THREE.Mesh[] = [];
  private globe!: THREE.Mesh;
  private sanctum!: THREE.MeshBasicMaterial;
  private obeliskTips!: THREE.MeshBasicMaterial;
  private coreBeam!: { mesh: THREE.Mesh; u: { uAlpha: { value: number }; uTime: { value: number } } };
  private scanning = 0;
  private coreOpen = 0;
  private readonly owned: THREE.Material[] = [];

  constructor(private readonly track: SiliconTrack) {
    this.group.name = 'course';
    this.lens = this.own(glow(CRIMSON, 2.4));
    const core = this.buildCore();
    this.buildDeck();
    this.buildPiers();
    this.buildTerrace();
    this.buildRelay();
    this.buildReef();
    this.buildMill();
    this.buildYard();
    this.buildBalloons();
    for (const spec of track.gates) this.addGate(spec);
    this.buildPads();
    this.buildSweepers();
    this.buildOrbs();
    this.baker.collapse(core);
    this.baker.build(this.group);
  }

  private own<T extends THREE.Material>(m: T) { this.owned.push(m); return m; }
  private place<T extends THREE.Object3D>(obj: T) { this.group.add(obj); return obj; }
  private bake<T extends THREE.Object3D>(obj: T) { this.group.add(obj); this.baker.collapse(obj); return obj; }

  /* ───── skyway deck: travertine slab, beveled curbs, copper rails, bus trace + chevrons ───── */
  private buildDeck() {
    const S = shared(), t = this.track, root = new THREE.Group();
    const curbL: [number, number][] = [[-4.98, -0.05], [-4.98, 0.1], [-4.9, 0.18], [-4.58, 0.18], [-4.5, 0.1], [-4.5, 0]];
    const curbR = curbL.map(([x, y]) => [-x, y] as [number, number]).reverse();
    const railL: [number, number][] = [[-4.98, -0.5], [-5.07, -0.47], [-5.07, -0.08], [-4.98, -0.05]];
    const railR = railL.map(([x, y]) => [-x, y] as [number, number]).reverse();
    const fascia: [number, number][] = [[4.98, -0.5], [4.98, -0.95], [4.62, -1.25], [-4.62, -1.25], [-4.98, -0.95], [-4.98, -0.5]];
    for (const [a, b] of [[0, GAP_START], [GAP_END, TRACK_LENGTH]]) {
      mesh(root, sweep(t, a, b, [[-4.5, 0], [4.5, 0]], { uLateral: true, uOffset: 4.5, uScale: 9, vScale: 9 }), S.deck);
      mesh(root, sweep(t, a, b, curbL, { uScale: 1.2, vScale: 4 }), S.stone);
      mesh(root, sweep(t, a, b, curbR, { uScale: 1.2, vScale: 4 }), S.stone);
      mesh(root, sweep(t, a, b, railL, { uScale: 0.5, vScale: 6 }), S.copper);
      mesh(root, sweep(t, a, b, railR, { uScale: 0.5, vScale: 6 }), S.copper);
      mesh(root, sweep(t, a, b, fascia, { uScale: 4, vScale: 4 }), S.stoneWarm);
      for (const o of [-4.48, 4.48]) mesh(root, sweep(t, a, b, [[o - 0.055, 0.008], [o + 0.055, 0.008]], { step: 2 }), S.obsidian);
      for (const o of [-4.18, 4.18]) mesh(root, sweep(t, a, b, [[o - 0.05, 0.008], [o + 0.05, 0.008]], { step: 2 }), S.gold);
    }
    for (const [a, b] of [[0.5, 241], [285, TRACK_LENGTH - 0.5]]) {
      mesh(root, sweep(t, a, b, [[-0.62, 0.012], [0.62, 0.012]], { uLateral: true, uOffset: 0.62, uScale: 1.24, vScale: 4.5 }), S.bus);
    }
    // Launch kicker & landing apron: copper/lime runway with sky-launch arrows.
    mesh(root, sweep(t, 241, GAP_START, [[-4.5, 0.014], [4.5, 0.014]], { uLateral: true, uOffset: 4.5, uScale: 9, vScale: 9, step: 0.5 }), S.runway);
    mesh(root, sweep(t, GAP_END, 285, [[-4.5, 0.014], [4.5, 0.014]], { uLateral: true, uOffset: 4.5, uScale: 9, vScale: 9, step: 0.5 }), S.runway);
    // Slab end caps at the sky gap + glowing kicker lip.
    const outline: [number, number][] = [...curbL.slice(1), ...curbR, ...fascia.slice(1)];
    const capShape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const [s, flip] of [[GAP_START, true], [GAP_END, false]] as const) {
      const g = add(root, frameGroup(t, s, 0, 0, true));
      mesh(g, new THREE.ShapeGeometry(capShape), S.stoneWarm, [0, 0, 0], [0, flip ? Math.PI : 0, 0]);
      mesh(g, new THREE.BoxGeometry(9.2, 0.1, 0.22), S.lime, [0, 0.06, flip ? -0.1 : 0.1]);
      for (const side of [-1, 1]) {
        mesh(g, rbox(0.5, 1.9, 0.5, 0.06), S.obsidian, [side * 5.45, 0.95, 0]);
        mesh(g, new THREE.BoxGeometry(0.08, 1.5, 0.2), S.lime, [side * 5.17, 0.95, 0]);
        mesh(g, new THREE.ConeGeometry(0.34, 0.5, 4), S.gold, [side * 5.45, 2.15, 0], [0, Math.PI / 4, 0]);
      }
    }
    // Launch arrow totems along the kicker approach.
    for (const s of [243, 247.5]) {
      const g = add(root, frameGroup(t, s, 0, 0, true));
      for (const side of [-1, 1]) {
        mesh(g, rbox(0.4, 1.2, 0.4, 0.05), S.obsidian, [side * 5.4, 0.6, 0]);
        mesh(g, new THREE.ConeGeometry(0.26, 0.55, 3), S.lime, [side * 5.4, 1.45, 0], [-Math.PI / 2, 0, 0]);
      }
    }
    this.bake(root);
  }

  /* ───── Mediterranean arched viaduct piers standing in sea-foam rings ───── */
  private buildPiers() {
    const S = shared(), t = this.track;
    const stations: number[] = [];
    for (let s = 7; s < TRACK_LENGTH - 6; s += 14) if (s < 244 || s > 283) stations.push(s);
    const shaftGeo = new THREE.BoxGeometry(1.3, 1, 1.15).translate(0, 0.5, 0);
    const plinthGeo = rbox(1.95, 0.8, 1.8, 0.1).translate(0, 0.3, 0);
    const capGeo = rbox(1.85, 0.42, 1.65, 0.08).translate(0, -0.21, 0);
    // Spandrel: solid block with semicircular opening.
    const sp = new THREE.Shape();
    sp.moveTo(-4.45, 0); sp.lineTo(-2.05, 0); sp.absarc(0, 0, 2.05, Math.PI, 0, true); sp.lineTo(4.45, 0); sp.lineTo(4.45, 2.6); sp.lineTo(-4.45, 2.6); sp.closePath();
    const archGeo = extrude(sp, 1.0, 0.05);
    const foamGeo = new THREE.PlaneGeometry(4.6, 4.6).rotateX(-Math.PI / 2);
    const n = stations.length * 2;
    const shafts = new THREE.InstancedMesh(shaftGeo, S.stone, n), plinths = new THREE.InstancedMesh(plinthGeo, S.stoneWarm, n);
    const caps = new THREE.InstancedMesh(capGeo, S.stoneWarm, n), arches = new THREE.InstancedMesh(archGeo, S.stone, stations.length);
    const foam = new THREE.InstancedMesh(foamGeo, S.foam, n);
    const q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), m = new THREE.Matrix4(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    let ci = 0, ai = 0;
    const f = t.sample(0);
    for (const s of stations) {
      t.sample(s, f);
      const yaw = Math.atan2(-f.tangent.x, -f.tangent.z);
      q.setFromEuler(e.set(0, yaw, 0));
      for (const side of [-1, 1]) {
        t.surfacePoint(s, side * 3.55, -1.25, p, f);
        const top = p.y;
        m.compose(sc.set(p.x, 0.55, p.z), q, new THREE.Vector3(1, Math.max(0.2, top - 0.42 - 0.55), 1)); shafts.setMatrixAt(ci, m);
        m.compose(sc.set(p.x, -0.2, p.z), q, new THREE.Vector3(1, 1, 1)); plinths.setMatrixAt(ci, m);
        m.compose(sc.set(p.x, top, p.z), q, new THREE.Vector3(1, 1, 1)); caps.setMatrixAt(ci, m);
        m.compose(sc.set(p.x, 0.04, p.z), q, new THREE.Vector3(1, 1, 1)); foam.setMatrixAt(ci, m);
        ci++;
      }
      t.surfacePoint(s, 0, -1.25 - 2.6, p, f);
      if (p.y > 1.4) {
        q.setFromEuler(e.set(0, yaw, f.bankRad));
        m.compose(p, q, new THREE.Vector3(1, 1, 1));
        arches.setMatrixAt(ai++, m);
      }
    }
    arches.count = ai;
    for (const im of [shafts, plinths, caps, arches]) { im.castShadow = true; im.receiveShadow = true; }
    foam.renderOrder = 1;
    this.group.add(shafts, plinths, caps, arches, foam);
  }

  /* ───── Start terrace (behind s = 0) ───── */
  private buildTerrace() {
    const S = shared(), g = frameGroup(this.track, 0);
    const deckY = g.position.y;
    const top = new THREE.PlaneGeometry(16, 24).rotateX(-Math.PI / 2);
    const uv = top.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 16 / 9, uv.getY(i) * 24 / 9);
    mesh(g, top, S.deck, [0, 0.01, 12.1]);
    mesh(g, new THREE.BoxGeometry(16.4, deckY + 0.6, 24.4), S.stoneWarm, [0, -(deckY + 0.6) / 2 - 0.01, 12.3]);
    mesh(g, new THREE.BoxGeometry(16.8, 0.22, 24.8), S.stone, [0, -0.12, 12.3]);
    for (const side of [-1, 1]) {
      for (const z of [3, 12, 21]) {
        mesh(g, rbox(0.9, 2.4, 0.9, 0.1), S.obsidian, [side * 7.4, 1.2, z]);
        mesh(g, new THREE.BoxGeometry(0.12, 1.8, 0.95), S.lime, [side * 6.94, 1.25, z]);
        mesh(g, new THREE.ConeGeometry(0.62, 0.7, 4), S.gold, [side * 7.4, 2.75, z], [0, Math.PI / 4, 0]);
      }
    }
    // Inlaid X|| mark on the terrace floor.
    const mark = add(g, new THREE.Group(), [0, 0.02, 13], [-Math.PI / 2, 0, 0]);
    for (const [x, y] of [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]]) mesh(mark, new THREE.BoxGeometry(1.55, 1.55, 0.04), S.limeSoft, [(x - 1.9) * 1.65, (1 - y) * 1.65, 0]);
    for (const [x, w] of [[3.4, 0.64], [4.25, 0.3]]) mesh(mark, new THREE.BoxGeometry(w * 1.65, 4.85, 0.04), S.limeSoft, [(x - 1.9) * 1.65 + 0.5, 0, 0]);
    mesh(g, new THREE.PlaneGeometry(18, 18).rotateX(-Math.PI / 2), S.foam, [0, -deckY + 0.05, 11.8]);
    mossCluster(g, [-6.8, 0.02, 7.5], 1.15, 1);
    mossCluster(g, [6.8, 0.02, 16.5], 1.25, 2);
    this.bake(g);
  }

  /* ───── TapeRelay <| |> pylons, light blades and golden relay torus ───── */
  private buildRelay() {
    const S = shared(), t = this.track;
    const g = frameGroup(t, RELAY_S);
    const deckY = g.position.y, H = deckY + 13;
    for (const side of [-1, 1]) {
      const x = side * 8.4;
      mesh(g, rbox(1.8, H, 2.4, 0.18), S.navy, [x, H / 2 - deckY, 0]);
      mesh(g, rbox(2.2, 0.6, 2.8, 0.08), S.gold, [x, -deckY + 0.3, 0]);
      mesh(g, rbox(2.1, 0.35, 2.7, 0.08), S.gold, [x, H - deckY + 0.15, 0]);
      mesh(g, new THREE.ConeGeometry(1.2, 2.2, 4), S.gold, [x, H - deckY + 1.4, 0], [0, Math.PI / 4, 0]);
      for (const z of [-0.6, 0.6]) mesh(g, new THREE.BoxGeometry(0.09, H * 0.62, 0.22), S.lime, [x - side * 0.92, H * 0.55 - deckY, z]);
      mesh(g, new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), S.foam, [x, -deckY + 0.05, 0]);
    }
    mesh(g, rbox(18.6, 2.1, 1.0, 0.12), S.obsidian, [0, 11.2, 0]);
    signPlane(g, 'TAPERELAY  <| |>', 'SKY-GAP · RIDE THE RING · BUS BIT A = 1', LIME, 16.4, 1.75, [0, 11.2, 0.52]);
    signPlane(g, 'TAPERELAY  <| |>', 'X LAYER · TAPEOUT', LIME, 16.4, 1.75, [0, 11.2, -0.52], Math.PI);
    this.bake(g);
    const ringGroup = this.place(frameGroup(t, RELAY_S, 0, 3.3));
    const ring = mesh(ringGroup, new THREE.TorusGeometry(4.8, 0.2, 14, 96), S.gold);
    ring.castShadow = true;
    this.relayRing = this.own(glow(GOLD, 2.4));
    mesh(ring, new THREE.TorusGeometry(4.53, 0.06, 8, 96), this.relayRing);
    for (let i = 0; i < 6; i++) mesh(ring, rbox(0.42, 0.42, 0.62, 0.06), S.obsidian, [Math.cos(i * Math.PI / 3) * 4.8, Math.sin(i * Math.PI / 3) * 4.8, 0], [0, 0, i * Math.PI / 3]);
    this.spinners.push({ obj: ring, axis: 'z', speed: 0.8 });
  }

  private island(parent: THREE.Object3D, radius: number, height: number) {
    const S = shared();
    const rockGeo = new THREE.CylinderGeometry(radius, radius * 1.18, height + 0.6, 16, 2);
    const pos = rockGeo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const a = Math.atan2(pos.getZ(i), pos.getX(i)), k = 1 + 0.06 * Math.sin(a * 5 + pos.getY(i)) + 0.04 * Math.sin(a * 11);
      pos.setX(i, pos.getX(i) * k); pos.setZ(i, pos.getZ(i) * k);
    }
    rockGeo.computeVertexNormals();
    mesh(parent, rockGeo, S.rock, [0, (height + 0.6) / 2 - 0.6, 0]);
    mesh(parent, new THREE.CylinderGeometry(radius * 0.97, radius, 0.3, 28), S.sand, [0, height + 0.1, 0]);
    mesh(parent, new THREE.PlaneGeometry(radius * 2.9, radius * 2.9).rotateX(-Math.PI / 2), S.foam, [0, 0.05, 0]);
  }

  /* ───── Wafer Reef ───── */
  private buildReef() {
    const S = shared(), g = frameGroup(this.track, 182, -17);
    g.position.y = 0;
    this.island(g, 9.5, 1.4);
    const tiers = [[7.2, 1.1], [5.8, 1.1], [4.4, 1.0], [3.0, 0.9]];
    let y = 1.5;
    tiers.forEach(([r, h], i) => {
      mesh(g, new THREE.CylinderGeometry(r, r * 1.04, h, 6), S.teal, [0, y + h / 2, 0], [0, i * 0.26, 0]);
      mesh(g, new THREE.CylinderGeometry(r * 1.045, r * 1.045, 0.12, 6), S.gold, [0, y + h, 0], [0, i * 0.26, 0]);
      y += h;
    });
    mesh(g, new THREE.CylinderGeometry(0.5, 0.8, 2.2, 8), S.obsidian, [0, y + 1.1, 0]);
    palm(g, [6.8, 1.5, 3.2], 7.5, 0.6, 1);
    palm(g, [-6.2, 1.5, -3.8], 6.2, -0.5, 2);
    palm(g, [-3.5, 1.5, 6.6], 8.2, 0.4, 3);
    mossCluster(g, [3.6, 1.5, 4.1], 1.05, 3);
    mossCluster(g, [-4.3, 1.5, -2.8], 1.15, 4);
    standSign(g, 'WAFER REEF', 'ZONE 02 · NAND BUS', CYAN, 5.2, 0.9, [2.5, 3.4, 7.2], Math.PI / 2 + 0.5, 1.5);
    this.bake(g);
    const beacon = this.place(new THREE.Group());
    beacon.position.copy(g.position).add(new THREE.Vector3(0, y + 4.1, 0));
    const crystal = new THREE.OctahedronGeometry(1.25, 0);
    crystal.scale(1, 1.7, 1);
    const c = mesh(beacon, crystal, this.own(std({ color: '#ffd889', metalness: 1, roughness: 0.18, emissive: GOLD, emissiveIntensity: 0.85, flatShading: true })));
    c.castShadow = true;
    mesh(beacon, new THREE.TorusGeometry(1.9, 0.05, 6, 48), S.goldGlow, [0, 0, 0], [Math.PI / 2, 0, 0]);
    this.spinners.push({ obj: beacon, axis: 'y', speed: 0.9 });
    this.bobbers.push({ obj: beacon, base: beacon.position.y, amp: 0.35, speed: 1.3, phase: 0 });
  }

  /* ───── Copper Sails lighthouse windmill ───── */
  private buildMill() {
    const S = shared(), g = frameGroup(this.track, 319, 19.5);
    g.position.y = 0;
    this.island(g, 9, 1.6);
    const prof = [[2.9, 0], [2.75, 3], [2.45, 8], [2.15, 12.5], [2.4, 12.6], [2.4, 13.1]].map(([r, y]) => new THREE.Vector2(r, y));
    const tower = new THREE.LatheGeometry(prof, 24);
    const uv = tower.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 3);
    mesh(g, tower, S.brick, [0, 1.7, 0]);
    mesh(g, new THREE.CylinderGeometry(3.25, 3.25, 0.35, 28), S.stone, [0, 8.5, 0]);
    mesh(g, new THREE.TorusGeometry(3.15, 0.06, 6, 40), S.gold, [0, 9.25, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 12; i++) mesh(g, new THREE.CylinderGeometry(0.05, 0.05, 0.75, 5), S.gold, [Math.cos(i * Math.PI / 6) * 3.15, 8.9, Math.sin(i * Math.PI / 6) * 3.15]);
    const roof = [[2.55, 0.55], [2.1, 0.5], [1.6, 0.5]];
    let y = 14.8;
    for (const [r, h] of roof) { mesh(g, new THREE.CylinderGeometry(r * 0.94, r, h, 24), S.terracotta, [0, y + h / 2, 0]); y += h; }
    mesh(g, new THREE.SphereGeometry(1.3, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), S.terracotta, [0, y, 0]);
    mesh(g, new THREE.ConeGeometry(0.22, 1.4, 8), S.gold, [0, y + 1.9, 0]);
    const archGeo = extrude(archShape(0.42, 0, 0.75), 0.25, 0.02);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + 0.2, lvl = i % 2 ? 5.2 : 10.4, r = lvl > 8 ? 2.25 : 2.6;
      mesh(g, archGeo, S.obsidian, [Math.cos(a) * r, lvl, Math.sin(a) * r], [0, Math.PI / 2 - a, 0]);
    }
    mesh(g, extrude(archShape(0.9, 0, 1.4), 0.3, 0.03), S.obsidian, [-2.82, 1.7, 0], [0, -Math.PI / 2, 0]);
    palm(g, [5.5, 1.7, -4.5], 6.8, 0.5, 4);
    palm(g, [4.2, 1.7, 5.6], 7.6, -0.4, 5);
    mossCluster(g, [-2.7, 1.7, 2.3], 1.0, 5);
    mossCluster(g, [2.6, 1.7, -2.6], 1.2, 6);
    standSign(g, 'COPPER SAILS', 'ZONE 03 · LIVE CHIP', GOLD, 5.2, 0.9, [-3.2, 3.6, 7.0], -Math.PI / 2 - 0.5, 1.7);
    this.bake(g);
    this.sails = this.place(new THREE.Group());
    this.sails.position.copy(g.localToWorld(new THREE.Vector3(-2.75, 12.2, 0)));
    this.sails.rotation.y = g.rotation.y - Math.PI / 2;
    mesh(this.sails, new THREE.CylinderGeometry(0.42, 0.42, 0.9, 16), S.gold, [0, 0, 0.3], [Math.PI / 2, 0, 0]);
    mesh(this.sails, new THREE.SphereGeometry(0.34, 12, 8), this.own(glow(LIME, 2.2)), [0, 0, 0.78]);
    for (let i = 0; i < 4; i++) {
      const arm = add(this.sails, new THREE.Group(), [0, 0, 0.6], [0, 0, i * Math.PI / 2]);
      mesh(arm, new THREE.BoxGeometry(0.2, 7.2, 0.2), S.copper, [0, 3.7, 0]);
      const board = mesh(arm, new THREE.BoxGeometry(1.55, 5.4, 0.07), S.sails, [0.92, 4.5, 0.05]);
      board.castShadow = true;
    }
    this.sails.userData.dynamic = true;
  }

  /* ───── X Yard: neon-lime X|| quarter-pipe mural banked beside the skyway ───── */
  private buildYard() {
    const S = shared(), g = frameGroup(this.track, 425, -19.5);
    g.position.y = 0;
    const R = 5.2, L = 22, base = 3, x0 = 3.6;
    mesh(g, new THREE.BoxGeometry(15, base + 0.6, L + 4), S.stoneWarm, [0, (base + 0.6) / 2 - 0.6, 0]);
    const segA = 18, segL = 1;
    const pos: number[] = [], uvs: number[] = [], idx: number[] = [];
    for (let i = 0; i <= segA; i++) {
      const a = (i / segA) * Math.PI / 2;
      for (let j = 0; j <= segL; j++) {
        const z = L / 2 - j * L;
        pos.push(x0 - R * Math.sin(a), base + R - R * Math.cos(a), z);
        uvs.push(j, i / segA);
      }
    }
    for (let i = 0; i < segA; i++) for (let j = 0; j < segL; j++) {
      const a = i * (segL + 1) + j, b = a + 1, c = a + segL + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const pipe = new THREE.BufferGeometry();
    pipe.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    pipe.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    pipe.setIndex(idx);
    pipe.computeVertexNormals();
    mesh(g, pipe, S.mural);
    mesh(g, new THREE.BoxGeometry(4.4, R, L), S.stoneWarm, [x0 - R - 2.2, base + R / 2, 0]);
    mesh(g, new THREE.BoxGeometry(4.6, 0.25, L + 0.2), S.stone, [x0 - R - 2.2, base + R + 0.12, 0]);
    mesh(g, new THREE.CylinderGeometry(0.12, 0.12, L, 10), S.copper, [x0 - R + 0.02, base + R + 0.05, 0], [Math.PI / 2, 0, 0]);
    for (const z of [-L / 2, L / 2]) mesh(g, new THREE.BoxGeometry(R + 0.4, R + 0.3, 0.4), S.stone, [x0 - R / 2 + 0.2, base + (R + 0.3) / 2, z]);
    // Neon X|| sign standing on the deck, facing the skyway.
    const sign = add(g, new THREE.Group(), [x0 - R - 2.3, base + R + 3.2, 0], [0, Math.PI / 2, 0]);
    const pitch = 1.05;
    for (const [x, y] of [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]]) mesh(sign, rbox(pitch * 0.9, pitch * 0.9, 0.3, 0.06), S.lime, [(x - 1.9) * pitch, (1 - y) * pitch, 0]);
    for (const [x, w, k] of [[3.35, 0.42, 1], [3.9, 0.2, 0.7]]) mesh(sign, rbox(w * pitch, pitch * 2.95, 0.3, 0.04), k === 1 ? S.lime : S.limeSoft, [(x - 1.9) * pitch, 0, 0]);
    mesh(sign, rbox(7.4, 4.1, 0.25, 0.1), S.obsidian, [0.35, 0, -0.3]);
    mesh(g, new THREE.BoxGeometry(0.3, 2.2, 0.3), S.obsidian, [x0 - R - 2.3, base + R + 1.1, 0]);
    palm(g, [x0 - R - 2.5, base + R + 0.25, -L / 2 + 1.5], 5.6, 0.4, 6);
    palm(g, [x0 - R - 2.5, base + R + 0.25, L / 2 - 1.5], 6.2, -0.3, 7);
    mossCluster(g, [x0 - R - 2.4, base + R + 0.25, -L / 2 + 4.5], 1.1, 7);
    mossCluster(g, [x0 - R - 2.4, base + R + 0.25, L / 2 - 4.5], 1.15, 8);
    mesh(g, new THREE.PlaneGeometry(26, 34).rotateX(-Math.PI / 2), S.foam, [0, 0.05, 0]);
    this.bake(g);
  }

  /* ───── Floating X|| and striped relay balloons ───── */
  private buildBalloons() {
    const S = shared();
    const prof: THREE.Vector2[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16, a = t * Math.PI;
      const r = Math.sin(a) * (3.2 + 1.6 * t) * (t < 0.15 ? 0.55 + t * 3 : 1);
      prof.push(new THREE.Vector2(Math.max(0.55 * (1 - t), r), -Math.cos(a) * 4.6 + 4.6 + t * 1.4));
    }
    const env = new THREE.LatheGeometry(prof, 28);
    const spots: [number, number, number, boolean][] = [[70, 30, 26, true], [228, -36, 38, false], [372, 38, 31, true], [492, -30, 44, false], [150, 46, 52, false]];
    spots.forEach(([s, lat, h, x], i) => {
      const g = this.place(frameGroup(this.track, s, lat, h));
      mesh(g, env, x ? S.balloonX : S.balloonStripe).castShadow = true;
      mesh(g, rbox(1.3, 0.9, 1.3, 0.12), S.basket, [0, -2.0, 0]);
      for (const [dx, dz] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) mesh(g, new THREE.CylinderGeometry(0.025, 0.025, 2.0, 4), S.basket, [dx, -0.75, dz]);
      mesh(g, new THREE.CylinderGeometry(0.62, 0.62, 0.12, 16), S.gold, [0, 0.05, 0]);
      g.userData.dynamic = true;
      this.bobbers.push({ obj: g, base: g.position.y, amp: 0.9, speed: 0.45 + i * 0.07, phase: i * 1.7 });
      this.spinners.push({ obj: g, axis: 'y', speed: 0.05 * (i % 2 ? 1 : -1) });
    });
  }

  /* ───── Fab X Core monument ───── */
  private buildCore() {
    const S = shared(), g = frameGroup(this.track, TRACK_LENGTH);
    this.group.add(g);
    const deckY = g.position.y;
    // Terraced Sanctuary Plaza: sunlit travertine perimeter step + dark silicon PCB courtyard & PCB guide channels
    const topStone = new THREE.PlaneGeometry(46, 50).rotateX(-Math.PI / 2);
    const uv = topStone.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 46 / 9, uv.getY(i) * 50 / 9);
    mesh(g, topStone, S.stone, [0, 0.02, -23]);
    const arenaDeck = new THREE.PlaneGeometry(36, 40).rotateX(-Math.PI / 2);
    const auv = arenaDeck.getAttribute('uv');
    for (let i = 0; i < auv.count; i++) auv.setXY(i, auv.getX(i) * 36 / 9, auv.getY(i) * 40 / 9);
    mesh(g, arenaDeck, S.deck, [0, 0.08, -23]);
    for (const sx of [-18.1, 18.1]) mesh(g, new THREE.BoxGeometry(0.28, 0.14, 40.4), S.gold, [sx, 0.07, -23]);
    for (const sz of [-3, -43]) mesh(g, new THREE.BoxGeometry(36.4, 0.14, 0.28), S.gold, [0, 0.07, sz]);
    for (const lx of [-5.2, 5.2]) mesh(g, new THREE.BoxGeometry(0.14, 0.05, 22), S.limeSoft, [lx, 0.09, -13]);
    mesh(g, new THREE.BoxGeometry(46.6, deckY + 0.6, 50.6), S.stoneWarm, [0, -(deckY + 0.6) / 2 - 0.02, -23]);
    mesh(g, new THREE.BoxGeometry(47.2, 0.28, 51.2), S.obsidian, [0, -0.14, -23]);
    mesh(g, new THREE.PlaneGeometry(64, 64).rotateX(-Math.PI / 2), S.foam, [0, -deckY + 0.05, -23]);

    // Low perimeter stone planters along plaza corners so edges read crafted
    for (const sx of [-1, 1]) {
      for (const pz of [-13, -33]) {
        mesh(g, rbox(1.4, 1.3, 9.2, 0.12), S.stoneWarm, [sx * 21.8, 0.65, pz]);
        mesh(g, new THREE.BoxGeometry(0.85, 0.55, 8.4), S.moss, [sx * 21.8, 1.35, pz]);
      }
    }

    // Double-arch monolith facade + angled copper heatsink buttresses
    const facadeZ = -3.4, depth = 4.4;
    const outer = new THREE.Shape();
    outer.moveTo(-10, 0); outer.lineTo(-4.8, 0); outer.lineTo(-4.8, 9); outer.absarc(0, 9, 4.8, Math.PI, 0, true);
    outer.lineTo(4.8, 0); outer.lineTo(10, 0); outer.lineTo(10, 17); outer.absarc(0, 17, 10, 0, Math.PI, false); outer.closePath();
    mesh(g, extrude(outer, depth, 0.22), S.emerald, [0, 0, facadeZ]);
    mesh(g, extrude(archShape(5.45, 4.8, 9), depth + 0.5, 0.08), S.gold, [0, 0, facadeZ]);
    mesh(g, extrude(archShape(10.55, 9.95, 17), depth + 0.3, 0.08), S.gold, [0, 0, facadeZ]);
    mesh(g, rbox(22.4, 0.9, depth + 1.6, 0.12), S.gold, [0, 0.45, facadeZ]);
    for (const sx of [-1, 1]) {
      mesh(g, rbox(1.6, 1.1, 7.6, 0.12), S.obsidian, [sx * 11.4, 0.55, facadeZ]);
      mesh(g, rbox(0.85, 9.8, 1.8, 0.1), S.copper, [sx * 11.4, 5.2, facadeZ + 1.4], [0.22, 0, -sx * 0.18]);
      mesh(g, new THREE.BoxGeometry(0.45, 5.6, 0.38), S.moss, [sx * 10.2, 11.2, facadeZ + depth * 0.52]);
    }
    mesh(g, new THREE.PlaneGeometry(6.4, 6.4), S.emblem, [0, 19.7, facadeZ + depth / 2 + 0.34]);
    signPlane(g, 'FAB X CORE', '62 GATES · X LAYER · TAPEOUT', LIME, 8.6, 1.2, [0, 15.4, facadeZ + depth / 2 + 0.32]);
    // Sanctuary glow behind the sliding doors.
    this.sanctum = this.own(glow(GOLD, 1.2));
    const sanctum = mesh(g, new THREE.ShapeGeometry(archShape(4.8, 0, 9), 24), this.sanctum, [0, 0, facadeZ - depth / 2 + 0.3]);
    sanctum.userData.dynamic = true;
    for (const side of [-1, 1]) {
      const door = mesh(g, new THREE.BoxGeometry(4.85, 13.9, 0.3), S.door, [side * 2.42, 6.95, facadeZ + 0.4]);
      door.castShadow = true;
      door.userData = { dynamic: true, side, x: side * 2.42 };
      mesh(door, new THREE.BoxGeometry(0.1, 13.6, 0.36), S.goldGlow, [-side * 2.38, 0, 0]);
      this.doors.push(door);
    }
    // Globe cradle on the crown.
    const crown = 27;
    mesh(g, new THREE.CylinderGeometry(1.4, 2.6, 1.4, 24), S.gold, [0, crown + 0.5, facadeZ]);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      const claw = mesh(g, new THREE.TorusGeometry(3.9, 0.16, 8, 24, Math.PI * 0.55), S.gold, [0, crown + 4.3, facadeZ], [0, a, -Math.PI * 0.78]);
      claw.castShadow = true;
    }
    const globeGroup = add(g, new THREE.Group(), [0, crown + 4.6, facadeZ]);
    globeGroup.userData.dynamic = true;
    this.globe = mesh(globeGroup, new THREE.SphereGeometry(3.3, 48, 32), S.wafer);
    this.globe.castShadow = true;
    const ringA = mesh(globeGroup, new THREE.TorusGeometry(4.15, 0.09, 8, 72), S.gold, [0, 0, 0], [Math.PI / 2.4, 0, 0]);
    const ringB = mesh(globeGroup, new THREE.TorusGeometry(4.45, 0.06, 8, 72), S.goldGlow, [0, 0, 0], [0, 0, Math.PI / 3]);
    const ringC = mesh(globeGroup, new THREE.TorusGeometry(4.78, 0.05, 8, 72), S.limeSoft, [0, 0, 0], [Math.PI / 3.2, Math.PI / 5, 0]);
    this.spinners.push({ obj: this.globe, axis: 'y', speed: 0.32 }, { obj: ringA, axis: 'z', speed: 0.24 }, { obj: ringB, axis: 'y', speed: -0.4 }, { obj: ringC, axis: 'x', speed: 0.2 });
    // Flanking emerald obelisks with gold pyramidions.
    this.obeliskTips = this.own(glow(GOLD, 1.4));
    for (const side of [-1, 1]) {
      const x = side * 16.5;
      mesh(g, rbox(3.6, 1.4, 3.6, 0.12), S.gold, [x, 0.7, facadeZ]);
      mesh(g, new THREE.CylinderGeometry(0.85, 1.45, 18, 4), S.emerald, [x, 10.4, facadeZ], [0, Math.PI / 4, 0]);
      mesh(g, new THREE.ConeGeometry(1.2, 2.4, 4), S.gold, [x, 20.6, facadeZ], [0, Math.PI / 4, 0]);
      const tip = mesh(g, new THREE.OctahedronGeometry(0.55, 0), this.obeliskTips, [x, 22.6, facadeZ]);
      tip.userData.dynamic = true;
      this.spinners.push({ obj: tip, axis: 'y', speed: 1.4 });
    }
    palm(g, [-21, 0, -12], 7.5, 0.5, 8);
    palm(g, [21, 0, -14], 8.2, -0.5, 9);
    palm(g, [-20, 0, -34], 6.6, 0.3, 10);
    palm(g, [20, 0, -32], 7.0, -0.3, 11);
    mossCluster(g, [-12.2, 0.05, facadeZ + 2.4], 1.85, 9);
    mossCluster(g, [12.2, 0.05, facadeZ + 2.4], 1.85, 10);
    mossCluster(g, [-16.6, 1.35, facadeZ + 2.1], 1.35, 11);
    mossCluster(g, [16.6, 1.35, facadeZ + 2.1], 1.35, 12);
    // Sky beam when the core wakes.
    const beamU = { uColor: { value: hdr(GOLD, 2.2) }, uTime: { value: 0 }, uAlpha: { value: 0 } };
    const beam = mesh(g, new THREE.CylinderGeometry(1.4, 3.2, 220, 24, 1, true).translate(0, 110, 0),
      this.own(fxMaterial(beamFrag, beamU, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })), [0, crown + 4.6, facadeZ]);
    beam.userData.dynamic = true;
    beam.visible = false;
    this.coreBeam = { mesh: beam, u: beamU };
    g.updateMatrixWorld(true);
    globeGroup.getWorldPosition(this.corePoint);
    g.localToWorld(this.coreBase.set(0, 0, facadeZ + 6));
    return g;
  }

  /* ───── Colossal silicon gate arches ───── */
  private addGate(spec: GateSpec) {
    const S = shared(), t = this.track;
    const g = this.place(frameGroup(t, spec.s));
    const arch = this.own(glow('#d4f3ff', 1.7));
    const towerGeo = rbox(1.25, 9.4, 1.7, 0.16);
    for (const side of [-1, 1]) {
      const x = side * 5.65;
      mesh(g, towerGeo, S.obsidian, [x, 4.7, 0]);
      mesh(g, rbox(1.6, 0.6, 2.05, 0.08), S.gold, [x, 0.3, 0]);
      mesh(g, rbox(1.45, 0.24, 1.9, 0.06), S.gold, [x, 9.45, 0]);
      mesh(g, new THREE.ConeGeometry(0.9, 1.4, 4), S.gold, [x, 10.25, 0], [0, Math.PI / 4, 0]);
      for (const z of [-0.86, 0.86]) for (const dx of [-0.32, 0.32]) mesh(g, new THREE.BoxGeometry(0.07, 7.4, 0.04), S.gold, [x + dx, 4.9, z]);
      mesh(g, new THREE.BoxGeometry(0.1, 7.8, 0.34), arch, [side * 4.99, 4.7, 0]);
    }
    mesh(g, rbox(12.9, 1.78, 1.28, 0.14), S.obsidian, [0, 8.54, 0]);
    for (const y of [7.63, 9.45]) mesh(g, new THREE.BoxGeometry(12.95, 0.09, 1.34), S.gold, [0, y, 0]);
    mesh(g, new THREE.BoxGeometry(10.0, 0.07, 0.3), arch, [0, 7.56, 0.45]);
    const kind: LogicGateKind = spec.index === 1 ? 'NOT' : spec.index === 2 ? 'NAND'
      : spec.index === 3 ? (spec.method === 'step' ? 'STEP' : /XOR/i.test(spec.title) ? 'XOR' : 'NOT')
      : spec.index === 4 ? 'ADD' : 'ALU';
    const formula = spec.index === 1 ? 'NOT(0) ──▶ 0x01 ✓'
      : spec.index === 2 ? 'NAND(0x01) ──▶ 0x01 ✓'
      : spec.index === 3 ? (spec.method === 'step' ? 'CLK || · step() ──▶ 0x01 ✓' : /XOR/i.test(spec.title) ? 'XOR(1,0) ──▶ 0x01 ✓' : 'EVAL(0x01) ──▶ PASS ✓')
      : spec.index === 4 ? 'ADD(0x07) ──▶ 0x03 · ×3 ✓'
      : 'BUS ─[62 GATES]─▶ 0x08 AWAKE';
    gateMarqueePlane(g, spec.title, kind, formula, spec.subtitle, LIME, 11.7, 1.48, [0, 8.54, 0.66]);
    gateMarqueePlane(g, spec.title, kind, formula, spec.subtitle, LIME, 11.7, 1.48, [0, 8.54, -0.66], Math.PI);

    const beacons: GateVisual['beacons'] = [], curtains: GateVisual['curtains'] = [];
    const lanes = [...spec.lanes].sort((a, b) => a.offset - b.offset);
    lanes.forEach((lane: GateLane, i) => {
      const color = new THREE.Color(PHASES[lane.phase].color);
      const w = Math.min(lane.width - 0.35, 3.85);
      const bMat = this.own(glow(color, 2.4, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      beacons.push({ mat: bMat, color });
      mesh(g, rbox(w, 1.14, 0.52, 0.1), S.obsidian, [lane.offset, 6.52, 0]);
      mesh(g, new THREE.BoxGeometry(w - 0.08, 0.1, 0.58), bMat, [lane.offset, 5.93, 0]);
      for (const dx of [-w / 2 + 0.3, w / 2 - 0.3]) mesh(g, new THREE.CylinderGeometry(0.035, 0.035, 0.65, 6), S.gold, [lane.offset + dx, 7.34, 0]);
      const keyNum = PHASES[lane.phase].key;
      const main = spec.index === 5
        ? 'ANY PHASE · ENTER CORE'
        : lane.isCorrect
          ? `PRESS ${keyNum} · ${lane.phase} ${lane.bitLabel}${spec.index === 4 ? ' / CLOCK' : ''}`
          : `${lane.phase} ${lane.bitLabel} · KEY ${keyNum}`;
      const sub = spec.index === 5 ? lane.tag : lane.isCorrect ? `✓ PASS · ${lane.tag.replace(/ · PASS$/, '')}` : lane.tag;
      signPlane(g, main, sub, PHASES[lane.phase].color, w - 0.14, 0.96, [lane.offset, 6.54, 0.27]);
      // Holographic laser-glass curtain.
      const u: CurtainUniforms = {
        uColor: { value: color.clone() }, uTime: { value: 0 }, uAlpha: { value: lane.isCorrect ? 0.84 : 0.62 },
        uShatter: { value: 0 }, uScan: { value: 0 }, uSeed: { value: spec.index * 7.1 + i * 3.3 },
      };
      const curtain = mesh(g, new THREE.PlaneGeometry(lane.width - 0.14, 5.8), this.own(fxMaterial(curtainFrag, u, { transparent: true, depthWrite: false, side: THREE.DoubleSide })), [lane.offset, 2.94, 0]);
      curtain.userData.dynamic = true;
      curtain.renderOrder = 2;
      curtains.push({ mesh: curtain, u, color });
      // Extended high-contrast approach lane guidance carpets on the deck (30m ahead of gate).
      if (spec.index < 5) {
        const sStart = Math.max(2, spec.s - 30);
        const half = Math.min(lane.width * 0.43, 0.92);
        const tint = this.own(new THREE.MeshBasicMaterial({ map: S.lanes, color: color.clone().multiplyScalar(lane.isCorrect ? 2.2 : 0.78), transparent: true, opacity: lane.isCorrect ? 0.98 : 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        mesh(this.group, sweep(t, sStart, spec.s - 0.6, [[lane.offset - half, 0.017], [lane.offset + half, 0.017]], { uLateral: true, uOffset: half - lane.offset, uScale: half * 2, vScale: 2.8, step: 0.5 }), tint).userData.dynamic = true;
        if (lane.isCorrect) {
          for (const edgeSide of [-1, 1]) {
            const ex = lane.offset + edgeSide * (half + 0.08);
            mesh(this.group, sweep(t, sStart, spec.s - 0.6, [[ex - 0.055, 0.02], [ex + 0.055, 0.02]], { step: 0.5 }), bMat).userData.dynamic = true;
          }
        }
      }
      if (i > 0) {
        const prev = lanes[i - 1], x = ((prev.offset + prev.width / 2) + (lane.offset - lane.width / 2)) / 2;
        mesh(g, rbox(0.16, 5.95, 0.16, 0.05), S.white, [x, 2.98, 0]);
        mesh(this.group, sweep(t, Math.max(2, spec.s - 30), spec.s, [[x - 0.05, 0.022], [x + 0.05, 0.022]], { step: 0.5 }), S.white);
      }
    });
    const visual: GateVisual = { spec, arch, beacons, curtains, passT: 0, fail: 0 };
    // Four-strand overhead golden sky-conduit into the Fab X Core (gates 1–4).
    if (spec.index < 5) {
      g.updateMatrixWorld(true);
      const start = g.localToWorld(new THREE.Vector3(0, 9.6, 0)), end = this.corePoint;
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(g.quaternion);
      const mid = start.clone().lerp(end, 0.5);
      mid.y = Math.max(start.y, end.y) + start.distanceTo(end) * 0.24 + 18;
      const strands: THREE.BufferGeometry[] = [];
      let centre: THREE.Curve<THREE.Vector3> | null = null;
      for (const k of [-0.45, -0.15, 0.15, 0.45]) {
        const a = start.clone().addScaledVector(right, k * 1.4), c = mid.clone().addScaledVector(right, k * 2.2);
        const curve = new THREE.QuadraticBezierCurve3(a, c, end.clone().addScaledVector(right, k * 0.3));
        strands.push(new THREE.TubeGeometry(curve, 140, 0.075, 5, false));
        if (k === 0.15) centre = new THREE.QuadraticBezierCurve3(start.clone(), mid.clone(), end.clone());
      }
      const merged = mergeGeometries(strands)!;
      strands.forEach(s => s.dispose());
      const cu = { uColor: { value: hdr(GOLD, 2.3) }, uTime: { value: 0 }, uProgress: { value: 0 } };
      const cable = mesh(this.group, merged, this.own(fxMaterial(conduitFrag, cu)));
      cable.userData.dynamic = true;
      cable.visible = false;
      cable.frustumCulled = false;
      visual.conduit = { mesh: cable, u: cu, curve: centre! };
    }
    this.gates.push(visual);
    this.baker.collapse(g);
  }

  private buildPads() {
    const S = shared(), t = this.track, root = new THREE.Group();
    for (const pad of t.boosts) {
      const half = pad.id === 1 ? 2.7 : 1.4, a = pad.s - pad.length / 2, b = pad.s + pad.length / 2;
      mesh(root, sweep(t, a, b, [[pad.lateral - half, 0.01], [pad.lateral + half, 0.01]], { step: 0.5 }), S.padBase);
      mesh(root, sweep(t, a, b, [[pad.lateral - half, 0.018], [pad.lateral + half, 0.018]], { uLateral: true, uOffset: half - pad.lateral, uScale: half * 2, vScale: 1.4, step: 0.5 }), S.pad);
      for (const side of [-1, 1]) {
        const x = pad.lateral + side * (half + 0.06);
        mesh(root, sweep(t, a - 0.1, b + 0.1, [[x - 0.07, 0.022], [x + 0.07, 0.022]], { step: 0.5 }), S.gold);
      }
    }
    this.bake(root);
  }

  private buildSweepers() {
    const S = shared(), t = this.track;
    const coreGeo = new THREE.CylinderGeometry(0.05, 0.05, 10.4, 8).rotateZ(Math.PI / 2);
    const haloGeo = new THREE.CylinderGeometry(0.2, 0.2, 10.4, 12, 1, true).rotateZ(Math.PI / 2);
    for (const item of t.sweepers) {
      const g = this.place(frameGroup(t, item.s));
      for (const side of [-1, 1]) {
        const x = side * 5.45;
        mesh(g, rbox(0.85, 3.3, 1.05, 0.12), S.obsidian, [x, 1.65, 0]);
        mesh(g, rbox(1.15, 0.4, 1.3, 0.08), S.gold, [x, 0.2, 0]);
        mesh(g, new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), S.gold, [x, 3.3, 0]);
        mesh(g, new THREE.BoxGeometry(0.1, 2.3, 0.6), this.lens, [side * 5.0, 1.45, 0]);
        mesh(g, new THREE.SphereGeometry(0.16, 12, 8), this.lens, [x, 3.85, 0]);
      }
      const beam = add(g, new THREE.Group());
      beam.userData.dynamic = true;
      mesh(beam, coreGeo, S.laserCore);
      mesh(beam, haloGeo, S.laserHalo).renderOrder = 3;
      this.beams.push(beam);
      this.baker.collapse(g);
    }
  }

  private buildOrbs() {
    const t = this.track, S = shared();
    const core = new THREE.OctahedronGeometry(0.36, 0);
    const ring = new THREE.TorusGeometry(0.56, 0.032, 6, 40);
    const halo = new THREE.PlaneGeometry(1.8, 1.8).rotateX(-Math.PI / 2);
    for (const bit of [0, 1]) {
      const color = bit ? LIME : GOLD, n = t.orbs.filter(o => o.bitValue === bit).length;
      const coreMat = this.own(std({ color, emissive: color, emissiveIntensity: 1.25, metalness: 0.4, roughness: 0.2, flatShading: true }));
      const ringMat = this.own(glow(color, 1.45));
      const haloMat = this.own(new THREE.MeshBasicMaterial({ map: S.glowDisc.map, color: hdr(color, 0.6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      const c = new THREE.InstancedMesh(core, coreMat, n), r = new THREE.InstancedMesh(ring, ringMat, n * 2), h = new THREE.InstancedMesh(halo, haloMat, n);
      for (const im of [c, r, h]) { im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; this.group.add(im); }
      c.castShadow = true;
      h.renderOrder = 1;
      this.orbCores.push(c); this.orbRings.push(r); this.orbHalos.push(h);
    }
    for (const orb of t.orbs) this.orbFloor[orb.id] = orb.s > GAP_START - 0.5 && orb.s < GAP_END + 0.5 ? null : t.surfacePoint(orb.s, orb.lateral, 0.035);
  }

  /** Middle strand of a gate's sky-conduit (for the travel spark). */
  conduitCurve(index: number) { return this.gates.find(g => g.spec.index === index)?.conduit?.curve ?? null; }

  event(event: WorldEvent) {
    if (event.type === 'reset') { this.scanning = 0; for (const g of this.gates) g.fail = 0; }
    if (event.type === 'gate-scan') this.scanning = event.gate.index;
    if (event.type === 'gate-resolved') {
      this.scanning = 0;
      if (!event.proof.passed) { const v = this.gates.find(g => g.spec.index === event.gate.index); if (v) v.fail = 1; }
    }
  }

  update(frame: Readonly<RiderFrame>, time: number, dt: number, hud?: Readonly<GameHudState>) {
    const S = shared();
    const traceHex = hud?.screen === 'playing' ? PHASES[frame.phase].color : '#ffc46b';
    S.bus.color.lerp(tmpColor.set(traceHex).multiplyScalar(1.85), 1 - Math.exp(-10 * Math.max(0.001, dt)));
    S.bus.map!.offset.y = -time * 1.1;
    S.lanes.offset.y = -time * 1.6;
    S.pad.map!.offset.y = -time * 3.2;
    S.foam.opacity = 0.72 + 0.14 * Math.sin(time * 1.3);
    this.updateOrbs(frame, time);
    this.track.sweepers.forEach((item, i) => {
      const beam = sampleSweeper(item, frame.simTime);
      this.beams[i].position.set(beam.lateral, beam.height, 0);
    });
    this.lens.color.copy(CRIMSON_C).multiplyScalar(1.8 + 1.2 * (0.5 + 0.5 * Math.sin(time * 7)));
    const cut = !!hud?.rpcCut;
    const flash = 0.5 + 0.5 * Math.sin(time * 11);
    for (const v of this.gates) {
      const { spec } = v;
      const scanning = this.scanning === spec.index;
      v.fail = THREE.MathUtils.clamp(v.fail - Math.max(0, dt) * 1.6, 0, 1);
      if (spec.passed) v.passT += dt; else v.passT = 0;
      const shatter = spec.passed ? Math.min(1, v.passT / 0.6) : 0;
      for (const c of v.curtains) {
        c.mesh.visible = shatter < 1;
        c.u.uTime.value = time;
        c.u.uShatter.value = shatter;
        c.u.uScan.value = scanning ? 1 : 0;
        tmpColor.copy(c.color);
        if (cut) tmpColor.lerp(CRIMSON_C, 0.55 + 0.45 * flash);
        if (v.fail > 0) tmpColor.lerp(CRIMSON_C, v.fail);
        if (spec.passed) tmpColor.copy(LIME_C);
        c.u.uColor.value.copy(tmpColor).multiplyScalar(scanning ? 1.5 : 0.95);
      }
      for (const b of v.beacons) {
        tmpColor.copy(b.color);
        if (cut) tmpColor.lerp(CRIMSON_C, flash);
        if (spec.passed) tmpColor.copy(LIME_C);
        b.mat.color.copy(tmpColor).multiplyScalar(spec.passed ? 3 : 2.2 + (scanning ? 1.4 * flash : 0));
      }
      if (spec.passed) v.arch.color.copy(LIME_C).multiplyScalar(2.4 + 2.2 * Math.exp(-v.passT * 2.2));
      else if (v.fail > 0 || cut) v.arch.color.copy(CRIMSON_C).multiplyScalar(1.6 + 1.6 * (cut ? flash : v.fail));
      else if (scanning) v.arch.color.copy(CYAN_C).multiplyScalar(2 + 1.5 * flash);
      else v.arch.color.set('#d4f3ff').multiplyScalar(1.7);
      if (v.conduit) {
        v.conduit.mesh.visible = spec.passed;
        v.conduit.u.uProgress.value = Math.min(1, v.passT / 1.6);
        v.conduit.u.uTime.value = time;
      }
    }
    this.relayRing.color.set(frame.relayCharged ? LIME : GOLD).multiplyScalar(frame.relayCharged ? 3 : 2.2);
    this.sails.rotation.z = -time * 0.62;
    for (const s of this.spinners) s.obj.rotation[s.axis] = time * s.speed;
    for (const b of this.bobbers) b.obj.position.y = b.base + Math.sin(time * b.speed + b.phase) * b.amp;
    const awake = this.track.gates[4].passed;
    this.coreOpen = THREE.MathUtils.damp(this.coreOpen, Number(awake), 2.6, dt);
    for (const door of this.doors) door.position.x = door.userData.x + door.userData.side * this.coreOpen * 4.9;
    this.sanctum.color.set(GOLD).multiplyScalar(1.1 + 2.2 * this.coreOpen);
    this.obeliskTips.color.set(awake ? LIME : GOLD).multiplyScalar(1.4 + 1.8 * this.coreOpen);
    (this.globe.material as THREE.MeshPhysicalMaterial).emissiveIntensity = 0.12 + 0.55 * this.coreOpen;
    this.coreBeam.mesh.visible = this.coreOpen > 0.02;
    this.coreBeam.u.uAlpha.value = 0.45 * this.coreOpen;
    this.coreBeam.u.uTime.value = time;
  }

  private updateOrbs(frame: Readonly<RiderFrame>, time: number) {
    const d = this.dummy, cores = [0, 0], rings = [0, 0], halos = [0, 0];
    for (const item of this.track.orbs) {
      if (item.collected) continue;
      const b = item.bitValue, p = frame.orbPositions[item.id];
      const pulse = 1 + 0.12 * Math.sin(time * 4 + item.id);
      d.position.copy(p);
      d.rotation.set(time * 1.3, time * 2 + item.id, 0);
      d.scale.setScalar(pulse);
      d.updateMatrix();
      this.orbCores[b].setMatrixAt(cores[b]++, d.matrix);
      d.rotation.set(Math.PI / 2 + Math.sin(time * 1.7 + item.id) * 0.5, time * 2.4, 0);
      d.scale.setScalar(1);
      d.updateMatrix();
      this.orbRings[b].setMatrixAt(rings[b]++, d.matrix);
      d.rotation.set(time * 2.1 + item.id, 0, Math.PI / 2);
      d.scale.setScalar(0.82);
      d.updateMatrix();
      this.orbRings[b].setMatrixAt(rings[b]++, d.matrix);
      const floor = this.orbFloor[item.id];
      if (floor) {
        const lift = Math.max(0, p.y - floor.y);
        d.position.copy(floor);
        d.rotation.set(0, 0, 0);
        d.scale.setScalar(Math.max(0.35, 1.15 - lift * 0.22) * (0.92 + 0.08 * pulse));
        d.updateMatrix();
        this.orbHalos[b].setMatrixAt(halos[b]++, d.matrix);
      }
    }
    for (const b of [0, 1]) {
      this.orbCores[b].count = cores[b]; this.orbRings[b].count = rings[b]; this.orbHalos[b].count = halos[b];
      this.orbCores[b].instanceMatrix.needsUpdate = this.orbRings[b].instanceMatrix.needsUpdate = this.orbHalos[b].instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    const geometry = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(this.owned);
    this.group.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.geometry !== FROND) geometry.add(obj.geometry);
      (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(mat => materials.add(mat));
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
    });
    for (const geo of geometry) geo.dispose();
    for (const mat of materials) {
      if (mat.userData.shared) continue;
      const m = mat as THREE.MeshBasicMaterial;
      if (m.map && !m.map.userData.shared) m.map.dispose();
      mat.dispose();
    }
    this.group.removeFromParent();
  }
}

