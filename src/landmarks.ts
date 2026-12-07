import * as THREE from 'three';
import { mesh, toon, glow, boxUV, traceGeometry, hull } from './kit';
import {
  PAL,
  rng,
  concreteTex,
  tealTileTex,
  creamBrickTex,
  terracottaTex,
  goldCircuitTex,
  checkerTex,
  flagTex,
  rampMuralTex,
  fabEmblemTex,
  padTex,
  balloonTex,
  sandTex,
} from './textures';

import type { CircuitKey } from './types';
import { AQUEDUCTS, CAUSEWAY, CORE, CORE_STEPS, GATE, GATE_BEAM_Y, GATE_DIR, LAUNCH, MILL, MILL_APRON, REEF, REEF_TIERS, TERMINALS, TERRACE_Y, YARD } from './world';
export { CORE, GATE, GATE_ACROSS, GATE_DIR, MILL, REEF, TERRACE_Y } from './world';

const V2 = (x: number, y: number) => new THREE.Vector2(x, y);
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// boundary vertex indices of a 6×10-segment plane (7×11 verts), walked as a loop
const FLAG_LOOP: number[] = (() => {
  const cols = 7, rows = 11, out: number[] = [];
  for (let x = 0; x < cols; x++) out.push(x);
  for (let y = 1; y < rows; y++) out.push(y * cols + cols - 1);
  for (let x = cols - 2; x >= 0; x--) out.push((rows - 1) * cols + x);
  for (let y = rows - 2; y > 0; y--) out.push(y * cols);
  return out;
})();

export interface Animated {
  sails: THREE.Group;
  flags: { mesh: THREE.Mesh; base: Float32Array; phase: number; border: THREE.LineLoop }[];
  balloon: THREE.Group;
  globe: THREE.ShaderMaterial;
  setBusLit(index: 0 | 1 | 2 | 3, lit: boolean): void;
  setTerminalLit(zone: CircuitKey | 'yardA', lit: boolean): void;
  setCoreAwakened(awakened: boolean): void;
  flashGate(): void;
  update(t: number, dt: number): void;
}

function tex(t: THREE.Texture, rx: number, ry: number): THREE.Texture {
  const c = t.clone();
  c.repeat.set(rx, ry);
  c.needsUpdate = true;
  return c;
}

const TEX = {
  concrete: null as THREE.CanvasTexture | null,
  teal: null as THREE.CanvasTexture | null,
  brick: null as THREE.CanvasTexture | null,
  terra: null as THREE.CanvasTexture | null,
  sand: null as THREE.CanvasTexture | null,
};
function T() {
  if (!TEX.concrete) {
    TEX.concrete = concreteTex();
    TEX.teal = tealTileTex();
    TEX.brick = creamBrickTex();
    TEX.terra = terracottaTex();
    TEX.sand = sandTex();
  }
  return TEX as { [K in keyof typeof TEX]: THREE.CanvasTexture };
}

function foamRing(r0: number, r1: number, seg = 64): THREE.Mesh {
  const g = new THREE.RingGeometry(r0, r1, seg);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, toon({ color: '#ffffff', emissive: '#e9fff7', emissiveIntensity: 0.6 }));
  m.position.y = 0.05;
  m.receiveShadow = true;
  return m;
}

// ───────────────────────────── palms
export function palm(h: number, seed: number): THREE.Group {
  const r = rng(seed);
  const g = new THREE.Group();
  const lean = 0.6 + r() * 0.8;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    pts.push(V3(Math.sin(t * 1.4) * lean, t * h, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const trunk = mesh(new THREE.TubeGeometry(curve, 12, 0.22, 7), toon({ color: '#8a6440' }), { edges: 50 });
  g.add(trunk);
  // trunk rings
  for (let i = 1; i < 6; i++) {
    const p = curve.getPoint(i / 6);
    const ring = mesh(new THREE.TorusGeometry(0.24, 0.05, 4, 10), toon({ color: '#6b4a2c' }), { cast: false });
    ring.position.copy(p);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
  }
  const top = curve.getPoint(1);
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(1.6, 0.55, 3.4, 0);
  leafShape.quadraticCurveTo(1.6, -0.55, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 8);
  // bend downward
  const pa = leafGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i);
    pa.setZ(i, -0.13 * x * x);
  }
  leafGeo.rotateX(Math.PI / 2);
  leafGeo.computeVertexNormals();
  const leafMat = toon({ color: '#3f9d4c', side: THREE.DoubleSide });
  const n = 8;
  for (let i = 0; i < n; i++) {
    const leaf = mesh(leafGeo, i % 2 ? leafMat : toon({ color: '#5bb55a', side: THREE.DoubleSide }), { edges: 60 });
    leaf.position.copy(top);
    leaf.rotation.order = 'YXZ';
    leaf.rotation.y = (i / n) * Math.PI * 2 + r() * 0.3;
    leaf.rotation.z = 0.15 + r() * 0.2;
    g.add(leaf);
  }
  const nut = mesh(new THREE.IcosahedronGeometry(0.3, 0), toon({ color: '#5b3d22' }));
  nut.position.copy(top).add(V3(0.1, -0.25, 0.1));
  g.add(nut);
  return g;
}

// ───────────────────────────── bus traces
function busTrace(pts: THREE.Vector2[], onWater: boolean, signal: THREE.Material = glow(PAL.copper, 1.35)): THREE.Group {
  const g = new THREE.Group();
  if (onWater) {
    const cause = new THREE.Mesh(traceGeometry(pts, 1.7, 0.1), toon({ color: '#efe6d2' }));
    cause.receiveShadow = true;
    g.add(cause);
    const lip = new THREE.Mesh(traceGeometry(pts, 2.05, 0.07), toon({ color: '#a7987d' }));
    g.add(lip);
  }
  const groove = new THREE.Mesh(traceGeometry(pts, 0.78, onWater ? 0.12 : TERRACE_Y + 0.012), toon({ color: '#5a3416' }));
  groove.receiveShadow = true;
  g.add(groove);
  const core = new THREE.Mesh(
    traceGeometry(pts, 0.36, onWater ? 0.135 : TERRACE_Y + 0.022),
    signal,
  );
  g.add(core);
  // vias at bends
  const viaMat = signal;
  for (let i = 1; i < pts.length - 1; i++) {
    const v = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 20), viaMat);
    v.position.set(pts[i].x, (onWater ? 0.14 : TERRACE_Y + 0.03), pts[i].y);
    g.add(v);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.03, 20), toon({ color: '#5a3416' }));
    ring.position.set(pts[i].x, (onWater ? 0.125 : TERRACE_Y + 0.02), pts[i].y);
    g.add(ring);
  }
  return g;
}

