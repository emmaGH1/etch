import * as THREE from 'three';

/**
 * Pooled world-space juice: shockwave rings, octahedron spark bursts and lagoon spray.
 * Every mesh, material and vector is allocated once up front; spawning only recycles
 * slots, so a slam or a lagoon surf never creates garbage mid-frame.
 */

const RING_POOL = 14;
const SPARK_POOL = 120;
const SPRAY_POOL = 72;
const GRAVITY = 15;
const SPRAY_GRAVITY = 11;

interface Ring {
  mesh: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  life: number;
  duration: number;
  radius: number;
  intensity: number;
}
interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  duration: number;
  size: number;
}

const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;
const scratch = new THREE.Color();
const ink = new THREE.Color('#121212');

/** Additive-ish HDR glow for bright colours; ink stays a normal-blended matte so it reads on sand. */
function sparkMaterial(hex: string, intensity: number) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(intensity), toneMapped: true, transparent: true, depthWrite: false, fog: false });
}

export class VfxSystem {
  readonly group = new THREE.Group();
  private readonly rings: Ring[] = [];
  private readonly sparks: Particle[] = [];
  private readonly spray: Particle[] = [];
  private ringCursor = 0;
  private sparkCursor = 0;
  private sprayCursor = 0;
  /** Burst palette cache: keyed by CSS hex, filled once in the constructor. */
  private readonly sparkMats = new Map<string, THREE.MeshBasicMaterial>();
  private readonly fallbackSpark: THREE.MeshBasicMaterial;
  private readonly sprayMats: THREE.MeshBasicMaterial[];

  constructor() {
    this.group.name = 'vfx';
    const ringGeo = new THREE.TorusGeometry(1, 0.05, 6, 56);
    for (let i = 0; i < RING_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);
      this.rings.push({ mesh, life: 0, duration: 1, radius: 1, intensity: 1 });
    }

    for (const [hex, k] of [['#b9ff39', 2.3], ['#d9b85e', 2.1], ['#ffca73', 2.2], ['#f7f6f2', 1.25], ['#121212', 1], ['#99472f', 1.4], ['#7fe8e0', 1.6]] as const) {
      this.sparkMats.set(hex, sparkMaterial(hex, k));
    }
    this.fallbackSpark = this.sparkMats.get('#b9ff39')!;
    const sparkGeo = new THREE.OctahedronGeometry(0.11);
    for (let i = 0; i < SPARK_POOL; i++) {
      const mesh = new THREE.Mesh(sparkGeo, this.fallbackSpark);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.sparks.push({ mesh, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, duration: 1, size: 1 });
    }

    this.sprayMats = [
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#7fe8e0').multiplyScalar(1.15), transparent: true, opacity: 0.9, depthWrite: false, fog: false }),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#f4fffb').multiplyScalar(1.2), transparent: true, opacity: 0.92, depthWrite: false, fog: false }),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#3fc1c9'), transparent: true, opacity: 0.85, depthWrite: false, fog: false }),
    ];
    const dropGeo = new THREE.IcosahedronGeometry(0.06, 0);
    for (let i = 0; i < SPRAY_POOL; i++) {
      const mesh = new THREE.Mesh(dropGeo, this.sprayMats[i % 3]);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.spray.push({ mesh, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, duration: 1, size: 1 });
    }
  }

  /** Expanding flat torus shockwave. `color` is any CSS colour; ink renders matte, the rest glow. */
  spawnRing(pos: THREE.Vector3, color: THREE.ColorRepresentation, maxRadius = 3, duration = 0.55) {
    const ring = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % RING_POOL;
    scratch.set(color);
    const isInk = scratch.equals(ink);
    ring.intensity = isInk ? 1 : 2.2;
    ring.mesh.material.color.copy(scratch).multiplyScalar(ring.intensity);
    ring.mesh.material.blending = isInk ? THREE.NormalBlending : THREE.AdditiveBlending;
    ring.mesh.position.copy(pos);
    ring.mesh.position.y += 0.12;
    ring.radius = maxRadius;
    ring.duration = Math.max(0.05, duration);
    ring.life = 0;
    ring.mesh.visible = true;
    ring.mesh.scale.setScalar(0.01);
  }

  /** Upward/outward octahedron sparks. */
  spawnBurst(pos: THREE.Vector3, color: string = '#b9ff39', count = 14) {
    const mat = this.sparkMats.get(color.toLowerCase()) ?? this.fallbackSpark;
    for (let i = 0; i < count; i++) {
      const p = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_POOL;
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const out = 2.6 + Math.random() * 4.2;
      p.mesh.material = mat;
      p.mesh.position.set(pos.x + Math.cos(a) * 0.25, pos.y + 0.35 + Math.random() * 0.3, pos.z + Math.sin(a) * 0.25);
      p.vel.set(Math.cos(a) * out, 4.5 + Math.random() * 5.5, Math.sin(a) * out);
      p.spin.set(Math.random() * 14 - 7, Math.random() * 14 - 7, Math.random() * 14 - 7);
      p.life = 0;
      p.duration = 0.55 + Math.random() * 0.45;
      p.size = 0.7 + Math.random() * 0.9;
      p.mesh.visible = true;
    }
  }

  /** One turquoise/foam droplet kicked off the lagoon surface. */
  spawnSpray(pos: THREE.Vector3, vel: THREE.Vector3) {
    const p = this.spray[this.sprayCursor];
    this.sprayCursor = (this.sprayCursor + 1) % SPRAY_POOL;
    p.mesh.position.copy(pos);
    p.vel.copy(vel);
    p.spin.set(Math.random() * 9, Math.random() * 9, 0);
    p.life = 0;
    p.duration = 0.38 + Math.random() * 0.3;
    p.size = 0.6 + Math.random() * 0.9;
    p.mesh.visible = true;
  }

  /** Real-time dt: VFX keep breathing through hit-stop. */
  update(dt: number) {
    for (const ring of this.rings) {
      if (!ring.mesh.visible) continue;
      ring.life += dt;
      const u = ring.life / ring.duration;
      if (u >= 1) { ring.mesh.visible = false; continue; }
      const r = 0.2 + ring.radius * easeOutCubic(u);
      // Thin the tube as it travels so the shockwave reads as a crisp expanding line.
      ring.mesh.scale.set(r, r, Math.max(0.25, 1.6 - u * 1.4));
      ring.mesh.material.opacity = (1 - u) ** 1.6;
    }
    for (const p of this.sparks) {
      if (!p.mesh.visible) continue;
      p.life += dt;
      const u = p.life / p.duration;
      if (u >= 1) { p.mesh.visible = false; continue; }
      p.vel.y -= GRAVITY * dt;
      p.vel.multiplyScalar(Math.exp(-dt * 1.8));
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;
      p.mesh.rotation.z += p.spin.z * dt;
      const s = p.size * (u < 0.12 ? u / 0.12 : 1 - (u - 0.12) / 0.88);
      p.mesh.scale.set(s, s * 1.6, s);
    }
    for (const p of this.spray) {
      if (!p.mesh.visible) continue;
      p.life += dt;
      const u = p.life / p.duration;
      if (u >= 1) { p.mesh.visible = false; continue; }
      p.vel.y -= SPRAY_GRAVITY * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;
      const s = p.size * (1 - u * 0.75);
      p.mesh.scale.set(s, s * (1 + Math.min(1.4, Math.abs(p.vel.y) * 0.08)), s);
    }
  }
}
