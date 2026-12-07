import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { isMuted, playMorph, playSound, setMuted as muteAudio, unlockAudio, updateHoverHum } from './audio';
import type { Hero, HeroPose } from './hero';
import type { Animated } from './landmarks';
import type { VfxSystem } from './vfx';
import type { CircuitEvalRecord, CircuitKey, GameHudState, PlayerState } from './types';
import { circuitInput, CIRCUIT_KEYS, CIRCUITS, evalCircuit, fetchBlockNumber, getRpcCut, getRpcUrl, setRpcCut as cutRpc, XLayerRpcOfflineError } from './xlayer/tapeout';
import { atYardCoping, GATE, GATE_ACROSS, GATE_DIR, resolveWorldCollisions, sampleWorldHeight, START, TERMINALS } from './world';

export type TeleportTarget = CircuitKey | 'gate' | 'yardA' | 'yardB';
export interface GameQA {
  getState(): GameHudState & { pos: [number, number, number]; ready: boolean };
  setPlayerState(state: PlayerState): void;
  teleportToZone(zone: TeleportTarget): void;
  triggerZoneCircuit(zone: CircuitKey): Promise<CircuitEvalRecord>;
  setRpcCut(cut: boolean): void;
  setRelayCharged(charged: boolean): void;
  setYardTermA(latched: boolean): void;
  resetRun(): void;
}

const MODES = ['HIGH', 'LOW', 'CLOCK'] as const;
const HANDLING = {
  HIGH: { top: 11.5, accel: 24, turn: 5.4, jump: 8.775, gravity: 18 },
  LOW: { top: 11.5, accel: 29, turn: 8.9, jump: 6.5, gravity: 25 },
  CLOCK: { top: 11.5 * 1.65, accel: 33, turn: 5.0, jump: 6.5, gravity: 22 },
} satisfies Record<PlayerState, Record<string, number>>;
const FIXED_STEP = 1 / 120;
const COYOTE_TIME = 0.12;
const JUMP_BUFFER = 0.12;
const movementKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']);
const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const directionYaw = (x: number, z: number) => Math.atan2(-x, -z);
const gateYaw = directionYaw(GATE_DIR.x, GATE_DIR.z);
const nearXZ = (a: Vector3, b: Vector3) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
const touchParam = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('touch') : null;
/** `?touch=1` forces the thumb UI (QA on desktop); `?touch=0` forces it off. */
const isTouchDevice = () => touchParam === '1' || (touchParam !== '0' && (window.matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0));
const LIME = '#b9ff39', GOLD = '#d9b85e', INK = '#121212', CREAM = '#f7f6f2';
/** Hit-stop lengths (seconds of frozen rider physics; VFX and camera keep breathing). */
const HIT_STOP = { unlock: 0.055, slam: 0.03 } as const;
const MAX_SHAKE_OFFSET = 0.32;
const MAX_SHAKE_ROLL = 0.04;

export class Game {
  readonly position = new Vector3();
  readonly qa: GameQA;
  private state: GameHudState;
  private readonly velocity = new Vector3();
  private readonly look = new Vector3();
  private readonly cameraTarget = new Vector3();
  private readonly cameraVelocity = new Vector3();
  private readonly keys = new Set<string>();
  private touchX = 0;
  private touchY = 0;
  private accelTime = 0;
  private jumpBuffered = 0;
  private coyote = 0;
  private grounded = true;
  private slamming = false;
  private groundY = START.y;
  private facing = 0;
  private leanAngle = 0;
  private squashY = 1;
  private orbitYaw = 0;
  private orbitPitch = 0.25;
  private orbitHold = 0;
  private orbitPointer: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private boostTime = 0;
  private gateCooldown = 0;
  private runStart = performance.now();
  private runEpoch = 0;
  private rpcEpoch = 0;
  private pending: { zone: CircuitKey; work: Promise<CircuitEvalRecord> } | null = null;
  private portraitAllowed = false;
  private portraitGate = false;
  private ready = false;
  private hitStop = 0;
  private trauma = 0;
  private shakeTime = 0;
  private sprayAccum = 0;
  private readonly shakeOffset = new Vector3();
  private readonly fxPos = new Vector3();
  private readonly fxVel = new Vector3();
  private readonly pose: HeroPose = { speed: 0, leanAngle: 0, squashY: 1, state: 'HIGH', grounded: true, boosting: false };

