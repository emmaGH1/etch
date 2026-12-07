export type PlayerState = 'HIGH' | 'LOW' | 'CLOCK';
export type CircuitKey = 1 | 2 | 3 | 4 | 5;

export interface CircuitEvalRecord {
  zone: number;
  label: string;
  gateName: string;
  processor: string;
  circuitId: number;
  inputHex: string;
  outputHex: string;
  unlocked: boolean;
  blockNumber: number;
  latencyMs: number;
  rpcUrl: string;
  error?: string;
  hint?: string;
  timestamp: number;
}

export interface CircuitZoneState {
  zone: number;
  id: string;
  label: string;
  gateName: string;
  processor: string;
  circuitId: number;
  unlocked: boolean;
  lastRecord?: CircuitEvalRecord;
}

export interface GameHudState {
  zoneIndex: number;
  zoneName: string;
  playerState: PlayerState;
  circuits: CircuitZoneState[];
  litCount: number;
  coreAwakened: boolean;
  nearbyZone: number | null;
  nearbyHint: string;
  relayCharged: boolean;
  yardTermALatched: boolean;
  blockNumber: number | null;
  rpcUrl: string;
  rpcCut: boolean;
  evaluating: boolean;
  lastEval: CircuitEvalRecord | null;
  receipt: CircuitEvalRecord[];
  elapsedSec: number;
  muted: boolean;
  portraitFallback: boolean;
  isTouch: boolean;
  /** Rider is off the ground (drives the touch ACT → SLAM label). */
  airborne: boolean;
}
