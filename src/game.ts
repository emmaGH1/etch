import { Vector3 } from 'three';
import { isAudioUnlocked, isMuted, playFormShift, playOrb, playSound, setMuted as muteAudio, setMusicState, unlockAudio } from './audio';
import { LEVELS, createWorldState, getLevel } from './levels';
import { FIXED_STEP, canUnpuddleAt, createPlayerSim, placePlayer, raycastShadowY, stepPhysics, type PhysicsEvent, type PlayerSim } from './physics';
import { FORMS, PHASES, formToPhase, getChipPerk, phaseToDefaultForm, type CircuitProofRecord, type GameHudState, type GateSpec, type LevelDef, type PlayerForm, type PlayerFrameSnapshot, type PlayerPhase, type ProcessorMeta, type WorldDynamicState } from './types';
import { buildCourseGates, courseGateCall, FEATURED_PROCESSORS, fetchBlockNumber, getRpcCut, hasFeaturedTruthTable, loadProcessor, relayBypassGate, setRpcCut as cutRpc, usesRelayXor, verifyCircuitGate, XLayerRpcOfflineError } from './xlayer/tapeout';

const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']);
const FORM_KEYS: Record<string, PlayerForm> = {
  Digit1: 'SPARK', Digit2: 'DIE', KeyQ: 'DIE', Digit3: 'CLOCK', KeyE: 'CLOCK',
  ShiftLeft: 'FLOW', ShiftRight: 'FLOW', Digit4: 'FLOW', KeyF: 'FLOW',
};
const ALTAR_RADIUS = 2.25, ALTAR_COOLDOWN = 900;
const LATCHED_HINT = 'Latched circuit requires CLOCK (3) to execute step()!';
const touchDevice = () => {
  const override = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('touch');
  return override === '1' || (override !== '0' && ((typeof matchMedia !== 'undefined' && matchMedia('(any-pointer: coarse)').matches) ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)));
};
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const messageOf = (error: unknown) => error instanceof Error ? error.message : 'CIRCUIT UNVERIFIED';
const isStage = (index: number) => Number.isInteger(index) && index >= 1 && index <= LEVELS.length;
type Position = [number, number, number];

type LocalWorldEvent =
  { type: 'reset' | 'jump' | 'doubleJump' | 'mantle' | 'slam' | 'land' | 'relay' | 'core' | 'recover' | 'blocked-unpuddle' | 'stage-clear' }
  | { type: 'form'; form: PlayerForm; phase: PlayerPhase }
  | { type: 'splash'; hazard: LevelDef['hazardType'] }
  | { type: 'break' | 'lever' | 'spring'; id: string }
  | { type: 'checkpoint'; index: number }
  | { type: 'orb'; id: number; bitValue: 0 | 1; points: number; combo: number }
  | { type: 'gate-scan'; gate: Readonly<GateSpec>; inputHex: string }
  | { type: 'gate-resolved'; gate: Readonly<GateSpec>; proof: CircuitProofRecord };

export type WorldEvent = { position: Vector3; stageIndex: number } & LocalWorldEvent;

export interface WorldFrame extends PlayerFrameSnapshot {
  readonly position: Vector3;
  readonly player: Readonly<PlayerFrameSnapshot>;
  readonly level: LevelDef;
  readonly dynamic: WorldDynamicState;
  readonly simTime: number;
  readonly trauma: number;
}

export type RiderFrame = WorldFrame;

export interface WorldRendererHooks {
  onLevel?(level: LevelDef, dynamic: WorldDynamicState): void;
  /** Vector and dynamic state are borrowed, read-only for the renderer; copy before storing a historic snapshot. */
  onFrame?(frame: Readonly<WorldFrame>, time: number, dt: number, hud: Readonly<GameHudState>): void;
  onEvent?(event: WorldEvent): void;
}

export interface HudControls {
  start(): void;
  selectProcessor(id: ProcessorMeta['id']): Promise<void>;
  loadStage(index: number): void;
  nextStage(): void;
  setMoveInput(x: number, y: number): void;
  setForm(form: PlayerForm): void;
  setPhase(phase: PlayerPhase): void;
  triggerJump(): void;
  adjustCamera(dYaw: number): void;
  adjustCameraPitch?(dPitch: number): void;
  adjustCameraZoom?(dDist: number): void;
  resetCameraBehind?(): void;
  setRpcCut(cut: boolean): void;
  setMuted(muted: boolean): void;
  allowPortrait(): void;
  resetRun(): void;
  resetStage(): void;
  returnToTitle(): void;
}

export interface GameQA {
  getState(): GameHudState & { pos: Position; speed: number; ready: boolean; player: PlayerFrameSnapshot; world: WorldDynamicState };
  start(): void;
  selectProcessor(id: ProcessorMeta['id']): Promise<void>;
  loadStage(index: number): void;
  nextStage(): void;
  setForm(form: PlayerForm): void;
  setPhase(phase: PlayerPhase): void;
  teleportTo(x: number | Position, y?: number, z?: number): void;
  teleportToGate(index: number): void;
  triggerGate(index: number): Promise<CircuitProofRecord>;
  setRpcCut(cut: boolean): void;
  resetRun(): void;
}