  constructor(private readonly camera: PerspectiveCamera, private readonly hero: Hero, private readonly world: Animated, private readonly canvas: HTMLCanvasElement, private readonly vfx?: VfxSystem) {
    this.state = this.newState();
    this.resize();
    this.resetRider();
    this.bindInputs();
    this.qa = {
      getState: () => this.getState(),
      setPlayerState: this.setPlayerState,
      teleportToZone: this.teleportToZone,
      triggerZoneCircuit: this.triggerZoneCircuit,
      setRpcCut: this.setRpcCut,
      setRelayCharged: this.setRelayCharged,
      setYardTermA: this.setYardTermA,
      resetRun: this.resetRun,
    };
    void this.pollBlock();
    window.setInterval(() => { void this.pollBlock(); }, 15_000);
  }

  private newState(): GameHudState {
    return {
      zoneIndex: 1, zoneName: CIRCUITS[1].label, playerState: 'HIGH',
      circuits: CIRCUIT_KEYS.map(key => ({ ...CIRCUITS[key], unlocked: false })), litCount: 0, coreAwakened: false,
      nearbyZone: null, nearbyHint: '', relayCharged: false, yardTermALatched: false,
      blockNumber: null, rpcUrl: getRpcUrl(), rpcCut: getRpcCut(), evaluating: false, lastEval: null,
      receipt: [], elapsedSec: 0, muted: isMuted(), portraitFallback: false, isTouch: isTouchDevice(), airborne: false,
    };
  }

  private async pollBlock() {
    if (getRpcCut()) return;
    const epoch = this.rpcEpoch;
    try {
      const block = await fetchBlockNumber();
      if (epoch === this.rpcEpoch && !getRpcCut()) {
        this.state.blockNumber = block;
        this.state.rpcUrl = getRpcUrl();
      }
    } catch { /* HUD keeps the last observed block; a circuit never uses it as proof. */ }
  }

  /** The renderer sets readiness only after a real frame. */
  setReady() { this.ready = true; }
  getState(): GameHudState & { pos: [number, number, number]; ready: boolean } {
    return { ...this.state, circuits: this.state.circuits.map(c => ({ ...c, lastRecord: c.lastRecord && { ...c.lastRecord } })),
      lastEval: this.state.lastEval && { ...this.state.lastEval }, receipt: this.state.receipt.map(r => ({ ...r })),
      pos: this.position.toArray(), ready: this.ready };
  }
  /** Renderer/HUD read-only frame access; callers must not mutate the state. */
  get hudState(): Readonly<GameHudState> { return this.state; }
  get showPortraitGate() { return this.portraitGate; }
  resize = () => {
    const portrait = window.innerHeight > window.innerWidth;
    this.state.isTouch = isTouchDevice();
    // Only narrow portrait screens are gated; desktop windows and phone landscape never are.
    this.portraitGate = portrait && (this.state.isTouch || window.innerWidth <= 640) && !this.portraitAllowed;
    this.state.portraitFallback = portrait && this.portraitAllowed;
    if (this.portraitGate) this.clearInput();
  };
  allowPortrait = () => { this.portraitAllowed = true; this.resize(); };

  setMoveInput = (x: number, y: number) => {
    const length = Math.max(1, Math.hypot(x, y));
    this.touchX = x / length;
    this.touchY = y / length;
  };
  setPlayerState = (state: PlayerState) => {
    if (this.state.playerState === state || !MODES.includes(state)) return;
    this.state.playerState = state;
    this.squashY = state === 'LOW' ? 0.79 : 1.14;
    playMorph(state);
    this.updateNearby();
  };
  setMuted = (muted: boolean) => {
    muteAudio(muted);
    this.state.muted = muted;
  };
  setRpcCut = (cut: boolean) => {
    if (getRpcCut() === cut) return;
    this.rpcEpoch++;
    cutRpc(cut);
    this.state.rpcCut = cut;
    this.state.blockNumber = null;
    // Detach old work so toggling live again can start a new verification immediately.
    this.pending = null;
    this.state.evaluating = false;
    if (!cut) void this.pollBlock();
    this.updateNearby();
  };
  setRelayCharged = (charged: boolean) => {
    this.state.relayCharged = charged;
    this.updateNearby();
  };
  setYardTermA = (latched: boolean) => {
    this.state.yardTermALatched = latched;
    this.world.setTerminalLit('yardA', latched);
    this.updateNearby();
  };
  private latchYardA() {
    if (this.state.yardTermALatched) return;
    this.setYardTermA(true);
    playMorph('CLOCK');
    const at = TERMINALS.yardA;
    this.vfx?.spawnRing(at, LIME, 2.8, 0.5);
    this.vfx?.spawnBurst(at, LIME, 12);
    this.addTrauma(0.22);
  }

