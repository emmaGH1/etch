import { boxBounds, sampleMovingPlatform } from './levels';
import { FORMS, type BreakableDef, type ChipPerkId, type LevelDef, type PlayerForm, type WorldDynamicState } from './types';

export const FIXED_STEP = 1 / 120;
const COYOTE = .16, BUFFER = .16, EPSILON = .0001, DOUBLE_JUMP_VY = 11.6, FLIP_DUR = .42;
type Point = { x: number; y: number; z: number };
type Position = [number, number, number];

/** The simulation origin is at PIP's feet. */
export interface PlayerSim extends Point {
  vx: number; vy: number; vz: number;
  yaw: number; camYaw: number; camPitch: number; camDist: number; form: PlayerForm;
  grounded: boolean; groundObjId: string | null; lastMovingPos: Point | null;
  coyote: number; jumpBuffer: number; airJumpsLeft: number; flipTimer: number; turnRate: number;
  slamming: boolean; inUpdraft: boolean;
  squish: number; leverHoldTime: number; shadowY: number; shadowScale: number; respawnFlash: number;
  checkpoint: Position;
  leverHoldId?: string;
  spaceHeld?: boolean;
  springing?: boolean;
}

export interface PhysicsInput {
  /** Positive x = right; positive y = forward. */
  x: number; y: number;
  jumpPressed?: boolean;
  jumpReleased?: boolean;
  spaceHeld?: boolean;
}

export type PhysicsEvent = { position: Position } & (
  { type: 'jump' | 'doubleJump' | 'mantle' | 'slam' | 'land' | 'blocked-unpuddle' }
  | { type: 'form'; form: PlayerForm }
  | { type: 'break' | 'lever' | 'spring'; id: string }
  | { type: 'splash'; hazard: LevelDef['hazardType'] }
);
type PhysicsSignal = (event: PhysicsEvent) => void;
const ignoreEvent: PhysicsSignal = () => {};

type Collider = ReturnType<typeof boxBounds> & { id: string; moving?: boolean; breakable?: boolean; overhead?: boolean; previousY?: number };
type PreviousMotion = { time: number; tilt: Readonly<Record<string, number>> };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const approach = (value: number, target: number, maxDelta: number) => value + clamp(target - value, -maxDelta, maxDelta);
const distanceXZ = (x: number, z: number, other: { x: number; z: number }) => Math.hypot(x - other.x, z - other.z);

function bounds(id: string, x: number, y: number, z: number, w: number, h: number, d: number): Collider {
  return { id, x, y, z, minX: x - w / 2, maxX: x + w / 2, minY: y - h / 2, maxY: y + h / 2, minZ: z - d / 2, maxZ: z + d / 2 };
}

function activeColliders(level: LevelDef, dyn: WorldDynamicState, overhead: boolean, previous?: PreviousMotion): Collider[] {
  const parts: Collider[] = [];
  for (const box of level.solids) {
    if (box.activeWhenLever && !box.activeSlide && !dyn.leversFlipped[box.activeWhenLever]) continue;
    const tilt = box.activeWhenLever ? (dyn.leverTilt[box.activeWhenLever] ?? 0) : 0;
    const prevTilt = box.activeWhenLever ? (previous?.tilt[box.activeWhenLever] ?? tilt) : 0;
    parts.push({ ...boxBounds(box, tilt), id: box.id, moving: !!box.activeSlide, previousY: box.y + prevTilt * (box.activeSlide?.[1] ?? 0) });
  }
  const p = { x: 0, y: 0, z: 0 }, prior = { x: 0, y: 0, z: 0 };
  for (const def of level.movingPlatforms) {
    sampleMovingPlatform(def, dyn.simTime, p);
    if (previous) sampleMovingPlatform(def, previous.time, prior);
    parts.push({ ...bounds(def.id, p.x, p.y, p.z, def.w, def.h, def.d), moving: true, previousY: previous ? prior.y : p.y });
  }
  for (const b of level.breakables) {
    if (!dyn.breakablesBroken[b.id]) parts.push({ ...bounds(b.id, b.x, b.y, b.z, b.w, b.h, b.d), breakable: true });
  }
  if (overhead) {
    for (const b of level.lowBars) {
      parts.push({ ...bounds(b.id, b.x, b.y + b.clearance + b.barHeight / 2, b.z, b.w, b.barHeight, b.d), overhead: true });
    }
  }
  return parts;
}