// ───────────────────────────── 01 Bus Terrace + 04 X Yard
function terrace(world: THREE.Group, anim: Partial<Animated>, signal: THREE.Material) {
  const t = T();
  const conc = (rx: number, ry: number) => toon({ map: tex(t.concrete, rx, ry) });
  const slab = mesh(boxUV(56, 3.2, 42, 8), conc(1, 1), { edges: 40 });
  slab.position.set(8, TERRACE_Y - 1.6, 25);
  world.add(slab);
  const step = mesh(boxUV(56, 1.6, 2.6, 8), conc(1, 1), { edges: 40 });
  step.position.set(8, 0, 2.7);
  world.add(step);
  const step2 = mesh(boxUV(56, 0.9, 1.6, 8), conc(1, 1), { edges: 40 });
  step2.position.set(8, -0.15, 0.8);
  world.add(step2);
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(58, 0.7), toon({ color: '#ffffff', emissive: '#e9fff7', emissiveIntensity: 0.6 }));
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(8, 0.05, -0.25);
  world.add(foam);

  // bollards
  for (const x of [-16, -12, -8, 4]) {
    const b = mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.9, 10), toon({ color: PAL.cream }), { hull: 0.04 });
    b.position.set(x, TERRACE_Y + 0.45, 4.8);
    world.add(b);
    const cap = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.12, 10), toon({ color: PAL.terracotta }));
    cap.position.set(x, TERRACE_Y + 0.95, 4.8);
    world.add(cap);
  }
  // planters with palms
  for (const [x, z, h, s] of [
    [-14, 13, 7.5, 3],
    [-15.5, 27, 8.5, 4],
  ]) {
    const p = mesh(boxUV(2.6, 1.0, 2.6, 4), toon({ map: tex(t.brick, 1, 1) }), { edges: 40 });
    p.position.set(x, TERRACE_Y + 0.5, z);
    world.add(p);
    const soil = mesh(new THREE.BoxGeometry(2.2, 0.1, 2.2), toon({ color: '#5b3d22' }), { cast: false });
    soil.position.set(x, TERRACE_Y + 1.0, z);
    world.add(soil);
    const pl = palm(h, s);
    pl.position.set(x, TERRACE_Y + 1.0, z);
    pl.rotation.y = 2.2 + s;
    world.add(pl);
  }

  // terrace copper bus + side branches
  world.add(busTrace([V2(-1.5, 44), V2(-1.5, 4.2)], false, signal));
  world.add(busTrace([V2(-9, 40), V2(-9, 30), V2(-5.5, 26.5), V2(-1.5, 26.5)], false));
  world.add(busTrace([V2(5.5, 34), V2(5.5, 30), V2(2, 26.5), V2(-1.5, 26.5)], false));
  world.add(busTrace([V2(-1.5, 12), V2(3.5, 7), V2(3.5, 4.2)], false));
  // bus pads (die bond pads) along the main line
  const padMat = toon({ color: '#c98a4e', emissive: '#7a3d10', emissiveIntensity: 0.5 });
  for (let z = 8; z < 40; z += 4) {
    for (const sx of [-1, 1]) {
      const pd = mesh(new THREE.BoxGeometry(0.5, 0.04, 0.9), padMat, { cast: false });
      pd.position.set(-1.5 + sx * 1.2, TERRACE_Y + 0.02, z);
      world.add(pd);
    }
  }

  // ── X Yard quarter-pipe (built in local space, then angled so the mural faces the terrace)
  const yard = new THREE.Group();
  yard.position.set(YARD.x, TERRACE_Y, YARD.z);
  yard.rotation.y = YARD.yaw;
  world.add(yard);
  const x0 = 0,
    R = YARD.radius,
    y0 = 0,
    z0 = 0,
    L = YARD.length,
    vert = YARD.coping;
  const arc = (Math.PI * R) / 2;
  const nu = 60,
    nv = 28;
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (let j = 0; j <= nv; j++) {
    const th = (j / nv) * (Math.PI / 2);
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      pos.push(x0 + R * Math.sin(th), y0 + R * (1 - Math.cos(th)), z0 + u * L);
      nor.push(-Math.sin(th), Math.cos(th), 0);
      uv.push(u, j / nv);
    }
  }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const c = a + nu + 1;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  rg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  rg.setIndex(idx);
  const ramp = mesh(rg, toon({ map: rampMuralTex(L, arc), side: THREE.DoubleSide }));
  yard.add(ramp);
  // deck block + side caps (profile extrusion)
  const prof = new THREE.Shape();
  prof.moveTo(0, 0);
  for (let k = 0; k <= 16; k++) {
    const th = (k / 16) * (Math.PI / 2);
    prof.lineTo(R * Math.sin(th), R * (1 - Math.cos(th)));
  }
  prof.lineTo(R, R + vert);
  prof.lineTo(R + 3.2, R + vert);
  prof.lineTo(R + 3.2, 0);
  prof.lineTo(0, 0);
  const capGeo = new THREE.ExtrudeGeometry(prof, { depth: 0.5, bevelEnabled: false });
  const capMat = toon({ map: tex(t.concrete, 1 / 8, 1 / 8) });
  for (const zz of [z0 - 0.5, z0 + L]) {
    const cap = mesh(capGeo, capMat, { edges: 35 });
    cap.position.set(x0, y0, zz);
    yard.add(cap);
  }
  const deck = mesh(boxUV(3.2, R + vert, L, 8), toon({ map: tex(t.concrete, 1, 1) }), { edges: 40 });
  deck.position.set(x0 + R + 1.6, y0 + (R + vert) / 2 - 0.001, z0 + L / 2);
  yard.add(deck);
  // checker band on the vertical lip
  const chk = checkerTex(16, 2);
  chk.repeat.set(L / 4, 1);
  const band = mesh(new THREE.PlaneGeometry(L, vert), toon({ map: chk }), { cast: false });
  band.rotation.y = -Math.PI / 2;
  band.position.set(x0 + R - 0.01, y0 + R + vert / 2, z0 + L / 2);
  yard.add(band);
  // coping pipe
  const cope = mesh(new THREE.CylinderGeometry(0.17, 0.17, L, 12), toon({ color: '#c9cdd4' }), { hull: 0.035 });
  cope.rotation.x = Math.PI / 2;
  cope.position.set(x0 + R + 0.02, y0 + R + vert + 0.05, z0 + L / 2);
  yard.add(cope);
  // deck rail
  for (let k = 0; k < 2; k++) {
    const rail = mesh(new THREE.CylinderGeometry(0.06, 0.06, L, 6), toon({ color: '#2b2b2f' }));
    rail.rotation.x = Math.PI / 2;
    rail.position.set(x0 + R + 3.0, y0 + R + vert + 0.6 + k * 0.5, z0 + L / 2);
    yard.add(rail);
  }
  for (let z = z0; z <= z0 + L; z += 3) {
    const post = mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.1, 6), toon({ color: '#2b2b2f' }));
    post.position.set(x0 + R + 3.0, y0 + R + vert + 0.55, z);
    yard.add(post);
  }

  // ── overhead cables, X|| + checker flags, bunting — two spans framing the top corners
  const poleMat = toon({ color: '#2a2a30' });
  const pole = (x: number, y0p: number, z: number, top: number) => {
    const p = mesh(new THREE.CylinderGeometry(0.15, 0.21, top - y0p, 8), poleMat, { hull: 0.03 });
    p.position.set(x, (top + y0p) / 2, z);
    world.add(p);
    const cap = mesh(new THREE.SphereGeometry(0.26, 10, 8), toon({ color: PAL.lime, emissive: PAL.lime, emissiveIntensity: 0.4 }));
    cap.position.set(x, top + 0.2, z);
    world.add(cap);
    return V3(x, top, z);
  };
  const flags: Animated['flags'] = [];
  const fLime = flagTex('lime');
  const fChk = flagTex('checker');
  const bcols = [PAL.lime, PAL.obsidian, PAL.cream, PAL.lime, PAL.terracotta];
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.26, 0, 0, 0.26, 0, 0, 0, -0.58, 0], 3));
  tri.computeVertexNormals();
  const span = (A: THREE.Vector3, B: THREE.Vector3, flagAt: number[], flagStart: number, buntN: number) => {
    const yaw = -Math.atan2(B.z - A.z, B.x - A.x);
    const cable = (drop: number, sag: number) => {
      const a = A.clone().setY(A.y - drop);
      const b = B.clone().setY(B.y - drop);
      const mid = a.clone().lerp(b, 0.5);
      mid.y -= sag;
      const c = new THREE.QuadraticBezierCurve3(a, mid, b);
      world.add(mesh(new THREE.TubeGeometry(c, 40, 0.04, 5), toon({ color: '#1a1a1e' })));
      return c;
    };
    const c1 = cable(0.3, 1.6);
    const c2 = cable(1.4, 1.1);
    flagAt.forEach((tt, k) => {
      const i = flagStart + k;
      const p = c1.getPoint(tt);
      const w = 1.15,
        h = 2.3;
      const g = new THREE.PlaneGeometry(w, h, 6, 10);
      g.translate(0, -h / 2, 0);
      const m = mesh(g, toon({ map: i % 2 ? fChk : fLime, side: THREE.DoubleSide }), { cast: true, receive: false });
      const border = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: PAL.ink }));
      border.geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(FLAG_LOOP.length * 3), 3));
      m.add(border);
      m.position.copy(p);
      m.rotation.y = yaw;
      world.add(m);
      const bar = mesh(new THREE.CylinderGeometry(0.035, 0.035, w + 0.2, 6), toon({ color: '#1a1a1e' }), { cast: false });
      bar.rotation.set(0, yaw, Math.PI / 2, 'YXZ');
      bar.position.copy(p);
      world.add(bar);
      flags.push({ mesh: m, base: Float32Array.from(g.attributes.position.array as Float32Array), phase: i * 1.3, border });
    });
    for (let i = 1; i < buntN; i++) {
      const p = c2.getPoint(i / buntN);
      const m = mesh(tri, toon({ color: bcols[i % bcols.length], side: THREE.DoubleSide }), { cast: true, edges: 10 });
      m.position.copy(p);
      m.rotation.y = yaw;
      m.rotation.x = Math.sin(i * 1.7) * 0.15;
      world.add(m);
    }
  };
  // left span: off-frame top-left → pole by the reef-side terrace edge
  const L0 = pole(-18, TERRACE_Y, 30, 13.2);
  const L1 = pole(-10.5, TERRACE_Y, 6.5, 11.4);
  span(L0, L1, [0.62, 0.88], 0, 18);
  // right span: ramp deck pole → pole at the yard entry
  yard.updateMatrixWorld(true);
  const deckP = yard.localToWorld(V3(R + 2.4, R + vert, 2.6));
  const R1p = pole(deckP.x, deckP.y, deckP.z, deckP.y + 7.2);
  const R0p = pole(17, TERRACE_Y, 31, 13.8);
  span(R0p, R1p, [0.62, 0.86], 1, 18);
  anim.flags = flags;
}

