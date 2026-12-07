export type PlayerPhase = 'SIGNAL' | 'GROUND' | 'CLOCK';
export type PlayerForm = 'SPARK' | 'DIE' | 'FLOW' | 'CLOCK';
export type GameScreen = 'title' | 'playing' | 'stage-clear' | 'victory';
export type ConsensusMode = '2/2' | '1/2' | 'OFFLINE';
export type CircuitMethod = 'eval' | 'step';
export type StageTheme = 'reef' | 'sluice' | 'windmill' | 'foundry' | 'core';

export const PHASES = {
  SIGNAL: { key: '1', bit: '1', color: '#b9ff39' },
  GROUND: { key: '2', bit: '0', color: '#ffcf73' },
  CLOCK: { key: '3', bit: '||', color: '#66fbd8' },
} as const satisfies Record<PlayerPhase, { key: string; bit: string; color: string }>;

export interface FormSpec {
  id: PlayerForm;
  phase: PlayerPhase;
  key: string;
  hintKey: string;
  label: string;
  verb: string;
  bit: string;
  color: string;
  radius: number;
  height: number;
  speed: number;
  jumpVy: number;
  gravity: number;
  maxFall: number;
}

export const FORMS: Record<PlayerForm, FormSpec> = {
  SPARK: {
    id: 'SPARK',
    phase: 'SIGNAL',
    key: '1',
    hintKey: '1',
    label: 'SPARK',
    verb: 'JUMP',
    bit: '1',
    color: '#b9ff39',
    radius: 0.44,
    height: 1.08,
    speed: 9.4,
    jumpVy: 12.8,
    gravity: 28,
    maxFall: 26,
  },
  DIE: {
    id: 'DIE',
    phase: 'GROUND',
    key: '2',
    hintKey: '2 / Q',
    label: 'DIE',
    verb: 'SLAM',
    bit: '0',
    color: '#ffcf73',
    radius: 0.46,
    height: 1.02,
    speed: 6.8,
    jumpVy: 9.2,
    gravity: 40,
    maxFall: 34,
  },
  FLOW: {
    id: 'FLOW',
    phase: 'GROUND',
    key: 'Shift',
    hintKey: 'SHIFT',
    label: 'FLOW',
    verb: 'SLIP',
    bit: '0',
    color: '#5ce1e6',
    radius: 0.42,
    height: 0.36,
    speed: 11.2,
    jumpVy: 11.4,
    gravity: 27,
    maxFall: 24,
  },
  CLOCK: {
    id: 'CLOCK',
    phase: 'CLOCK',
    key: '3',
    hintKey: '3 / E',
    label: 'CLOCK',
    verb: 'FLOAT',
    bit: '||',
    color: '#66fbd8',
    radius: 0.45,
    height: 1.06,
    speed: 8.0,
    jumpVy: 9.4,
    gravity: 11.5,
    maxFall: 3.3,
  },
};

export const FORM_ORDER: readonly PlayerForm[] = ['SPARK', 'DIE', 'FLOW', 'CLOCK'];

export function formToPhase(form: PlayerForm): PlayerPhase {
  return FORMS[form].phase;
}

export function phaseToDefaultForm(phase: PlayerPhase): PlayerForm {
  if (phase === 'SIGNAL') return 'SPARK';
  if (phase === 'CLOCK') return 'CLOCK';
  return 'DIE';
}

export interface ProcessorMeta {
  id: number | 'fabx';
  name: string;
  address: string;
  label: string;
  inputs: number;
  outputs: number;
  latches: number;
  gates: number;
  accentColor: string;
  isLiveLoaded: boolean;
  /** Some factory entries are initialized but have no circuit #1. */
  circuit1Available?: boolean;
}

export type ChipPerkId = 'overdrive' | 'magnet' | 'turbo';

export interface ChipPerk {
  id: ChipPerkId;
  name: string;
  tag: string;
  detail: string;
  color: string;
}

/** Derives a tangible gameplay perk directly from the active TapeOut chip's live hardware specs. */
export function getChipPerk(p: Pick<ProcessorMeta, 'latches' | 'gates'>): ChipPerk {
  if (p.latches > 0) {
    return {
      id: 'overdrive',
      name: 'CLOCK OVERDRIVE',
      tag: 'LATCH · +20% FLOAT',
      detail: 'Latched silicon boosts CLOCK thermal lift & air-puff +20%.',
      color: '#66fbd8',
    };
  }
  if (p.gates >= 20) {
    return {
      id: 'magnet',
      name: 'WIDE BUS MAGNET',
      tag: 'ALU · 2.4m MAGNET',
      detail: 'High-gate ALU pulls nearby unsealed Bit-Dew within 2.4m.',
      color: '#b9ff39',
    };
  }
  return {
    id: 'turbo',
    name: 'TURBO TRACE',
    tag: 'FAST · +12% SPEED',
    detail: 'Compact combinational trace boosts run & FLOW slip speed +12%.',
    color: '#ffcf73',
  };
}

export interface CircuitProofRecord {
  gateIndex: number;
  zoneName: string;
  gateLabel: string;
  method: CircuitMethod;
  processorName: string;
  processor: string;
  circuitId: number;
  inputHex: string;
  outputHex: string;
  /** For step(), preserve the actual arguments and resulting latch state for replay. */
  stateHex?: string;
  nextStateHex?: string;
  passed: boolean;
  multiplier: number;
  blockNumber: number;
  latencyMs: number;
  consensus: ConsensusMode;
  rpcUrls: string[];
  error?: string;
  hint?: string;
  timestamp: number;
}

export interface GateLane {
  offset: number;
  width: number;
  phase: PlayerPhase;
  bitLabel: string;
  tag: string;
  isCorrect: boolean;
}

