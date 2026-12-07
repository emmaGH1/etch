import * as THREE from 'three';
import { toon } from './kit';
import { rng } from './textures';

type Point = { x: number; y: number; z: number };
type Chip = { life: number; duration: number; pos: THREE.Vector3; vel: THREE.Vector3; spin: number; size: number; shard: boolean; color: THREE.Color };
type Ring = { mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; remaining: number; duration: number; radius: number };

/** Two instanced draw calls for opaque cutout motes and shards; soft volumes and postprocessing aren't needed. */
export class VfxSystem {
  readonly group = new THREE.Group();
  private readonly moteBatch: THREE.InstancedMesh;
  private readonly shardBatch: THREE.InstancedMesh;
  private readonly particles: Chip[];
  private readonly rings: Ring[];
  private readonly tmp = new THREE.Object3D();
  private readonly random = rng(42251);
  private particleIndex = 0;
  private ringIndex = 0;

  constructor(low = false) {
    this.group.name = 'Ink particles';
    const count = low ? 48 : 96;
    const mat = toon({ color: '#fff7d6', emissive: '#e8a865', emissiveIntensity: .11 });
    this.moteBatch = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), mat, count);
    this.shardBatch = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1).scale(.59, 1.75, .31), mat, count);
    for (const batch of [this.moteBatch, this.shardBatch]) {
      batch.count = 0;
      batch.frustumCulled = false;
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(batch);
    }
    this.particles = Array.from({ length: count }, () => ({
      life: 0, duration: 1, pos: new THREE.Vector3(), vel: new THREE.Vector3(), color: new THREE.Color(), spin: 0, size: 1, shard: false,
    }));
    const ringGeom = new THREE.RingGeometry(.89, 1, 42);
    this.rings = Array.from({ length: 9 }, () => {
      const ring = new THREE.Mesh(ringGeom, new THREE.MeshBasicMaterial({ transparent: true, opacity: .85, depthWrite: false, side: THREE.DoubleSide }));
      ring.visible = false; ring.rotation.x = -Math.PI / 2; ring.renderOrder = 4;
      this.group.add(ring);
      return { mesh: ring, remaining: 0, duration: 1, radius: 1 };
    });
  }

  ring(pos: Point, color: string, radius = 1.4, duration = .4, vertical = false) {
    const entry = this.rings[this.ringIndex++ % this.rings.length];
    entry.mesh.material.color.set(color);
    entry.mesh.material.opacity = .8;
    entry.mesh.position.set(pos.x, pos.y + .058, pos.z);
    entry.mesh.rotation.x = vertical ? 0 : -Math.PI / 2;
    entry.mesh.scale.setScalar(.15 * radius);
    entry.mesh.visible = true;
    entry.remaining = entry.duration = duration;
    entry.radius = radius;
  }

  burst(pos: Point, color: string, count = 10, power = 1, shards = false) {
    const r = this.random;
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleIndex++ % this.particles.length];
      const a = i * Math.PI * 2 / count + r() * .44, dir = (1.7 + r() * 3.8) * power;
      p.pos.set(pos.x + .14 * Math.cos(a), pos.y + .09 + r() * .18, pos.z + .14 * Math.sin(a));
      p.vel.set(Math.cos(a) * dir, (2.2 + r() * 3) * power, Math.sin(a) * dir);
      p.color.set(i % 5 === 0 ? '#fff1d6' : color).multiplyScalar(.75 + .32 * r());
      p.duration = p.life = .31 + r() * .45 + (shards ? .17 : 0);
      p.size = (.037 + r() * .09) * (shards ? 1.36 : 1);
      p.spin = (r() - .5) * 21;
      p.shard = shards;
    }
  }

  clear() {
    for (const p of this.particles) p.life = 0;
    for (const ring of this.rings) { ring.remaining = 0; ring.mesh.visible = false; }
    this.moteBatch.count = this.shardBatch.count = 0;
  }

  update(dt: number) {
    let motes = 0, shards = 0;
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vel.y -= (p.shard ? 13 : 9) * dt;
      p.pos.addScaledVector(p.vel, dt);
      const f = p.life / p.duration, spin = p.spin * (1 - f);
      this.tmp.position.copy(p.pos);
      this.tmp.rotation.set(spin*.62, spin*.73 + p.spin, spin);
      this.tmp.scale.setScalar(p.size * Math.min(1, f * 2.7));
      this.tmp.updateMatrix();
      const batch = p.shard ? this.shardBatch : this.moteBatch;
      const i = p.shard ? shards++ : motes++;
      batch.setMatrixAt(i, this.tmp.matrix);
      batch.setColorAt(i, p.color);
    }
    this.moteBatch.count = motes;
    this.shardBatch.count = shards;
    for (const batch of [this.moteBatch, this.shardBatch]) if (batch.count) {
      batch.instanceMatrix.needsUpdate = true;
      if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
    }
    for (const ring of this.rings) {
      if (!ring.mesh.visible) continue;
      ring.remaining -= dt;
      if (ring.remaining <= 0) { ring.mesh.visible = false; continue; }
      const f = ring.remaining / ring.duration;
      ring.mesh.scale.setScalar(ring.radius * (.11 + .89*(1 - f*f*f)));
      ring.mesh.material.opacity = f*f*.86;
    }
  }
}