  /** Camera trauma (0..1); shake is trauma² so small knocks stay gentle. */
  addTrauma(amount: number) { this.trauma = Math.min(1, this.trauma + amount); }
  private freeze(seconds: number) { this.hitStop = Math.max(this.hitStop, seconds); }
  private unlockFx(zone: CircuitKey) {
    const at = TERMINALS[zone];
    const core = zone === 5;
    this.vfx?.spawnRing(at, LIME, core ? 13 : 5.5, core ? 1.15 : 0.7);
    this.vfx?.spawnRing(at, GOLD, core ? 8 : 3.4, core ? 0.9 : 0.55);
    this.vfx?.spawnRing(at, INK, core ? 4.5 : 2.2, 0.42);
    this.vfx?.spawnBurst(at, LIME, core ? 34 : 20);
    this.vfx?.spawnBurst(at, GOLD, core ? 24 : 10);
    this.freeze(HIT_STOP.unlock);
    this.addTrauma(core ? 0.9 : 0.6);
  }

  triggerJump = () => {
    if (this.portraitGate) return;
    // Intent in LOW after leaving coyote time is a dive, even during ascent.
    if (this.state.playerState === 'LOW' && !this.grounded && this.coyote <= 0) {
      this.jumpBuffered = 0;
      this.slamming = true;
      this.velocity.y = -23;
      this.squashY = 1.19;
      return;
    }
    this.jumpBuffered = JUMP_BUFFER;
  };

  triggerAct = () => {
    if (this.portraitGate) return;
    if (this.atGate() && this.state.playerState === 'CLOCK' && this.gateCooldown <= 0) {
      this.boostGate();
      return;
    }
    const nearby = this.findTerminal();
    if (nearby === 'yardA') this.latchYardA();
    else if (nearby) void this.triggerZoneCircuit(nearby).catch(() => {});
  };

  triggerZoneCircuit = (zone: CircuitKey): Promise<CircuitEvalRecord> => {
    if (!CIRCUIT_KEYS.includes(zone)) return Promise.reject(new Error('UNKNOWN CIRCUIT'));
    if (!getRpcCut() && this.pending) {
      return this.pending.zone === zone ? this.pending.work : Promise.reject(new Error('CIRCUIT VERIFICATION IN PROGRESS'));
    }
    const def = CIRCUITS[zone];
    const input = circuitInput(zone, this.state);
    const started = performance.now(), run = this.runEpoch, rpc = this.rpcEpoch;
    const recordError = (error: unknown) => {
      const message = error instanceof Error ? error.message : 'CIRCUIT UNVERIFIED';
      // Errors are transient HUD feedback, never proof/receipt entries.
      if (run === this.runEpoch && (rpc === this.rpcEpoch || (getRpcCut() && !this.pending))) {
        this.state.lastEval = { zone, label: def.label, gateName: def.gateName, processor: def.processor, circuitId: def.circuitId,
          inputHex: input.inputHex, outputHex: '', unlocked: false, blockNumber: this.state.blockNumber ?? 0,
          latencyMs: Math.round(performance.now() - started), rpcUrl: this.state.rpcUrl, error: message, timestamp: Date.now() };
        playSound('fail');
      }
      throw error;
    };
    if (getRpcCut() || input.blocked) {
      const error = getRpcCut() ? new XLayerRpcOfflineError() : new Error(input.hint);
      return Promise.reject(error).catch(recordError);
    }
    this.state.evaluating = true;
    const work = evalCircuit(zone, input.inputHex, input.hint).then(record => {
      if (run !== this.runEpoch) throw new Error('RUN RESET · CIRCUIT UNVERIFIED');
      if (getRpcCut() || rpc !== this.rpcEpoch) throw new XLayerRpcOfflineError();
      const circuit = this.state.circuits[zone - 1];
      circuit.lastRecord = record;
      this.state.lastEval = record;
      this.state.receipt.push(record);
      this.state.blockNumber = record.blockNumber;
      this.state.rpcUrl = record.rpcUrl;
      if (record.unlocked && !circuit.unlocked) {
        circuit.unlocked = true;
        this.unlockFx(zone);
        if (zone === 5) {
          this.state.elapsedSec = (performance.now() - this.runStart) / 1000;
          this.state.coreAwakened = true;
          this.world.setCoreAwakened(true);
          playSound('core');
        } else {
          this.state.litCount++;
          this.world.setBusLit((zone - 1) as 0 | 1 | 2 | 3, true);
          playSound('unlock');
        }
        this.updateNearby();
      } else if (!record.unlocked) {
        playSound('fail');
        this.vfx?.spawnRing(TERMINALS[zone], GOLD, 2.4, 0.45);
      }
      return record;
    }).catch(recordError).finally(() => {
      if (this.pending?.work === work) {
        this.state.evaluating = false;
        this.pending = null;
      }
    });
    this.pending = { zone, work };
    return work;
  };

