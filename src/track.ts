import { CatmullRomCurve3, MathUtils, Vector3 } from 'three';
import type { BoostPadItem, GateSpec, OrbItem, ProcessorMeta, SweeperItem } from './types';
import { buildCourseGates } from './xlayer/tapeout';

export const TRACK_LENGTH = 560;
export const HALF_WIDTH = 4.5;
export const GAP_START = 252;
export const GAP_END = 276;
export const RELAY_S = 262;
export const MAX_LATERAL = HALF_WIDTH + 1.5;
export const HOVER_HEIGHT = 0.32;
const SEGMENTS = TRACK_LENGTH * 4;
const clampS = (s: number) => MathUtils.clamp(s, 0, TRACK_LENGTH);
const rampLiftAt = (s: number) => {
  if (s < 241 || s >= GAP_END) return 0;
  if (s <= GAP_START) return 1.45 * ((s - 241) / (GAP_START - 241)) ** 2;
  return 1.45 * (1 - MathUtils.smoothstep(s, GAP_START, GAP_END));
};

export interface TrackSample {
  pos: Vector3; tangent: Vector3; right: Vector3; bankRad: number; pitchRad: number; inGap: boolean; rampLift: number;
}
export interface TrackProjection {
  s: number; lateral: number; trackY: number; pitchRad: number; bankRad: number; inGap: boolean; onDeck: boolean;
}

/** Physical track coordinates: s = centreline arc distance, lateral = horizontal metres to rider's right. */
export class SiliconTrack {
  readonly processorSeed: number;
  readonly gates: GateSpec[];
  readonly orbs: OrbItem[] = [];
  readonly boosts: BoostPadItem[] = [
    { id: 0, s: 125, lateral: -1.5, length: 5 }, { id: 1, s: 240, lateral: 0, length: 6 }, { id: 2, s: 375, lateral: 1.7, length: 5 },
  ];
  readonly sweepers: SweeperItem[] = [155, 225, 355, 470].map((s, id) => ({ id, s, height: 1.04, speed: 2.1 + id * 0.32, phaseOffset: 1.73 * id }));
  /** Landing target starts at 274; the solid deck resumes at 276. */
  readonly jumpArc = { launchS: 250, landS: 274 };
  private readonly points: Vector3[];

  constructor(readonly processor: ProcessorMeta) {
    this.processorSeed = processor.id === 'fabx' ? 0 : processor.id;
    const seed = this.processorSeed * 1.618;
    // Ends and launch approach are anchored; variation lives on the broad sweeps.
    const knots = [
      [0, 2.8, 276], [0, 3, 245], [-24, 4.6, 199], [-31, 5.6, 146],
      [0, 4.5, 91], [19, 5.9, 45], [21, 6.7, 11], [17, 6.6, -23], [9, 5.1, -56],
      [-22, 7.8, -101], [-23, 10.2, -146], [12, 7.6, -181], [11, 5.2, -200],
      [0, 3.6, -226], [0, 3.6, -245], [0, 3.6, -260],
    ];
    const curveAt = (scale: number) => {
      const curve = new CatmullRomCurve3(knots.map(([x, y, z], i) => {
        const vary = i > 1 && i < 13 && i !== 6 && i !== 7;
        return new Vector3((x + (vary ? 1.35 * Math.sin(seed + i * 2.41) : 0)) * scale,
          y + (vary ? 0.15 * Math.cos(seed + i) : 0), z);
      }));
      curve.arcLengthDivisions = SEGMENTS;
      return curve;
    };
    const pointsAt = (scale: number, count: number) => {
      const curve = curveAt(scale), points = [];
      for (let i = 0; i <= count; i++) {
        const u = i / count, p = curve.getPointAt(u);
        p.y += rampLiftAt(u * TRACK_LENGTH);
        points.push(p);
      }
      return points;
    };
    const lengthOf = (points: Vector3[]) => points.reduce((sum, p, i) => sum + (i ? p.distanceTo(points[i - 1]) : 0), 0);
    let low = 0, high = 1.5;
    for (let i = 0; i < 15; i++) {
      const scale = (low + high) * 0.5;
      if (lengthOf(pointsAt(scale, TRACK_LENGTH)) < TRACK_LENGTH) low = scale;
      else high = scale;
    }
    const raw = pointsAt((low + high) * 0.5, SEGMENTS);
    const cumulative = raw.map(() => 0);
    for (let i = 1; i <= SEGMENTS; i++) cumulative[i] = cumulative[i - 1] + raw[i].distanceTo(raw[i - 1]);
    let cursor = 1;
    this.points = raw.map((_, i) => {
      const distance = cumulative[SEGMENTS] * i / SEGMENTS;
      while (cumulative[cursor] < distance && cursor < SEGMENTS) cursor++;
      return raw[cursor - 1].clone().lerp(raw[cursor], (distance - cumulative[cursor - 1]) / (cumulative[cursor] - cumulative[cursor - 1]));
    });
    this.gates = buildCourseGates(processor);
    this.populateOrbs();
  }

