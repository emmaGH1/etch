export type PlayerPhase = 'SIGNAL' | 'GROUND' | 'CLOCK';
export type GameScreen = 'title' | 'playing' | 'victory';
export type ConsensusMode = '2/2' | '1/2' | 'OFFLINE';
export type CircuitMethod = 'eval' | 'step';
/** Used only by the archived v1 island renderer. */
export type CircuitKey = 1 | 2 | 3 | 4 | 5;

export const PHASES = {
  SIGNAL: { key: '1', bit: '1', color: '#b9ff39' },
  GROUND: { key: '2', bit: '0', color: '#ffcf73' },
  CLOCK: { key: '3', bit: '||', color: '#66fbd8' },
} as const satisfies Record<PlayerPhase, { key: string; bit: string; color: string }>;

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

export interface OrbItem { id: number; s: number; lateral: number; heightOffset: number; bitValue: 0 | 1; collected: boolean }
export interface BoostPadItem { id: number; s: number; lateral: number; length: number }
export interface SweeperItem { id: number; s: number; height: number; speed: number; phaseOffset: number }

export interface GameHudState {
  screen: GameScreen;
  processor: ProcessorMeta;
  featuredProcessors: ProcessorMeta[];
  loadingProcessor: boolean;
  processorError: string;
  phase: PlayerPhase;
  score: number;
  combo: number;
  maxCombo: number;
  orbsCollected: number;
  totalOrbs: number;
  speedKmh: number;
  progressPct: number;
  elapsedSec: number;
  gates: GateSpec[];
  gatesCleared: number;
  busChargeBits: number;
  latchStateHex: string;
  blockNumber: number | null;
  consensusMode: ConsensusMode;
  rpcCut: boolean;
  evaluating: boolean;
  lastProof: CircuitProofRecord | null;
  receipt: CircuitProofRecord[];
  grade: 'S' | 'A' | 'B';
  feedbackBanner: { text: string; tone: 'lime' | 'gold' | 'red'; expiresAt: number } | null;
  muted: boolean;
  airborne: boolean;
  portraitFallback: boolean;
  isTouch: boolean;
}