// ───────────────────────────── 02 Wafer Reef + TapeRelay gate
function waferReef(world: THREE.Group) {
  const t = T();
  const g = new THREE.Group();
  g.position.copy(REEF);
  world.add(g);
  const sand = mesh(new THREE.CylinderGeometry(10.6, 11.4, 1.2, 40), toon({ map: tex(t.sand, 6, 1) }), { edges: 50 });
  sand.position.y = -0.25;
  g.add(sand);
  g.add(foamRing(11.3, 12.4));
  const tealSide = (circ: number, h: number) => toon({ map: tex(t.teal, circ / 3, h / 3), color: '#c9dcd8' });
  const tealTop = (r: number) => toon({ map: tex(t.teal, r / 2.2, r / 2.2) });
  for (const [r, h, top] of REEF_TIERS) {
    const geo = new THREE.CylinderGeometry(r, r + 0.35, h, 8);
    const m = mesh(geo, [tealSide(r * 6.3, h), tealTop(r), tealTop(r)] as unknown as THREE.Material, { edges: 30 });
    m.position.y = top - h / 2;
    m.rotation.y = Math.PI / 8;
    g.add(m);
    // gold lip trim
    const lip = mesh(new THREE.CylinderGeometry(r + 0.04, r + 0.04, 0.12, 8, 1, true), toon({ color: PAL.gold, emissive: '#5a420f', emissiveIntensity: 0.4 }), { cast: false });
    lip.position.y = top - 0.06;
    lip.rotation.y = Math.PI / 8;
    g.add(lip);
  }
  // inlaid lime X|| pads
  const pt = padTex();
  const padMat = toon({ map: pt.map, emissive: '#ffffff', emissiveMap: pt.emissive, emissiveIntensity: 1.6 });
  for (const a of [0.5, 1.25, 2.1, 2.9, -0.4]) {
    const p = mesh(new THREE.BoxGeometry(1.9, 0.08, 1.9), padMat, { cast: false, edges: 30 });
    p.position.set(Math.cos(a) * 7.6, 1.31, Math.sin(a) * 7.6);
    p.rotation.y = -a + Math.PI / 2;
    g.add(p);
  }
  // NAND sluice lever (brass) on the top tier
  const brass = toon({ color: '#c9933c', emissive: '#3a2306', emissiveIntensity: 0.3 });
  const lever = new THREE.Group();
  lever.position.copy(TERMINALS[2]).sub(REEF);
  lever.position.z -= 2.12;
  lever.rotation.y = 0.6;
  g.add(lever);
  const base = mesh(new THREE.BoxGeometry(2.0, 0.5, 1.3), toon({ color: '#8a5b22' }), { hull: 0.04 });
  base.position.y = 0.25;
  lever.add(base);
  for (const sx of [-0.55, 0.55]) {
    const plate = mesh(new THREE.BoxGeometry(0.16, 1.1, 1.0), brass, { hull: 0.03 });
    plate.position.set(sx, 0.95, 0);
    lever.add(plate);
  }
  const axle = mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.5, 12), brass, { hull: 0.03 });
  axle.rotation.z = Math.PI / 2;
  axle.position.y = 1.2;
  lever.add(axle);
  const arm = mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.4, 8), brass, { hull: 0.03 });
  const pivot = new THREE.Group();
  pivot.position.y = axle.position.y;
  pivot.rotation.x = 0.45;
  lever.add(pivot);
  arm.position.y = 1.05;
  pivot.add(arm);
  const knob = mesh(new THREE.SphereGeometry(0.3, 14, 10), toon({ color: PAL.terracotta }), { hull: 0.03 });
  knob.position.y = 2.22;
  pivot.add(knob);
  const gear = mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.18, 14), brass, { hull: 0.03 });
  gear.rotation.z = Math.PI / 2;
  gear.position.set(0.85, 1.2, 0);
  lever.add(gear);
  for (let k = 0; k < 14; k++) {
    const tooth = mesh(new THREE.BoxGeometry(0.18, 0.2, 0.18), brass, { cast: false });
    const a = (k / 14) * Math.PI * 2;
    tooth.position.set(0.85, 1.2 + Math.cos(a) * 0.7, Math.sin(a) * 0.7);
    tooth.rotation.x = -a;
    lever.add(tooth);
  }
  const nandMat = toon({ color: PAL.obsidian, emissive: PAL.lime, emissiveIntensity: 0.0 });
  const nand = mesh(new THREE.BoxGeometry(0.9, 0.5, 0.06), nandMat);
  nand.position.set(0, 0.3, 0.68);
  lever.add(nand);
  // palms
  const p1 = palm(6.5, 9);
  p1.position.set(-3.6, 2.4, -3.2);
  g.add(p1);
  const p2 = palm(5.2, 14);
  p2.position.set(-6.8, 1.3, 1.5);
  p2.rotation.y = 2;
  g.add(p2);
  const p3 = palm(4.6, 22);
  p3.position.set(-2.2, 2.4, 4.8);
  p3.rotation.y = 4;
  g.add(p3);

  // long concrete launch ramp running up to the TapeRelay gate
  const { length: LR, height: LH, width: LW } = LAUNCH;
  const kshape = new THREE.Shape();
  kshape.moveTo(0, -2.2);
  kshape.lineTo(0, 0);
  for (let k = 1; k <= 20; k++) {
    const u = k / 20;
    kshape.lineTo(u * LR, LH * u * u);
  }
  kshape.lineTo(LR, -2.2);
  kshape.lineTo(0, -2.2);
  const kg = new THREE.ExtrudeGeometry(kshape, { depth: LW, bevelEnabled: false });
  kg.translate(0, 0, -LW / 2);
  const kgrp = new THREE.Group();
  kgrp.add(mesh(kg, toon({ map: tex(t.concrete, 1 / 8, 1 / 8), color: '#cfc3b2' }), { edges: 30 }));
  const kc = checkerTex(12, 1);
  const kband = mesh(new THREE.PlaneGeometry(LW, 0.4), toon({ map: kc }), { cast: false });
  kband.rotation.y = Math.PI / 2;
  kband.position.set(LR + 0.01, LH - 0.2, 0);
  kgrp.add(kband);
  const kcope = mesh(new THREE.CylinderGeometry(0.12, 0.12, LW, 10), toon({ color: '#c9cdd4' }), { hull: 0.03 });
  kcope.rotation.x = Math.PI / 2;
  kcope.position.set(LR, LH + 0.02, 0);
  kgrp.add(kcope);
  for (const side of [-1, 1]) {
    const lipPts: THREE.Vector3[] = [];
    for (let k = 0; k <= 12; k++) {
      const u = k / 12;
      lipPts.push(V3(u * LR, LH * u * u + 0.12, side * (LW / 2 + 0.02)));
    }
    const lip = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lipPts), 24, 0.07, 6), glow(side < 0 ? PAL.lime : '#ffd36b', 1.6));
    kgrp.add(lip);
  }
  kgrp.rotation.y = Math.atan2(-GATE_DIR.z, GATE_DIR.x);
  kgrp.position.copy(GATE_DIR.clone().multiplyScalar(LAUNCH.start)).setY(LAUNCH.base);
  g.add(kgrp);

  // TapeRelay gate  <|  |>
  const gate = new THREE.Group();
  gate.position.copy(GATE);
  gate.rotation.y = Math.atan2(GATE_DIR.x, GATE_DIR.z);
  world.add(gate);
  const navy = toon({ color: '#24336e' });
  const half = 3.1;
  const H = 7.4;
  const pyl = (side: number) => {
    const s = new THREE.Shape();
    const pts: [number, number][] = [
      [half, 0],
      [half + 2.0, 0],
      [half + 1.05, H - 0.6],
      [half + 0.55, H],
      [half, H],
    ];
    pts.forEach(([x, y], i) => (i ? s.lineTo(x * side, y) : s.moveTo(x * side, y)));
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 1.5, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 1 });
    geo.translate(0, 0, -0.75);
    const m = mesh(geo, navy, { edges: 25 });
    m.position.y = 0.55;
    gate.add(m);
    hull(m, 0.05);
    // plinth
    const pl = mesh(boxUV(3.2, 1.1, 2.6, 3), toon({ map: tex(t.teal, 1, 1) }), { edges: 30 });
    pl.position.set(side * (half + 1.1), 0.0, 0);
    gate.add(pl);
    const fr = foamRing(2.0, 2.6, 24);
    fr.position.set(side * (half + 1.1), 0.05, 0);
    gate.add(fr);
    // lime light strips (front & back inner edge)
    for (const zz of [-0.86, 0.86]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, H - 1.2, 0.05), glow(PAL.lime, 1.5));
      strip.position.set(side * (half + 0.12), 0.55 + H / 2, zz);
      gate.add(strip);
    }
    // chevron glyph
    const chev = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.05), glow(PAL.lime, 2.0));
    chev.position.set(side * (half + 0.95), 0.55 + H - 2.0, 0.86);
    gate.add(chev);
    // emitter
    const em = mesh(new THREE.BoxGeometry(0.5, 0.7, 0.9), toon({ color: '#0c0f1c' }), { hull: 0.03 });
    em.position.set(side * (half - 0.2), GATE_BEAM_Y, 0);
    gate.add(em);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 16), glow(PAL.lime, 3));
    lens.rotation.z = Math.PI / 2;
    lens.position.set(side * (half - 0.47), GATE_BEAM_Y, 0);
    gate.add(lens);
  };
  pyl(1);
  pyl(-1);
  const beamLen = (half - 0.5) * 2;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, beamLen, 10), glow('#d8ff8a', 3.2));
  beam.rotation.z = Math.PI / 2;
  beam.position.y = GATE_BEAM_Y;
  gate.add(beam);
  const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, beamLen, 14, 1, true), glow(PAL.lime, 1.2, true, 0.35));
  halo.rotation.z = Math.PI / 2;
  halo.position.y = GATE_BEAM_Y;
  gate.add(halo);
  // lime light pooled on water under the beam
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(beamLen, 1.6), glow(PAL.lime, 0.5, true, 0.5));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.08;
  gate.add(pool);
  const pl = new THREE.PointLight(PAL.lime, 5, 9, 2);
  pl.position.y = GATE_BEAM_Y;
  gate.add(pl);
  const triggerMat = glow(PAL.lime, 1.35, true, 0.68);
  const trigger = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.045, 7, 52), triggerMat);
  trigger.position.y = 3.9;
  gate.add(trigger);
  return { pivot, nandMat, beam, halo, pl, trigger };
}