type PendingGate = { gate: GateSpec; work?: Promise<CircuitProofRecord>; cut: boolean };
type BitPickup = { stageIndex: number; bit: 0 | 1; points: number };

export class Game implements HudControls {
  readonly qa: GameQA;
  readonly position = new Vector3();
  private readonly keys = new Set<string>();
  private readonly cooldown = new Map<PlayerForm, number>();
  private readonly reducedMotion = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;
  private state: GameHudState;
  private currentLevel = getLevel(1);
  private worlds = LEVELS.map(level => createWorldState(level.stageIndex));
  private dynamic = this.worlds[0];
  private sim: PlayerSim = createPlayerSim(this.currentLevel, this.dynamic);
  private stageTimes = LEVELS.map(() => 0);
  private bitPickups: BitPickup[] = [];
  private scoreMultiplier = 1;
  private ready = false;
  private processorJob = 0;
  private portraitAllowed = false;
  private portraitGate = false;
  private touchX = 0;
  private touchY = 0;
  private spaceHeld = false;
  private jumpPressed = false;
  private jumpReleased = false;
  private accumulator = 0;
  private nextWarmup = 0;
  private comboTime = 0;
  private trauma = 0;
  private pending: PendingGate | null = null;
  private bounce: { x0: number; y0: number; z0: number; x: number; y: number; z: number; elapsed: number } | null = null;
  private retryInner = false;
  private whisperOverride: { text: string; until: number } | null = null;

  constructor(private readonly renderer: WorldRendererHooks = {}) {
    this.state = this.newState({ ...FEATURED_PROCESSORS[0] }, 'title');
    this.qa = {
      getState: this.getState, start: this.start, selectProcessor: this.selectProcessor, loadStage: this.loadStage,
      nextStage: this.nextStage, setForm: this.setForm, setPhase: this.setPhase, teleportTo: this.teleportTo,
      teleportToGate: this.teleportToGate, triggerGate: this.triggerGate, setRpcCut: this.setRpcCut, resetRun: this.resetRun,
    };
    this.resize();
    this.syncPlayer();
    this.renderer.onLevel?.(this.currentLevel, this.dynamic);
    if (typeof window !== 'undefined') {
      this.bindInputs();
      if (import.meta.env?.DEV || navigator.webdriver || new URLSearchParams(location.search).get('qa') === '1') {
        (window as Window & { __GAME_QA__?: GameQA }).__GAME_QA__ = this.qa;
      }
    }
  }

  private newState(processor: ProcessorMeta, screen: GameHudState['screen']): GameHudState {
    const level = getLevel(1);
    return {
      screen, stageIndex: 1, stageTitle: level.title, stageSubtitle: level.subtitle, stageClearQuote: level.clearQuote,
      stageProgress: LEVELS.map(l => ({ stageIndex: l.stageIndex, title: l.title, passed: false, orbsCollected: 0, totalOrbs: l.orbs.length, clearTimeSec: null })),
      processor, featuredProcessors: FEATURED_PROCESSORS.map(p => ({ ...p })), loadingProcessor: false, processorError: '',
      form: 'SPARK', phase: 'SIGNAL', score: 0, combo: 0, maxCombo: 0, orbsCollected: 0, totalOrbs: LEVELS.reduce((total, l) => total + l.orbs.length, 0),
      stageOrbsCollected: 0, stageTotalOrbs: level.orbs.length, elapsedSec: 0, stageElapsedSec: 0,
      gates: buildCourseGates(processor), gatesCleared: 0, busChargeBits: 0, latchStateHex: '0x', relayCharged: false,
      nearAltar: false, blockNumber: null, consensusMode: 'OFFLINE', rpcCut: getRpcCut(), evaluating: false, lastProof: null,
      receipt: [], grade: 'B', whisper: '', feedbackBanner: null, muted: isMuted(), audioUnlocked: isAudioUnlocked(), airborne: false,
      portraitFallback: this.portraitAllowed && typeof innerHeight !== 'undefined' && innerHeight > innerWidth, isTouch: touchDevice(),
    };
  }

  get hudState(): Readonly<GameHudState> { return this.state; }
  get showPortraitGate() { return this.portraitGate; }
  get level(): LevelDef { return this.currentLevel; }
  get worldState(): Readonly<WorldDynamicState> { return this.dynamic; }
  get cameraPitch() { return this.sim.camPitch; }
  get cameraDist() { return this.sim.camDist; }
  get playerState(): PlayerFrameSnapshot { return this.snapshot(); }

  setReady() {
    if (this.ready) return;
    this.ready = true;
    if (!getRpcCut()) {
      if (this.state.screen === 'title') void this.selectProcessor(this.state.processor.id);
      this.warmRpc();
    }
  }

  getState = (): ReturnType<GameQA['getState']> => ({ ...structuredClone(this.state), pos: this.position.toArray(),
    speed: Math.hypot(this.sim.vx, this.sim.vz), ready: this.ready, player: this.snapshot(), world: structuredClone(this.dynamic) });

