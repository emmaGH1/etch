import { MathUtils, Vector3 } from 'three';
import type { CircuitKey } from './types';

export const TERRACE_Y = 1.6;
export const SEA_Y = 0.28;
export const REEF = new Vector3(-19, 0, -6);
export const GATE_DIR = new Vector3(0.7, 0, -0.71).normalize();
export const GATE_ACROSS = new Vector3(-GATE_DIR.z, 0, GATE_DIR.x);
export const GATE = REEF.clone().addScaledVector(GATE_DIR, 12.5);
export const GATE_BEAM_Y = 2.7;
export const MILL = GATE.clone().addScaledVector(GATE_DIR, 38);
export const CORE = new Vector3(-2, 0, -90);
export const START = new Vector3(-1.5, TERRACE_Y, 21);
export const YARD = { x: 6.5, z: 7, yaw: 0.6, radius: 4.4, length: 26, coping: 0.55, deck: 3.2 } as const;
export const REEF_TIERS = [[9, 1.5, 1.3], [6.2, 1.1, 2.4], [3.8, 0.9, 3.3]] as const;
export const CORE_STEPS = [[34, 22, 1.2], [27, 16, 2.4], [20.5, 11, 3.6]] as const;
export const LAUNCH = { start: 2.9, length: 8.6, height: 2.7, width: 3.4, base: 1.3 } as const;
const cosYard = Math.cos(YARD.yaw), sinYard = Math.sin(YARD.yaw);
export function yardToWorld(x: number, z: number, y = 0) {
  return new Vector3(YARD.x + x * cosYard + z * sinYard, TERRACE_Y + y, YARD.z - x * sinYard + z * cosYard);
}
function yardX(x: number, z: number) { return (x - YARD.x) * cosYard - (z - YARD.z) * sinYard; }
function yardZ(x: number, z: number) { return (x - YARD.x) * sinYard + (z - YARD.z) * cosYard; }
function yardRise(x: number) {
  const r = YARD.radius;
  return x < r ? r - Math.sqrt(r * r - x * x) : r + YARD.coping;
}
/** Only lift across the near-vertical coping when the rider comes up the curved face. */
export function atYardCoping(x: number, z: number, y: number) {
  const lx = yardX(x, z), lz = yardZ(x, z);
  return lx >= YARD.radius - 0.85 && lx < YARD.radius && lz >= 0 && lz <= YARD.length && y >= TERRACE_Y + yardRise(lx) - 0.28;
}

export const TERMINALS = {
  1: new Vector3(-1.5, TERRACE_Y, 10.5),
  2: new Vector3(-18.6, 3.3, -5.4),
  3: new Vector3(MILL.x - 4.8, 1.6, MILL.z + 4.8),
  4: yardToWorld(0.4, 22.5),
  5: new Vector3(CORE.x, 3.6, CORE.z + 4),
  yardA: yardToWorld(0.2, 3),
} satisfies Record<CircuitKey | 'yardA', Vector3>;

export const CAUSEWAY = {
  from: new Vector3(-10, TERRACE_Y, 5.5),
  to: new Vector3(-17.15, 3.3, -4.6),
  width: 4.6,
};
export const MILL_APRON = { x: MILL.x - 4.17, z: MILL.z + 4.17, radius: 2.2, top: 1.6 };
export const AQUEDUCTS = [
  { from: MILL.clone().add(new Vector3(-4.2, 0, -5.4)), to: CORE.clone().add(new Vector3(6.8, 0, 12.5)), tiers: 1, withBus: true },
  { from: MILL.clone().add(new Vector3(6, 0, -3.5)), to: new Vector3(78, 0, -62), tiers: 2, withBus: false },
].map(a => {
  const dir = a.to.clone().sub(a.from);
  const length = dir.length();
  const archCount = Math.max(2, Math.round(length / 7));
  return { ...a, length, dir: dir.normalize(), top: (a.tiers > 1 ? 9.3 : 5.9) + 0.445, archCount,
    pierWidth: (length - archCount * 4.4) / (archCount + 1) };
});