function distanceToXZ(x: number, z: number, b: Collider) {
  return Math.hypot(x - clamp(x, b.minX, b.maxX), z - clamp(z, b.minZ, b.maxZ));
}
function overlapsXZ(x: number, z: number, r: number, b: Collider) {
  return distanceToXZ(x, z, b) < r - EPSILON;
}
function overlapsY(y: number, height: number, b: Collider) {
  return y < b.maxY - EPSILON && y + height > b.minY + EPSILON;
}

export function canUnpuddleAt(x: number, y: number, z: number, level: LevelDef, dyn: WorldDynamicState): boolean {
  const spark = FORMS.SPARK;
  return !activeColliders(level, dyn, true).some(b => overlapsY(y, spark.height, b) && overlapsXZ(x, z, spark.radius, b));
}

function shadow(x: number, y: number, z: number, level: LevelDef, colliders: readonly Collider[]) {
  let floor = level.hazardY + .05;
  for (const b of colliders) {
    if (!b.overhead && b.maxY <= y + .15 && b.maxY > floor && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) floor = b.maxY;
  }
  return { y: floor, scale: clamp(1.05 - Math.max(0, y - floor) * .095, .28, 1.05) };
}

export function raycastShadowY(x: number, y: number, z: number, level: LevelDef, dyn: WorldDynamicState): { y: number; scale: number } {
  return shadow(x, y, z, level, activeColliders(level, dyn, false));
}

export function createPlayerSim(level: LevelDef, dyn: WorldDynamicState, form: PlayerForm = 'SPARK'): PlayerSim {
  const sim: PlayerSim = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: Math.PI, camYaw: 0, camPitch: .36, camDist: 6.3, form,
    grounded: false, groundObjId: null, lastMovingPos: null, coyote: 0, jumpBuffer: 0, airJumpsLeft: 1, flipTimer: 0, turnRate: 0,
    slamming: false, inUpdraft: false, squish: 1, leverHoldTime: 0, shadowY: 0, shadowScale: 1,
    respawnFlash: 0, checkpoint: [...level.spawn],
  };
  placePlayer(sim, level, dyn, level.spawn);
  return sim;
}

export function placePlayer(sim: PlayerSim, level: LevelDef, dyn: WorldDynamicState, position: readonly [number, number, number]): void {
  [sim.x, sim.y, sim.z] = position;
  sim.vx = sim.vy = sim.vz = sim.coyote = sim.jumpBuffer = sim.leverHoldTime = sim.respawnFlash = sim.flipTimer = sim.turnRate = 0;
  sim.airJumpsLeft = 1;
  sim.slamming = sim.inUpdraft = sim.spaceHeld = sim.springing = false;
  sim.leverHoldId = undefined;
  sim.squish = 1;
  const colliders = activeColliders(level, dyn, true);
  const floor = colliders.find(b => Math.abs(b.maxY - sim.y) < EPSILON && overlapsXZ(sim.x, sim.z, FORMS[sim.form].radius, b));
  setSupport(sim, floor);
  const cast = shadow(sim.x, sim.y, sim.z, level, colliders);
  sim.shadowY = cast.y;
  sim.shadowScale = cast.scale;
}

function setSupport(sim: PlayerSim, floor?: Collider) {
  sim.grounded = !!floor;
  sim.groundObjId = floor?.id ?? null;
  sim.lastMovingPos = floor?.moving ? { x: floor.x, y: floor.y, z: floor.z } : null;
}

function verticalSweep(from: number, to: number, x: number, z: number, height: number, radius: number, parts: readonly Collider[], carriedId: string | null) {
  let floor: Collider | undefined;
  let ceiling: Collider | undefined;
  for (const b of parts) {
    if (!overlapsXZ(x, z, radius, b)) continue;
    // For other moving decks, sweep against their relative motion as they cross PIP's feet or head.
    // The deck carrying PIP has already applied its delta and is in the same reference frame.
    const dY = b.id !== carriedId && b.previousY !== undefined ? b.previousY - b.y : 0;
    if (from >= b.maxY + dY - EPSILON && to <= b.maxY && (!floor || b.maxY > floor.maxY)) floor = b;
    if (from + height <= b.minY + dY + EPSILON && to + height > b.minY && (!ceiling || b.minY < ceiling.minY)) ceiling = b;
  }
  return { floor, ceiling, y: floor?.maxY ?? (ceiling ? ceiling.minY - height : to) };
}