// ───────────────────────────── arch walls (aqueducts)
function archWall(L: number, H: number, r: number, spring: number, n: number, depth: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const pier = (L - n * 2 * r) / (n + 1);
  s.moveTo(0, 0);
  let x = 0;
  for (let i = 0; i < n; i++) {
    x += pier;
    s.lineTo(x, 0);
    s.lineTo(x, spring);
    s.absarc(x + r, spring, r, Math.PI, 0, true);
    s.lineTo(x + 2 * r, 0);
    x += 2 * r;
  }
  s.lineTo(L, 0);
  s.lineTo(L, H);
  s.lineTo(0, H);
  s.lineTo(0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 14 });
  g.translate(0, 0, -depth / 2);
  return g;
}

function aqueduct(world: THREE.Group, { from, dir, length: L, tiers, withBus, archCount: n1, pierWidth: pier }: (typeof AQUEDUCTS)[number], signal: THREE.Material) {
  const t = T();
  const g = new THREE.Group();
  g.position.copy(from);
  g.rotation.y = Math.atan2(-dir.z, dir.x);
  world.add(g);
  const brick = tex(t.brick, 0.25, 0.25);
  const mat = toon({ map: brick });
  const H1 = 6.5;
  const w1 = mesh(archWall(L, H1, 2.2, 2.6, n1, 2.2), mat, { edges: 35 });
  w1.position.y = -0.6;
  g.add(w1);
  let top = H1 - 0.6;
  if (tiers > 1) {
    const n2 = n1 * 2;
    const H2 = 3.4;
    const w2 = mesh(archWall(L, H2, 1.05, 1.1, n2, 1.8), mat, { edges: 35 });
    w2.position.y = top;
    g.add(w2);
    top += H2;
  }
  // terracotta coping
  const cap = mesh(boxUV(L + 0.4, 0.45, 2.7, 2), toon({ map: tex(t.terra, 1, 1) }), { edges: 35 });
  cap.position.set(L / 2, top + 0.22, 0);
  g.add(cap);
  // terracotta string course
  const sc = mesh(boxUV(L, 0.3, 2.45, 2), toon({ map: tex(t.terra, 1, 1) }), { edges: 35 });
  sc.position.set(L / 2, H1 - 0.6, 0);
  g.add(sc);
  if (withBus) {
    const ch = new THREE.Mesh(new THREE.BoxGeometry(L, 0.06, 0.5), signal);
    ch.position.set(L / 2, top + 0.48, 0);
    g.add(ch);
    const ch2 = new THREE.Mesh(new THREE.BoxGeometry(L, 0.04, 1.1), toon({ color: '#5a3416' }));
    ch2.position.set(L / 2, top + 0.46, 0);
    g.add(ch2);
  }
  // foam at each pier foot
  let x = 0;
  for (let i = 0; i <= n1; i++) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(pier + 0.8, 3.0), toon({ color: '#ffffff', emissive: '#e9fff7', emissiveIntensity: 0.6 }));
    f.rotation.x = -Math.PI / 2;
    f.position.set(x + pier / 2, 0.04, 0);
    g.add(f);
    x += pier + 4.4;
  }
}