const causeDx = CAUSEWAY.to.x - CAUSEWAY.from.x, causeDz = CAUSEWAY.to.z - CAUSEWAY.from.z;
const causeLen = Math.hypot(causeDx, causeDz);
function inCircle(x: number, z: number, cx: number, cz: number, r: number) {
  return (x - cx) ** 2 + (z - cz) ** 2 <= r * r;
}
function polygonRadius(x: number, z: number, sides: number, rotation = 0) {
  const sector = 2 * Math.PI / sides;
  const angle = Math.atan2(x, z) - rotation;
  const nearestEdge = angle - sector * (Math.floor(angle / sector) + 0.5);
  return Math.hypot(x, z) * Math.cos(nearestEdge) / Math.cos(sector * 0.5);
}

/** Top surface at X/Z. A ceiling lets riders travel beneath high bridges without snapping to their roofs. */
export function sampleWorldHeight(x: number, z: number, ceiling = Infinity): number {
  let height = SEA_Y;
  if (x >= -20 && x <= 36) {
    const h = z >= 4 && z <= 46 ? TERRACE_Y : z >= 1.4 && z < 4 ? 0.8 : z >= 0 && z < 1.4 ? 0.3 : SEA_Y;
    if (h <= ceiling) height = Math.max(height, h);
  }

  const tx = x - CAUSEWAY.from.x, tz = z - CAUSEWAY.from.z;
  const along = (tx * causeDx + tz * causeDz) / causeLen;
  const across = (tz * causeDx - tx * causeDz) / causeLen;
  if (along >= 0 && along <= causeLen && Math.abs(across) <= CAUSEWAY.width / 2) {
    const h = MathUtils.lerp(CAUSEWAY.from.y, CAUSEWAY.to.y, along / causeLen);
    if (h <= ceiling) height = Math.max(height, h);
  }

  const rx = x - REEF.x, rz = z - REEF.z;
  if (polygonRadius(rx, rz, 40) <= 10.6 && ceiling >= 0.35) height = Math.max(height, 0.35);
  const reefRadius = polygonRadius(rx, rz, 8, Math.PI / 8);
  for (const [r, , h] of REEF_TIERS) {
    if (reefRadius <= r && h <= ceiling) height = Math.max(height, h);
  }
  const rampAlong = rx * GATE_DIR.x + rz * GATE_DIR.z - LAUNCH.start;
  const rampAcross = rx * GATE_ACROSS.x + rz * GATE_ACROSS.z;
  if (rampAlong >= 0 && rampAlong <= LAUNCH.length && Math.abs(rampAcross) <= LAUNCH.width / 2) {
    const h = LAUNCH.base + LAUNCH.height * (rampAlong / LAUNCH.length) ** 2;
    if (h <= ceiling) height = Math.max(height, h);
  }

  const mx = x - MILL.x, mz = z - MILL.z;
  if (polygonRadius(mx, mz, 36) <= 9 && ceiling >= 0.35) height = Math.max(height, 0.35);
  if (ceiling >= MILL_APRON.top && (polygonRadius(mx, mz, 16) <= 6.2 || inCircle(x, z, MILL_APRON.x, MILL_APRON.z, MILL_APRON.radius))) {
    height = Math.max(height, MILL_APRON.top);
  }

  const lx = yardX(x, z), lz = yardZ(x, z);
  if (lz >= -0.5 && lz <= YARD.length + 0.5 && lx >= 0 && lx <= YARD.radius + YARD.deck) {
    const h = TERRACE_Y + yardRise(lx);
    if (h <= ceiling) height = Math.max(height, h);
  }

  const cx = x - CORE.x, cz = z - CORE.z;
  if (polygonRadius(cx, cz, 48) <= 22 && ceiling >= 0.35) height = Math.max(height, 0.35);
  for (const [w, d, h] of CORE_STEPS) {
    if (Math.abs(cx) <= w / 2 && Math.abs(cz) <= d / 2 && h <= ceiling) height = Math.max(height, h);
  }
  for (const a of AQUEDUCTS) {
    const ax = x - a.from.x, az = z - a.from.z;
    const u = ax * a.dir.x + az * a.dir.z;
    const w = az * a.dir.x - ax * a.dir.z;
    if (u >= -0.2 && u <= a.length + 0.2 && Math.abs(w) <= 1.35 && a.top <= ceiling) height = Math.max(height, a.top);
  }
  return height;
}

