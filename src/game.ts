import { MathUtils, Vector3 } from 'three';
import { isMuted, playMorph, playOrb, playSound, setMuted as muteAudio, unlockAudio, updateHoverHum } from './audio';
import { GAP_END, GAP_START, HALF_WIDTH, HOVER_HEIGHT, MAX_LATERAL, RELAY_S, sampleSweeper, SiliconTrack, TRACK_LENGTH, type TrackSample } from './track';
import { PHASES, type CircuitProofRecord, type GameHudState, type GateSpec, type PlayerPhase, type ProcessorMeta } from './types';
import { courseGateCall, FEATURED_PROCESSORS, fetchBlockNumber, getRpcCut, hasFeaturedTruthTable, loadProcessor, relayBypassGate, setRpcCut as cutRpc, usesRelayXor, verifyCircuitGate, XLayerRpcOfflineError } from './xlayer/tapeout';

const FIXED_STEP = 1 / 120;
const COYOTE = 0.13, BUFFER = 0.13;
const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']);
const PHASE_KEYS: Record<string, PlayerPhase> = { Digit1: 'SIGNAL', Digit2: 'GROUND', Digit3: 'CLOCK' };
const touchOverride = new URLSearchParams(location.search).get('touch');
const touchDevice = () => touchOverride === '1' || (touchOverride !== '0' && (matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0));
const messageOf = (error: unknown) => error instanceof Error ? error.message : 'CIRCUIT UNVERIFIED';

export type WorldEvent = { position: Vector3; s: number } & (
  { type: 'reset' | 'jump' | 'slam' | 'land' | 'relay' | 'core' | 'recover' }
  | { type: 'phase'; phase: PlayerPhase }
  | { type: 'orb'; id: number; points: number; combo: number }
  | { type: 'boost'; source: 'pad' | 'ramp' | 'gate'; id: number }
  | { type: 'sweeper'; id: number; phased: boolean }
  | { type: 'gate-scan'; gate: Readonly<GateSpec>; inputHex: string }
  | { type: 'gate-resolved'; gate: Readonly<GateSpec>; proof: CircuitProofRecord }
);

export interface RiderFrame {
  s: number; lateral: number; position: Vector3; trackFrame: TrackSample; groundY: number;
  speed: number; steer: number; squashY: number; grounded: boolean; boosting: boolean; phase: PlayerPhase;
  trauma: number; timeScale: number; simTime: number; relayCharged: boolean;
  orbPositions: readonly Vector3[];
}
export interface WorldRendererHooks {
  onTrack?(track: SiliconTrack): void;
  /** Frame vectors are borrowed, valid until the next frame. Copy before storing. */
  onFrame?(frame: Readonly<RiderFrame>, time: number, dt: number, hud: Readonly<GameHudState>): void;
  onEvent?(event: WorldEvent): void;
}

export interface GameQA {
  getState(): GameHudState & { s: number; lateral: number; speed: number; pos: [number, number, number]; ready: boolean; relayCharged: boolean };
  start(): void;
  selectProcessor(id: ProcessorMeta['id']): Promise<void>;
  setPhase(phase: PlayerPhase): void;
  teleportTo(s: number, lateral?: number): void;
  teleportToGate(index: number, lateral?: number): void;
  triggerGate(index: number): Promise<CircuitProofRecord>;
  setRpcCut(cut: boolean): void;
  resetRun(): void;
}

type PendingGate = { gate: GateSpec; callInput: string; work?: Promise<CircuitProofRecord> };
type LocalWorldEvent<E = WorldEvent> = E extends WorldEvent ? Omit<E, 'position' | 's'> : never;

