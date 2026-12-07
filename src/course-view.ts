import * as THREE from 'three';
import type { RiderFrame, WorldEvent } from './game';
import { GAP_END, GAP_START, HALF_WIDTH, RELAY_S, sampleSweeper, SiliconTrack, TRACK_LENGTH } from './track';
import { PHASES, type GateSpec } from './types';

function ribbon(track: SiliconTrack, start: number, end: number, left: number, right: number, y: number) {
  const positions: number[] = [], indices: number[] = [];
  const steps = Math.ceil((end - start) * 1.4);
  for (let i = 0; i <= steps; i++) {
    const s = THREE.MathUtils.lerp(start, end, i / steps), frame = track.sample(s);
    for (const offset of [left, right]) positions.push(...track.surfacePoint(s, offset, y, undefined, frame).toArray());
    if (i < steps) { const k = i * 2; indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
const basic = (color: string | number) => new THREE.MeshBasicMaterial({ color });
const matte = (color: string | number) => new THREE.MeshStandardMaterial({ color, roughness: 0.78 });
function box(parent: THREE.Object3D, dims: [number, number, number], pos: [number, number, number], material: THREE.Material) {
  const part = new THREE.Mesh(new THREE.BoxGeometry(...dims), material);
  part.position.set(...pos);
  parent.add(part);
  return part;
}
function localGroup(track: SiliconTrack, s: number, lateral = 0) {
  const g = new THREE.Group(), frame = track.sample(s);
  g.position.copy(track.surfacePoint(s, lateral, 0, undefined, frame));
  g.rotation.y = Math.atan2(-frame.tangent.x, -frame.tangent.z);
  return g;
}
function sign(parent: THREE.Object3D, title: string, sub: string, width: number, y: number, color: string, x = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = 768; canvas.height = 150;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#131e24'; ctx.fillRect(0, 0, 768, 150);
  ctx.fillStyle = color; ctx.fillRect(0, 0, 768, 7);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 49px Space Grotesk, sans-serif';
  ctx.fillText(title, 384, 56, 720);
  ctx.fillStyle = '#effaff'; ctx.font = '700 30px JetBrains Mono, monospace';
  ctx.fillText(sub, 384, 111, 710);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 150 / 768), new THREE.MeshBasicMaterial({ map }));
  plane.position.set(x, y, 0.5);
  parent.add(plane);
}

interface GateVisual { spec: GateSpec; shield: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; pulse: THREE.MeshBasicMaterial }

/** Disposable procedural placeholder. All gameplay coordinates and event timing come from Game/SiliconTrack. */
export class CourseView {
  readonly group = new THREE.Group();
  private readonly gates: GateVisual[] = [];
  private readonly beams: THREE.Mesh[] = [];
  private readonly orbColors = [basic(0xffcd68), basic(0xb9ff39)];
  private readonly orbSets: THREE.InstancedMesh[];
  private readonly dummy = new THREE.Object3D();
  private readonly coreDoor: THREE.Group;
  private readonly coreGlobe: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshBasicMaterial>;
  private readonly sails: THREE.Group;
  private readonly relay: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  private scanning = 0;
  private coreOpen = 0;

  constructor(private readonly track: SiliconTrack) {
    const deck = matte(0x28485b), copper = matte(0xb87541), gold = basic(0xf0b867), laneMark = basic(0x7392a2);
    for (const [start, end] of [[0, GAP_START], [GAP_END, TRACK_LENGTH]]) {
      this.group.add(new THREE.Mesh(ribbon(track, start, end, -HALF_WIDTH, HALF_WIDTH, 0), deck));
      for (const dir of [-1, 1]) {
        const offset = dir * (HALF_WIDTH - 0.13);
        this.group.add(new THREE.Mesh(ribbon(track, start, end, offset - 0.11, offset + 0.11, 0.035), gold));
        this.group.add(new THREE.Mesh(ribbon(track, start, end, dir * HALF_WIDTH - 0.14, dir * HALF_WIDTH + 0.14, -0.25), copper));
      }
      this.group.add(new THREE.Mesh(ribbon(track, start, end, -0.05, 0.05, 0.018), laneMark));
    }
    this.group.add(new THREE.Mesh(ribbon(track, 241, GAP_START, -4.27, 4.27, 0.021), copper));
    this.group.add(new THREE.Mesh(ribbon(track, GAP_END, 285, -4.27, 4.27, 0.021), copper));
    const pillar = matte(0x3c5c6b), supports = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), pillar, 100);
    let count = 0;
    for (let s = 4; s < TRACK_LENGTH; s += 12) {
      if (s > 246 && s < 281) continue;
      for (const lateral of [-3.5, 3.5]) {
        const p = track.surfacePoint(s, lateral, -0.16);
        this.dummy.position.copy(p).setY(p.y * 0.5);
        this.dummy.scale.set(0.75, p.y + 0.1, 0.85);
        this.dummy.updateMatrix();
        supports.setMatrixAt(count++, this.dummy.matrix);
      }
    }
    supports.count = count;
    this.group.add(supports);

    for (const spec of track.gates) this.addGate(spec, pillar);
    for (const pad of track.boosts) {
      const mat = basic(0x73fcee);
      this.group.add(new THREE.Mesh(ribbon(track, pad.s - pad.length / 2, pad.s + pad.length / 2, pad.lateral - (pad.id === 1 ? 2.7 : 1.4), pad.lateral + (pad.id === 1 ? 2.7 : 1.4), 0.045), mat));
      for (let i = -1; i <= 1; i++) {
        const u = localGroup(track, pad.s + i * 1.3, pad.lateral);
        const dark = basic(0x164f55);
        for (const side of [-1, 1]) {
          const fin = box(u, [0.85, 0.06, 0.14], [0.33 * side, 0.06, 0], dark);
          fin.rotation.y = side * 0.49;
        }
        this.group.add(u);
      }
    }
    const laser = basic(0xff5984);
    for (const item of track.sweepers) {
      const g = localGroup(track, item.s);
      this.group.add(g);
      for (const dir of [-1, 1]) {
        box(g, [0.55, 3.15, 0.75], [5.32 * dir, 1.35, 0], pillar);
        box(g, [0.22, 2.76, 0.84], [5.32 * dir, 1.42, 0], laser);
      }
      this.beams.push(box(g, [9.8, 0.13, 0.22], [0, item.height, 0], laser));
    }
    const relayGroup = localGroup(track, RELAY_S);
    this.relay = new THREE.Mesh(new THREE.TorusGeometry(4.8, 0.13, 8, 64), basic(0xffcf73));
    this.relay.position.y = 3.3;
    relayGroup.add(this.relay);
    sign(relayGroup, 'TAPERELAY   <| |>', 'TURBO JUMP', 5.8, 8.1, '#66fbd8');
    this.group.add(relayGroup);

    this.orbSets = this.orbColors.map((m, bit) => {
      const batch = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.42, 0), m, track.orbs.filter(x => x.bitValue === bit).length);
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      batch.frustumCulled = false;
      this.group.add(batch);
      return batch;
    });

    const islandMat = matte(0xaab270), trim = matte(0xc5b18b);
    const island = (s: number, side: number, name: string) => {
      const g = localGroup(track, s, side);
      g.position.y = 0;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(8.8, 10.3, 1.7, 12), islandMat);
      g.add(base);
      sign(g, name, 'SILICON SKYWAY', 6.4, 4.5, '#ffcf73');
      this.group.add(g);
      return g;
    };
    const reef = island(182, -16, 'WAFER REEF');
    for (let i = 0; i < 4; i++) {
      const wafer = new THREE.Mesh(new THREE.CylinderGeometry(6.1 - i * 1.1, 6.1 - i * 1.1, 0.44, 10), i % 2 ? trim : pillar);
      wafer.position.y = 0.85 + i * 0.46;
      reef.add(wafer);
    }
    const mill = island(319, 19, 'COPPER SAILS');
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.4, 10, 12), trim);
    tower.position.y = 5.8;
    mill.add(tower);
    this.sails = new THREE.Group();
    this.sails.position.set(0, 8.9, 1.9);
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group(); arm.rotation.z = i * Math.PI / 2;
      box(arm, [0.75, 4, 0.16], [0.38, 2.7, 0], copper);
      this.sails.add(arm);
    }
    mill.add(this.sails);
    const yard = island(425, -18, 'X YARD');
    box(yard, [8, 1.3, 5], [0, 1.5, 0], deck);
    for (const side of [-1, 1]) box(yard, [2, 3, 5], [3.3 * side, 2.1, 0], copper);

    const core = localGroup(track, TRACK_LENGTH - 1);
    const coreMat = matte(0x146d63);
    for (const side of [-1, 1]) {
      box(core, [2.3, 12, 4.5], [side * 5.8, 5.6, 0], coreMat);
      box(core, [0.2, 12, 4.5], [side * 4.7, 5.6, 0], gold);
    }
    box(core, [13.4, 3.4, 4.5], [0, 11.8, 0], coreMat);
    sign(core, 'FAB X CORE', '62 GATES · X LAYER', 9.8, 11.5, '#b9ff39');
    this.coreDoor = new THREE.Group();
    box(this.coreDoor, [9.2, 8.2, 0.28], [0, 4.1, 0], matte(0x0c3936));
    core.add(this.coreDoor);
    this.coreGlobe = new THREE.Mesh(new THREE.IcosahedronGeometry(3.35, 2), basic(0xffcf73));
    this.coreGlobe.position.set(0, 16.8, 0);
    core.add(this.coreGlobe);
    this.group.add(core);
  }

  private addGate(spec: GateSpec, structure: THREE.Material) {
    const g = localGroup(this.track, spec.s);
    const pulse = basic(0xaed7e8);
    const top = 7.5;
    for (const side of [-1, 1]) {
      box(g, [0.63, top, 1.1], [side * 4.72, top / 2, 0], structure);
      box(g, [0.17, top, 0.05], [side * 4.43, top / 2, 0.59], pulse);
    }
    box(g, [9.7, 0.92, 1.2], [0, top, 0], structure);
    sign(g, spec.title, spec.subtitle, 9.4, top + 0.47, '#effaff');
    spec.lanes.forEach(lane => {
      const color = PHASES[lane.phase].color, mat = basic(color);
      const offset = lane.offset, width = lane.width;
      // Deliberately overhead: lane guidance is not a collision or an input override.
      box(g, [width - 0.12, 0.13, 0.41], [offset, 5.53, 0.15], mat);
      for (const side of [-1, 1]) box(g, [0.11, 1.0, 0.31], [offset + side * (width / 2 - 0.09), 5.04, 0.15], mat);
      const main = spec.index === 5 ? 'ANY PHASE' : `${lane.phase} ${lane.bitLabel}${spec.index === 4 && lane.isCorrect ? ' / CLOCK' : ''}`;
      sign(g, main, lane.tag, Math.min(4.1, width - 0.07), 5.96, color, offset);
      const strip = ribbon(this.track, spec.s - 16, spec.s + 1, offset - Math.min(width * 0.42, 0.69), offset + Math.min(width * 0.42, 0.69), 0.033);
      const tint = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: lane.isCorrect ? 0.7 : 0.26, depthWrite: false });
      this.group.add(new THREE.Mesh(strip, tint));
    });
    const shield = new THREE.Mesh(new THREE.PlaneGeometry(8.85, 5.45), new THREE.MeshBasicMaterial({ color: 0x7ddbf6, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false }));
    shield.position.y = 2.7;
    g.add(shield);
    this.gates.push({ spec, shield, pulse });
    this.group.add(g);
  }
  event(event: WorldEvent) {
    if (event.type === 'reset' || event.type === 'gate-resolved') this.scanning = 0;
    if (event.type === 'gate-scan') this.scanning = event.gate.index;
  }
  update(frame: Readonly<RiderFrame>, time: number, dt: number) {
    const cursor = [0, 0];
    for (const item of this.track.orbs) {
      if (item.collected) continue;
      this.dummy.position.copy(frame.orbPositions[item.id]);
      this.dummy.scale.setScalar(1 + 0.12 * Math.sin(time * 4 + item.id));
      this.dummy.rotation.set(time * 1.4, time * 2 + item.id, 0);
      this.dummy.updateMatrix();
      this.orbSets[item.bitValue].setMatrixAt(cursor[item.bitValue]++, this.dummy.matrix);
    }
    this.orbSets.forEach((mesh, i) => { mesh.count = cursor[i]; mesh.instanceMatrix.needsUpdate = true; });
    this.track.sweepers.forEach((item, i) => {
      const beam = sampleSweeper(item, frame.simTime);
      this.beams[i].position.set(beam.lateral, beam.height, 0);
    });
    for (const { spec, shield, pulse } of this.gates) {
      const scanning = this.scanning === spec.index;
      shield.visible = !spec.passed;
      shield.material.opacity = scanning ? 0.22 + 0.13 * Math.sin(time * 19) : 0.085;
      pulse.color.set(spec.passed ? '#b9ff39' : scanning ? '#66fbd8' : '#aed7e8');
    }
    this.relay.material.color.set(frame.relayCharged ? '#b9ff39' : '#ffcf73');
    this.relay.rotation.z = time * 0.8;
    this.sails.rotation.z = -time * 0.68;
    this.coreOpen = THREE.MathUtils.damp(this.coreOpen, Number(this.track.gates[4].passed), 6, dt);
    this.coreDoor.position.y = this.coreOpen * 9;
    this.coreGlobe.material.color.set(this.track.gates[4].passed ? '#b9ff39' : '#ffcf73');
    this.coreGlobe.rotation.y = time * 0.35;
  }
  dispose() {
    const geometry = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>();
    this.group.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return;
      geometry.add(obj.geometry);
      (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(mat => materials.add(mat));
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
    });
    for (const geo of geometry) geo.dispose();
    for (const mat of materials) {
      if ('map' in mat && mat.map instanceof THREE.Texture) mat.map.dispose();
      mat.dispose();
    }
    this.group.removeFromParent();
  }
}