// ───────────────────────────── 03 Copper Sails
function copperSails(world: THREE.Group, anim: Partial<Animated>) {
  const t = T();
  const g = new THREE.Group();
  g.position.copy(MILL);
  world.add(g);
  const sand = mesh(new THREE.CylinderGeometry(9.0, 9.8, 1.2, 36), toon({ map: tex(t.sand, 5, 1) }), { edges: 50 });
  sand.position.y = -0.25;
  g.add(sand);
  g.add(foamRing(9.7, 10.8));
  const plinth = mesh(new THREE.CylinderGeometry(6.2, 6.6, 1.6, 16), [toon({ map: tex(t.brick, 10, 0.4) }), toon({ map: tex(t.terra, 3, 3) }), toon({ color: PAL.cream })] as unknown as THREE.Material, { edges: 30 });
  plinth.position.y = 0.8;
  g.add(plinth);
  const apron = mesh(new THREE.CylinderGeometry(MILL_APRON.radius, MILL_APRON.radius + 0.12, 1.25, 32),
    [toon({ map: tex(t.brick, 4, 0.4) }), toon({ map: tex(t.terra, 1.5, 1.5) }), toon({ color: PAL.cream })] as unknown as THREE.Material, { edges: 28 });
  apron.position.set(MILL_APRON.x - MILL.x, MILL_APRON.top - 0.625, MILL_APRON.z - MILL.z);
  g.add(apron);
  const towerH = 13.5;
  const tower = mesh(new THREE.CylinderGeometry(2.5, 3.5, towerH, 18), [toon({ map: tex(t.brick, 5, 3.4) }), toon({ color: PAL.cream }), toon({ color: PAL.cream })] as unknown as THREE.Material, { edges: 40 });
  tower.position.y = 1.6 + towerH / 2;
  g.add(tower);
  hull(tower, 0.06);
  const band = mesh(new THREE.CylinderGeometry(3.0, 3.0, 0.5, 18), toon({ map: tex(t.terra, 6, 0.3) }), { edges: 40 });
  band.position.y = 1.6 + towerH * 0.62;
  g.add(band);
  const roof = mesh(new THREE.ConeGeometry(3.25, 3.8, 18), toon({ map: tex(t.terra, 4, 2) }), { edges: 40 });
  roof.position.y = 1.6 + towerH + 1.9;
  g.add(roof);
  hull(roof, 0.06);
  const fin = mesh(new THREE.SphereGeometry(0.32, 12, 8), toon({ color: PAL.gold, emissive: '#6a4d10', emissiveIntensity: 0.5 }));
  fin.position.y = 1.6 + towerH + 3.9;
  g.add(fin);
  // The working face welcomes riders arriving from the TapeRelay.
  const face = Math.atan2(-GATE_DIR.x, -GATE_DIR.z);
  const winMat = toon({ color: '#2a1d1a' });
  for (const [hgt, ang] of [
    [5.2, 0],
    [9.2, 0.5],
    [9.2, -0.6],
    [12.4, 0.1],
  ]) {
    const w = mesh(new THREE.BoxGeometry(0.8, 1.3, 0.4), winMat, { cast: false, edges: 10 });
    const rr = 3.5 - (hgt / towerH) * 1.0 - 0.05;
    w.position.set(Math.sin(face + ang) * rr, 1.6 + hgt, Math.cos(face + ang) * rr);
    w.rotation.y = face + ang;
    g.add(w);
    const sill = mesh(new THREE.BoxGeometry(1.0, 0.16, 0.5), toon({ color: PAL.terracotta }), { cast: false });
    sill.position.copy(w.position).add(V3(0, -0.72, 0));
    sill.rotation.y = face + ang;
    g.add(sill);
  }
  const door = mesh(new THREE.BoxGeometry(1.4, 2.4, 0.5), toon({ color: '#4a2a1a' }), { edges: 10 });
  door.position.set(Math.sin(face + 0.3) * 3.4, 1.6 + 1.2, Math.cos(face + 0.3) * 3.4);
  door.rotation.y = face + 0.3;
  g.add(door);

  // sails
  const hub = new THREE.Group();
  hub.position.set(Math.sin(face) * 3.0, 1.6 + towerH - 1.4, Math.cos(face) * 3.0);
  hub.rotation.y = face;
  g.add(hub);
  const hubM = mesh(new THREE.CylinderGeometry(0.85, 0.95, 1.3, 12), toon({ map: tex(t.terra, 2, 1) }), { hull: 0.05 });
  hubM.rotation.x = Math.PI / 2;
  hub.add(hubM);
  const nose = mesh(new THREE.SphereGeometry(0.55, 12, 8), toon({ color: PAL.gold, emissive: '#6a4d10', emissiveIntensity: 0.4 }), { hull: 0.04 });
  nose.position.z = 0.7;
  hub.add(nose);
  const sails = new THREE.Group();
  sails.position.z = 0.55;
  hub.add(sails);
  const gold = toon({ map: goldCircuitTex(), emissive: '#4a3508', emissiveIntensity: 0.35 });
  const wood = toon({ color: '#9b6a3a' });
  for (let k = 0; k < 4; k++) {
    const arm = new THREE.Group();
    arm.rotation.z = (k * Math.PI) / 2;
    sails.add(arm);
    const spar = mesh(new THREE.BoxGeometry(0.32, 10.5, 0.32), wood, { hull: 0.04 });
    spar.position.y = 5.25;
    arm.add(spar);
    const panel = mesh(new THREE.BoxGeometry(2.7, 7.6, 0.14), gold, { edges: 30, hull: 0.045 });
    panel.position.set(1.55, 6.3, 0.05);
    arm.add(panel);
    for (let j = 0; j < 4; j++) {
      const rung = mesh(new THREE.BoxGeometry(2.9, 0.12, 0.2), wood, { cast: false });
      rung.position.set(1.45, 3.1 + j * 2.1, 0.15);
      arm.add(rung);
    }
  }
  anim.sails = sails;
  const pm = palm(6, 31);
  pm.position.set(-6.5, 0.4, 3.5);
  g.add(pm);
  const pm2 = palm(5, 33);
  pm2.position.set(5.5, 0.4, 5.5);
  g.add(pm2);
}