export interface GateSpec {
  index: number;
  s: number;
  name: string;
  title: string;
  subtitle: string;
  method: CircuitMethod;
  processor: string;
  processorName: string;
  circuitId: number;
  gatesCount: number;
  lanes: GateLane[];
  passed: boolean;
  blockedAt: number;
  /** Offered only after confirmed zero results; CLOCK can explicitly invoke the live relay XOR. */
  relayBypass?: boolean;
  lastProof?: CircuitProofRecord;
}

export interface BoxDef {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  role: 'stone' | 'grass' | 'wood' | 'copper' | 'obsidian' | 'sand' | 'brick';
  trim?: 'lime' | 'gold' | 'teal' | 'copper' | 'obsidian';
  /** Lever ID that reveals/moves this drawbridge or gate platform. */
  activeWhenLever?: string;
  /** Offset added smoothly as lever tilt moves 0 -> 1. */
  activeSlide?: [number, number, number];
}

export interface MovingPlatformDef {
  id: string;
  w: number;
  h: number;
  d: number;
  kind: 'windmill' | 'balloon' | 'ferry';
  motion: 'orbit' | 'bob' | 'pingpong';
  /** Base center for bob/pingpong or hub center for orbit. */
  x: number;
  y: number;
  z: number;
  radius?: number;
  angularSpeed?: number;
  angleOffset?: number;
  axis?: [number, number, number];
  amp?: number;
  speed?: number;
  phaseOffset?: number;
}

export interface LowBarDef {
  id: string;
  x: number;
  /** Y of floor directly under the low bar. */
  y: number;
  z: number;
  w: number;
  d: number;
  /** Clearance height above y; FLOW (0.36m) fits, taller forms collide. */
  clearance: number;
  barHeight: number;
  kind: 'copper-bar' | 'sluice-grate' | 'vault-beam';
}

export interface BreakableDef {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  kind: 'amber-glass' | 'skylight' | 'obsidian-seal';
}

export interface LeverDef {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  label: string;
}

export interface UpdraftDef {
  id: string;
  x: number;
  z: number;
  minY: number;
  maxY: number;
  radius: number;
  liftSpeed: number;
  kind: 'steam' | 'thermal';
  requiresBreakableId?: string;
  requiresLeverId?: string;
}

export interface SpringDef {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  boostVy: number;
}

export interface RelayRingDef {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface OrbDef {
  id: number;
  x: number;
  y: number;
  z: number;
  bitValue: 0 | 1;
}

export interface WhisperZone {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  text: string;
  hideWhenForm?: PlayerForm;
  hideWhenLever?: string;
  hideWhenBroken?: string;
}

export interface LevelDef {
  stageIndex: number;
  title: string;
  subtitle: string;
  clearQuote: string;
  theme: StageTheme;
  accent: string;
  skyZenith: string;
  skyMid: string;
  skyHorizon: string;
  seaColor: string;
  hazardType: 'water' | 'lava';
  hazardY: number;
  spawn: [number, number, number];
  checkpoints: [number, number, number][];
  altar: [number, number, number];
  landmarkCenter: [number, number, number];
  solids: BoxDef[];
  movingPlatforms: MovingPlatformDef[];
  lowBars: LowBarDef[];
  breakables: BreakableDef[];
  levers: LeverDef[];
  updrafts: UpdraftDef[];
  springs: SpringDef[];
  relayRings: RelayRingDef[];
  orbs: OrbDef[];
  whispers: WhisperZone[];
}

export interface StageProgressSummary {
  stageIndex: number;
  title: string;
  passed: boolean;
  orbsCollected: number;
  totalOrbs: number;
  clearTimeSec: number | null;
}

export interface WorldDynamicState {
  stageIndex: number;
  orbsCollected: boolean[];
  leversFlipped: Record<string, boolean>;
  leverTilt: Record<string, number>;
  breakablesBroken: Record<string, boolean>;
  relayCharged: boolean;
  altarPassed: boolean;
  evaluating: boolean;
  simTime: number;
}

export interface PlayerFrameSnapshot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  camYaw: number;
  form: PlayerForm;
  phase: PlayerPhase;
  grounded: boolean;
  slamming: boolean;
  inUpdraft: boolean;
  squashY: number;
  shadowY: number;
  shadowScale: number;
  respawnFlash: number;
  speed: number;
  airJumpsLeft: number;
  flipProgress: number;
  turnRate: number;
  faceCamera?: boolean;
}

export interface GameHudState {
  screen: GameScreen;
  stageIndex: number;
  stageTitle: string;
  stageSubtitle: string;
  stageClearQuote: string;
  stageProgress: StageProgressSummary[];
  processor: ProcessorMeta;
  featuredProcessors: ProcessorMeta[];
  loadingProcessor: boolean;
  processorError: string;
  form: PlayerForm;
  phase: PlayerPhase;
  score: number;
  combo: number;
  maxCombo: number;
  orbsCollected: number;
  totalOrbs: number;
  stageOrbsCollected: number;
  stageTotalOrbs: number;
  elapsedSec: number;
  stageElapsedSec: number;
  gates: GateSpec[];
  gatesCleared: number;
  busChargeBits: number;
  latchStateHex: string;
  relayCharged: boolean;
  nearAltar: boolean;
  blockNumber: number | null;
  consensusMode: ConsensusMode;
  rpcCut: boolean;
  evaluating: boolean;
  lastProof: CircuitProofRecord | null;
  receipt: CircuitProofRecord[];
  grade: 'S' | 'A' | 'B';
  whisper: string;
  feedbackBanner: { text: string; tone: 'lime' | 'gold' | 'red'; expiresAt: number } | null;
  muted: boolean;
  audioUnlocked: boolean;
  airborne: boolean;
  portraitFallback: boolean;
  isTouch: boolean;
}