  selectProcessor = async (id: ProcessorMeta['id']) => {
    if (this.state.screen !== 'title') return;
    const request = ++this.processorJob;
    this.state.loadingProcessor = true;
    this.state.processorError = '';
    try {
      const next = await loadProcessor(id);
      if (request !== this.processorJob || this.state.screen !== 'title') return;
      this.state.processor = next;
      this.state.featuredProcessors = this.state.featuredProcessors.map(p => p.id === next.id ? next : p);
      this.state.gates = buildCourseGates(next);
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
    setMusicState(this.state.screen, this.state.stageIndex);
    if (this.state.isTouch && typeof document !== 'undefined') {
      const orient = screen.orientation as (ScreenOrientation & { lock?: (o: string) => Promise<void> }) | undefined;
      void document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
        .then(() => orient?.lock?.('landscape'))
        .catch(() => { /* Best-effort landscape fullscreen; browsers without lock support stay playable. */ });
    }
  };

  resetRun = () => { this.newRun('playing'); };

  returnToTitle = () => { this.newRun('title'); };

  private newRun(screen: GameHudState['screen']) {
    this.processorJob++;
    this.detachGate();
    const { processor, featuredProcessors, blockNumber } = this.state;
    this.state = this.newState(processor, screen);
    this.state.featuredProcessors = featuredProcessors;
    this.state.blockNumber = blockNumber;
    this.worlds = LEVELS.map(level => createWorldState(level.stageIndex));
    this.stageTimes.fill(0);
    this.bitPickups = [];
    this.scoreMultiplier = 1;
    this.enterStage(1, 'SPARK', screen);
    this.warmRpc();
  }

  loadStage = (index: number) => {
    if (!isStage(index) || this.state.loadingProcessor || this.portraitGate) return;
    if (index === this.state.stageIndex && this.state.screen === 'playing') return;
    this.enterStage(index, this.sim.form, 'playing');
  };

  nextStage = () => {
    if (this.state.screen !== 'stage-clear') return;
    const next = Math.min(LEVELS.length, this.state.stageIndex + 1);
    this.enterStage(next, 'SPARK', 'playing');
  };

  resetStage = () => {
    if (this.state.screen !== 'playing' && this.state.screen !== 'stage-clear') return;
    const index = this.state.stageIndex;
    const refreshed = createWorldState(index);
    refreshed.altarPassed = this.state.gates[index - 1].passed;
    this.worlds[index - 1] = refreshed;
    this.stageTimes[index - 1] = 0;
    this.bitPickups = this.bitPickups.filter(p => {
      if (p.stageIndex !== index) return true;
      this.state.score -= p.points;
      return false;
    });
    this.state.orbsCollected = this.bitPickups.length;
    this.refreshBus();
    this.enterStage(index, 'SPARK', 'playing');
  };

  private enterStage(index: number, form: PlayerForm, screen: GameHudState['screen']) {
    this.detachGate();
    this.currentLevel = getLevel(index);
    this.dynamic = this.worlds[index - 1];
    this.sim = createPlayerSim(this.currentLevel, this.dynamic, form);
    this.accumulator = this.comboTime = this.trauma = 0;
    this.bounce = this.whisperOverride = null;
    this.retryInner = false;
    this.cooldown.clear();
    this.clearInput();
    const level = this.currentLevel, state = this.state;
    Object.assign(state, {
      screen, stageIndex: index, stageTitle: level.title, stageSubtitle: level.subtitle, stageClearQuote: level.clearQuote,
      stageElapsedSec: this.stageTimes[index - 1], stageTotalOrbs: level.orbs.length,
      stageOrbsCollected: this.dynamic.orbsCollected.filter(Boolean).length, nearAltar: false, combo: 0,
      relayCharged: this.dynamic.relayCharged, feedbackBanner: null, lastProof: null, whisper: '',
    });
    state.stageProgress[index - 1].orbsCollected = state.stageOrbsCollected;
    this.syncPlayer();
    setMusicState(screen, index);
    this.renderer.onLevel?.(level, this.dynamic);
    this.emit({ type: 'reset' });
  }

  resize = () => {
    const portrait = typeof innerHeight !== 'undefined' && innerHeight > innerWidth;
    this.state.isTouch = touchDevice();
    this.portraitGate = false;
    this.state.portraitFallback = portrait;
  };

  allowPortrait = () => { this.portraitAllowed = true; this.resize(); };
  setMuted = (value: boolean) => { muteAudio(value); this.state.muted = value; };

  setRpcCut = (cut: boolean) => {
    if (cut === getRpcCut()) return;
    cutRpc(cut);
    this.state.rpcCut = cut;
    this.state.blockNumber = null;
    this.state.consensusMode = 'OFFLINE';
    if (cut) {
      if (this.pending) this.pending.cut = true;
      this.dynamic.evaluating = this.state.evaluating = false;
      this.banner('RPC CUT · FAIL-CLOSED · X LAYER RPC OFFLINE · CIRCUIT UNVERIFIED', 'red', 4800);
    } else {
      this.state.processorError = '';
      this.state.feedbackBanner = this.state.lastProof?.error ? null : this.state.feedbackBanner;
      if (this.state.lastProof?.error) this.state.lastProof = null;
      if (this.state.screen === 'title' && !this.state.processor.isLiveLoaded) void this.selectProcessor(this.state.processor.id);
      this.warmRpc();
    }
  };

  private warmRpc() {
    if (getRpcCut()) return;
    this.nextWarmup = performance.now() + 6000;
    const run = this.state;
    void fetchBlockNumber().then(block => {
      if (this.state === run && !getRpcCut() && (run.blockNumber ?? 0) <= block) run.blockNumber = block;
    }, () => { if (this.state === run && run.blockNumber === null) this.nextWarmup = performance.now() + 2500; });
  }

  setMoveInput = (x: number, y: number) => {
    this.touchX = clamp(Number.isFinite(x) ? x : 0, -1, 1);
    this.touchY = clamp(Number.isFinite(y) ? y : 0, -1, 1);
  };

  setPhase = (phase: PlayerPhase) => { if (Object.hasOwn(PHASES, phase)) this.setForm(phaseToDefaultForm(phase)); };

  setForm = (form: PlayerForm) => {
    if ((this.state.screen !== 'playing' && this.state.screen !== 'stage-clear') || this.portraitGate ||
      this.pending || !Object.hasOwn(FORMS, form) || this.sim.form === form) return;
    if (this.sim.form === 'FLOW' && form !== 'FLOW' && !canUnpuddleAt(this.sim.x, this.sim.y, this.sim.z, this.currentLevel, this.dynamic)) {
      this.physicsEvent({ type: 'blocked-unpuddle', position: this.position.toArray() });
      return;
    }
    this.sim.form = form;
    this.sim.slamming = false;
    this.sim.squish = form === 'FLOW' ? .82 : 1.13;
    this.formChanged(form, [this.sim.x, this.sim.y, this.sim.z]);
  };

  private formChanged(form: PlayerForm, position: Position) {
    this.state.form = form;
    this.state.phase = formToPhase(form);
    this.retryInner = false;
    if (this.whisperOverride?.text === LATCHED_HINT && form === 'CLOCK') this.whisperOverride = null;
    playFormShift(form);
    this.emit({ type: 'form', form, phase: this.state.phase }, position);
  }

  triggerJump = () => {
    if (this.state.screen === 'playing' && !this.portraitGate && !this.pending && !this.bounce) this.jumpPressed = true;
  };

  adjustCamera = (dYaw: number) => {
    if (Number.isFinite(dYaw)) {
      const yaw = this.sim.camYaw + dYaw;
      this.sim.camYaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    }
  };

  adjustCameraPitch = (dPitch: number) => {
    if (Number.isFinite(dPitch)) this.sim.camPitch = clamp(this.sim.camPitch + dPitch, .14, .82);
  };

  adjustCameraZoom = (dDist: number) => {
    if (Number.isFinite(dDist)) this.sim.camDist = clamp(this.sim.camDist + dDist, 4.2, 10.8);
  };

  resetCameraBehind = () => {
    const yaw = this.sim.yaw - Math.PI;
    this.sim.camYaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    this.sim.camPitch = .36;
    this.sim.camDist = 6.3;
  };

  private clearInput = () => {
    this.keys.clear();
    this.setMoveInput(0, 0);
    this.jumpPressed = this.jumpReleased = this.spaceHeld = false;
    this.sim.spaceHeld = false;
  };

  private bindInputs() {
    window.addEventListener('blur', this.clearInput);
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clearInput(); });
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('touchstart', unlockAudio, { passive: true });
    window.addEventListener('click', unlockAudio, { passive: true });
    window.addEventListener('keydown', e => {
      unlockAudio();
      if (e.altKey || e.metaKey || e.ctrlKey || this.portraitGate ||
        (e.target instanceof HTMLElement && e.target.closest('input,select,textarea,[contenteditable]'))) return;
      if ((e.code === 'Space' || e.code === 'Enter') && e.target instanceof HTMLElement && e.target.closest('button,a,summary')) return;
      if (e.code === 'Enter' && !e.repeat) {
        if (this.state.screen === 'title') this.start();
        else if (this.state.screen === 'stage-clear') this.nextStage();
        return;
      }
      if (e.code === 'KeyM' && !e.repeat) {
        e.preventDefault(); this.setMuted(!this.state.muted); return;
      }
      if (e.code === 'KeyR' && !e.repeat && (this.state.screen === 'playing' || this.state.screen === 'stage-clear')) {
        e.preventDefault(); this.resetStage(); return;
      }
      if (this.state.screen !== 'playing') return;
      if (MOVE_KEYS.has(e.code) || e.code === 'KeyJ' || e.code === 'KeyL' || e.code === 'BracketLeft' || e.code === 'BracketRight') { e.preventDefault(); this.keys.add(e.code); return; }
      if (e.code === 'KeyC' && !e.repeat) { e.preventDefault(); this.resetCameraBehind(); return; }
      const form = FORM_KEYS[e.code];
      if (e.code === 'Space' || form) e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'Space') { this.spaceHeld = true; this.triggerJump(); }
      else if (form) this.setForm(form === 'FLOW' && this.sim.form === 'FLOW' ? 'SPARK' : form);
    });
    window.addEventListener('keyup', e => {
      this.keys.delete(e.code);
      if (e.code === 'Space' && this.spaceHeld) { this.spaceHeld = false; this.jumpReleased = true; }
    });
  }

  private teleportTo = (x: number | Position, y?: number, z?: number) => {
    const pos = typeof x === 'number' ? [x, y ?? NaN, z ?? NaN] as Position : x;
    if (this.state.screen !== 'playing' || this.pending || pos.length !== 3 || !pos.every(Number.isFinite)) return;
    this.place(pos);
  };

  private teleportToGate = (index: number) => {
    if (!isStage(index) || this.portraitGate || this.state.loadingProcessor) return;
    if (this.state.stageIndex !== index || this.state.screen !== 'playing') this.loadStage(index);
    if (this.pending) return;
    const [x, y, z] = this.currentLevel.altar;
    const floor = raycastShadowY(x, y + .1, z + 3.2, this.currentLevel, this.dynamic);
    this.place([x, floor.y, z + 3.2]);
  };

  private triggerGate = (index: number): Promise<CircuitProofRecord> => {
    if (!isStage(index) || this.portraitGate || this.state.loadingProcessor) return Promise.reject(new Error('NO ACTIVE GATE'));
    const gate = this.state.gates[index - 1];
    if (gate.passed && gate.lastProof && this.state.stageIndex === index && this.state.screen !== 'playing') return Promise.resolve(gate.lastProof);
    if (this.state.stageIndex !== index || this.state.screen !== 'playing') this.loadStage(index);
    if (gate.passed && gate.lastProof) return Promise.resolve(gate.lastProof);
    if (this.pending?.gate === gate && this.pending.work) return this.pending.work;
    if (this.pending) return Promise.reject(new Error('VERIFICATION IN PROGRESS'));
    this.place(this.currentLevel.altar);
    if (index === 5 && this.state.gatesCleared < 4) return Promise.reject(new Error(this.lockCore()));
    return this.attemptGate(gate);
  };

  private place(position: readonly [number, number, number]) {
    placePlayer(this.sim, this.currentLevel, this.dynamic, position);
    this.bounce = null;
    this.accumulator = 0;
    this.clearInput();
    this.syncPlayer();
    this.emit({ type: 'reset' });
  }

  private syncPlayer() {
    this.position.set(this.sim.x, this.sim.y, this.sim.z);
    this.state.form = this.sim.form;
    this.state.phase = formToPhase(this.sim.form);
    this.state.airborne = !this.sim.grounded;
    const [x, y, z] = this.currentLevel.altar;
    this.state.nearAltar = Math.hypot(this.sim.x - x, this.sim.z - z) < ALTAR_RADIUS && Math.abs(this.sim.y - y) < 1.8;
  }

  private snapshot(): PlayerFrameSnapshot {
    const { x, y, z, vx, vy, vz, yaw, camYaw, form, grounded, slamming, inUpdraft, squish, shadowY, shadowScale, respawnFlash, airJumpsLeft, flipTimer, turnRate } = this.sim;
    return { x, y, z, vx, vy, vz, yaw, camYaw, form, phase: formToPhase(form), grounded, slamming, inUpdraft,
      squashY: squish, shadowY, shadowScale, respawnFlash, speed: Math.hypot(vx, vz),
      airJumpsLeft, flipProgress: flipTimer > 0 ? 1 - flipTimer / .42 : 0, turnRate, faceCamera: this.state.screen === 'title' };
  }

  private emit(event: LocalWorldEvent, position?: Position) {
    if (!this.renderer.onEvent) return;
    const p = position ? new Vector3(...position) : this.position.clone();
    this.renderer.onEvent({ ...event, position: p, stageIndex: this.state.stageIndex });
  }

  private banner(text: string, tone: 'lime' | 'gold' | 'red', duration = 2500) {
    this.state.feedbackBanner = { text, tone, expiresAt: performance.now() + duration };
  }

  private whisper(text: string, duration = 2400) {
    this.state.whisper = text;
    this.whisperOverride = { text, until: performance.now() + duration };
  }

  private physicsEvent = (event: PhysicsEvent) => {
    switch (event.type) {
      case 'form': this.formChanged(event.form, event.position); return;
      case 'blocked-unpuddle': this.whisper('Not enough headroom. Stay in FLOW until you clear the bar.'); break;
      case 'break':
        this.trauma = Math.min(1, this.trauma + .35);
        playSound(event.type); break;
      case 'splash':
        this.state.combo = this.comboTime = 0;
        this.whisper(this.currentLevel.hazardType === 'lava' ? 'Back at the last checkpoint. Watch the lava!' : 'Back at the last checkpoint. Try the next jump.');
        this.trauma = Math.min(1, this.trauma + .25);
        playSound(event.type); break;
      case 'slam':
        this.trauma = Math.min(1, this.trauma + .15);
        playSound(event.type); break;
      default: playSound(event.type); break;
    }
    const { position, ...detail } = event;
    this.emit(detail, position);
  };

  update(delta: number, time: number) {
    const dt = Number.isFinite(delta) ? clamp(delta, 0, .1) : 0;
    const now = performance.now();
    this.state.audioUnlocked = isAudioUnlocked();
    if (this.state.feedbackBanner && this.state.feedbackBanner.expiresAt <= now) this.state.feedbackBanner = null;
    this.trauma = Math.max(0, this.trauma - dt * 1.85);
    if (this.state.screen === 'playing' && !this.portraitGate) {
      this.accumulator += dt;
      while (this.accumulator + 1e-9 >= FIXED_STEP && this.state.screen === 'playing') {
        this.accumulator -= FIXED_STEP;
        this.tick(FIXED_STEP);
      }
    }
    if (this.ready && !getRpcCut() && !this.pending && now >= this.nextWarmup && (this.state.blockNumber === null || this.state.nearAltar)) this.warmRpc();
    if (this.renderer.onFrame) {
      const player = this.snapshot();
      this.renderer.onFrame({ ...player, player, position: this.position, level: this.currentLevel, dynamic: this.dynamic,
        simTime: this.dynamic.simTime, trauma: this.reducedMotion?.matches ? 0 : this.trauma }, time, dt, this.state);
    }
  }

  private tick(dt: number) {
    const state = this.state, sim = this.sim;
    state.elapsedSec += dt;
    state.stageElapsedSec = this.stageTimes[state.stageIndex - 1] += dt;
    this.comboTime = Math.max(0, this.comboTime - dt);
    if (!this.comboTime) state.combo = 0;
    this.adjustCamera((Number(this.keys.has('KeyL') || this.keys.has('BracketRight')) - Number(this.keys.has('KeyJ') || this.keys.has('BracketLeft'))) * dt * 2.15);
    if (this.pending) return;
    if (this.bounce) {
      this.tickBounce(dt);
      this.updateWhisper();
      return;
    }
    const held = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b));
    const x = clamp(this.touchX + held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'), -1, 1);
    const y = clamp(this.touchY + held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown'), -1, 1);
    stepPhysics(sim, this.currentLevel, this.dynamic, { x, y, spaceHeld: this.spaceHeld, jumpPressed: this.jumpPressed, jumpReleased: this.jumpReleased }, dt, this.physicsEvent, getChipPerk(state.processor).id);
    this.jumpPressed = this.jumpReleased = false;
    this.syncPlayer();
    this.collectOrbs();
    this.checkCheckpoint();
    this.checkRelay();
    this.updateWhisper();
    const gate = state.gates[state.stageIndex - 1];
    if (!state.nearAltar) { this.retryInner = false; return; }
    if (gate.passed && gate.lastProof) {
      // Replaying an already verified island can reach the clear screen without duplicating the receipt.
      state.lastProof = gate.lastProof;
      state.screen = gate.index === 5 ? 'victory' : 'stage-clear';
      setMusicState(state.screen, state.stageIndex);
      this.clearInput();
      return;
    }
    const [ax, , az] = this.currentLevel.altar;
    if (this.retryInner && Math.hypot(sim.x - ax, sim.z - az) >= 2) return;
    if ((this.cooldown.get(sim.form) ?? 0) > performance.now()) return;
    if (state.stageIndex === 5 && state.gatesCleared < 4) { this.lockCore(); return; }
    void this.attemptGate(gate).catch(() => { /* Local form / cooldown guards are not failed RPC proofs. */ });
  }

  private collectOrbs() {
    const sim = this.sim, state = this.state, level = this.currentLevel;
    const pickupRadius = getChipPerk(state.processor).id === 'magnet' ? 2.4 : .95;
    for (const orb of level.orbs) {
      if (this.dynamic.orbsCollected[orb.id] || Math.hypot(orb.x - sim.x, orb.y - (sim.y + FORMS[sim.form].height * .5), orb.z - sim.z) > pickupRadius) continue;
      const sealed = level.breakables.some(b => !this.dynamic.breakablesBroken[b.id] && Math.abs(orb.x - b.x) < b.w / 2 &&
        Math.abs(orb.y - b.y) < b.h / 2 && Math.abs(orb.z - b.z) < b.d / 2);
      if (sealed) continue;
      this.dynamic.orbsCollected[orb.id] = true;
      state.orbsCollected++;
      state.stageOrbsCollected++;
      state.stageProgress[level.stageIndex - 1].orbsCollected = state.stageOrbsCollected;
      state.combo = Math.min(8, state.combo + 1);
      state.maxCombo = Math.max(state.maxCombo, state.combo);
      this.comboTime = 3;
      const points = 50 * state.combo * this.scoreMultiplier;
      state.score += points;
      this.bitPickups.push({ stageIndex: state.stageIndex, bit: orb.bitValue, points });
      this.refreshBus();
      playOrb(state.combo);
      this.emit({ type: 'orb', id: orb.id, bitValue: orb.bitValue, points, combo: state.combo }, [orb.x, orb.y, orb.z]);
    }
  }

  private refreshBus() {
    this.state.busChargeBits = this.bitPickups.reduce((bus, pickup) => ((bus << 1) | pickup.bit) & 15, 0) |
      (this.worlds[2].relayCharged ? 2 : 0);
  }

  private checkCheckpoint() {
    const player = this.sim;
    if (!player.grounded) return;
    this.currentLevel.checkpoints.forEach((cp, index) => {
      if (Math.hypot(player.x - cp[0], player.z - cp[2]) > 2.2 || Math.abs(player.y - cp[1]) > .64 || player.checkpoint.every((n, i) => n === cp[i])) return;
      player.checkpoint = [...cp];
      this.emit({ type: 'checkpoint', index }, cp);
    });
  }

  private checkRelay() {
    const sim = this.sim;
    if (this.dynamic.relayCharged || sim.form !== 'CLOCK' || !sim.inUpdraft) return;
    for (const ring of this.currentLevel.relayRings) {
      if (Math.hypot(sim.x - ring.x, sim.z - ring.z) > ring.radius || Math.abs(sim.y + FORMS.CLOCK.height / 2 - ring.y) > .8) continue;
      this.dynamic.relayCharged = this.state.relayCharged = true;
      this.refreshBus();
      this.banner('TAPE RELAY CHARGED · BUS BIT A = 1', 'lime');
      playSound('relay');
      this.emit({ type: 'relay' }, [ring.x, ring.y, ring.z]);
      break;
    }
  }

  private updateWhisper() {
    if (this.whisperOverride && this.whisperOverride.until > performance.now()) { this.state.whisper = this.whisperOverride.text; return; }
    this.whisperOverride = null;
    const sim = this.sim, dyn = this.dynamic;
    let closest = Infinity, hint = '';
    for (const zone of this.currentLevel.whispers) {
      if (zone.hideWhenForm === sim.form || (zone.hideWhenLever && dyn.leversFlipped[zone.hideWhenLever]) ||
        (zone.hideWhenBroken && dyn.breakablesBroken[zone.hideWhenBroken])) continue;
      const distance = Math.hypot(sim.x - zone.x, sim.y - zone.y, sim.z - zone.z);
      if (distance < zone.radius && distance < closest) { closest = distance; hint = zone.text; }
    }
    this.state.whisper = hint;
  }

  private lockCore() {
    const text = `Clear Islands 1–4 first (${this.state.gatesCleared}/4 awake) to unlock Fab X Core!`;
    this.cooldown.set(this.sim.form, performance.now() + ALTAR_COOLDOWN);
    this.whisper(text, 3800);
    this.beginBounce();
    return text;
  }

  private beginBounce() {
    const [ax, ay, az] = this.currentLevel.altar, sim = this.sim;
    const dx = sim.x - ax, dz = sim.z - az, distance = Math.hypot(dx, dz);
    const x = ax + (distance > .15 ? dx / distance * 2.2 : 0);
    const z = az + (distance > .15 ? dz / distance * 2.2 : 2.2);
    const cast = raycastShadowY(x, ay + .2, z, this.currentLevel, this.dynamic);
    this.bounce = { x0: sim.x, y0: sim.y, z0: sim.z, x, y: cast.y > ay - .22 ? cast.y : ay, z, elapsed: 0 };
    this.retryInner = true;
    sim.vx = sim.vy = sim.vz = sim.jumpBuffer = sim.coyote = 0;
    sim.slamming = sim.inUpdraft = sim.grounded = false;
    sim.groundObjId = sim.lastMovingPos = null;
  }

  private tickBounce(dt: number) {
    const b = this.bounce!, sim = this.sim;
    b.elapsed += dt;
    const u = clamp(b.elapsed / .34, 0, 1), ease = 1 - (1 - u) ** 3;
    sim.x = b.x0 + (b.x - b.x0) * ease;
    sim.y = b.y0 + (b.y - b.y0) * ease + Math.sin(Math.PI * u) * .31;
    sim.z = b.z0 + (b.z - b.z0) * ease;
    if (u >= 1) {
      placePlayer(sim, this.currentLevel, this.dynamic, [b.x, b.y, b.z]);
      this.bounce = null;
    } else {
      const cast = raycastShadowY(sim.x, sim.y, sim.z, this.currentLevel, this.dynamic);
      sim.shadowY = cast.y; sim.shadowScale = cast.scale;
    }
    this.syncPlayer();
  }

  private detachGate() {
    this.pending = null;
    this.state.evaluating = this.dynamic.evaluating = false;
  }

  private attemptGate(gate: GateSpec): Promise<CircuitProofRecord> {
    const state = this.state, dyn = this.dynamic, started = performance.now(), form = this.sim.form;
    if ((this.cooldown.get(form) ?? 0) > started) return Promise.reject(new Error('ALTAR COOLDOWN'));
    this.cooldown.set(form, started + ALTAR_COOLDOWN);
    if (gate.index === 3 && gate.method === 'step' && form !== 'CLOCK') {
      this.whisper(LATCHED_HINT, 3600);
      this.banner(LATCHED_HINT, 'gold', 3600);
      this.beginBounce();
      return Promise.reject(new Error(LATCHED_HINT));
    }
    const bypass = gate.index === 3 && gate.relayBypass && form === 'CLOCK';
    const target = bypass ? relayBypassGate(gate) : gate;
    const call = bypass ? { inputHex: '0x02', multiplier: 1, stateHex: undefined } :
      courseGateCall(gate, state.processor, formToPhase(form), state.busChargeBits, state.latchStateHex, dyn.relayCharged);
    if (!call) return Promise.reject(new Error('NO CIRCUIT CALL FOR THIS FORM'));

    const pending: PendingGate = { gate, cut: getRpcCut() };
    this.pending = pending;
    const live = !pending.cut;
    state.evaluating = dyn.evaluating = live;
    if (live) this.emit({ type: 'gate-scan', gate: target, inputHex: call.inputHex }, this.currentLevel.altar);
    const failProof = (error: unknown): CircuitProofRecord => ({
      gateIndex: target.index, zoneName: target.name, gateLabel: target.title, method: target.method,
      processor: target.processor, processorName: target.processorName, circuitId: target.circuitId, inputHex: call.inputHex, stateHex: call.stateHex,
      outputHex: '', passed: false, multiplier: 1, blockNumber: 0, latencyMs: Math.round(performance.now() - started), consensus: 'OFFLINE',
      rpcUrls: [], error: messageOf(error), timestamp: Date.now(),
    });
    const apply = (result: CircuitProofRecord) => {
      if (this.pending !== pending || this.state !== state || this.dynamic !== dyn) return result;
      const proof = pending.cut && !result.error ? failProof(new XLayerRpcOfflineError()) : result;
      this.detachGate();
      state.lastProof = gate.lastProof = proof;
      if (!proof.error) {
        // Record real zero outputs as well: a zero can still advance the live chip's latch.
        state.receipt = [...state.receipt, proof];
        state.blockNumber = proof.blockNumber;
        state.consensusMode = proof.consensus;
        if (proof.nextStateHex !== undefined) state.latchStateHex = proof.nextStateHex;
      } else state.consensusMode = 'OFFLINE';
      if (proof.passed) {
        gate.passed = dyn.altarPassed = true;
        state.gatesCleared = state.gates.filter(g => g.passed).length;
        const progress = state.stageProgress[gate.index - 1];
        progress.passed = true;
        progress.clearTimeSec = state.stageElapsedSec;
        this.scoreMultiplier = Math.max(this.scoreMultiplier, proof.multiplier);
        state.score += 500 * this.scoreMultiplier;
        state.grade = state.orbsCollected >= 20 && state.maxCombo >= 4 ? 'S' : state.orbsCollected >= 12 || state.maxCombo >= 4 ? 'A' : 'B';
        this.trauma = Math.min(1, this.trauma + (gate.index === 5 ? .65 : .44));
        this.banner(gate.index === 5 ? `CORE AWAKE · ${proof.outputHex} · ${proof.consensus}` :
          `${proof.inputHex} → ${proof.outputHex} · ${bypass ? 'XOR BYPASS · ' : ''}${proof.consensus}${proof.multiplier > 1 ? ` · ×${proof.multiplier} SCORE` : ''}`, 'lime', 4800);
        state.screen = gate.index === 5 ? 'victory' : 'stage-clear';
        setMusicState(state.screen, gate.index);
        this.clearInput();
        playSound('unlock');
        this.emit({ type: 'gate-resolved', gate, proof }, this.currentLevel.altar);
        const type = gate.index === 5 ? 'core' : 'stage-clear';
        playSound(type === 'stage-clear' ? 'stageClear' : 'core');
        this.emit({ type }, this.currentLevel.altar);
      } else {
        gate.blockedAt = started + ALTAR_COOLDOWN;
        this.beginBounce();
        this.trauma = Math.min(1, this.trauma + .22);
        if (!proof.error && gate.index === 3 && !usesRelayXor(state.processor) && !hasFeaturedTruthTable(state.processor) &&
          state.receipt.filter(r => r.gateIndex === 3 && !r.passed && r.processor === gate.processor).length >= 3) gate.relayBypass = true;
        const hint = gate.relayBypass ? 'CLOCK (3) FOR VERIFIED XOR BYPASS' : proof.hint;
        const message = proof.error ? (pending.cut ? `RPC CUT · FAIL-CLOSED · ${proof.error}` : `FAIL-CLOSED · ${proof.error}`) :
          `${proof.outputHex} · LOCKED${hint ? ` · ${hint}` : ''}`;
        this.banner(message, 'red', 4300);
        if (hint && !proof.error) this.whisper(hint, 4000);
        playSound('fail');
        this.emit({ type: 'gate-resolved', gate, proof }, this.currentLevel.altar);
      }
      return proof;
    };
    const task = live ? verifyCircuitGate(target, call) : Promise.reject(new XLayerRpcOfflineError());
    pending.work = task.then(apply, error => apply(failProof(error)));
    return pending.work;
  }
}