  private clearInput = () => {
    this.keys.clear();
    this.setMoveInput(0, 0);
    this.orbitPointer = null;
  };
  private bindInputs() {
    window.addEventListener('blur', this.clearInput);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.clearInput(); updateHoverHum(0, this.state.playerState, false); }
    });
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', e => {
      if (e.altKey || e.metaKey || e.ctrlKey || (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable]'))) return;
      unlockAudio();
      if (this.portraitGate) return;
      if (movementKeys.has(e.code)) { e.preventDefault(); this.keys.add(e.code); return; }
      // Preserve native buttons' Space/Enter activation (including accessibility tools).
      if ((e.code === 'Enter' || e.code === 'Space') && e.target instanceof HTMLElement && e.target.closest('button,summary,a')) return;
      if (['Space', 'Enter', 'KeyF', 'KeyR', 'KeyQ', 'KeyE', 'Digit1', 'Digit2', 'Digit3'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      switch (e.code) {
        case 'Space': this.triggerJump(); break;
        case 'Enter': case 'KeyF': this.triggerAct(); break;
        case 'KeyR': this.resetRider(); break;
        case 'Digit1': this.setPlayerState('HIGH'); break;
        case 'Digit2': this.setPlayerState('LOW'); break;
        case 'Digit3': this.setPlayerState('CLOCK'); break;
        case 'KeyQ': case 'KeyE': {
          const delta = e.code === 'KeyE' ? 1 : -1;
          this.setPlayerState(MODES[(MODES.indexOf(this.state.playerState) + delta + 3) % 3]);
          break;
        }
      }
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    this.canvas.addEventListener('contextmenu', e => e.preventDefault());
    this.canvas.addEventListener('pointerdown', e => {
      if (this.portraitGate || this.orbitPointer !== null || (e.button !== 2 && (e.button !== 0 || e.clientX < window.innerWidth * 0.49))) return;
      this.orbitPointer = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', e => {
      if (e.pointerId !== this.orbitPointer) return;
      this.orbitYaw -= (e.clientX - this.lastPointerX) * 0.006;
      this.orbitPitch = MathUtils.clamp(this.orbitPitch + (e.clientY - this.lastPointerY) * 0.0045, 0.16, 0.93);
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.orbitHold = 1.6;
    });
    const endOrbit = (e: PointerEvent) => { if (this.orbitPointer === e.pointerId) this.orbitPointer = null; };
    this.canvas.addEventListener('pointerup', endOrbit);
    this.canvas.addEventListener('pointercancel', endOrbit);
    this.canvas.addEventListener('lostpointercapture', endOrbit);
  }

  resetRider = () => { this.place(START, 0); };
  resetRun = () => {
    this.runEpoch++;
    this.pending = null;
    const old = this.state;
    this.state = this.newState();
    this.state.blockNumber = old.blockNumber;
    this.state.portraitFallback = old.portraitFallback;
    this.runStart = performance.now();
    for (const index of [0, 1, 2, 3] as const) this.world.setBusLit(index, false);
    this.world.setCoreAwakened(false);
    this.world.setTerminalLit('yardA', false);
    this.hitStop = this.trauma = 0;
    this.resetRider();
  };
  private teleportToZone = (zone: TeleportTarget) => {
    if (zone === 'gate') {
      this.place(GATE.clone().addScaledVector(GATE_DIR, -0.72).setY(4), gateYaw);
      this.grounded = false;
      this.groundY = sampleWorldHeight(this.position.x, this.position.z, 4.05);
    } else {
      const key = zone === 'yardB' ? 4 : zone;
      const point = TERMINALS[key];
      if (point) this.place(point, key === 'yardA' ? Math.PI + 0.6 : 0);
    }
  };
  private place(point: Vector3, yaw: number) {
    this.position.copy(point);
    this.velocity.set(0, 0, 0);
    this.grounded = true;
    this.slamming = false;
    this.groundY = point.y;
    this.gateCooldown = this.boostTime = this.jumpBuffered = this.coyote = this.accelTime = 0;
    this.facing = this.orbitYaw = yaw;
    this.orbitHold = 0;
    this.orbitPitch = 0.25;
    this.leanAngle = 0;
    this.squashY = 1;
    this.clearInput();
    this.hero.group.position.copy(point);
    this.hero.group.rotation.y = yaw;
    this.updateNearby();
    this.updateCamera(0, true, 0);
  }

  private findTerminal(): CircuitKey | 'yardA' | null {
    let found: CircuitKey | 'yardA' | null = null;
    let best = 2.65 ** 2;
    for (const key of INTERACTION_KEYS) {
      const p = TERMINALS[key];
      const distance = nearXZ(p, this.position);
      if (distance < best && Math.abs(p.y - this.position.y) <= 1.75) { best = distance; found = key; }
    }
    return found;
  }
  private atGate() {
    if (this.position.y < 0.25 || this.position.y > 7.4) return false;
    const dx = this.position.x - GATE.x, dz = this.position.z - GATE.z;
    return Math.abs(dx * GATE_DIR.x + dz * GATE_DIR.z) < 1.2 && Math.abs(dx * GATE_ACROSS.x + dz * GATE_ACROSS.z) < 2.32;
  }
  private boostGate() {
    this.boostTime = 0.93;
    this.gateCooldown = 1.5;
    this.velocity.x = GATE_DIR.x * 27;
    this.velocity.z = GATE_DIR.z * 27;
    this.velocity.y = Math.max(5.9, this.velocity.y);
    this.grounded = false;
    this.slamming = false;
    this.coyote = 0;
    this.facing = gateYaw;
    this.squashY = 1.12;
    this.world.flashGate();
    this.setRelayCharged(true);
    playSound('relay');
    this.vfx?.spawnRing(this.position, GOLD, 4.6, 0.6);
    this.vfx?.spawnRing(this.position, LIME, 3.0, 0.45);
    this.vfx?.spawnBurst(this.position, GOLD, 16);
    this.addTrauma(0.45);
  }

  private updateNearby() {
    let zone: CircuitKey = 1, best = Infinity;
    for (const key of CIRCUIT_KEYS) {
      const target = TERMINALS[key];
      const dist = key === 4 ? Math.min(nearXZ(this.position, target), nearXZ(this.position, TERMINALS.yardA)) : nearXZ(this.position, target);
      if (dist < best) { best = dist; zone = key; }
    }
    const terminal = this.findTerminal();
    this.state.zoneIndex = zone;
    this.state.zoneName = CIRCUITS[zone].label;
    this.state.nearbyZone = terminal === 'yardA' ? 4 : terminal;
    const action = this.state.isTouch ? 'ACT' : 'F';
    if (terminal === 'yardA') this.state.nearbyHint = this.state.yardTermALatched ? 'TERMINAL A LATCHED · FOLLOW THE RAMP TO B' : `${action} · TAG TERMINAL A`;
    else if (terminal) {
      const def = CIRCUITS[terminal];
      const conditions = circuitInput(terminal, this.state);
      const lit = this.state.circuits[terminal - 1].unlocked;
      this.state.nearbyHint = lit ? `✓ ${def.gateName} GATE LIT · ${NEXT_HINT[terminal]}`
        : this.state.rpcCut ? `${action} · ${def.gateName} GATE / RPC OFFLINE`
        : (terminal === 5 && conditions.blocked) ? conditions.hint!
        : `${action} · RUN ${terminal === 4 ? 'AND GATE @ TERMINAL B' : `${def.gateName} GATE`} · INPUT ${conditions.inputHex}`;
    } else if (nearXZ(GATE, this.position) < 8 ** 2) this.state.nearbyHint = this.state.relayCharged ? 'TAPERELAY CHARGED · COPPER SAILS AHEAD' : 'SWITCH TO CLOCK · GLIDE THROUGH TAPERELAY';
    else if (this.state.coreAwakened) this.state.nearbyHint = 'WAFER GLOBE AWAKE · RUN RECEIPT READY';
    else if (this.state.litCount === 4) this.state.nearbyHint = 'FOUR LINES LIT · FOLLOW THE GOLD BUS LINES TO FAB X CORE';
    else if (!this.state.circuits[0].unlocked) this.state.nearbyHint = this.state.isTouch ? 'RIDE TO THE GLOWING PAD · TAP LOW, THEN ACT' : 'RIDE TO THE GLOWING PAD · PRESS 2 (LOW), THEN F';
    else if (!this.state.circuits[1].unlocked) this.state.nearbyHint = 'CROSS THE COPPER CAUSEWAY TO WAFER REEF';
    else if (!this.state.circuits[2].unlocked) this.state.nearbyHint = 'LAUNCH THROUGH TAPERELAY GATE TO COPPER SAILS';
    else this.state.nearbyHint = 'TAG TERMINAL A AT X YARD, THEN RIDE TO TERMINAL B';
  }

  update(dt: number, time: number) {
    if (this.hitStop > 0) {
      // Hit-stop: rider physics hold for a beat; the camera and VFX keep breathing.
      this.hitStop = Math.max(0, this.hitStop - dt);
    } else if (!this.portraitGate) {
      this.accelTime += Math.min(dt, 0.1);
      while (this.accelTime >= FIXED_STEP) {
        this.tick(FIXED_STEP);
        this.accelTime -= FIXED_STEP;
      }
    }
    if (!this.state.coreAwakened) this.state.elapsedSec = (performance.now() - this.runStart) / 1000;
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    this.state.airborne = !this.grounded;
    this.emitSpray(Math.min(dt, 0.05), speed);
    this.hero.group.position.copy(this.position);
    this.hero.group.rotation.y = this.facing;
    Object.assign(this.pose, { speed, leanAngle: this.leanAngle, squashY: this.squashY, state: this.state.playerState, grounded: this.grounded, boosting: this.boostTime > 0 });
    this.hero.update(time, this.pose, this.groundY);
    updateHoverHum(speed, this.state.playerState, !this.portraitGate && !document.hidden);
    this.updateCamera(Math.min(dt, 0.05), false, speed);
  }

  /** Lagoon skim: turquoise/foam droplets peel off both disc edges. */
  private emitSpray(dt: number, speed: number) {
    if (!this.vfx || !this.grounded || this.groundY > 0.35 || speed <= 2.5 || this.hitStop > 0) { this.sprayAccum = 0; return; }
    this.sprayAccum += dt * (18 + speed * 3.2);
    const inv = 1 / speed, fx = this.velocity.x * inv, fz = this.velocity.z * inv;
    while (this.sprayAccum >= 1) {
      this.sprayAccum -= 1;
      const side = Math.random() < 0.5 ? -1 : 1;
      const back = 0.35 + Math.random() * 0.5;
      this.fxPos.set(this.position.x - fx * back - fz * side * 0.72, this.groundY + 0.08, this.position.z - fz * back + fx * side * 0.72);
      const kick = 0.9 + Math.random() * 1.4, out = 0.8 + Math.random() * 1.6;
      this.fxVel.set(-fx * speed * 0.18 * kick - fz * side * out, 1.6 + Math.random() * 2.6 + speed * 0.06, -fz * speed * 0.18 * kick + fx * side * out);
      this.vfx.spawnSpray(this.fxPos, this.fxVel);
    }
  }
  private tick(dt: number) {
    const { position: pos, velocity: vel } = this;
    const mode = this.state.playerState, cfg = HANDLING[mode];
    const has = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b));
    let x = this.touchX + has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft');
    let y = this.touchY + has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown');
    const length = Math.hypot(x, y), input = Math.min(1, length);
    if (length > 1) { x /= length; y /= length; }
    this.boostTime = Math.max(0, this.boostTime - dt);
    this.gateCooldown -= dt;
    this.orbitHold -= dt;
    this.coyote = this.grounded ? COYOTE_TIME : Math.max(0, this.coyote - dt);
    let speed = Math.hypot(vel.x, vel.z);
    const yaw = directionYaw(vel.x, vel.z);
    let carve = 0;
    if (input > 0.04 || this.boostTime > 0) {
      const desired = input > 0.04 ? this.orbitYaw + Math.atan2(-x, y) : gateYaw;
      const from = speed > 0.25 ? yaw : desired;
      const turn = angleDelta(from, desired);
      const rate = cfg.turn * (this.grounded ? 1 : 0.66) * (speed > 16 ? 0.72 : 1);
      const step = MathUtils.clamp(turn, -rate * dt, rate * dt);
      const top = this.boostTime > 0 ? Math.max(cfg.top, 23 + 4.2 * this.boostTime) : cfg.top * input;
      const desiredSpeed = Math.abs(turn) > 1.5 && this.boostTime <= 0 ? top * 0.42 : top;
      const accel = (speed > desiredSpeed ? 33 : cfg.accel) * (this.grounded ? 1 : 0.56);
      speed += MathUtils.clamp(desiredSpeed - speed, -accel * dt, accel * dt);
      vel.x = -Math.sin(from + step) * speed;
      vel.z = -Math.cos(from + step) * speed;
      carve = MathUtils.clamp(turn, -1.4, 1.4) * Math.min(speed / 9, 1) * 0.24;
    } else {
      const friction = Math.exp(-dt * (this.grounded ? 4.9 : 0.68));
      vel.x *= friction;
      vel.z *= friction;
      if (speed < 0.09) vel.x = vel.z = 0;
    }
    if (speed > 0.25) this.facing += angleDelta(this.facing, directionYaw(vel.x, vel.z)) * (1 - Math.exp(-dt * 14));
    this.leanAngle = MathUtils.damp(this.leanAngle, carve, 11, dt);
    this.squashY = MathUtils.damp(this.squashY, 1, this.slamming ? 4 : 9, dt);
    if (this.orbitPointer === null && this.orbitHold <= 0 && speed > 2.4 && Math.abs(x) < 0.33 && y > -0.1) {
      this.orbitYaw += angleDelta(this.orbitYaw, this.facing) * (1 - Math.exp(-dt * 1.65));
      this.orbitPitch = MathUtils.damp(this.orbitPitch, 0.25, 0.92, dt);
    }

    let jumped = false;
    if (this.jumpBuffered > 0 && this.coyote > 0) {
      this.jumpBuffered = this.coyote = 0;
      this.grounded = false;
      this.slamming = false;
      vel.y = cfg.jump;
      this.squashY = 1.17;
      jumped = true;
      playSound('jump');
      this.vfx?.spawnRing(pos, CREAM, 1.5, 0.32);
    }
    this.jumpBuffered = Math.max(0, this.jumpBuffered - dt);
    const oldY = pos.y;
    const comingUpCoping = this.grounded && atYardCoping(pos.x, pos.z, oldY);
    pos.x += vel.x * dt;
    pos.z += vel.z * dt;
    resolveWorldCollisions(pos, vel);
    const maxStep = this.grounded ? (comingUpCoping ? 2.9 : 1.42) : 0.24;
    this.groundY = sampleWorldHeight(pos.x, pos.z, oldY + maxStep);
    if (this.grounded && oldY - this.groundY <= 0.24) {
      pos.y = this.groundY;
      // Preserve ramp exit lift; terrace steps themselves cannot produce unbounded impulses.
      vel.y = MathUtils.clamp((pos.y - oldY) / dt, -1, 8.2);
    } else {
      this.grounded = false;
      vel.y = Math.max(-32, vel.y - (this.slamming ? 37 : cfg.gravity) * dt);
      pos.y += vel.y * dt;
      if (!jumped && vel.y <= 0 && pos.y <= this.groundY) {
        const impact = -vel.y, slammed = this.slamming;
        this.grounded = true;
        this.slamming = false;
        vel.y = 0;
        pos.y = this.groundY;
        this.squashY = slammed ? 0.67 : Math.max(0.83, 1 - impact * 0.012);
        if (slammed) {
          playSound('slam');
          this.vfx?.spawnRing(pos, INK, 3.6, 0.5);
          this.vfx?.spawnRing(pos, LIME, 2.6, 0.38);
          this.vfx?.spawnBurst(pos, LIME, 14);
          this.vfx?.spawnBurst(pos, INK, 6);
          this.freeze(HIT_STOP.slam);
          this.addTrauma(0.55);
          const terminal = this.findTerminal();
          if (terminal === 'yardA') this.latchYardA();
          else if (terminal) void this.triggerZoneCircuit(terminal).catch(() => {});
        }
      }
    }
    if (mode === 'CLOCK' && this.gateCooldown <= 0 && this.atGate()) this.boostGate();
    if (this.grounded && !this.state.yardTermALatched && nearXZ(pos, TERMINALS.yardA) < 1.34 ** 2 && Math.abs(pos.y - TERMINALS.yardA.y) < 0.68) this.latchYardA();
    this.updateNearby();
  }

  private updateCamera(dt: number, instant: boolean, speed: number) {
    const pos = this.position;
    // Remove last frame's shake so the spring integrates the clean camera path.
    this.camera.position.sub(this.shakeOffset);
    this.shakeOffset.set(0, 0, 0);
    const distance = 8.2 + Math.min(speed / 22, 1) * 1.45;
    const reach = Math.cos(this.orbitPitch) * distance;
    this.cameraTarget.set(pos.x + Math.sin(this.orbitYaw) * reach, pos.y + 1.28 + Math.sin(this.orbitPitch) * distance, pos.z + Math.cos(this.orbitYaw) * reach);
    const floor = sampleWorldHeight(this.cameraTarget.x, this.cameraTarget.z, pos.y + 3.8);
    this.cameraTarget.y = Math.max(this.cameraTarget.y, floor + 1.15);
    const lookX = pos.x - Math.sin(this.orbitYaw) * 2.9, lookZ = pos.z - Math.cos(this.orbitYaw) * 2.9;
    const lookY = pos.y + 1.98;
    if (instant) {
      this.camera.position.copy(this.cameraTarget);
      this.cameraVelocity.set(0, 0, 0);
      this.look.set(lookX, lookY, lookZ);
    } else {
      // Exact critically damped spring, independent of monitor refresh rate.
      const w = 7.9, decay = Math.exp(-w * dt);
      for (const axis of AXES) {
        const delta = this.camera.position[axis] - this.cameraTarget[axis];
        const run = (this.cameraVelocity[axis] + w * delta) * dt;
        this.cameraVelocity[axis] = (this.cameraVelocity[axis] - w * run) * decay;
        this.camera.position[axis] = this.cameraTarget[axis] + (delta + run) * decay;
      }
      this.look.set(MathUtils.damp(this.look.x, lookX, 13, dt), MathUtils.damp(this.look.y, lookY, 10, dt), MathUtils.damp(this.look.z, lookZ, 13, dt));
    }
    this.camera.lookAt(this.look);
    if (instant) this.trauma = 0;
    if (this.trauma > 0) {
      this.shakeTime += dt;
      const shake = this.trauma * this.trauma, k = this.shakeTime;
      // Layered incommensurate sines stand in for smooth noise: no per-frame allocation.
      const n1 = Math.sin(k * 39.1) * 0.6 + Math.sin(k * 23.7 + 1.3) * 0.4;
      const n2 = Math.sin(k * 33.3 + 2.1) * 0.6 + Math.sin(k * 19.9 + 0.4) * 0.4;
      const n3 = Math.sin(k * 29.7 + 4.2) * 0.6 + Math.sin(k * 17.1 + 2.6) * 0.4;
      this.shakeOffset.set(n1, n2 * 0.7, n3).multiplyScalar(MAX_SHAKE_OFFSET * shake);
      this.camera.position.add(this.shakeOffset);
      this.camera.rotateZ(MAX_SHAKE_ROLL * shake * n2);
      this.trauma = Math.max(0, this.trauma - dt * 1.7);
    }
    const targetFov = (this.boostTime > 0 ? 52 : 44) + (this.state.portraitFallback ? 14 : 0);
    const fov = instant ? targetFov : MathUtils.damp(this.camera.fov, targetFov, 6.5, dt);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}

const AXES = ['x', 'y', 'z'] as const;
const INTERACTION_KEYS = [1, 2, 3, 4, 5, 'yardA'] as const;
const NEXT_HINT: Record<CircuitKey, string> = {
  1: 'CROSS THE COPPER CAUSEWAY TO WAFER REEF',
  2: 'LAUNCH THROUGH TAPERELAY GATE TO COPPER SAILS',
  3: 'TAG TERMINAL A AT X YARD, THEN RIDE TO TERMINAL B',
  4: 'FOLLOW THE GOLD BUS LINES TO FAB X CORE',
  5: 'WAFER GLOBE AWAKE · RUN RECEIPT READY',
};
