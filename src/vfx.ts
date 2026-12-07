import * as THREE from 'three';
import { glowTex } from './textures';
import {
  createArcRibbonGeometry,
  createEnergyRibbonMaterial,
  createGroundVortexMaterial,
  createPolarRingGeometry,
  createVfxTextureAtlas,
  type VfxTextureAtlas,
} from './vfx-kit';

/**
 * Pooled, zero-GC world-space juice + studio vfx-kit ground vortices & calligraphic energy arcs.
 * Every mesh, geometry, texture atlas and base material is allocated up front so gameplay never stutters.
 */

const RING_POOL = 24;
const SPARK_POOL = 160;
const SHARD_POOL = 56;
const FLASH_POOL = 10;
const STREAK_POOL = 40;
const TRAVEL_POOL = 5;
const TRAIL = 9;
const SPRAY_POOL = 120;
const VORTEX_POOL = 6;
const SLASH_POOL = 6;
const GRAVITY = 15;
const SPRAY_GRAVITY = 12;
const Z = new THREE.Vector3(0, 0, 1);
const Y = new THREE.Vector3(0, 1, 0);

interface Ring { mesh: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>; life: number; delay: number; duration: number; radius: number; thick: number }
interface Particle { mesh: THREE.Mesh; vel: THREE.Vector3; spin: THREE.Vector3; life: number; duration: number; size: number }
interface Flash { mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>; life: number; duration: number; radius: number }
interface Travel { head: THREE.Sprite; core: THREE.Mesh; trail: THREE.Mesh[]; curve: THREE.Curve<THREE.Vector3> | null; life: number; duration: number; color: THREE.Color; onArrive: boolean }
interface VortexFx { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; life: number; duration: number; scale: number }
interface SlashFx { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; life: number; duration: number; scale: number; spin: number }

const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;
const easeInOut = (x: number) => x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
const scratch = new THREE.Color();
const tmpV = new THREE.Vector3();
const tmpN = new THREE.Vector3();
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();

export class VfxSystem {
  readonly group = new THREE.Group();
  private readonly atlas: VfxTextureAtlas;
  private readonly rings: Ring[] = [];
  private readonly sparks: Particle[] = [];
  private readonly shards: Particle[] = [];
  private readonly flashes: Flash[] = [];
  private readonly streaks: Particle[] = [];
  private readonly travels: Travel[] = [];
  private readonly spray: Particle[] = [];
  private readonly vortices: VortexFx[] = [];
  private readonly slashes: SlashFx[] = [];
  private cursor = { ring: 0, spark: 0, shard: 0, flash: 0, streak: 0, travel: 0, spray: 0, vortex: 0, slash: 0 };
  private readonly palette = new Map<string, THREE.MeshBasicMaterial>();
  private readonly sprayMats: THREE.MeshBasicMaterial[];
  private sprayDebt = 0;