const RIDER_RADIUS = 0.58;
const LIMIT = 135;
function clipVelocity(vel: Vector3, nx: number, nz: number) {
  const dot = vel.x * nx + vel.z * nz;
  if (dot < 0) { vel.x -= dot * nx; vel.z -= dot * nz; }
}
function circlePush(pos: Vector3, vel: Vector3, x: number, z: number, radius: number) {
  const dx = pos.x - x, dz = pos.z - z, dist = Math.hypot(dx, dz), r = radius + RIDER_RADIUS;
  if (dist >= r) return;
  const nx = dist > 1e-6 ? dx / dist : 1, nz = dist > 1e-6 ? dz / dist : 0;
  pos.x = x + nx * r;
  pos.z = z + nz * r;
  clipVelocity(vel, nx, nz);
}
/** Resolve expanded XZ box in an orthogonal basis (ux,uz), (-uz,ux). */
function boxPush(pos: Vector3, vel: Vector3, x: number, z: number, width: number, depth: number, ux = 1, uz = 0) {
  const dx = pos.x - x, dz = pos.z - z;
  const u = dx * ux + dz * uz, v = -dx * uz + dz * ux;
  const du = width / 2 + RIDER_RADIUS - Math.abs(u), dv = depth / 2 + RIDER_RADIUS - Math.abs(v);
  if (du <= 0 || dv <= 0) return;
  const sign = (du < dv ? u : v) < 0 ? -1 : 1;
  const nx = sign * (du < dv ? ux : -uz), nz = sign * (du < dv ? uz : ux);
  pos.x += nx * Math.min(du, dv);
  pos.z += nz * Math.min(du, dv);
  clipVelocity(vel, nx, nz);
}

export function resolveWorldCollisions(pos: Vector3, vel: Vector3) {
  if (pos.y < 19 && pos.y + 2 > 1.6) circlePush(pos, vel, MILL.x, MILL.z, 3.55);
  if (pos.y < 8.2) {
    for (const side of [-1, 1]) {
      const offset = side * 4.2;
      const x = GATE.x + GATE_ACROSS.x * offset, z = GATE.z + GATE_ACROSS.z * offset;
      const footing = pos.y < 0.58;
      boxPush(pos, vel, x, z, footing ? 3.2 : 2.2, footing ? 2.6 : 1.7, GATE_ACROSS.x, GATE_ACROSS.z);
    }
  }
  if (pos.y < 29.6 && pos.y + 2 > 3.15) boxPush(pos, vel, CORE.x, CORE.z + 0.12, 14.9, 6.64);

  // Push back from the deck's back and end caps, not from the curved riding face.
  if (pos.y < TERRACE_Y + YARD.radius + YARD.coping - 0.45) {
    const r = YARD.radius, length = YARD.length;
    const localX = yardX(pos.x, pos.z), localZ = yardZ(pos.x, pos.z);
    if (localX >= r - 0.15 && localX <= r + YARD.deck + RIDER_RADIUS && (localX > r + YARD.deck - 0.7 || localZ < 0.1 || localZ > length - 0.1)) {
      const center = yardToWorld(r + YARD.deck / 2, length / 2);
      boxPush(pos, vel, center.x, center.z, YARD.deck, length + 1, cosYard, -sinYard);
    }
  }

  // Keep the arch openings skimmable but the stone piers solid. A rider on top is unaffected.
  for (const { from, dir, length, archCount, pierWidth } of AQUEDUCTS) {
    const dx = pos.x - from.x, dz = pos.z - from.z;
    const along = dx * dir.x + dz * dir.z;
    const across = -dx * dir.z + dz * dir.x;
    if (pos.y >= 5.9 || along < -RIDER_RADIUS || along > length + RIDER_RADIUS || Math.abs(across) > 1.1 + RIDER_RADIUS) continue;
    const span = pierWidth + 4.4;
    const i = MathUtils.clamp(Math.round((along - pierWidth / 2) / span), 0, archCount);
    const center = i * span + pierWidth / 2;
    boxPush(pos, vel, from.x + dir.x * center, from.z + dir.z * center, pierWidth, 2.2, dir.x, dir.z);
  }

  const dist = Math.hypot(pos.x, pos.z);
  if (dist < LIMIT - 12) return;
  const nx = pos.x / dist, nz = pos.z / dist;
  const outward = Math.max(0, vel.x * nx + vel.z * nz);
  const damping = MathUtils.smoothstep(dist, LIMIT - 12, LIMIT) * outward * 0.16;
  vel.x -= nx * damping;
  vel.z -= nz * damping;
  if (dist > LIMIT) {
    pos.x = nx * LIMIT;
    pos.z = nz * LIMIT;
    clipVelocity(vel, -nx, -nz);
  }
}