  private center(s: number, result: Vector3) {
    const i = clampS(s) * SEGMENTS / TRACK_LENGTH, lo = Math.floor(i);
    return result.copy(this.points[lo]).lerp(this.points[Math.min(SEGMENTS, lo + 1)], i - lo);
  }
  sample(s: number, target?: TrackSample): TrackSample {
    const result = target ?? { pos: new Vector3(), tangent: new Vector3(), right: new Vector3(), bankRad: 0, pitchRad: 0, inGap: false, rampLift: 0 };
    const { pos, tangent, right } = result;
    const index = clampS(s) * SEGMENTS / TRACK_LENGTH, i = Math.round(index);
    const a = this.points[Math.max(0, i - 2)], b = this.points[Math.min(SEGMENTS, i + 2)];
    this.center(s, pos);
    tangent.subVectors(b, a).normalize();
    right.set(-tangent.z, 0, tangent.x).normalize();
    const prev = this.points[Math.max(0, i - 20)], next = this.points[Math.min(SEGMENTS, i + 20)];
    const bend = (b.x - a.x) * (next.z - prev.z) - (b.z - a.z) * (next.x - prev.x);
    result.bankRad = MathUtils.clamp(bend * 0.15, -0.10, 0.10) + 0.042 * Math.sin(s * 0.047 + this.processorSeed) * Math.sin(Math.PI * clampS(s) / TRACK_LENGTH);
    result.pitchRad = Math.asin(tangent.y);
    result.inGap = s > GAP_START && s < GAP_END;
    result.rampLift = rampLiftAt(s);
    return result;
  }

  surfacePoint(s: number, lateral: number, height = 0, result = new Vector3(), frame = this.sample(s)) {
    result.copy(frame.pos).addScaledVector(frame.right, lateral);
    result.y += Math.tan(frame.bankRad) * lateral + height;
    return result;
  }

  /** Project against the local centreline in XZ; airborne height must not pull the nearest s uphill. */
  project(worldPos: Vector3, approxS: number): TrackProjection {
    let closest = clampS(approxS), best = Infinity;
    const start = Math.max(0, Math.floor((approxS - 32) * SEGMENTS / TRACK_LENGTH));
    const end = Math.min(SEGMENTS, Math.ceil((approxS + 32) * SEGMENTS / TRACK_LENGTH));
    for (let i = start; i < end; i++) {
      const a = this.points[i], b = this.points[i + 1], dx = b.x - a.x, dz = b.z - a.z;
      const u = MathUtils.clamp(((worldPos.x - a.x) * dx + (worldPos.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
      const distance = (a.x + u * dx - worldPos.x) ** 2 + (a.z + u * dz - worldPos.z) ** 2;
      if (distance < best) { best = distance; closest = (i + u) * TRACK_LENGTH / SEGMENTS; }
    }
    const frame = this.sample(closest);
    const lateral = (worldPos.x - frame.pos.x) * frame.right.x + (worldPos.z - frame.pos.z) * frame.right.z;
    return { s: closest, lateral, trackY: frame.pos.y + Math.tan(frame.bankRad) * lateral, pitchRad: frame.pitchRad,
      bankRad: frame.bankRad, inGap: frame.inGap, onDeck: !frame.inGap && Math.abs(lateral) <= HALF_WIDTH };
  }

  private populateOrbs() {
    const anchors: [number, number][] = [[0, 0], [35, 1.4], [63, -0.5], [113, -1.5], [147, 0.25], [166, -1.8],
      [214, 0.7], [234, 0], [280, 0], [337, 1.7], [367, 1.7], [403, -0.9], [450, -1.7], [491, 1.4], [560, 0]];
    for (const gate of this.gates) {
      const offset = gate.lanes.find(l => l.isCorrect)?.offset ?? 0;
      anchors.push([gate.s - 17, offset], [gate.s + 3, offset]);
    }
    anchors.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < 60; i++) {
      const s = 10 + i * 9.14;
      const upper = anchors.findIndex(([at]) => at > s);
      const [a, l] = anchors[upper - 1], [b, r] = anchors[upper];
      const lateral = MathUtils.lerp(l, r, MathUtils.smoothstep(s, a, b));
      const heightOffset = s >= 247 && s < 281 ? 0.85 + 2.7 * Math.sin(Math.PI * (s - 247) / 34) : 0.71 + (i % 9 >= 6 ? 0.53 : 0);
      this.orbs.push({ id: i, s, lateral, heightOffset, bitValue: i % 3 === 0 ? 0 : 1, collected: false });
    }
  }
}

/** Shared between gameplay and art; time is the simulation clock, not wall time. */
export function sampleSweeper(item: SweeperItem, time: number) {
  const wave = time * item.speed + item.phaseOffset;
  return { lateral: Math.sin(wave * 0.73) * 0.8, height: item.height + Math.sin(wave) * 0.56, halfSpan: 4.9 };
}