  constructor(low = false) {
    this.group.name = 'vfx';
    this.atlas = createVfxTextureAtlas(low);

    const ringGeo = new THREE.TorusGeometry(1, 0.05, 6, 64);
    for (let i = 0; i < RING_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      const mesh = this.hidden(new THREE.Mesh(ringGeo, mat), 3);
      this.rings.push({ mesh, life: 0, delay: 0, duration: 1, radius: 1, thick: 1 });
    }
    const sparkGeo = new THREE.OctahedronGeometry(0.1);
    for (let i = 0; i < SPARK_POOL; i++) this.sparks.push(this.particle(sparkGeo, this.mat('#b9ff39')));
    const shardGeo = new THREE.CylinderGeometry(0, 0.16, 0.7, 3, 1);
    shardGeo.translate(0, 0.1, 0);
    for (let i = 0; i < SHARD_POOL; i++) this.shards.push(this.particle(shardGeo, this.mat('#b9ff39')));
    const flashGeo = new THREE.SphereGeometry(1, 20, 12);
    for (let i = 0; i < FLASH_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
      this.flashes.push({ mesh: this.hidden(new THREE.Mesh(flashGeo, mat), 4), life: 0, duration: 1, radius: 1 });
    }
    const streakGeo = new THREE.BoxGeometry(0.035, 0.035, 1.6);
    for (let i = 0; i < STREAK_POOL; i++) this.streaks.push(this.particle(streakGeo, this.mat('#66fbd8')));
    const glow = glowTex();
    const coreGeo = new THREE.SphereGeometry(0.32, 12, 8), trailGeo = new THREE.SphereGeometry(0.2, 8, 6);
    for (let i = 0; i < TRAVEL_POOL; i++) {
      const color = new THREE.Color('#ffcf73');
      const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: color.clone().multiplyScalar(2.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      head.scale.setScalar(4.2);
      head.visible = false;
      head.frustumCulled = false;
      this.group.add(head);
      const core = this.hidden(new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4d6').multiplyScalar(3), fog: false })));
      const trailMat = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(2.4), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
      const trail = Array.from({ length: TRAIL }, () => this.hidden(new THREE.Mesh(trailGeo, trailMat)));
      this.travels.push({ head, core, trail, curve: null, life: 0, duration: 1, color, onArrive: false });
    }
    this.sprayMats = [
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#8ff2e6').multiplyScalar(1.2), transparent: true, opacity: 0.9, depthWrite: false }),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(1.25), transparent: true, opacity: 0.92, depthWrite: false }),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#3fc9c4'), transparent: true, opacity: 0.85, depthWrite: false }),
    ];
    const dropGeo = new THREE.IcosahedronGeometry(0.08, 0);
    for (let i = 0; i < SPRAY_POOL; i++) this.spray.push(this.particle(dropGeo, this.sprayMats[i % 3]));

    // Studio vfx-kit pools: polar-twisted flowmap ground vortices + calligraphic sweeping energy slashes
    const vortexGeo = createPolarRingGeometry(0.16, 1.0, 56, 8, 0.08);
    for (let i = 0; i < VORTEX_POOL; i++) {
      const mat = createGroundVortexMaterial(this.atlas.noise, {
        flowTex: this.atlas.flowmap,
        swirlTwist: 2.8,
        spinSpeed: 2.4,
        radialSpeed: 0.55,
        hdrBoost: 1.4,
        additive: true,
      });
      const mesh = this.hidden(new THREE.Mesh(vortexGeo, mat), 3);
      this.vortices.push({ mesh, life: 0, duration: 0.65, scale: 2.5 });
    }

    const slashGeo = createArcRibbonGeometry({
      radiusStart: 0.95,
      radiusEnd: 1.15,
      width: 0.44,
      arcAngle: Math.PI * 1.45,
      bankAngle: 0.35,
      bankTwist: 0.65,
      segsU: 48,
      segsV: 4,
    });
    for (let i = 0; i < SLASH_POOL; i++) {
      const mat = createEnergyRibbonMaterial(this.atlas.noise, {
        scrollSpeed: 3.4,
        hdrBoost: 1.55,
        additive: true,
      });
      const mesh = this.hidden(new THREE.Mesh(slashGeo, mat), 4);
      this.slashes.push({ mesh, life: 0, duration: 0.48, scale: 3.0, spin: i % 2 ? 1 : -1 });
    }

    for (const hex of ['#b9ff39', '#ffcf73', '#ffb838', '#66fbd8', '#38f5ff', '#ff6485', '#ff886a', '#fff4da', '#ff3d5e']) this.mat(hex);
  }

  private hidden<T extends THREE.Object3D>(obj: T, order = 3) {
    obj.visible = false;
    obj.frustumCulled = false;
    obj.renderOrder = order;
    this.group.add(obj);
    return obj;
  }
  private particle(geo: THREE.BufferGeometry, mat: THREE.Material): Particle {
    return { mesh: this.hidden(new THREE.Mesh(geo, mat)), vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, duration: 1, size: 1 };
  }
  private mat(hex: string) {
    const key = hex.toLowerCase();
    let m = this.palette.get(key);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: new THREE.Color(key).multiplyScalar(2.4), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
      this.palette.set(key, m);
    }
    return m;
  }

  /** Polar flowmap shockwave disc (vfx-kit). */
  spawnVortex(pos: THREE.Vector3, color: THREE.ColorRepresentation, scale = 3.0, duration = 0.65, normal?: THREE.Vector3) {
    const fx = this.vortices[this.cursor.vortex];
    this.cursor.vortex = (this.cursor.vortex + 1) % VORTEX_POOL;
    const u = fx.mesh.material.uniforms;
    scratch.set(color);
    (u.uColorOuter.value as THREE.Color).copy(scratch).multiplyScalar(0.35);
    (u.uColorMid.value as THREE.Color).copy(scratch);
    (u.uColorInner.value as THREE.Color).copy(scratch).lerp(new THREE.Color('#ffffff'), 0.45);
    (u.uColorHot.value as THREE.Color).set('#fff8e6');
    u.uTime.value = 0;
    u.uDissolve.value = 0;
    u.uOpacity.value = 0.95;
    fx.mesh.position.copy(pos);
    if (!normal) fx.mesh.position.y += 0.1;
    if (normal) fx.mesh.quaternion.setFromUnitVectors(Y, normal);
    else fx.mesh.quaternion.identity();
    fx.scale = scale;
    fx.duration = Math.max(0.1, duration);
    fx.life = 0;
    fx.mesh.scale.setScalar(0.2);
    fx.mesh.visible = true;
  }

  /** Calligraphic sweeping energy arc (vfx-kit). */
  spawnSlash(pos: THREE.Vector3, color: THREE.ColorRepresentation, scale = 3.2, duration = 0.48, normal?: THREE.Vector3) {
    const fx = this.slashes[this.cursor.slash];
    this.cursor.slash = (this.cursor.slash + 1) % SLASH_POOL;
    const u = fx.mesh.material.uniforms;
    scratch.set(color);
    (u.uColorOuter.value as THREE.Color).copy(scratch).multiplyScalar(0.45);
    (u.uColorMid.value as THREE.Color).copy(scratch);
    (u.uColorHot.value as THREE.Color).set('#f7ffef');
    u.uTime.value = 0;
    u.uDissolve.value = 0;
    u.uOpacity.value = 1.0;
    fx.mesh.position.copy(pos);
    if (normal) fx.mesh.quaternion.setFromUnitVectors(Y, normal);
    else fx.mesh.quaternion.identity();
    fx.mesh.rotateZ((Math.random() - 0.5) * 0.65);
    fx.mesh.rotateY(Math.random() * Math.PI * 2);
    fx.scale = scale;
    fx.duration = Math.max(0.1, duration);
    fx.life = 0;
    fx.mesh.scale.setScalar(scale * 0.55);
    fx.mesh.visible = true;
  }

  /** Expanding torus shockwave. */
  spawnRing(pos: THREE.Vector3, color: THREE.ColorRepresentation, maxRadius = 3, duration = 0.55, normal?: THREE.Vector3, delay = 0, thick = 1) {
    const ring = this.rings[this.cursor.ring];
    this.cursor.ring = (this.cursor.ring + 1) % RING_POOL;
    ring.mesh.material.color.copy(scratch.set(color)).multiplyScalar(2.4);
    ring.mesh.position.copy(pos);
    if (!normal) ring.mesh.position.y += 0.12;
    ring.mesh.quaternion.setFromUnitVectors(Z, normal ?? Y);
    ring.radius = maxRadius;
    ring.duration = Math.max(0.05, duration);
    ring.delay = delay;
    ring.thick = thick;
    ring.life = 0;
    ring.mesh.visible = delay <= 0;
    ring.mesh.scale.setScalar(0.01);
  }

  spawnShockwave(pos: THREE.Vector3, color: THREE.ColorRepresentation, radius = 5, normal?: THREE.Vector3) {
    this.spawnRing(pos, color, radius * 0.62, 0.42, normal, 0, 2.2);
    this.spawnRing(pos, '#fff4da', radius, 0.75, normal, 0.08, 0.8);
  }

  spawnBurst(pos: THREE.Vector3, color = '#b9ff39', count = 14, power = 1) {
    const mat = this.mat(color);
    for (let i = 0; i < count; i++) {
      const p = this.sparks[this.cursor.spark];
      this.cursor.spark = (this.cursor.spark + 1) % SPARK_POOL;
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.6, out = (2.4 + Math.random() * 4) * power;
      p.mesh.material = mat;
      p.mesh.position.set(pos.x + Math.cos(a) * 0.2, pos.y + 0.3 + Math.random() * 0.3, pos.z + Math.sin(a) * 0.2);
      p.vel.set(Math.cos(a) * out, (4 + Math.random() * 5) * power, Math.sin(a) * out);
      p.spin.set(Math.random() * 14 - 7, Math.random() * 14 - 7, Math.random() * 14 - 7);
      p.life = 0;
      p.duration = 0.5 + Math.random() * 0.45;
      p.size = 0.7 + Math.random() * 0.9;
      p.mesh.visible = true;
    }
  }

  spawnShards(pos: THREE.Vector3, color = '#b9ff39', count = 18, spread = 4, normal?: THREE.Vector3) {
    const mat = this.mat(color);
    const n = tmpN.copy(normal ?? Y);
    tmpA.set(1, 0, 0);
    if (Math.abs(n.dot(tmpA)) > 0.9) tmpA.set(0, 0, 1);
    tmpB.crossVectors(n, tmpA).normalize();
    tmpA.crossVectors(tmpB, n).normalize();
    for (let i = 0; i < count; i++) {
      const p = this.shards[this.cursor.shard];
      this.cursor.shard = (this.cursor.shard + 1) % SHARD_POOL;
      const a = Math.random() * Math.PI * 2, r = Math.random();
      p.mesh.material = mat;
      p.mesh.position.copy(pos).addScaledVector(tmpA, Math.cos(a) * r * spread * 0.5).addScaledVector(tmpB, Math.sin(a) * r * spread * 0.5);
      const out = 3 + Math.random() * 6;
      p.vel.copy(tmpA).multiplyScalar(Math.cos(a) * out).addScaledVector(tmpB, Math.sin(a) * out).addScaledVector(n, (Math.random() - 0.3) * 7);
      p.vel.y += 3 + Math.random() * 3;
      p.spin.set(Math.random() * 16 - 8, Math.random() * 16 - 8, Math.random() * 16 - 8);
      p.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.life = 0;
      p.duration = 0.75 + Math.random() * 0.6;
      p.size = 0.7 + Math.random() * 1.1;
      p.mesh.visible = true;
    }
  }

  spawnFlash(pos: THREE.Vector3, color: THREE.ColorRepresentation, radius = 1.6, duration = 0.32) {
    const f = this.flashes[this.cursor.flash];
    this.cursor.flash = (this.cursor.flash + 1) % FLASH_POOL;
    f.mesh.material.color.copy(scratch.set(color)).multiplyScalar(1.8);
    f.mesh.position.copy(pos);
    f.radius = radius;
    f.duration = duration;
    f.life = 0;
    f.mesh.visible = true;
  }

  spawnPop(pos: THREE.Vector3, color: string) {
    this.spawnFlash(pos, color, 0.9, 0.22);
    this.spawnRing(pos, color, 1.1, 0.3, undefined, 0, 1.2);
    this.spawnBurst(pos, color, 7, 0.7);
  }

  spawnStreaks(pos: THREE.Vector3, forward: THREE.Vector3, color = '#66fbd8', count = 16) {
    const mat = this.mat(color);
    tmpA.set(-forward.z, 0, forward.x).normalize();
    for (let i = 0; i < count; i++) {
      const p = this.streaks[this.cursor.streak];
      this.cursor.streak = (this.cursor.streak + 1) % STREAK_POOL;
      const side = (Math.random() - 0.5) * 3.2, up = 0.15 + Math.random() * 1.8;
      p.mesh.material = mat;
      p.mesh.position.copy(pos).addScaledVector(tmpA, side).addScaledVector(forward, 1 + Math.random() * 4);
      p.mesh.position.y += up;
      p.vel.copy(forward).multiplyScalar(-(16 + Math.random() * 12));
      p.mesh.lookAt(tmpV.copy(p.mesh.position).add(forward));
      p.life = 0;
      p.duration = 0.35 + Math.random() * 0.25;
      p.size = 0.6 + Math.random() * 0.8;
      p.mesh.visible = true;
    }
  }

  spawnTravel(curve: THREE.Curve<THREE.Vector3>, color = '#ffcf73', duration = 1.5) {
    const tr = this.travels[this.cursor.travel];
    this.cursor.travel = (this.cursor.travel + 1) % TRAVEL_POOL;
    tr.curve = curve;
    tr.life = 0;
    tr.duration = duration;
    tr.onArrive = true;
    tr.color.set(color);
    (tr.head.material as THREE.SpriteMaterial).color.copy(tr.color).multiplyScalar(2.2);
    (tr.trail[0].material as THREE.MeshBasicMaterial).color.copy(tr.color).multiplyScalar(2.4);
    tr.head.visible = tr.core.visible = true;
    for (const t of tr.trail) t.visible = true;
  }

  spawnSpray(pos: THREE.Vector3, vel: THREE.Vector3) {
    const p = this.spray[this.cursor.spray];
    this.cursor.spray = (this.cursor.spray + 1) % SPRAY_POOL;
    p.mesh.position.copy(pos);
    p.vel.copy(vel);
    p.spin.set(Math.random() * 9, Math.random() * 9, 0);
    p.life = 0;
    p.duration = 0.45 + Math.random() * 0.35;
    p.size = 0.6 + Math.random() * 1.1;
    p.mesh.visible = true;
  }

  emitSpray(pos: THREE.Vector3, forward: THREE.Vector3, speed: number, dt: number) {
    this.sprayDebt += dt * Math.min(140, 40 + speed * 3);
    tmpA.set(-forward.z, 0, forward.x).normalize();
    while (this.sprayDebt >= 1) {
      this.sprayDebt -= 1;
      const side = (Math.random() - 0.5) * 2;
      tmpB.copy(pos).addScaledVector(forward, -0.7).addScaledVector(tmpA, side * 0.25);
      tmpB.y = Math.max(0.05, Math.min(pos.y, 0.4));
      tmpV.copy(forward).multiplyScalar(-speed * (0.25 + Math.random() * 0.2)).addScaledVector(tmpA, side * (1.2 + Math.random()));
      tmpV.y = 3.5 + Math.random() * 4 + speed * 0.06;
      this.spawnSpray(tmpB, tmpV);
    }
  }

  update(dt: number) {
    for (const fx of this.vortices) {
      if (!fx.mesh.visible) continue;
      fx.life += dt;
      const u = fx.life / fx.duration;
      if (u >= 1) { fx.mesh.visible = false; continue; }
      const uniforms = fx.mesh.material.uniforms;
      uniforms.uTime.value = fx.life;
      uniforms.uDissolve.value = Math.max(0, (u - 0.35) / 0.65);
      uniforms.uOpacity.value = (1 - u) * 0.95;
      fx.mesh.scale.setScalar(fx.scale * (0.25 + 0.75 * easeOutCubic(u)));
    }
    for (const fx of this.slashes) {
      if (!fx.mesh.visible) continue;
      fx.life += dt;
      const u = fx.life / fx.duration;
      if (u >= 1) { fx.mesh.visible = false; continue; }
      const uniforms = fx.mesh.material.uniforms;
      uniforms.uTime.value = fx.life;
      uniforms.uDissolve.value = Math.max(0, (u - 0.3) / 0.7);
      uniforms.uOpacity.value = 1 - u * u;
      fx.mesh.rotateY(dt * 4.2 * fx.spin);
      fx.mesh.scale.setScalar(fx.scale * (0.55 + 0.65 * easeOutCubic(u)));
    }
    for (const ring of this.rings) {
      if (ring.delay > 0) {
        ring.delay -= dt;
        if (ring.delay <= 0) ring.mesh.visible = true;
        continue;
      }
      if (!ring.mesh.visible) continue;
      ring.life += dt;
      const u = ring.life / ring.duration;
      if (u >= 1) { ring.mesh.visible = false; continue; }
      const r = 0.2 + ring.radius * easeOutCubic(u);
      ring.mesh.scale.set(r, r, Math.max(0.25, (1.6 - u * 1.4) * ring.thick));
      ring.mesh.material.opacity = (1 - u) ** 1.5;
    }
    for (const p of this.sparks) {
      if (!this.step(p, dt, GRAVITY, 1.8)) continue;
      const u = p.life / p.duration, s = p.size * (u < 0.12 ? u / 0.12 : 1 - (u - 0.12) / 0.88);
      p.mesh.scale.set(s, s * 1.6, s);
    }
    for (const p of this.shards) {
      if (!this.step(p, dt, 9, 1.2)) continue;
      const u = p.life / p.duration, s = p.size * (u < 0.08 ? u / 0.08 : (1 - u) ** 0.7);
      p.mesh.scale.set(s, s, s);
    }
    for (const f of this.flashes) {
      if (!f.mesh.visible) continue;
      f.life += dt;
      const u = f.life / f.duration;
      if (u >= 1) { f.mesh.visible = false; continue; }
      f.mesh.scale.setScalar(f.radius * (0.3 + 0.7 * easeOutCubic(u)));
      f.mesh.material.opacity = (1 - u) ** 2 * 0.9;
    }
    for (const p of this.streaks) {
      if (!p.mesh.visible) continue;
      p.life += dt;
      const u = p.life / p.duration;
      if (u >= 1) { p.mesh.visible = false; continue; }
      p.mesh.position.addScaledVector(p.vel, dt);
      const s = p.size * Math.sin(Math.PI * u);
      p.mesh.scale.set(s, s, 0.5 + 1.5 * s);
    }
    for (const tr of this.travels) {
      if (!tr.curve || !tr.head.visible) continue;
      tr.life += dt;
      const u = Math.min(1, tr.life / tr.duration), e = easeInOut(u);
      tr.curve.getPoint(e, tr.head.position);
      tr.core.position.copy(tr.head.position);
      tr.head.scale.setScalar(3.6 + 1.2 * Math.sin(tr.life * 30));
      tr.trail.forEach((m, i) => {
        tr.curve!.getPoint(Math.max(0, e - (i + 1) * 0.011), m.position);
        m.scale.setScalar(1.4 * (1 - i / TRAIL));
      });
      if (u >= 1) {
        tr.head.visible = tr.core.visible = false;
        for (const m of tr.trail) m.visible = false;
        if (tr.onArrive) {
          tr.onArrive = false;
          tr.curve.getPoint(1, tmpV);
          this.spawnFlash(tmpV, tr.color, 5, 0.5);
          this.spawnRing(tmpV, tr.color, 7, 0.7, undefined, 0, 1.5);
        }
      }
    }
    for (const p of this.spray) {
      if (!this.step(p, dt, SPRAY_GRAVITY, 0.6)) continue;
      const u = p.life / p.duration, s = p.size * (1 - u * 0.7);
      p.mesh.scale.set(s, s * (1 + Math.min(1.4, Math.abs(p.vel.y) * 0.08)), s);
    }
  }

  private step(p: Particle, dt: number, gravity: number, drag: number) {
    if (!p.mesh.visible) return false;
    p.life += dt;
    if (p.life >= p.duration) { p.mesh.visible = false; return false; }
    p.vel.y -= gravity * dt;
    p.vel.multiplyScalar(Math.exp(-dt * drag));
    p.mesh.position.addScaledVector(p.vel, dt);
    p.mesh.rotation.x += p.spin.x * dt;
    p.mesh.rotation.y += p.spin.y * dt;
    p.mesh.rotation.z += p.spin.z * dt;
    return true;
  }

  dispose() {
    this.atlas.dispose();
  }
}