// ───────────────────────────── 05 Fab X Core
function archShape(w: number, h: number, x = 0, y = 0): THREE.Shape {
  const r = w / 2;
  const s = new THREE.Shape();
  s.moveTo(x - r, y);
  s.lineTo(x + r, y);
  s.lineTo(x + r, y + h);
  s.absarc(x, y + h, r, 0, Math.PI, false);
  s.lineTo(x - r, y);
  return s;
}
function archPath(w: number, h: number, x = 0, y = 0): THREE.Path {
  const r = w / 2;
  const s = new THREE.Path();
  s.moveTo(x - r, y);
  s.lineTo(x - r, y + h);
  s.absarc(x, y + h, r, Math.PI, 0, true);
  s.lineTo(x + r, y);
  s.lineTo(x - r, y);
  return s;
}

function fabCore(world: THREE.Group, anim: Partial<Animated>) {
  const t = T();
  const g = new THREE.Group();
  g.position.copy(CORE);
  world.add(g);
  const sand = mesh(new THREE.CylinderGeometry(22, 23.5, 1.2, 48), toon({ map: tex(t.sand, 10, 1) }), { edges: 50 });
  sand.position.y = -0.25;
  g.add(sand);
  g.add(foamRing(23.3, 24.8, 72));
  for (const [w, d, top] of CORE_STEPS) {
    const s = mesh(boxUV(w, 1.2, d, 4), toon({ map: tex(t.brick, 1, 1) }), { edges: 40 });
    s.position.y = top - 0.6;
    g.add(s);
    const lip = mesh(boxUV(w + 0.2, 0.18, d + 0.2, 4), toon({ color: PAL.gold, emissive: '#5a420f', emissiveIntensity: 0.35 }), { cast: false });
    lip.position.y = top - 0.05;
    g.add(lip);
  }
  const baseY = 3.6;
  const W = 14,
    Hs = 18.5;
  const mono = mesh(
    new THREE.ExtrudeGeometry(archShape(W, Hs), { depth: 5.5, bevelEnabled: true, bevelSize: 0.45, bevelThickness: 0.45, bevelSegments: 1, curveSegments: 28 }),
    toon({ color: PAL.emerald }),
    { edges: 25 },
  );
  mono.position.set(0, baseY, -2.75);
  g.add(mono);
  hull(mono, 0.09);
  const front = 2.75 + 0.45;
  // gold frame
  const frame = archShape(W - 1.0, Hs);
  frame.holes.push(archPath(W - 2.8, Hs));
  const fm = mesh(new THREE.ExtrudeGeometry(frame, { depth: 0.3, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1, curveSegments: 28 }), toon({ color: PAL.gold, emissive: '#6a4d10', emissiveIntensity: 0.55 }), { edges: 25 });
  fm.position.set(0, baseY, front);
  g.add(fm);
  // deep emerald inset panel
  const inset = mesh(new THREE.ShapeGeometry(archShape(W - 2.8, Hs), 28), toon({ color: '#0f3a2e' }), { cast: false });
  inset.position.set(0, baseY, front + 0.02);
  g.add(inset);
  // Fab X emblem
  const em = fabEmblemTex();
  const emblem = new THREE.Mesh(
    new THREE.PlaneGeometry(10.5, 10.5),
    new THREE.MeshToonMaterial({ map: em.map, transparent: true, alphaTest: 0.4, gradientMap: (mono.material as THREE.MeshToonMaterial).gradientMap, emissive: '#ffffff', emissiveMap: em.emissive, emissiveIntensity: 1.0 }),
  );
  emblem.position.set(0, baseY + Hs - 1.0, front + 0.08);
  g.add(emblem);
  // glowing gold door where the four bus lines terminate
  const door = new THREE.Mesh(new THREE.ShapeGeometry(archShape(3.6, 3.2), 20), glow('#ffd36b', 0.45));
  door.position.set(0, baseY + 0.01, front + 0.1);
  g.add(door);
  // Gold bus traces climbing the facade into the globe.
  const facade = glow('#ffd36b', 0.62);
  for (const sx of [-1, 1]) {
    const tr = new THREE.Mesh(new THREE.BoxGeometry(0.22, Hs + 4.5, 0.05), facade);
    tr.position.set(sx * (W / 2 - 0.5), baseY + (Hs + 4.5) / 2, front + 0.32);
    g.add(tr);
  }
  // globe cradle
  const topY = baseY + Hs + W / 2;
  const cradle = mesh(new THREE.TorusGeometry(3.0, 0.32, 8, 40), toon({ color: PAL.gold, emissive: '#6a4d10', emissiveIntensity: 0.5 }), { hull: 0.05 });
  cradle.rotation.x = Math.PI / 2;
  cradle.position.y = topY + 1.4;
  g.add(cradle);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    const st = mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.2, 6), toon({ color: PAL.gold }), { cast: false });
    st.position.set(Math.cos(a) * 2.2, topY + 0.4, Math.sin(a) * 2.2);
    st.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    g.add(st);
  }
  // pearlescent TapeOut wafer globe
  const globeMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAwake: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){
        vP = position;
        vec4 wp = modelMatrix * vec4(position,1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uAwake; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      vec3 pal(float t){ return 0.5 + 0.5*cos(6.2831*(t + vec3(0.0,0.33,0.67))); }
      void main(){
        float f = 1.0 - max(dot(normalize(vN), normalize(vV)), 0.0);
        vec3 pearl = vec3(1.0, 0.98, 0.95);
        vec3 irid = pal(f*1.4 + vP.y*0.08 + uTime*0.05);
        vec3 col = mix(pearl, irid, 0.16 + 0.34*f);
        // wafer die grid
        vec2 g = abs(fract(vP.xz*0.9) - 0.5);
        float grid = 1.0 - smoothstep(0.44, 0.48, max(g.x, g.y));
        float band = 1.0 - smoothstep(0.0, 0.2, abs(vP.y - sin(uTime * 1.4) * 3.2) / 4.5);
        col = mix(col, vec3(0.85,0.7,0.35), (1.0-grid) * 0.35);
        // soft key light from the left
        float l = 0.65 + 0.35*dot(normalize(vN), normalize(vec3(-0.7,0.6,0.3)));
        col *= l;
        col += vec3(1.0,0.9,0.6) * pow(f, 3.0) * 1.6;
        col += vec3(0.75,1.0,0.35) * uAwake * (0.65 + 1.6 * band);
        gl_FragColor = vec4(col * (0.72 + 0.48 * uAwake), 1.0);
      }`,
  });
  const globe = new THREE.Mesh(new THREE.SphereGeometry(3.7, 48, 32), globeMat);
  globe.position.y = topY + 4.5;
  g.add(globe);
  hull(globe, 0.08);
  const hc = document.createElement('canvas');
  hc.width = hc.height = 256;
  const hx = hc.getContext('2d')!;
  const rg = hx.createRadialGradient(128, 128, 40, 128, 128, 128);
  rg.addColorStop(0, 'rgba(255,236,170,0.85)');
  rg.addColorStop(0.45, 'rgba(255,220,140,0.28)');
  rg.addColorStop(1, 'rgba(255,220,140,0)');
  hx.fillStyle = rg;
  hx.fillRect(0, 0, 256, 256);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(hc), blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  halo.scale.setScalar(17);
  halo.position.y = globe.position.y;
  halo.renderOrder = 2;
  g.add(halo);
  anim.globe = globeMat;
  // flanking obelisks
  for (const sx of [-1, 1]) {
    const ob = mesh(new THREE.CylinderGeometry(0.6, 1.0, 9, 4), toon({ color: PAL.emerald }), { edges: 20, hull: 0.05 });
    ob.position.set(sx * 12, 1.2 + 4.5, 5);
    ob.rotation.y = Math.PI / 4;
    g.add(ob);
    const tip = mesh(new THREE.ConeGeometry(0.75, 1.4, 4), toon({ color: PAL.gold, emissive: '#6a4d10', emissiveIntensity: 0.6 }), { cast: false });
    tip.position.set(sx * 12, 1.2 + 9.7, 5);
    tip.rotation.y = Math.PI / 4;
    g.add(tip);
    const pm = palm(6.5, 40 + sx);
    pm.position.set(sx * 15.5, 1.2, -4);
    g.add(pm);
  }
  const beamMat = glow('#fff1a6', 1.6, true, 0);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 0.23, 38, 32, 1, true), beamMat);
  beamMat.side = THREE.DoubleSide;
  beam.position.set(0, globe.position.y + 21.5, 0);
  g.add(beam);
  return { door, globe, halo, facade, beam };
}

// ───────────────────────────── balloons
export function balloon(kind: 'xlayer' | 'stripe', scale = 1): THREE.Group {
  const g = new THREE.Group();
  const prof: THREE.Vector2[] = [];
  const pts: [number, number][] = [
    [0.7, 0],
    [1.2, 0.7],
    [2.2, 2.0],
    [3.0, 3.4],
    [3.3, 4.6],
    [3.15, 5.8],
    [2.6, 6.8],
    [1.6, 7.5],
    [0.01, 7.8],
  ];
  for (const [x, y] of pts) prof.push(V2(x, y));
  const curve = new THREE.SplineCurve(prof);
  const env = mesh(new THREE.LatheGeometry(curve.getPoints(40), 36), toon({ map: balloonTex(kind) }), { cast: true, hull: 0.07 });
  g.add(env);
  const basket = mesh(new THREE.BoxGeometry(1.1, 0.85, 1.1), toon({ color: '#8b5a2b' }), { hull: 0.04 });
  basket.position.y = -2.0;
  g.add(basket);
  const rim = mesh(new THREE.BoxGeometry(1.25, 0.14, 1.25), toon({ color: '#5a3416' }), { cast: false });
  rim.position.y = -1.6;
  g.add(rim);
  const ropeMat = new THREE.LineBasicMaterial({ color: '#1a1410' });
  const rp: number[] = [];
  for (const [sx, sz] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]) {
    rp.push(sx * 0.5, -1.6, sz * 0.5, sx * 0.5, 0.1, sz * 0.5);
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  g.add(new THREE.LineSegments(rg, ropeMat));
  if (kind === 'xlayer') {
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.7, 8), glow('#ffb347', 2.5));
    flame.position.y = -0.9;
    g.add(flame);
  }
  g.scale.setScalar(scale);
  return g;
}

function causeway(world: THREE.Group) {
  const { from, to, width } = CAUSEWAY;
  const dx = to.x - from.x, dz = to.z - from.z, rise = to.y - from.y;
  const length = Math.hypot(dx, dz);
  const bridge = new THREE.Group();
  bridge.position.copy(from);
  bridge.rotation.y = Math.atan2(-dz, dx);
  const profile = new THREE.Shape().moveTo(0, -0.65).lineTo(length, rise - 0.65).lineTo(length, rise).lineTo(0, 0).closePath();
  const deck = new THREE.ExtrudeGeometry(profile, { depth: width, bevelEnabled: false });
  deck.translate(0, 0, -width / 2);
  bridge.add(mesh(deck, toon({ map: tex(T().concrete, 1 / 8, 1 / 8), color: '#fff2cf' }), { edges: 32 }));
  const copper = toon({ color: PAL.copper, emissive: '#ab612e', emissiveIntensity: 0.38 });
  for (const edge of [-width / 2 + 0.16, width / 2 - 0.16]) {
    const strip = mesh(new THREE.BoxGeometry(Math.hypot(length, rise), 0.08, 0.22), copper, { cast: false });
    strip.rotation.z = Math.atan2(rise, length);
    strip.position.set(length / 2, rise / 2 + 0.04, edge);
    bridge.add(strip);
  }
  const chevronMat = toon({ color: '#ab663a' });
  for (const u of [0.16, 0.34, 0.52, 0.70]) {
    const marking = new THREE.Group();
    marking.rotation.z = Math.atan2(rise, length);
    marking.position.set(u * length, u * rise + 0.018, 0);
    for (const side of [-1, 1]) {
      const arm = mesh(new THREE.BoxGeometry(0.14, 0.012, 1.15), chevronMat, { cast: false });
      arm.position.z = side * 0.47;
      arm.rotation.y = -side * 0.47;
      marking.add(arm);
    }
    bridge.add(marking);
  }
  world.add(bridge);
}

function makeTerminals(world: THREE.Group) {
  const tile = padTex();
  const baseMat = toon({ color: '#433938' });
  const padMat = toon({ map: tile.map, emissive: '#e2ff9a', emissiveMap: tile.emissive, emissiveIntensity: 0.48 });
  return ([1, 2, 3, 4, 5, 'yardA'] as const).map(key => {
    const group = new THREE.Group();
    group.position.copy(TERMINALS[key]);
    const crystalMat = glow('#ffd36f', 1.1);
    const ringMat = glow('#ffdb8b', 1.1, true, 0.8);
    const base = mesh(new THREE.CylinderGeometry(1.07, 1.19, 0.14, 8), baseMat, { edges: 35 });
    base.position.y = 0.065;
    const top = mesh(new THREE.PlaneGeometry(1.4, 1.4), padMat, { cast: false });
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.139;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.27, 0.029, 6, 44), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.19;
    const crystal = mesh(new THREE.OctahedronGeometry(key === 5 ? 0.49 : 0.32), crystalMat, { cast: false, hull: 0.025 });
    crystal.scale.y = 1.4;
    group.add(base, top, ring, crystal);
    world.add(group);
    return { key, crystal, ring, lit: false };
  });
}

// Fold the low-level copper tracks up the core island's actual stair risers.
function feedCore(world: THREE.Group, from: THREE.Vector3, doorX: number, signal: THREE.Material) {
  const points = [from];
  for (const [, depth, top] of CORE_STEPS) {
    const edge = CORE.z + depth / 2 + 0.055;
    const last = points[points.length - 1];
    points.push(V3(last.x, last.y, edge), V3(last.x, top + 0.065, edge));
  }
  points.push(V3(doorX, 3.665, CORE.z + 3.57));
  const guide = toon({ color: '#503c2e' });
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const d = b.clone().sub(a);
    if (d.lengthSq() < 0.0001) continue;
    const substrate = mesh(new THREE.BoxGeometry(0.36, 0.07, d.length() + 0.035), guide, { cast: false });
    substrate.position.copy(a).lerp(b, 0.5);
    substrate.quaternion.setFromUnitVectors(V3(0, 0, 1), d.normalize());
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.083, a.distanceTo(b) + 0.033), signal);
    substrate.add(strip);
    world.add(substrate);
  }
}

export function buildLandmarks(world: THREE.Group): Animated {
  const anim: Partial<Animated> = {};
  const signals = [0, 1, 2, 3].map(() => toon({ color: '#536962', emissive: '#132923', emissiveIntensity: 0.5 }));
  const signalOn = glow('#e8e866', 2.65);
  const signalOff = signals[0].clone();
  terrace(world, anim, signals[0]);
  causeway(world);
  const relay = waferReef(world);
  copperSails(world, anim);
  for (const a of AQUEDUCTS) aqueduct(world, a, signals[2]);
  const core = fabCore(world, anim);
  const pads = makeTerminals(world);
  const bus = [
    { path: [V2(-1.5, 4.2), V2(-1.5, -78.2)], doorX: -2.15, y: 0.15, material: signals[0] },
    { path: [V2(-12, -14), V2(-4.5, -21.5), V2(-4.5, -78.2)], doorX: -3.45, y: 0.15, material: signals[1] },
    { path: [V2(4.8, -77.5), V2(0.1, -78.45)], doorX: -1.45, y: 0.15, material: signals[2] },
    { path: [V2(14.5, 6.5), V2(14.5, -1.5), V2(1.8, -14.5), V2(1.8, -78.2)], doorX: -0.7, y: 0.15, material: signals[3] },
  ];
  for (const { path, doorX, y, material } of bus) {
    world.add(busTrace(path, true, material));
    const end = path[path.length - 1];
    feedCore(world, V3(end.x, y, end.y), doorX, material);
  }
  const a = AQUEDUCTS[0];
  const down = mesh(new THREE.BoxGeometry(0.48, a.top, 0.09), signals[2], { cast: false });
  down.position.copy(a.to).addScaledVector(a.dir, 0.26).setY(a.top / 2);
  world.add(down);

  // X marks repeat on the envelope, so the relay balloon reads from every approach.
  const b = balloon('xlayer', 1.25);
  b.position.set(25, 13.5, -24);
  world.add(b);
  anim.balloon = b;
  const b2 = balloon('stripe', 0.8);
  b2.position.set(-30, 26, -70);
  world.add(b2);
  const b3 = balloon('stripe', 0.6);
  b3.position.set(46, 22, -95);
  world.add(b3);
  const b4 = balloon('stripe', 0.7);
  b4.position.set(52, 18, -30);
  world.add(b4);

  const baseY = b.position.y;
  const full = anim as Animated;
  const lockedColor = new THREE.Color('#ffd36f'), litColor = new THREE.Color(PAL.lime);
  const doorColor = new THREE.Color('#ffd36b');
  const relayColor = new THREE.Color('#d8ff8a');
  let awake = false, charge = 0, flash = 0;
  full.setBusLit = (index, lit) => {
    const mat = signals[index];
    mat.color.copy(lit ? litColor : signalOff.color);
    mat.emissive.copy(lit ? signalOn.color : signalOff.emissive);
    mat.emissiveIntensity = lit ? 0.86 : signalOff.emissiveIntensity;
    full.setTerminalLit((index + 1) as CircuitKey, lit);
  };
  full.setTerminalLit = (zone, lit) => {
    const pad = pads.find(p => p.key === zone);
    if (pad) pad.lit = lit;
  };
  full.setCoreAwakened = value => {
    awake = value;
    full.setTerminalLit(5, value);
  };
  full.flashGate = () => { flash = 1; };
  full.update = (time, dt) => {
    full.sails.rotation.z = time * 0.6 + 0.35;
    b.position.set(25 + Math.sin(time * 0.12) * 1.4, baseY + Math.sin(time * 0.6) * 0.3, -24 + Math.sin(time * 0.085) * 1.1);
    b.rotation.y = time * 0.05 + 0.4;
    full.globe.uniforms.uTime.value = time;
    flash = Math.max(0, flash - dt * 1.8);
    relay.beam.material.color.copy(relayColor).multiplyScalar(2.35 + 3.5 * flash);
    relay.halo.material.opacity = 0.25 + 0.55 * flash;
    relay.pl.intensity = 4 + 18 * flash;
    relay.trigger.scale.setScalar(1 + 0.07 * Math.sin(time * 3) + flash * 0.35);
    relay.trigger.material.opacity = 0.48 + 0.48 * flash;
    const nandOn = pads.some(p => p.key === 2 && p.lit);
    relay.pivot.rotation.x = THREE.MathUtils.damp(relay.pivot.rotation.x, nandOn ? -0.88 : 0.45, 6, dt);
    relay.nandMat.emissiveIntensity = nandOn ? 1.6 : 0;
    for (const [i, pad] of pads.entries()) {
      const pulse = Math.sin(time * 2.9 + i * 1.38);
      pad.crystal.position.y = 1.76 + 0.15 * pulse;
      pad.crystal.rotation.y = time * 1.5 + i;
      (pad.crystal.material as THREE.MeshBasicMaterial).color.copy(pad.lit ? litColor : lockedColor).multiplyScalar(pad.lit ? 2.05 : 0.92);
      pad.ring.material.color.copy(pad.lit ? litColor : lockedColor).multiplyScalar(pad.lit ? 2 : 1.15);
      pad.ring.material.opacity = (pad.lit ? 0.81 : 0.47) + pulse * 0.12;
      pad.ring.scale.setScalar(1.02 + pulse * 0.07);
    }
    charge = THREE.MathUtils.damp(charge, awake ? 1 : 0, 3.2, dt);
    const corePulse = 0.86 + Math.sin(time * 2.6) * 0.14;
    full.globe.uniforms.uAwake.value = charge * corePulse;
    core.door.material.color.copy(doorColor).multiplyScalar(0.45 + 1.5 * charge * corePulse);
    core.facade.color.copy(doorColor).multiplyScalar(0.62 + 2.1 * charge * corePulse);
    core.halo.material.opacity = 0.22 + 0.72 * charge * corePulse;
    core.halo.scale.setScalar(11 + 10 * charge * corePulse);
    core.beam.material.opacity = 0.43 * charge * corePulse;
    for (const f of full.flags) {
      const pa = f.mesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pa.count; i++) {
        const x = f.base[i * 3],
          y = f.base[i * 3 + 1];
        const k = -y / 2.5; // 0 at top → 1 at bottom
        pa.setZ(i, Math.sin(time * 3.2 + f.phase + k * 3.0 + x * 1.5) * 0.28 * k);
        pa.setX(i, x + Math.sin(time * 2.1 + f.phase + k * 2.0) * 0.12 * k);
      }
      pa.needsUpdate = true;
      f.mesh.geometry.computeVertexNormals();
      const bp = f.border.geometry.attributes.position as THREE.BufferAttribute;
      FLAG_LOOP.forEach((vi, k) => bp.setXYZ(k, pa.getX(vi), pa.getY(vi), pa.getZ(vi) + 0.01));
      bp.needsUpdate = true;
    }
  };
  return full;
}