// The horizontal section is a circle, not an inflated square; diagonal ledges and corners slide cleanly.
function resolveSides(sim: PlayerSim, height: number, radius: number, parts: readonly Collider[]) {
  for (let pass = 0; pass < 6; pass++) {
    let moved = false;
    for (const b of parts) {
      if (!overlapsY(sim.y, height, b)) continue;
      const dx = sim.x - clamp(sim.x, b.minX, b.maxX), dz = sim.z - clamp(sim.z, b.minZ, b.maxZ);
      const distance = Math.hypot(dx, dz);
      if (distance >= radius - EPSILON) continue;
      let nx: number, nz: number, depth: number;
      if (distance > EPSILON) { nx = dx / distance; nz = dz / distance; depth = radius - distance; }
      else {
        const left = sim.x - b.minX, right = b.maxX - sim.x, front = sim.z - b.minZ, back = b.maxZ - sim.z;
        const nearest = Math.min(left, right, front, back);
        [nx, nz] = nearest === left ? [-1, 0] : nearest === right ? [1, 0] : nearest === front ? [0, -1] : [0, 1];
        depth = radius + nearest;
      }
      sim.x += nx * (depth + EPSILON);
      sim.z += nz * (depth + EPSILON);
      const inward = sim.vx * nx + sim.vz * nz;
      if (inward < 0) { sim.vx -= nx * inward; sim.vz -= nz * inward; }
      moved = true;
    }
    if (!moved) break;
  }
}

function flipLever(id: string, position: Position, dyn: WorldDynamicState, emit: PhysicsSignal) {
  if (dyn.leversFlipped[id]) return;
  dyn.leversFlipped[id] = true;
  emit({ type: 'lever', id, position });
}

function breakProp(prop: BreakableDef, level: LevelDef, dyn: WorldDynamicState, emit: PhysicsSignal) {
  if (dyn.breakablesBroken[prop.id]) return;
  dyn.breakablesBroken[prop.id] = true;
  emit({ type: 'break', id: prop.id, position: [prop.x, prop.y, prop.z] });
  for (const lever of level.levers) {
    if (distanceXZ(prop.x, prop.z, lever) <= 2.4 + lever.radius && Math.abs(prop.y - lever.y) < 2.4) {
      flipLever(lever.id, [lever.x, lever.y, lever.z], dyn, emit);
    }
  }
}