export class Game {
  readonly qa: GameQA;
  readonly position = new Vector3();
  private readonly keys = new Set<string>();
  private state: GameHudState;
  private track: SiliconTrack;
  private ready = false;
  private processorJob = 0;
  private portraitAllowed = false;
  private portraitGate = false;
  private touchX = 0;
  private touchY = 0;
  private s = 0;
  private lateral = 0;
  private speed = 17;
  private y = 0;
  private vy = 0;
  private grounded = true;
  private slam = false;
  private groundY = 0;
  private coyote = 0;
  private jumpBuffer = 0;
  private simTime = 0;
  private timeScale = 1;
  private accumulator = 0;
  private hitStop = 0;
  private boostTime = 0;
  private invulnerable = 0;
  private squish = 1;
  private steer = 0;
  private trauma = 0;
  private comboTime = 0;
  private scoreMultiplier = 1;
  private relayCharged = false;
  private pending: PendingGate | null = null;
  private bounce: { start: number; end: number; time: number } | null = null;
  private readonly usedPads = new Set<number>();
  private readonly checkedSweepers = new Set<number>();
  private nextWarmup = 0;
  private orbPositions: Vector3[] = [];
  private readonly orbHomes: Vector3[] = [];
  private readonly orbTarget = new Vector3();
  private frame: TrackSample;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private readonly world: WorldRendererHooks = {}) {
    const initial = { ...FEATURED_PROCESSORS[0] };
    this.track = new SiliconTrack(initial);
    this.frame = this.track.sample(0);
    this.state = this.newState(initial, 'title');
    this.resize();
    this.installTrack();
    this.bindInputs();
    this.qa = {
      getState: this.getState, start: this.start, selectProcessor: this.selectProcessor, setPhase: this.setPhase,
      teleportTo: this.teleportTo, teleportToGate: (i, lateral = 0) => {
        const gate = this.track.gates[i - 1];
        if (gate) this.teleportTo(gate.s - 2.8, lateral);
      },
      triggerGate: index => {
        const gate = this.track.gates[index - 1];
        if (!gate || this.state.screen !== 'playing') return Promise.reject(new Error('NO ACTIVE GATE'));
        if (gate.passed && gate.lastProof) return Promise.resolve(gate.lastProof);
        if (this.pending?.gate === gate && this.pending.work) return this.pending.work;
        if (this.pending) return Promise.reject(new Error('VERIFICATION IN PROGRESS'));
        if (index === 5 && this.state.gatesCleared < 4) return Promise.reject(new Error('CLEAR THE FOUR BUS GATES FIRST'));
        if (Math.abs(this.s - gate.s) > 0.5) this.teleportTo(gate.s, this.lateral);
        return this.attemptGate(gate);
      },
      setRpcCut: this.setRpcCut, resetRun: this.resetRun,
    };
  }

  private newState(processor: ProcessorMeta, screen: GameHudState['screen']): GameHudState {
    return {
      screen, processor, featuredProcessors: FEATURED_PROCESSORS.map(p => ({ ...p })), loadingProcessor: false, processorError: '',
      phase: 'SIGNAL', score: 0, combo: 0, maxCombo: 0, orbsCollected: 0, totalOrbs: this.track.orbs.length,
      speedKmh: 0, progressPct: 0, elapsedSec: 0, gates: this.track.gates, gatesCleared: 0, busChargeBits: 0, latchStateHex: '0x',
      blockNumber: null, consensusMode: 'OFFLINE', rpcCut: getRpcCut(), evaluating: false, lastProof: null, receipt: [], grade: 'B',
      feedbackBanner: null, muted: isMuted(), airborne: false, portraitFallback: this.portraitAllowed && innerHeight > innerWidth, isTouch: touchDevice(),
    };
  }
  get hudState(): Readonly<GameHudState> { return this.state; }
  get showPortraitGate() { return this.portraitGate; }
  setReady() {
    if (this.ready) return;
    this.ready = true;
    if (!getRpcCut()) {
      void this.selectProcessor(this.state.processor.id);
      this.warmRpc();
    }
  }
  getState = (): ReturnType<GameQA['getState']> => ({ ...structuredClone(this.state), s: this.s, lateral: this.lateral, speed: this.speed,
    pos: this.position.toArray(), ready: this.ready, relayCharged: this.relayCharged });

  selectProcessor = async (id: ProcessorMeta['id']) => {
    if (this.state.screen !== 'title') return;
    const request = ++this.processorJob;
    this.state.loadingProcessor = true;
    this.state.processorError = '';
    try {
      const next = await loadProcessor(id);
      if (request !== this.processorJob || this.state.screen !== 'title') return;
      const same = this.state.processor.id === next.id && this.state.processor.address.toLowerCase() === next.address.toLowerCase() &&
        this.state.processor.name === next.name && this.state.processor.inputs === next.inputs && this.state.processor.latches === next.latches &&
        this.state.processor.outputs === next.outputs && this.state.processor.gates === next.gates &&
        (this.state.processor.circuit1Available !== false) === (next.circuit1Available !== false);
      this.state.processor = next;
      this.state.featuredProcessors = this.state.featuredProcessors.map(p => p.id === next.id ? next : p);
      if (same) Object.assign(this.track.processor, next);
      else {
        this.track = new SiliconTrack(next);
        this.state.gates = this.track.gates;
        this.installTrack();
      }
    } catch (error) {
      if (request === this.processorJob) this.state.processorError = messageOf(error);
    } finally {
      if (request === this.processorJob) this.state.loadingProcessor = false;
    }
  };
  start = () => {
    if (this.state.screen !== 'title' || this.state.loadingProcessor || this.portraitGate) return;
    unlockAudio();
    this.resetRun();
    this.banner(this.state.isTouch ? 'GATE 1 AHEAD · TAP GROUND (2) TO FLIP 0 → 1' : 'GATE 1 AHEAD · PRESS 2 (GROUND 0) TO FLIP 0 → 1 · A/D CARVE', 'lime', 4400);
  };
  resetRun = () => {
    this.processorJob++;
    this.pending = null;
    const { processor, featuredProcessors } = this.state;
    for (const gate of this.track.gates) { gate.passed = false; gate.blockedAt = 0; delete gate.lastProof; delete gate.relayBypass; }
    for (const orb of this.track.orbs) orb.collected = false;
    this.state = this.newState(processor, 'playing');
    this.state.featuredProcessors = featuredProcessors;
    this.usedPads.clear();
    this.checkedSweepers.clear();
    this.simTime = this.comboTime = 0;
    this.scoreMultiplier = 1;
    this.relayCharged = false;
    this.orbPositions = this.orbHomes.map(p => p.clone());
    this.place(0, 0);
    this.warmRpc();
  };
  returnToTitle = () => {
    this.resetRun();
    this.state.screen = 'title';
    this.clearInput();
  };
  resize = () => {
    const portrait = innerHeight > innerWidth;
    this.state.isTouch = touchDevice();
    this.portraitGate = portrait && (this.state.isTouch || innerWidth <= 640) && !this.portraitAllowed;
    this.state.portraitFallback = portrait && this.portraitAllowed;
    if (this.portraitGate) this.clearInput();
  };
  allowPortrait = () => { this.portraitAllowed = true; this.resize(); };
  setMuted = (value: boolean) => { muteAudio(value); this.state.muted = value; };
  setRpcCut = (cut: boolean) => {
    if (cut === getRpcCut()) return;
    cutRpc(cut);
    this.state.rpcCut = cut;
    this.state.blockNumber = null;
    this.state.consensusMode = 'OFFLINE';
    if (cut) this.state.evaluating = false;
    else {
      this.state.processorError = '';
      if (this.state.screen === 'title' && !this.state.processor.isLiveLoaded) void this.selectProcessor(this.state.processor.id);
      this.warmRpc();
    }
  };
  private warmRpc() {
    if (getRpcCut()) return;
    this.nextWarmup = performance.now() + 5500;
    const run = this.state;
    void fetchBlockNumber().then(block => {
      if (this.state === run && !getRpcCut() && (run.blockNumber ?? 0) <= block) {
        run.blockNumber = block;
        if (run.screen === 'title' && !run.loadingProcessor && !run.processor.isLiveLoaded && run.processorError) {
          void this.selectProcessor(run.processor.id);
        }
      }
    }, () => { if (this.state === run && run.blockNumber === null) this.nextWarmup = performance.now() + 1500; });
  }
  setMoveInput = (x: number, y: number) => {
    this.touchX = MathUtils.clamp(x, -1, 1);
    this.touchY = MathUtils.clamp(y, -1, 1);
  };
  setPhase = (phase: PlayerPhase) => {
    if (this.state.screen !== 'playing' || this.portraitGate || !(phase in PHASES) || this.state.phase === phase) return;
    this.state.phase = phase;
    this.squish = phase === 'GROUND' ? 0.82 : 1.13;
    playMorph(phase);
    this.emit({ type: 'phase', phase });
  };
  triggerJump = () => {
    if (this.state.screen !== 'playing' || this.portraitGate) return;
    if (this.state.phase === 'GROUND' && !this.grounded && this.coyote <= 0) {
      this.slam = true;
      this.vy = -28;
      this.jumpBuffer = 0;
      this.squish = 1.18;
      playSound('slam');
      this.emit({ type: 'slam' });
    } else this.jumpBuffer = BUFFER;
  };

  private clearInput = () => { this.keys.clear(); this.setMoveInput(0, 0); };
  private bindInputs() {
    window.addEventListener('blur', this.clearInput);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.clearInput(); updateHoverHum(0, this.state.phase, false); }
    });
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', e => {
      if (e.altKey || e.metaKey || e.ctrlKey || this.portraitGate || (e.target instanceof HTMLElement && e.target.closest('input,select,textarea,[contenteditable]'))) return;
      if ((e.code === 'Space' || e.code === 'Enter') && e.target instanceof HTMLElement && e.target.closest('button,a,summary')) return;
      if (e.code === 'Enter' && this.state.screen === 'title' && !e.repeat) { this.start(); return; }
      if (this.state.screen !== 'playing') return;
      if (MOVE_KEYS.has(e.code)) { e.preventDefault(); this.keys.add(e.code); return; }
      const phase = PHASE_KEYS[e.code];
      if (e.code === 'Space' || e.code === 'KeyR' || phase) e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'Space') this.triggerJump();
      else if (e.code === 'KeyR') this.resetRun();
      else if (phase) this.setPhase(phase);
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
  }

  private installTrack() {
    this.orbHomes.splice(0, this.orbHomes.length, ...this.track.orbs.map(o => this.track.surfacePoint(o.s, o.lateral, o.heightOffset)));
    this.orbPositions = this.orbHomes.map(p => p.clone());
    this.world.onTrack?.(this.track);
    this.place(0, 0);
  }
  private place(s: number, lateral: number) {
    this.s = MathUtils.clamp(s, 0, TRACK_LENGTH);
    this.lateral = MathUtils.clamp(lateral, -HALF_WIDTH, HALF_WIDTH);
    this.track.sample(this.s, this.frame);
    this.grounded = !this.frame.inGap;
    this.groundY = this.floorY();
    this.y = this.groundY;
    this.vy = this.hitStop = this.trauma = this.boostTime = this.accumulator = this.jumpBuffer = this.steer = this.invulnerable = this.coyote = 0;
    this.speed = 17;
    this.squish = this.timeScale = 1;
    this.slam = false;
    this.bounce = null;
    this.clearInput();
    this.syncPosition();
    this.emit({ type: 'reset' });
  }
  private teleportTo = (s: number, lateral = 0) => {
    if (this.state.screen === 'playing' && !this.pending && Number.isFinite(s) && Number.isFinite(lateral)) this.place(s, lateral);
  };
  private floorY() { return this.frame.pos.y + Math.tan(this.frame.bankRad) * this.lateral + HOVER_HEIGHT; }
  private syncPosition() { this.position.copy(this.frame.pos).addScaledVector(this.frame.right, this.lateral); this.position.y = this.y; }
  private emit(event: LocalWorldEvent) {
    this.world.onEvent?.({ ...event, s: this.s, position: this.position.clone() } as WorldEvent);
  }
  private banner(text: string, tone: 'lime' | 'gold' | 'red', duration = 2600) {
    this.state.feedbackBanner = { text, tone, expiresAt: performance.now() + duration };
  }
  private shake(amount: number) { this.trauma = Math.min(1, this.trauma + amount); }

  update(delta: number, time: number) {
    const dt = Math.max(0, Math.min(delta, 0.1));
    if (this.state.feedbackBanner && this.state.feedbackBanner.expiresAt <= performance.now()) this.state.feedbackBanner = null;
    this.trauma = Math.max(0, this.trauma - dt * 1.85);
    this.squish = MathUtils.damp(this.squish, 1, 10, dt);
    if (this.state.screen === 'playing' && !this.portraitGate) {
      this.state.elapsedSec += dt;
      this.comboTime = Math.max(0, this.comboTime - dt);
      if (!this.comboTime) this.state.combo = 0;
      this.invulnerable = Math.max(0, this.invulnerable - dt);
      const targetScale = this.pending ? 0.18 : 1;
      this.timeScale = MathUtils.damp(this.timeScale, targetScale, 23, dt);
      if (this.hitStop > 0) this.hitStop = Math.max(0, this.hitStop - dt);
      else {
        this.accumulator += dt * (this.bounce ? 1 : this.timeScale);
        while (this.accumulator >= FIXED_STEP && this.state.screen === 'playing' && this.hitStop === 0) {
          this.accumulator -= FIXED_STEP;
          this.tick(FIXED_STEP);
        }
      }
      const upcomingGate = this.track.gates.find(g => !g.passed && g.s >= this.s - 1);
      if (upcomingGate && upcomingGate.s - this.s < 58 && !this.pending && performance.now() >= this.nextWarmup) this.warmRpc();
    }
    if (this.ready && !getRpcCut() && this.state.blockNumber === null && performance.now() >= this.nextWarmup) this.warmRpc();
    const playing = this.state.screen === 'playing';
    this.state.speedKmh = playing && !this.bounce ? this.speed * this.timeScale * 3.6 : 0;
    this.state.progressPct = this.s / TRACK_LENGTH * 100;
    this.state.airborne = !this.grounded;
    updateHoverHum(playing ? this.speed * this.timeScale : 0, this.state.phase, playing && !this.portraitGate && !document.hidden);
    this.world.onFrame?.({ s: this.s, lateral: this.lateral, position: this.position, trackFrame: this.frame, groundY: this.groundY - HOVER_HEIGHT,
      speed: this.speed, steer: this.steer, squashY: this.squish, grounded: this.grounded, boosting: this.boostTime > 0, phase: this.state.phase,
      trauma: this.reducedMotion.matches ? 0 : this.trauma, timeScale: this.timeScale, simTime: this.simTime, relayCharged: this.relayCharged,
      orbPositions: this.orbPositions }, time, dt, this.state);
  }

  private tick(dt: number) {
    this.simTime += dt;
    if (this.bounce) {
      const b = this.bounce;
      b.time += dt;
      const u = Math.min(1, b.time / 0.34);
      this.s = MathUtils.lerp(b.start, b.end, 1 - (1 - u) ** 3);
      this.track.sample(this.s, this.frame);
      this.groundY = this.floorY();
      this.y = MathUtils.damp(this.y, this.groundY, 15, dt) + Math.sin(u * Math.PI) * dt * 2.2;
      if (u === 1) { this.bounce = null; this.y = this.groundY; this.grounded = true; }
      this.syncPosition();
      return;
    }
    const state = this.state, mode = state.phase, before = this.s;
    const held = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b));
    const x = MathUtils.clamp(this.touchX + held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'), -1, 1);
    const y = MathUtils.clamp(this.touchY + held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown'), -1, 1);
    this.boostTime = Math.max(0, this.boostTime - dt);
    const desiredSpeed = this.boostTime ? 44 : y < 0 ? MathUtils.lerp(17, 10, -y) : mode === 'CLOCK' ? 36 : MathUtils.lerp(17, 26, y);
    this.speed = MathUtils.damp(this.speed, desiredSpeed, this.boostTime ? 9 : 6, dt);
    const handling = this.grounded ? 11.6 : mode === 'SIGNAL' ? 11.3 : 8.3;
    this.lateral = MathUtils.clamp(this.lateral + x * handling * dt, -MAX_LATERAL, MAX_LATERAL);
    if (Math.abs(this.lateral) > HALF_WIDTH) this.lateral = MathUtils.damp(this.lateral, Math.sign(this.lateral) * (HALF_WIDTH - 0.7), 6.8, dt);
    this.steer = MathUtils.damp(this.steer, x, 20, dt);
    let nextS = Math.min(TRACK_LENGTH, this.s + this.speed * dt);
    const gate = this.pending?.gate ?? this.track.gates.find(g => !g.passed && before <= g.s && nextS >= g.s);
    if (gate) nextS = Math.min(nextS, gate.s + (this.pending ? 0.86 : 0));
    this.s = nextS;
    this.track.sample(this.s, this.frame);
    this.groundY = this.floorY();
    const onDeck = !this.frame.inGap && Math.abs(this.lateral) < HALF_WIDTH + 0.9;
    this.coyote = this.grounded ? COYOTE : Math.max(0, this.coyote - dt);
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      this.jumpBuffer = this.coyote = 0;
      this.grounded = this.slam = false;
      this.vy = mode === 'SIGNAL' ? 14.5 : 11;
      this.squish = 1.16;
      playSound('jump'); this.emit({ type: 'jump' });
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (before < this.track.jumpArc.launchS && nextS >= this.track.jumpArc.launchS) {
      // The full-width kicker carries even a braking rider across the 24 m void.
      this.y = Math.max(this.y, this.groundY);
      this.vy = this.y - this.groundY < 1 ? Math.max(8.4, this.vy) : Math.max(3.5, this.vy);
      this.coyote = 0; this.grounded = this.slam = false;
      this.boost('ramp', 0, 1.15);
      this.speed = 44;
    }
    if (this.grounded && onDeck) { this.y = this.groundY; this.vy = 0; }
    else {
      this.grounded = false;
      this.vy = Math.max(-36, this.vy - (this.slam ? 42 : mode === 'SIGNAL' ? 21 : 25) * dt);
      this.y += this.vy * dt;
      if (onDeck && this.vy < 0 && this.y <= this.groundY && this.y > this.groundY - 1.8) {
        this.squish = this.slam ? 0.69 : Math.max(0.83, 1 + this.vy * 0.01);
        if (this.slam) { this.hitStop = 0.025; this.shake(0.35); }
        this.slam = false;
        this.grounded = true; this.vy = 0; this.y = this.groundY;
        this.emit({ type: 'land' });
      }
    }
    if (this.y < -0.1) {
      this.emit({ type: 'recover' });
      this.place(this.s >= GAP_START - 3 && this.s <= GAP_END + 25 ? GAP_START - 14 : Math.max(0, this.s - 8), 0);
      this.banner('BACK ON THE SKYWAY · THE KICKER LAUNCHES YOU', 'gold');
      return;
    }
    this.syncPosition();
    if (before < RELAY_S && this.s >= RELAY_S && this.y > this.frame.pos.y) {
      this.relayCharged = true;
      this.state.busChargeBits |= 2;
      this.banner('TAPERELAY CHARGED · BUS BIT A = 1', 'lime');
      this.emit({ type: 'relay' });
    }
    this.collectOrbs(dt);
    this.checkProps(before);
    if (gate && !this.pending && this.s >= gate.s && performance.now() >= gate.blockedAt) {
      if (gate.index === 5 && state.gatesCleared < 4) {
        this.banner('CLEAR THE FOUR BUS GATES FIRST', 'gold');
        const missed = this.track.gates.find(g => !g.passed);
        if (missed) this.place(missed.s - 12, 0);
      } else void this.attemptGate(gate).catch(() => {});
    }
    if (this.s >= TRACK_LENGTH && this.state.gatesCleared === 5) {
      state.screen = 'victory';
      state.grade = state.orbsCollected >= 32 && state.maxCombo >= 6 ? 'S' : state.orbsCollected >= 15 || state.maxCombo >= 4 ? 'A' : 'B';
      playSound('core');
      this.emit({ type: 'core' });
    }
  }

  private boost(source: 'pad' | 'ramp' | 'gate', id: number, time: number) {
    this.boostTime = Math.max(this.boostTime, time);
    this.shake(source === 'ramp' ? 0.39 : 0.2);
    if (source !== 'gate') playSound('boost');
    this.emit({ type: 'boost', source, id });
  }
  private checkProps(before: number) {
    for (const pad of this.track.boosts) {
      if (this.usedPads.has(pad.id) || !this.grounded || Math.abs(this.s - pad.s) > pad.length / 2 || Math.abs(this.lateral - pad.lateral) > (pad.id === 1 ? 2.7 : 1.4)) continue;
      this.usedPads.add(pad.id);
      this.boost('pad', pad.id, 0.92);
      this.banner('TURBO PAD · 44 M/S', 'gold', 1000);
    }
    for (const item of this.track.sweepers) {
      if (this.checkedSweepers.has(item.id) || before > item.s || this.s < item.s) continue;
      this.checkedSweepers.add(item.id);
      const beam = sampleSweeper(item, this.simTime);
      const beamY = this.frame.pos.y + beam.height;
      if (Math.abs(this.lateral - beam.lateral) > beam.halfSpan || Math.abs(this.y + 0.6 - beamY) > 0.84 || this.invulnerable > 0) continue;
      if (this.state.phase === 'CLOCK') {
        this.state.score += 250 * this.scoreMultiplier;
        this.banner('+250 · PHASE DASH!', 'lime');
        playSound('phaseDash');
        this.emit({ type: 'sweeper', id: item.id, phased: true });
      } else {
        this.state.combo = Math.max(1, this.state.combo - 2);
        this.comboTime = Math.max(this.comboTime, 0.8);
        this.invulnerable = 0.8;
        this.speed *= 0.72;
        this.vy = Math.max(3.1, this.vy);
        this.grounded = false;
        this.shake(0.48);
        this.banner('CLOCK PULSE HIT · JUMP OR SWITCH TO CLOCK (3)', 'red');
        playSound('laserHit');
        this.emit({ type: 'sweeper', id: item.id, phased: false });
      }
    }
  }
  private collectOrbs(dt: number) {
    const state = this.state;
    const magnet = state.phase === 'GROUND';
    this.orbTarget.copy(this.position);
    this.orbTarget.y += 0.5;
    for (const orb of this.track.orbs) {
      if (orb.collected || Math.abs(orb.s - this.s) > 12) continue;
      const p = this.orbPositions[orb.id], home = this.orbHomes[orb.id];
      const distanceSq = p.distanceToSquared(this.orbTarget);
      if (magnet && distanceSq < 4.8 ** 2) p.lerp(this.orbTarget, 1 - Math.exp(-16 * dt));
      else p.lerp(home, 1 - Math.exp(-8 * dt));
      if (p.distanceToSquared(this.orbTarget) > 1.0 ** 2) continue;
      orb.collected = true;
      state.orbsCollected++;
      state.busChargeBits = ((state.busChargeBits << 1) | orb.bitValue) & 15;
      state.combo = Math.min(8, state.combo + 1);
      state.maxCombo = Math.max(state.maxCombo, state.combo);
      this.comboTime = 3;
      const points = 50 * state.combo * this.scoreMultiplier;
      state.score += points;
      playOrb(state.combo);
      this.emit({ type: 'orb', id: orb.id, points, combo: state.combo });
    }
  }

  private attemptGate(gate: GateSpec): Promise<CircuitProofRecord> {
    const state = this.state, started = performance.now();
    const phase = state.phase;
    const bypassPhase = gate.method === 'step' ? 'GROUND' : 'CLOCK';
    const bypass = gate.index === 3 && gate.relayBypass && phase === bypassPhase;
    const target = bypass ? relayBypassGate(gate) : gate;
    const call = bypass ? { inputHex: '0x02', multiplier: 1, stateHex: undefined } :
      courseGateCall(gate, state.processor, phase, state.busChargeBits, state.latchStateHex, this.relayCharged);
    const pending: PendingGate = { gate, callInput: call?.inputHex ?? '0x' };
    const lane = gate.lanes.reduce((a, b) => Math.abs(a.offset - this.lateral) <= Math.abs(b.offset - this.lateral) ? a : b);
    const matchedPhase = lane.phase === phase || (gate.index === 4 && lane.phase === 'SIGNAL' && phase === 'CLOCK');
    const styleBonus = !bypass && gate.index < 5 && lane.isCorrect && matchedPhase && Math.abs(this.lateral - lane.offset) <= lane.width * 0.5;
    const apply = (proof: CircuitProofRecord) => {
      if (this.pending !== pending || this.state !== state) return proof;
      this.pending = null;
      state.evaluating = false;
      gate.lastProof = state.lastProof = proof;
      if (!proof.error) {
        state.receipt.push(proof);
        state.blockNumber = proof.blockNumber;
        state.consensusMode = proof.consensus;
        if (proof.nextStateHex !== undefined) state.latchStateHex = proof.nextStateHex;
      } else if (proof.consensus === 'OFFLINE') state.consensusMode = 'OFFLINE';
      if (proof.passed) {
        gate.passed = true;
        state.gatesCleared++;
        this.scoreMultiplier = Math.max(this.scoreMultiplier, proof.multiplier);
        state.score += 500 * this.scoreMultiplier * (styleBonus ? 2 : 1);
        this.hitStop = 0.05;
        this.shake(gate.index === 5 ? 0.64 : 0.48);
        this.boost('gate', gate.index, 0.55);
        this.banner(gate.index === 5 ? `CORE AWAKE · ${proof.outputHex} · ${proof.consensus}` :
          `${proof.inputHex} → ${proof.outputHex} FLIPPED! · ${bypass ? 'XOR BYPASS · ' : ''}${proof.consensus}${proof.multiplier > 1 ? ' · ×3 SCORE' : styleBonus ? ' · PERFECT LINE ×2' : ''}`, 'lime');
        playSound('unlock');
      } else {
        const end = gate.s - 7;
        gate.blockedAt = performance.now() + 270;
        this.bounce = { start: this.s, end, time: 0 };
        this.speed = 12;
        this.slam = false; this.vy = 0;
        this.shake(0.46);
        if (!proof.error && gate.index === 3 && !usesRelayXor(state.processor) && !hasFeaturedTruthTable(state.processor) &&
          state.receipt.filter(r => r.gateIndex === 3 && !r.passed && r.processor === gate.processor).length >= 3) gate.relayBypass = true;
        const hint = gate.relayBypass ? `${bypassPhase} (${PHASES[bypassPhase].key}) FOR VERIFIED XOR BYPASS` : proof.hint;
        this.banner(proof.error ?? `${proof.outputHex} · LOCKED${hint ? ` · ${hint}` : ''}`, 'red', 3700);
        playSound('fail');
      }
      this.emit({ type: 'gate-resolved', gate, proof });
      return proof;
    };
    this.pending = pending;
    const live = !getRpcCut() && !!call;
    state.evaluating = live;
    if (live) this.emit({ type: 'gate-scan', gate: target, inputHex: pending.callInput });
    const task = getRpcCut() ? Promise.reject(new XLayerRpcOfflineError()) : call ? verifyCircuitGate(target, call) : Promise.reject(new Error('NEEDS CLOCK (3) · NO STEP CALL'));
    pending.work = task.then(apply, error => apply({
      gateIndex: target.index, zoneName: target.name, gateLabel: target.title, method: target.method,
      processor: target.processor, processorName: target.processorName, circuitId: target.circuitId, inputHex: pending.callInput, stateHex: call?.stateHex,
      outputHex: '', passed: false, multiplier: 1, blockNumber: 0, latencyMs: Math.round(performance.now() - started), consensus: 'OFFLINE',
      rpcUrls: [], error: messageOf(error), timestamp: Date.now(),
    }));
    return pending.work;
  }
}