/** Advances one fixed simulation step. Input edges should be consumed by the caller after the step. */
export function stepPhysics(sim: PlayerSim, level: LevelDef, dyn: WorldDynamicState, input: PhysicsInput, dt = FIXED_STEP, emit: PhysicsSignal = ignoreEvent, perk?: ChipPerkId): void {
  const previous = { time: dyn.simTime, tilt: { ...dyn.leverTilt } };
  dyn.simTime += dt;
  for (const lever of level.levers) {
    const tilt = dyn.leverTilt[lever.id] ?? 0;
    if (dyn.leversFlipped[lever.id]) dyn.leverTilt[lever.id] = approach(tilt, 1, dt * 1.9);
  }
  let parts = activeColliders(level, dyn, true, previous);
  const carriedId = sim.grounded && sim.lastMovingPos ? sim.groundObjId : null;

  if (sim.grounded && sim.lastMovingPos) {
    const next = parts.find(b => b.id === sim.groundObjId);
    if (next) {
      sim.x += next.x - sim.lastMovingPos.x;
      sim.y += next.y - sim.lastMovingPos.y;
      sim.z += next.z - sim.lastMovingPos.z;
    } else setSupport(sim);
  }

  const wasGrounded = sim.grounded;
  sim.coyote = sim.grounded ? COYOTE : Math.max(0, sim.coyote - dt);
  sim.jumpBuffer = input.jumpPressed ? BUFFER : Math.max(0, sim.jumpBuffer - dt);
  sim.flipTimer = Math.max(0, sim.flipTimer - dt);
  sim.squish += (1 - sim.squish) * (1 - Math.exp(-13 * dt));
  sim.respawnFlash = Math.max(0, sim.respawnFlash - dt);
  const position = (): Position => [sim.x, sim.y, sim.z];
  const released = input.jumpReleased || (sim.spaceHeld && input.spaceHeld === false);
  if (input.spaceHeld !== undefined) sim.spaceHeld = input.spaceHeld;

  let jump = false;
  if (input.jumpPressed && sim.form === 'FLOW') {
    sim.jumpBuffer = 0;
    if (canUnpuddleAt(sim.x, sim.y, sim.z, level, dyn)) {
      const canGroundJump = sim.grounded || sim.coyote > 0;
      if (canGroundJump) {
        sim.form = 'SPARK';
        emit({ type: 'form', form: sim.form, position: position() });
        jump = true;
      } else if (sim.airJumpsLeft > 0) {
        sim.form = 'SPARK';
        emit({ type: 'form', form: sim.form, position: position() });
        sim.airJumpsLeft = 0;
        sim.slamming = sim.springing = false;
        setSupport(sim);
        sim.vy = DOUBLE_JUMP_VY;
        sim.squish = 1.24;
        sim.flipTimer = FLIP_DUR;
        emit({ type: 'doubleJump', position: position() });
      }
    } else emit({ type: 'blocked-unpuddle', position: position() });
  } else if (input.jumpPressed && !sim.grounded && sim.coyote <= 0) {
    if (sim.form === 'DIE' && !sim.slamming) {
      sim.jumpBuffer = 0;
      sim.slamming = true;
      sim.springing = false;
      sim.vy = -26;
      sim.squish = 1.18;
      emit({ type: 'slam', position: position() });
    } else if (sim.form === 'SPARK' && sim.airJumpsLeft > 0) {
      sim.jumpBuffer = 0;
      sim.airJumpsLeft = 0;
      sim.slamming = sim.springing = false;
      sim.vy = DOUBLE_JUMP_VY;
      sim.squish = 1.24;
      sim.flipTimer = FLIP_DUR;
      emit({ type: 'doubleJump', position: position() });
    } else if (sim.form === 'CLOCK' && sim.airJumpsLeft > 0) {
      sim.jumpBuffer = 0;
      sim.airJumpsLeft = 0;
      sim.slamming = sim.springing = false;
      sim.vy = perk === 'overdrive' ? 9.6 : 8.4;
      sim.squish = 1.18;
      emit({ type: 'doubleJump', position: position() });
    }
  } else if (sim.jumpBuffer > 0 && sim.coyote > 0) jump = true;
  if (jump) {
    sim.jumpBuffer = sim.coyote = 0;
    sim.airJumpsLeft = 1;
    sim.slamming = sim.springing = false;
    setSupport(sim);
    sim.vy = FORMS[sim.form].jumpVy;
    sim.squish = 1.14;
    emit({ type: 'jump', position: position() });
  }
  // Keep double-jump arcs punchy on fast taps; apply variable cut cleanly on standard hops.
  if (released && !input.jumpPressed && sim.vy > 0 && !sim.inUpdraft && !sim.springing && sim.flipTimer <= FLIP_DUR - .08) sim.vy *= .52;

  const form = FORMS[sim.form];
  const moveSpeed = form.speed * (perk === 'turbo' ? 1.12 : 1);
  const magnitude = Math.hypot(input.x, input.y);
  const inputScale = 1 / Math.max(1, magnitude);
  const desiredX = moveSpeed * inputScale * (Math.cos(sim.camYaw) * input.x - Math.sin(sim.camYaw) * input.y);
  const desiredZ = moveSpeed * inputScale * (-Math.sin(sim.camYaw) * input.x - Math.cos(sim.camYaw) * input.y);
  const dvX = desiredX - sim.vx, dvZ = desiredZ - sim.vz;
  const reversing = sim.vx * desiredX + sim.vz * desiredZ < 0;
  const acceleration = wasGrounded ? (magnitude > .001 ? (reversing ? 68 : 48) : 52) : (magnitude > .001 ? 32 : 5.5);
  const accelerationScale = Math.min(1, acceleration * dt / (Math.hypot(dvX, dvZ) || 1));
  sim.vx += dvX * accelerationScale;
  sim.vz += dvZ * accelerationScale;
  const horizontalSpeed = Math.hypot(sim.vx, sim.vz);
  if (horizontalSpeed > .18) {
    // PIP's front face sits at local +Z, so velocity facing aligns +Z with (vx, vz).
    const targetYaw = Math.atan2(sim.vx, sim.vz);
    const delta = Math.atan2(Math.sin(targetYaw - sim.yaw), Math.cos(targetYaw - sim.yaw));
    const stepYaw = delta * (1 - Math.exp(-15 * dt));
    sim.yaw = Math.atan2(Math.sin(sim.yaw + stepYaw), Math.cos(sim.yaw + stepYaw));
    const instRate = stepYaw / Math.max(1e-4, dt);
    sim.turnRate += (instRate - sim.turnRate) * (1 - Math.exp(-14 * dt));
  } else {
    sim.turnRate *= Math.exp(-12 * dt);
  }

  const lift = sim.form === 'CLOCK' && level.updrafts.find(u =>
    (!u.requiresBreakableId || dyn.breakablesBroken[u.requiresBreakableId]) && (!u.requiresLeverId || dyn.leversFlipped[u.requiresLeverId]) &&
    sim.y >= u.minY - .12 && sim.y <= u.maxY + EPSILON && distanceXZ(sim.x, sim.z, u) <= u.radius);
  sim.inUpdraft = !!lift;
  if (lift) {
    sim.airJumpsLeft = 1;
    const targetLift = lift.liftSpeed * (perk === 'overdrive' ? 1.2 : 1);
    sim.vy += (targetLift - sim.vy) * (1 - Math.exp(-9 * dt));
  } else {
    const apexHang = !sim.grounded && !sim.slamming && Math.abs(sim.vy) < 1.9 ? .62 : 1;
    sim.vy = Math.max(-form.maxFall, sim.vy - form.gravity * apexHang * dt);
  }

  const oldY = sim.y, oldX = sim.x, oldZ = sim.z;
  const nextX = oldX + sim.vx * dt, nextZ = oldZ + sim.vz * dt;
  let nextY = oldY + sim.vy * dt;
  // A light overshoot is avoided so the jet can support a stationary player at its lip.
  if (lift && sim.vy > 0 && nextY >= lift.maxY) { nextY = lift.maxY; sim.vy = 0; }
  const impactVy = sim.vy;
  const heavy = sim.form === 'DIE';
  const breakBeforeSweep = heavy && (sim.slamming || impactVy < -10 || horizontalSpeed > 2.5);
  if (breakBeforeSweep) {
    for (const prop of level.breakables) {
      if (dyn.breakablesBroken[prop.id]) continue;
      const b = parts.find(part => part.id === prop.id)!;
      const dxz = distanceToXZ(nextX, nextZ, b);
      const dy = Math.max(b.minY - (nextY + form.height), nextY - b.maxY, 0);
      const slamClose = sim.slamming && Math.hypot(dxz, dy) <= 2.4;
      const hardLand = impactVy < -10 && oldY >= b.maxY - EPSILON && nextY <= b.maxY && dxz < form.radius;
      const bump = horizontalSpeed > 2.5 && dxz < form.radius && overlapsY(nextY, form.height, b);
      if (slamClose || hardLand || bump) breakProp(prop, level, dyn, emit);
    }
    parts = parts.filter(b => !b.breakable || !dyn.breakablesBroken[b.id]);
  }

  const sweep = verticalSweep(oldY, nextY, nextX, nextZ, form.height, form.radius, parts, carriedId);
  sim.x = nextX;
  sim.y = sweep.y;
  sim.z = nextZ;
  if (wasGrounded) {
    let stepY = sim.y;
    for (const b of parts) {
      if (b.overhead || b.breakable || b.maxY <= stepY + EPSILON || b.maxY - sim.y > .42) continue;
      if (!overlapsXZ(sim.x, sim.z, form.radius, b)) continue;
      const blocked = parts.some(c => c !== b && c.maxY > b.maxY + EPSILON && overlapsY(b.maxY, form.height, c) && overlapsXZ(sim.x, sim.z, form.radius, c));
      if (!blocked) stepY = b.maxY;
    }
    if (stepY > sim.y) sim.y = stepY;
  } else if (sim.vy <= 4.8 && !sim.slamming && horizontalSpeed > 1) {
    // Generous 0.65m auto-mantle when catching an island lip mid-air.
    for (const b of parts) {
      if (b.overhead || b.breakable || b.maxY <= sim.y + .04 || b.maxY - sim.y > .65) continue;
      if (!overlapsXZ(sim.x, sim.z, form.radius, b)) continue;
      const blocked = parts.some(c => c !== b && c.maxY > b.maxY + EPSILON && overlapsY(b.maxY, form.height, c) && overlapsXZ(sim.x, sim.z, form.radius, c));
      if (blocked) continue;
      sim.y = b.maxY;
      sim.vy = Math.max(sim.vy, 2.6);
      sim.airJumpsLeft = 1;
      sim.squish = 1.16;
      emit({ type: 'mantle', position: position() });
      break;
    }
  }
  resolveSides(sim, form.height, form.radius, parts);
  // A side wall can change the horizontal result at a ledge. Confirm the floor at the resolved position.
  const sweepFrom = Math.max(oldY, sim.y);
  const sweepTo = sim.y > oldY ? sim.y - .001 : nextY;
  const finalSweep = verticalSweep(sweepFrom, sweepTo, sim.x, sim.z, form.height, form.radius, parts, carriedId);
  if (finalSweep.y !== sim.y) {
    sim.y = finalSweep.y;
    resolveSides(sim, form.height, form.radius, parts);
  }
  const floor = finalSweep.floor && overlapsXZ(sim.x, sim.z, form.radius, finalSweep.floor) ? finalSweep.floor : undefined;
  setSupport(sim, floor);
  if (floor) sim.airJumpsLeft = 1;
  if (floor || finalSweep.ceiling) { sim.vy = 0; sim.springing = false; }
  if (floor) {
    const hardImpact = heavy && (sim.slamming || impactVy < -10);
    if (hardImpact) {
      for (const prop of level.breakables) {
        if (dyn.breakablesBroken[prop.id]) continue;
        const b = parts.find(part => part.id === prop.id)!;
        const dy = Math.max(b.minY - sim.y, sim.y - b.maxY, 0);
        if (Math.hypot(distanceToXZ(sim.x, sim.z, b), dy) <= 2.4) breakProp(prop, level, dyn, emit);
      }
      for (const lever of level.levers) {
        if (distanceXZ(sim.x, sim.z, lever) <= 2.4 + lever.radius && Math.abs(sim.y - lever.y) <= 1.25) {
          flipLever(lever.id, [lever.x, lever.y, lever.z], dyn, emit);
        }
      }
      if (!wasGrounded) sim.squish = .65;
      if (floor.breakable && dyn.breakablesBroken[floor.id]) setSupport(sim);
    }
    if (!wasGrounded && impactVy < -2.4) {
      if (!hardImpact) sim.squish = clamp(1 + impactVy * .018, .76, .96);
      emit({ type: 'land', position: position() });
    }
    sim.slamming = false;
  }

  const lever = heavy && sim.grounded && level.levers.find(l => !dyn.leversFlipped[l.id] &&
    Math.abs(sim.y - l.y) <= .6 && distanceXZ(sim.x, sim.z, l) <= l.radius + .3);
  if (lever) {
    if (sim.leverHoldId !== lever.id) sim.leverHoldTime = 0;
    sim.leverHoldId = lever.id;
    sim.leverHoldTime += dt;
    if (sim.leverHoldTime >= .18) flipLever(lever.id, [lever.x, lever.y, lever.z], dyn, emit);
  } else { sim.leverHoldTime = 0; sim.leverHoldId = undefined; }

  const spring = sim.grounded && level.springs.find(s => Math.abs(sim.y - s.y) < .18 && distanceXZ(sim.x, sim.z, s) <= s.radius);
  if (spring) {
    sim.vy = spring.boostVy;
    sim.springing = true;
    sim.airJumpsLeft = 1;
    sim.coyote = sim.jumpBuffer = 0;
    sim.squish = 1.23;
    setSupport(sim);
    emit({ type: 'spring', id: spring.id, position: [spring.x, spring.y, spring.z] });
  }

  if (sim.y < level.hazardY - .1) {
    emit({ type: 'splash', hazard: level.hazardType, position: [sim.x, level.hazardY, sim.z] });
    placePlayer(sim, level, dyn, sim.checkpoint);
    sim.respawnFlash = .65;
    return;
  }
  const cast = shadow(sim.x, sim.y, sim.z, level, parts.filter(b => !b.breakable || !dyn.breakablesBroken[b.id]));
  sim.shadowY = cast.y;
  sim.shadowScale = cast.scale;
}
