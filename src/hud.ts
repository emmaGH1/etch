import { FORMS, FORM_ORDER, getChipPerk, type CircuitMethod, type CircuitProofRecord, type GameHudState, type GateSpec, type PlayerForm, type PlayerPhase, type ProcessorMeta, type StageProgressSummary } from './types';
import { CHAIN_ID, PROCESSOR_COUNT, courseGateCall, hasFeaturedTruthTable, relayBypassGate, stampReceiptWithWallet, usesRelayXor } from './xlayer/tapeout';

/* ETCH v3 HUD: Absolum-inspired full-bleed home screen over the live 3D island harbor,
   clean sunlit gameplay corner pills + Live Circuit Lens, structured Mission Complete card,
   and Verifiable Run Receipt. Zero external URLs anywhere (TapeKit §7 DeWEB). */

interface HudControls {
  start(): void;
  selectProcessor(id: ProcessorMeta['id']): Promise<void>;
  loadStage(index: number): void;
  nextStage(): void;
  setMoveInput(x: number, y: number): void;
  setForm(form: PlayerForm): void;
  setPhase(phase: PlayerPhase): void;
  triggerJump(): void;
  adjustCamera(dYaw: number): void;
  setRpcCut(cut: boolean): void;
  setMuted(muted: boolean): void;
  allowPortrait(): void;
  resetRun(): void;
  resetStage(): void;
  returnToTitle(): void;
}
export type { HudControls };

const STAGES = 5;
const TOAST_HOLD_MS = 5200;
const TOAST_FULL_MS = 4200;
const INTRO_MS = 2900;

/** Only DIE carries data-phase="GROUND" so button[data-phase="GROUND"] remains a single element. */
const DOCK: Record<PlayerForm, { key: string; verb: string; phaseAttr: string }> = {
  SPARK: { key: '1', verb: 'JUMP', phaseAttr: 'data-phase="SIGNAL"' },
  DIE: { key: '2', verb: 'SLAM', phaseAttr: 'data-phase="GROUND"' },
  FLOW: { key: 'SHIFT', verb: 'SLIP', phaseAttr: 'data-alt-phase="GROUND"' },
  CLOCK: { key: '3', verb: 'FLOAT', phaseAttr: 'data-phase="CLOCK"' },
};

const HELP_KEYS: readonly [string, string][] = [['WASD', 'Move'], ['SPACE ×2', 'Air Jump / Slam'], ['1', 'SPARK'], ['2', 'DIE'], ['SHIFT', 'FLOW'], ['3', 'CLOCK'], ['R', 'Reset'], ['M', 'Music / SFX'], ['Drag / J L', '360° Camera'], ['Wheel / C', 'Zoom / Center']];
const format = new Intl.NumberFormat('en-US');
const text = (el: HTMLElement, value: string) => { if (el.textContent !== value) el.textContent = value; };
const two = (n: number) => String(n).padStart(2, '0');
const clock = (sec: number) => { const s = Math.max(0, sec); return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`; };
const chipTag = (r: Pick<CircuitProofRecord, 'processorName' | 'circuitId'>) => `${r.processorName.toUpperCase()} #${r.circuitId}`;
const callOf = (r: CircuitProofRecord) => `${r.method}(${r.inputHex})`;
function proofCall(r: CircuitProofRecord) {
  return `${r.method}(${r.circuitId}, ${r.inputHex}${r.method === 'step' ? `, ${r.stateHex ?? '0x'}` : ''}) → ${r.outputHex}${r.nextStateHex !== undefined ? ` · state ${r.nextStateHex}` : ''}`;
}

/** Zero-namespace inline SVG marks & logic-gate schematics (TapeKit §7 DeWEB). */
const XMARK = `<svg class="xm" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M2 2h3.4L8 5.6 10.6 2H14L9.7 8 14 14h-3.4L8 10.4 5.4 14H2l4.3-6z"/></svg>`;
const BOLT = `<svg class="bolt" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M9.4 1 3 9.2h4.2L6.4 15 13 6.6H8.7z"/></svg>`;
const STAR_EMBLEM = `<svg class="emblem" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="M16 1l3.6 11.4L31 16l-11.4 3.6L16 31l-3.6-11.4L1 16l11.4-3.6z"/></svg>`;
function gateIcon(stageIndex: number, method: CircuitMethod): string {
  if (stageIndex === 1) return `<svg viewBox="0 0 26 16" aria-hidden="true" focusable="false"><path d="M1 8h5M20 8h5M6 2.5 16 8 6 13.5Z"/><circle cx="18" cy="8" r="2"/></svg>`;
  if (stageIndex === 2) return `<svg viewBox="0 0 26 16" aria-hidden="true" focusable="false"><path d="M1 5.5h5M1 10.5h5M20 8h5M6 2.5h5a5.5 5.5 0 0 1 0 11H6Z"/><circle cx="18.2" cy="8" r="2"/></svg>`;
  if (stageIndex === 3) {
    return method === 'step'
      ? `<svg viewBox="0 0 26 16" aria-hidden="true" focusable="false"><path d="M1 5.5h5M1 10.5h5M20 8h5"/><rect x="6" y="2" width="14" height="12" rx="2"/><path d="M6 9l3.2 1.8L6 12.6" fill="none"/></svg>`
      : `<svg viewBox="0 0 26 16" aria-hidden="true" focusable="false"><path d="M1 5.5h4.5M1 10.5h4.5M20 8h5M4.5 2.5q2.5 5.5 0 11" fill="none"/><path d="M7.5 2.5h4.5c4 0 6.5 2.5 8 5.5-1.5 3-4 5.5-8 5.5H7.5q2.5-5.5 0-11Z"/></svg>`;
  }
  if (stageIndex === 4) return `<svg viewBox="0 0 26 16" aria-hidden="true" focusable="false"><path d="M1 5h5M1 11h5M20 8h5"/><rect x="6" y="2" width="14" height="12" rx="2"/><path d="M13 5v6M10 8h6" fill="none"/></svg>`;
  return `<svg viewBox="0 0 26 16" aria-hidden="true" focusable="false"><path d="M1 4.5h4.5M1 11.5h4.5M20 8h5M5.5 2l14.5 3.5v5L5.5 14v-4l3-2-3-2Z"/></svg>`;
}

export function renderHUD(root: HTMLElement, controls: HudControls): (state: Readonly<GameHudState>, time: number) => void {
  root.innerHTML = `
    <header class="cluster" data-cluster hidden aria-label="Island status">
      <div class="pill dew" data-stage-orbs aria-label="Bit-Dew collected">${BOLT}<span class="vh">⚡ </span><span data-orb-count>0 / 5</span></div>
      <div class="stage-row">
        <div class="pill stage" data-stage-pill>01 · —</div>
        <nav class="stage-dots" aria-label="Islands">${Array.from({ length: STAGES }, (_, i) =>
          `<button type="button" data-stage-btn="${i + 1}" aria-label="Island ${i + 1}" data-state="locked"><i></i></button>`).join('')}</nav>
      </div>
      <div class="pill circuit-lens" data-circuit-lens aria-label="Live circuit lens">
        <span class="lens-svg" data-lens-svg aria-hidden="true"></span>
        <b class="lens-gate" data-lens-gate>FABX #1</b>
        <span class="lens-call" data-lens-call>eval(0x01)</span>
        <i class="lens-state" data-lens-state>TRY DIE 0</i>
      </div>
    </header>

    <nav class="toolbar" data-toolbar aria-label="Session controls">
      <span class="pill xl-chip" data-xl-chip title="X Layer mainnet · dual-RPC consensus"><i class="led" aria-hidden="true"></i><span data-xl-text>X LAYER #${CHAIN_ID}</span></span>
      <button type="button" class="pill tb rpc" data-testid="rpc-toggle" aria-pressed="true"><span>RPC</span> <b data-rpc>LIVE</b></button>
      <button type="button" class="pill tb icon" data-mute aria-pressed="false" aria-label="Sound on" title="Mute / unmute music &amp; SFX (M)"><span aria-hidden="true">♪</span></button>
      <button type="button" class="pill tb icon" data-reset-stage aria-label="Reset island (R)" title="Reset island (R)"><b aria-hidden="true">R</b></button>
      <button type="button" class="pill tb" data-quit title="Back to home">HOME</button>
      <details class="help" data-help>
        <summary class="pill tb icon" aria-label="Controls" title="Controls"><b aria-hidden="true">?</b></summary>
        <div class="help-pop" role="note">
          <b class="help-title">CONTROLS</b>
          <p class="help-line">${HELP_KEYS.map(([k, v]) => `<span class="hk"><kbd>${k}</kbd> ${v}</span>`).join('<i class="hk-sep"> · </i>')}</p>
          <small>Every altar is a live read-only <code>eval()</code> / <code>step()</code> on X Layer, checked by two RPC operators.</small>
        </div>
      </details>
    </nav>

    <div class="eval-toast" data-testid="eval-toast" role="status" aria-live="polite" hidden>
      <i class="led" aria-hidden="true"></i>
      <span class="toast-body"><b class="toast-kicker" data-toast-kicker hidden></b><span class="toast-text" data-toast-text></span></span>
    </div>

    <div class="stage-intro" data-stage-intro aria-hidden="true" hidden><small data-intro-num></small><b data-intro-title></b><span data-intro-sub></span></div>

    <div class="bottom" data-bottom hidden>
      <p class="pill whisper" data-whisper role="status" hidden></p>
      <div class="dock" role="toolbar" aria-label="Shape">${FORM_ORDER.map(form => {
        const f = FORMS[form], d = DOCK[form];
        return `<button type="button" class="form-pill" data-form="${form}" ${d.phaseAttr} aria-pressed="false" aria-label="${f.label} · ${d.verb} · key ${d.key}" style="--fc:${f.color}"><b>${f.label}</b><small>${d.key} · ${d.verb}</small></button>`;
      }).join('')}</div>
    </div>

    <div class="touch-controls" data-touch hidden>
      <div class="joystick" data-stick aria-label="Move"><span></span></div>
      <button type="button" class="jump-btn" data-jump aria-label="Jump"><b data-jump-label>JUMP</b></button>
    </div>

    <section class="home-screen" data-title aria-labelledby="title-header">
      <div class="home-left">
        <p class="home-tag">${XMARK}<span>X LAYER #${CHAIN_ID} · ${PROCESSOR_COUNT} LIVE CHIPS</span></p>
        <h1 id="title-header" class="home-logo">
          <span class="wordmark">${STAR_EMBLEM}<b>ETCH</b></span>
          <span class="spectrum" aria-hidden="true"></span>
          <small class="subtitle">SHAPESHIFT SILICON ADVENTURE</small>
        </h1>
        <nav class="home-menu" aria-label="Main menu">
          <button class="home-item primary" type="button" data-testid="play"><i class="dia" aria-hidden="true">◆</i><span class="hm-label">PLAY</span></button>
          <button class="home-item" type="button" data-open-chips><i class="dia" aria-hidden="true">◇</i><span class="hm-label">CHIPS</span></button>
          <button class="home-item" type="button" data-open-guide><i class="dia" aria-hidden="true">◇</i><span class="hm-label">HOW TO PLAY</span></button>
          <button class="home-item" type="button" data-home-audio><i class="dia" aria-hidden="true">◇</i><span class="hm-label" data-home-audio-label>AUDIO: ON</span></button>
        </nav>
        <button type="button" class="pill home-chip-bar" data-chip-bar title="Switch TapeOut processor (#0–494)">
          <span class="chip-label">CHIP</span><b data-chip-pill></b><span class="bar-perk" data-perk-pill><strong data-perk-name></strong></span>
        </button>
      </div>

      <details class="chip-drawer" data-chip-drawer>
        <summary class="chip-summary"><span class="chip-label">CHIP FOUNDRY</span><small data-chip-toggle>CLOSE ✕</small></summary>
        <div class="picker">
          <div class="spec" data-spec aria-label="Hardware spec"></div>
          <p class="perk-detail" data-perk-detail></p>
          <select id="chip-preset" data-preset aria-label="Featured processors"></select>
          <form data-chip-form class="chip-input">
            <input id="chip-id" data-chip-id type="number" min="0" max="${PROCESSOR_COUNT - 1}" step="1" required placeholder="#0–${PROCESSOR_COUNT - 1}" aria-label="Any TapeOut processor (0–${PROCESSOR_COUNT - 1})">
            <button type="submit" data-load>LOAD CHIP</button>
          </form>
          <p class="chip-meta" data-meta></p>
          <p class="status-note" data-load-note role="status"></p>
        </div>
      </details>

      <aside class="guide-panel" data-guide-panel hidden aria-label="How to play">
        <header><b>HOW TO PLAY · 4 FORMS</b><button type="button" class="pill close-btn" data-close-guide>CLOSE ✕</button></header>
        <p class="guide-lead">Morph <strong>PIP</strong> across 5 X Layer islands to solve live circuit altars with zero wallet walls.</p>
        <div class="guide-forms">${FORM_ORDER.map(form => {
          const f = FORMS[form], d = DOCK[form];
          return `<div style="--fc:${f.color}"><b>${f.label}</b><span>${d.key} · ${d.verb}</span></div>`;
        }).join('')}</div>
        <p class="guide-keys"><kbd>WASD</kbd> Move 360° · <kbd>SPACE ×2</kbd> Double Jump / Slam · Drag / <kbd>J</kbd><kbd>L</kbd> Orbit · <kbd>M</kbd> Music</p>
      </aside>

      <div class="home-prompts">
        <button type="button" class="pill music-nudge" data-music-nudge hidden>♪ TAP ANYWHERE FOR MUSIC</button>
        <span class="hint-prompt">ENTER / TAP PLAY TO START</span>
      </div>
    </section>

    <section class="stage-clear" data-stage-clear role="dialog" aria-labelledby="clear-heading" hidden>
      <div class="clear-card">
        <header class="clear-head">
          <span class="clear-ribbon">★ ISLAND <b data-clear-num>01</b> COMPLETE · MISSION CLEARED</span>
        </header>
        <h2 id="clear-heading" data-clear-title>The Inverter Reef Awake</h2>
        <p class="clear-quote" data-clear-quote></p>
        <dl class="clear-metrics">
          <div><dt>BIT-DEW</dt><dd data-clear-bits>0 / 5</dd><small class="clear-stars" data-clear-stars>☆☆☆☆☆</small></div>
          <div><dt>TIME</dt><dd data-clear-time>0:00.0</dd></div>
          <div><dt>X LAYER PROOF</dt><dd data-clear-proof>FABX #1 → 0x01</dd><small class="proof-badge" data-clear-cons>2/2 ✓</small></div>
        </dl>
        <ol class="clear-track" data-clear-track aria-label="Island progression"></ol>
        <div class="clear-actions">
          <button type="button" class="cta next" data-next-stage></button>
          <button type="button" class="pill ghost" data-replay>REPLAY (R)</button>
        </div>
      </div>
    </section>

    <section class="victory" data-victory data-testid="run-receipt" role="dialog" aria-modal="true" aria-label="Fab X Core awake" hidden>
      <div class="v-main">
        <header class="v-head">
          <div class="rank" data-rank aria-label="Grade">S</div>
          <div class="v-title">
            <small>${XMARK}VERIFIABLE RUN CARD · CHAIN #${CHAIN_ID}</small>
            <h2 id="victory-heading">Fab X Core awake</h2>
            <p class="v-chip" data-v-chip></p>
          </div>
        </header>
        <dl class="v-stats">
          <div><dt>SCORE</dt><dd data-v-score></dd></div>
          <div><dt>TIME</dt><dd data-v-time></dd></div>
          <div><dt>BIT-DEW</dt><dd data-v-orbs></dd></div>
          <div><dt>CONSENSUS</dt><dd data-v-consensus></dd></div>
        </dl>
        <ol class="v-islands" data-v-islands aria-label="Islands"></ol>
        <div class="actions"><button class="cta" type="button" data-retry>PLAY AGAIN</button><button type="button" class="pill ghost" data-title-back>HOME</button><button type="button" class="pill ghost stamp" data-stamp>STAMP WITH WALLET</button></div>
        <p class="v-result" data-result></p>
      </div>
      <div class="v-side">
        <div class="proof-scroll"><table><thead><tr><th>Gate</th><th>Read-only call</th><th>Block</th><th>Operators</th></tr></thead><tbody data-proofs></tbody></table></div>
        <footer class="v-foot"><p class="pill deweb">${XMARK}<span>TapeKit §7 DeWEB · 100% ON-CHAIN · ZERO EXTERNAL ASSETS</span></p><small class="signature" data-signature role="status"></small></footer>
      </div>
    </section>

    <section class="portrait" data-portrait role="dialog" aria-modal="true" aria-labelledby="portrait-heading" hidden>
      <h2 id="portrait-heading">Landscape mode ready</h2>
    </section>`;

  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const $$ = <T extends HTMLElement = HTMLElement>(selector: string) => [...root.querySelectorAll<T>(selector)];
  const title = $('[data-title]'), cluster = $('[data-cluster]'), toolbar = $('[data-toolbar]'), bottom = $('[data-bottom]');
  const victory = $('[data-victory]'), portrait = $('[data-portrait]'), stageClear = $('[data-stage-clear]');
  const preset = $<HTMLSelectElement>('[data-preset]'), chipId = $<HTMLInputElement>('[data-chip-id]');
  const load = $<HTMLButtonElement>('[data-load]'), play = $<HTMLButtonElement>('[data-testid="play"]');
  const rpc = $('[data-testid="rpc-toggle"]'), rpcLabel = $('[data-rpc]'), mute = $('[data-mute]'), quit = $('[data-quit]');
  const xlChip = $('[data-xl-chip]'), xlText = $('[data-xl-text]');
  const help = $<HTMLDetailsElement>('[data-help]');
  const chipDrawer = $<HTMLDetailsElement>('[data-chip-drawer]'), chipPill = $('[data-chip-pill]'), chipToggle = $('[data-chip-toggle]');
  const openChipsBtn = $('[data-open-chips]'), chipBar = $('[data-chip-bar]');
  const openGuideBtn = $('[data-open-guide]'), guidePanel = $('[data-guide-panel]'), closeGuideBtn = $('[data-close-guide]');
  const homeAudioBtn = $('[data-home-audio]'), homeAudioLabel = $('[data-home-audio-label]'), musicNudge = $('[data-music-nudge]');
  const loadNote = $('[data-load-note]'), meta = $('[data-meta]'), spec = $('[data-spec]');
  const perkDetail = $('[data-perk-detail]'), perkPill = $('[data-perk-pill]'), perkName = $('[data-perk-name]');
  const orbsPill = $('[data-stage-orbs]'), orbCount = $('[data-orb-count]'), stagePill = $('[data-stage-pill]'), stageBtns = $$<HTMLButtonElement>('[data-stage-btn]');
  const lens = $('[data-circuit-lens]'), lensSvg = $('[data-lens-svg]'), lensGate = $('[data-lens-gate]'), lensCall = $('[data-lens-call]'), lensState = $('[data-lens-state]');
  const toast = $('[data-testid="eval-toast"]'), toastText = $('[data-toast-text]'), toastKicker = $('[data-toast-kicker]');
  const intro = $('[data-stage-intro]'), introNum = $('[data-intro-num]'), introTitle = $('[data-intro-title]'), introSub = $('[data-intro-sub]');
  const whisper = $('[data-whisper]'), forms = $$<HTMLButtonElement>('[data-form]');
  const touch = $('[data-touch]'), stick = $('[data-stick]'), jump = $('[data-jump]'), jumpLabel = $('[data-jump-label]');
  const clearNum = $('[data-clear-num]'), clearTitle = $('[data-clear-title]'), clearQuote = $('[data-clear-quote]');
  const clearBits = $('[data-clear-bits]'), clearStars = $('[data-clear-stars]'), clearTime = $('[data-clear-time]');
  const clearProof = $('[data-clear-proof]'), clearCons = $('[data-clear-cons]'), clearTrack = $('[data-clear-track]');
  const nextBtn = $<HTMLButtonElement>('[data-next-stage]');
  const rank = $('[data-rank]'), vChip = $('[data-v-chip]'), vScore = $('[data-v-score]'), vTime = $('[data-v-time]'), vOrbs = $('[data-v-orbs]'), vConsensus = $('[data-v-consensus]');
  const vIslands = $('[data-v-islands]'), result = $('[data-result]');
  const stamp = $<HTMLButtonElement>('[data-stamp]'), signature = $('[data-signature]');
  const proofs = $<HTMLTableSectionElement>('[data-proofs]');

  let latest: Readonly<GameHudState> | undefined;
  let shownScreen: GameHudState['screen'] | undefined;
  let shownReceipt: CircuitProofRecord[] | undefined;
  let shownProof: CircuitProofRecord | null = null;
  let shownToast = '';
  let shownRpcCut: boolean | undefined;
  let shownLensSvgKey = '';
  let shownIntroStage = -1;
  let introAt = -Infinity;
  let proofAt = -Infinity;
  let cutAt = -Infinity;
  let pointer: number | null = null;
  let stamping = false;

  function button(el: HTMLElement, action: () => void) {
    el.addEventListener('click', e => { action(); if (e.detail > 0) el.blur(); });
  }
  const stageIndexAt = (pos: number) => latest?.stageProgress[pos]?.stageIndex ?? pos;
  const stagePos = (state: Readonly<GameHudState>) => {
    const pos = state.stageProgress.findIndex(s => s.stageIndex === state.stageIndex);
    return pos >= 0 ? pos : Math.max(0, Math.min(STAGES - 1, state.stageIndex));
  };

  button(play, controls.start);
  button(rpc, () => controls.setRpcCut(!latest?.rpcCut));
  button(mute, () => controls.setMuted(!latest?.muted));
  button(homeAudioBtn, () => controls.setMuted(!latest?.muted));
  button(musicNudge, () => { if (latest?.muted) controls.setMuted(false); });
  button($('[data-reset-stage]'), controls.resetStage);
  button(quit, controls.returnToTitle);
  button(jump, controls.triggerJump);
  button(nextBtn, controls.nextStage);
  button($('[data-replay]'), controls.resetStage);
  button($('[data-retry]'), controls.resetRun);
  button($('[data-title-back]'), controls.returnToTitle);

  const toggleChips = () => {
    guidePanel.hidden = true;
    chipDrawer.open = !chipDrawer.open;
  };
  button(openChipsBtn, toggleChips);
  button(chipBar, toggleChips);
  button(openGuideBtn, () => {
    chipDrawer.open = false;
    guidePanel.hidden = !guidePanel.hidden;
  });
  button(closeGuideBtn, () => { guidePanel.hidden = true; });

  stageBtns.forEach((btn, pos) => button(btn, () => controls.loadStage(stageIndexAt(pos))));
  for (const el of forms) button(el, () => controls.setForm(el.dataset.form as PlayerForm));
  document.addEventListener('pointerdown', e => { if (help.open && !help.contains(e.target as Node)) help.open = false; });
  chipDrawer.addEventListener('focusin', e => { if (!chipDrawer.open && e.target !== chipDrawer.firstElementChild) { guidePanel.hidden = true; chipDrawer.open = true; } });
  chipDrawer.addEventListener('toggle', () => text(chipToggle, chipDrawer.open ? 'CLOSE ✕' : 'OPEN'));
  preset.addEventListener('change', () => {
    if (preset.value !== '') void controls.selectProcessor(preset.value === 'fabx' ? 'fabx' : Number(preset.value));
  });
  $('[data-chip-form]').addEventListener('submit', e => {
    e.preventDefault();
    if (chipId.reportValidity()) void controls.selectProcessor(chipId.valueAsNumber);
  });
  button(stamp, () => {
    if (stamping || latest?.screen !== 'victory') return;
    const receipt = latest.receipt;
    stamping = true;
    stamp.disabled = true;
    text(signature, 'Awaiting wallet signature…');
    const summary = `ETCH · chainId ${CHAIN_ID} · ${latest.processor.name} · ${latest.score} points · ${latest.elapsedSec.toFixed(2)} s\n${receipt.map(r =>
      `${r.gateLabel} · ${r.processor} · ${proofCall(r)} · #${r.blockNumber} · ${r.consensus} ${r.rpcUrls.join(', ')}`).join('\n')}`;
    void stampReceiptWithWallet(summary).then(value => {
      if (latest?.receipt === receipt) { text(signature, `Signed · ${value.slice(0, 18)}…${value.slice(-8)}`); signature.title = value; }
    }, error => { if (latest?.receipt === receipt) text(signature, error instanceof Error ? error.message : 'Wallet stamp failed'); }).finally(() => { stamping = false; });
  });

  /* Left thumbstick: analogue move input, y up = forward. */
  const stickDot = stick.firstElementChild as HTMLElement;
  const clamp = (x: number) => Math.min(1, Math.max(-1, x));
  function move(e: PointerEvent) {
    if (e.pointerId !== pointer) return;
    const r = stick.getBoundingClientRect(), range = r.width * 0.34;
    const x = clamp((e.clientX - r.left - r.width / 2) / range), y = clamp((e.clientY - r.top - r.height / 2) / range);
    stickDot.style.transform = `translate(${x * range}px, ${y * range}px)`;
    controls.setMoveInput(Math.abs(x) >= 0.08 ? x : 0, Math.abs(y) >= 0.08 ? -y : 0);
  }
  const release = (e?: PointerEvent) => {
    if (e && e.pointerId !== pointer) return;
    if (pointer === null && !e) { stickDot.style.transform = ''; return; }
    pointer = null;
    controls.setMoveInput(0, 0);
    stickDot.style.transform = '';
    stick.classList.remove('active');
  };
  stick.addEventListener('pointerdown', e => {
    if (pointer !== null || e.button !== 0) return;
    e.preventDefault(); pointer = e.pointerId; stick.setPointerCapture(e.pointerId); stick.classList.add('active'); move(e);
  });
  stick.addEventListener('pointermove', move);
  stick.addEventListener('pointerup', release);
  stick.addEventListener('pointercancel', release);
  stick.addEventListener('lostpointercapture', release);
  window.addEventListener('blur', () => release());

  function renderToastLine(msg: string) {
    if (msg === shownToast) return;
    shownToast = msg;
    const [head, ...rest] = msg.split(' · ');
    const lead = document.createElement('b'); lead.className = 'seg-head'; lead.textContent = head;
    const nodes: Node[] = [lead];
    rest.forEach((seg, i) => {
      const s = document.createElement('span');
      s.className = i === 0 ? 'seg' : 'seg seg-x';
      s.textContent = ` · ${seg}`;
      nodes.push(s);
    });
    toastText.replaceChildren(...nodes);
  }

  function updateToast(state: Readonly<GameHudState>, visible: boolean, now: number) {
    if (state.lastProof !== shownProof) { shownProof = state.lastProof; proofAt = state.lastProof ? now : -Infinity; }
    if (state.rpcCut !== shownRpcCut) { if (state.rpcCut) cutAt = now; shownRpcCut = state.rpcCut; }
    const p = state.lastProof;
    let tone = '', msg = '', compact = false;
    if (state.evaluating) {
      const gate = state.gates.find(g => !g.passed);
      tone = 'scan';
      msg = `VERIFYING · ${gate?.method ?? 'eval'}()${gate ? ` · ${gate.processorName.toUpperCase()} #${gate.circuitId}` : ''} · 2 OPERATORS · X LAYER #${CHAIN_ID}`;
    } else if (state.rpcCut || p?.error) {
      tone = 'fail';
      const offline = state.rpcCut || /OFFLINE|UNVERIFIED/i.test(p?.error ?? '');
      msg = offline ? 'RPC CUT · FAIL-CLOSED · X LAYER RPC OFFLINE · CIRCUIT UNVERIFIED' : `FAIL-CLOSED · ${p?.error ?? ''}`;
      compact = now - Math.max(proofAt, cutAt) > TOAST_FULL_MS;
    } else if (p && now - proofAt < TOAST_HOLD_MS) {
      const block = `#${p.blockNumber}`;
      if (p.passed) {
        tone = p.consensus === '2/2' ? 'live' : 'degraded';
        msg = `${p.consensus === '2/2' ? '2/2 CONSENSUS' : `${p.consensus} DEGRADED`} · ${chipTag(p)} → ${p.outputHex} · ${block}`;
      } else {
        tone = 'locked';
        msg = `LOCKED · ${chipTag(p)} · ${callOf(p)} → ${p.outputHex} · ${block}`;
      }
    }
    const banner = state.feedbackBanner;
    if (!msg && banner) { tone = banner.tone; msg = banner.text; }
    const kicker = banner && msg !== banner.text ? banner.text : '';
    toastKicker.hidden = !kicker;
    if (kicker) { text(toastKicker, kicker); toastKicker.dataset.tone = banner!.tone; }
    toast.hidden = !visible || !msg;
    if (!msg) return;
    if (toast.dataset.tone !== tone) toast.dataset.tone = tone;
    toast.classList.toggle('compact', compact);
    renderToastLine(msg);
    toast.title = msg;
  }

  function updateCluster(state: Readonly<GameHudState>) {
    const pos = stagePos(state);
    text(orbCount, `${state.stageOrbsCollected} / ${state.stageTotalOrbs}`);
    orbsPill.classList.toggle('full', state.stageTotalOrbs > 0 && state.stageOrbsCollected >= state.stageTotalOrbs);
    text(stagePill, `${two(pos + 1)} · ${state.stageTitle}`);
    stageBtns.forEach((btn, i) => {
      const s: StageProgressSummary | undefined = state.stageProgress[i];
      const st = i === pos ? 'current' : s?.passed ? 'cleared' : 'open';
      if (btn.dataset.state !== st) btn.dataset.state = st;
      btn.setAttribute('aria-current', String(i === pos));
      const label = `Island ${two(i + 1)}${s ? ` · ${s.title}` : ''}${s?.passed ? ' · cleared' : ''}`;
      if (btn.getAttribute('aria-label') !== label) { btn.setAttribute('aria-label', label); btn.title = label; }
    });
    updateLens(state, pos);
  }

  function updateLens(state: Readonly<GameHudState>, pos: number) {
    const gate: GateSpec | undefined = state.gates[pos];
    if (!gate) return;
    const bypass = gate.index === 3 && gate.relayBypass && state.form === 'CLOCK';
    const target = bypass ? relayBypassGate(gate) : gate;
    const call = bypass ? { inputHex: '0x02', stateHex: undefined, multiplier: 1 } : courseGateCall(gate, state.processor, state.phase, state.busChargeBits, state.latchStateHex, state.relayCharged);
    const svgKey = `${gate.index}:${target.method}`;
    if (svgKey !== shownLensSvgKey) {
      shownLensSvgKey = svgKey;
      lensSvg.innerHTML = gateIcon(gate.index, target.method);
    }
    text(lensGate, `${target.processorName.toUpperCase()} #${target.circuitId}`);
    text(lensCall, !call ? 'NEEDS CLOCK' : target.method === 'step' ? `step(${call.inputHex || '0x'}, ${call.stateHex ?? '0x'})` : `eval(${call.inputHex})`);
    let ready: 'cut' | 'done' | 'pass' | 'warn' = 'warn', badge = 'READY ✓';
    if (state.rpcCut) { ready = 'cut'; badge = 'OFFLINE'; }
    else if (gate.passed) { ready = 'done'; badge = 'AWAKE ✓'; }
    else if (gate.index === 5 && state.gatesCleared < 4) { ready = 'warn'; badge = `${state.gatesCleared}/4 BUS`; }
    else if (gate.index <= 2) { ready = state.phase === 'GROUND' ? 'pass' : 'warn'; badge = ready === 'pass' ? 'READY ✓' : 'TRY DIE 0'; }
    else if (gate.index === 3) {
      if (gate.method === 'step' || gate.relayBypass) {
        ready = state.form === 'CLOCK' ? 'pass' : 'warn';
        badge = bypass ? 'BYPASS ✓' : ready === 'pass' ? 'READY ✓' : 'TRY CLOCK ||';
      } else if (usesRelayXor(state.processor)) {
        ready = state.relayCharged && state.phase === 'GROUND' ? 'pass' : 'warn';
        badge = !state.relayCharged ? 'NEED RELAY' : state.phase === 'GROUND' ? 'READY ✓' : 'TRY DIE 0';
      } else if (hasFeaturedTruthTable(state.processor)) {
        ready = state.phase === 'GROUND' ? 'pass' : 'warn';
        badge = ready === 'pass' ? 'READY ✓' : 'TRY DIE 0';
      } else { ready = 'pass'; badge = 'LIVE'; }
    } else if (gate.index === 4) {
      ready = state.phase !== 'GROUND' ? 'pass' : 'warn';
      badge = ready === 'pass' ? 'READY ✓' : 'TRY SPARK 1';
    } else { ready = 'pass'; badge = 'READY ✓'; }
    if (lens.dataset.ready !== ready) lens.dataset.ready = ready;
    text(lensState, badge);
    const perk = getChipPerk(state.processor);
    lens.title = `${perk.name} · ${perk.detail}`;
  }

  function showStageClear(state: Readonly<GameHudState>) {
    const pos = stagePos(state);
    const gate = state.gates[pos];
    const proof = gate?.lastProof ?? state.lastProof;
    text(clearNum, two(pos + 1));
    text(clearTitle, `${state.stageTitle} Awake`);
    text(clearQuote, state.stageClearQuote || `${state.stageTitle} is awake.`);
    text(clearBits, `${state.stageOrbsCollected} / ${state.stageTotalOrbs}`);
    const total = Math.max(1, state.stageTotalOrbs);
    text(clearStars, '★'.repeat(state.stageOrbsCollected) + '☆'.repeat(Math.max(0, total - state.stageOrbsCollected)));
    text(clearTime, clock(state.stageElapsedSec));
    text(clearProof, proof ? `${chipTag(proof)} → ${proof.outputHex}` : state.processor.name.toUpperCase());
    text(clearCons, proof ? `${proof.consensus} ✓` : 'LIVE ✓');
    const trackHtml = state.stageProgress.map((s, i) => {
      const cls = s.passed ? 'done' : i === pos + 1 ? 'next' : 'todo';
      return `<li data-st="${cls}"><b>${two(i + 1)}</b><small>${s.passed ? '✓' : i === pos + 1 ? '▸' : '·'}</small></li>`;
    }).join('');
    if (clearTrack.innerHTML !== trackHtml) clearTrack.innerHTML = trackHtml;
    const next = state.stageProgress[pos + 1];
    text(nextBtn, next ? `NEXT ISLAND: ${two(pos + 2)} · ${next.title} ▸` : 'WAKE THE EMBER CORE ▸');
  }

  function showReceipt(state: Readonly<GameHudState>) {
    text(rank, state.grade);
    rank.dataset.grade = state.grade;
    const perk = getChipPerk(state.processor);
    text(vChip, `${state.processor.label} · ${state.processor.inputs} IN / ${state.processor.outputs} OUT · ${state.processor.latches} LATCHES · ${state.processor.gates} GATES · ${perk.name}`);
    text(vScore, format.format(state.score));
    text(vTime, clock(state.elapsedSec));
    text(vOrbs, `${state.orbsCollected}/${state.totalOrbs}`);
    const verified = state.receipt.filter(r => r.passed && !r.error);
    text(vConsensus, `${verified.filter(r => r.consensus === '2/2').length}/${verified.length} · 2/2`);
    text(result, `GRADE ${state.grade} · ${format.format(state.score)} POINTS · MAX ×${state.maxCombo} COMBO · ${state.receipt.length} LIVE PROOFS`);
    const islands = state.stageProgress.map((s, i) =>
      `<li data-passed="${s.passed}"><b>${two(i + 1)}</b><span>${s.orbsCollected}/${s.totalOrbs}</span><small>${s.clearTimeSec === null ? '—' : clock(s.clearTimeSec)}</small></li>`).join('');
    if (vIslands.innerHTML !== islands) vIslands.innerHTML = islands;
    if (shownReceipt !== state.receipt) {
      shownReceipt = state.receipt;
      proofs.replaceChildren();
      signature.title = '';
      text(signature, 'ethereum' in window ? 'Optional signature · no transaction, no gas.' : 'No wallet detected · the run card needs none.');
      for (const proof of state.receipt) {
        const row = proofs.insertRow();
        row.dataset.passed = String(proof.passed);
        row.className = proof.passed ? 'ok' : 'locked';
        row.insertCell().textContent = proof.gateLabel;
        row.insertCell().textContent = proofCall(proof);
        row.insertCell().textContent = `#${format.format(proof.blockNumber)}`;
        row.insertCell().textContent = `${proof.consensus} · ${proof.latencyMs} ms`;
        row.cells[3].title = proof.rpcUrls.join('\n');
        row.cells[0].title = proof.processor;
      }
    }
    stamp.disabled = stamping || !('ethereum' in window);
  }

  function updateTitle(state: Readonly<GameHudState>) {
    if (!preset.options.length) {
      const prompt = new Option('Custom processor', ''); prompt.disabled = true; preset.add(prompt);
      for (const chip of state.featuredProcessors) preset.add(new Option(`${chip.name} · ${chip.id === 'fabx' ? 'Fab X RefBench' : `TapeOut #${chip.id}`}`, String(chip.id)));
    }
    if (!state.loadingProcessor) preset.value = state.featuredProcessors.some(p => p.id === state.processor.id) ? String(state.processor.id) : '';
    play.disabled = state.loadingProcessor;
    title.classList.toggle('loading', state.loadingProcessor);
    text(chipPill, state.loadingProcessor ? 'LOADING…' : `${state.processor.name.toUpperCase()} · ${state.processor.gates} GATES`);
    text(homeAudioLabel, state.muted ? 'AUDIO: OFF' : 'AUDIO: ON');
    musicNudge.hidden = state.audioUnlocked || state.muted;
    chipDrawer.dataset.loading = String(state.loadingProcessor);
    chipDrawer.dataset.error = String(Boolean(state.processorError || state.rpcCut));
    preset.disabled = load.disabled = state.loadingProcessor || state.rpcCut;
    const chip = state.processor;
    const perk = getChipPerk(chip);
    const specHtml = `<span><b>IN</b>${chip.inputs}</span><span><b>OUT</b>${chip.outputs}</span><span><b>LATCH</b>${chip.latches}</span><span><b>GATES</b>${chip.gates}</span>`;
    if (spec.innerHTML !== specHtml) spec.innerHTML = specHtml;
    text(perkDetail, `${perk.name}: ${perk.detail}`);
    text(perkName, perk.name);
    perkPill.style.setProperty('--pk', perk.color);
    text(meta, `${chip.label} · ${chip.address.slice(0, 8)}…${chip.address.slice(-4)}`);
    text(loadNote, state.loadingProcessor ? 'Loading processor from X Layer…' : state.processorError || (state.rpcCut ? 'RPC cut: no verification. Reconnect to wake altars.' : chip.circuit1Available === false ? 'Live chip has no circuit #1. Island 03 uses the live TapeOut XOR.' : chip.isLiveLoaded ? 'Processor loaded live from X Layer.' : 'RefBench preset. Altars still verify live.'));
  }

  return (state: Readonly<GameHudState>, _time: number) => {
    latest = state;
    const now = performance.now();
    const screenName = state.screen;
    const playing = screenName === 'playing', clearing = screenName === 'stage-clear';
    const inRun = playing || clearing;
    if (shownScreen !== screenName) {
      title.hidden = screenName !== 'title';
      cluster.hidden = !playing;
      bottom.hidden = !playing;
      stageClear.hidden = !clearing;
      victory.hidden = screenName !== 'victory';
      toolbar.hidden = screenName === 'victory';
      quit.hidden = !inRun;
      $('[data-reset-stage]').hidden = !inRun;
      help.open = false;
      if (screenName !== 'title') { chipDrawer.open = false; guidePanel.hidden = true; }
      if (!playing) release();
      if (!inRun) shownIntroStage = -1;
      shownScreen = screenName;
    }
    root.dataset.screen = screenName;
    root.dataset.form = state.form;
    root.dataset.phase = state.phase;
    root.classList.toggle('touch-ui', state.isTouch);
    root.classList.toggle('portrait-ui', state.portraitFallback);
    root.classList.toggle('rpc-cut', state.rpcCut);

    text(rpcLabel, state.rpcCut ? 'CUT' : 'LIVE');
    rpc.setAttribute('aria-pressed', String(!state.rpcCut));
    rpc.title = state.rpcCut ? 'Reconnect X Layer RPC. Altars stay locked offline.' : 'Cut X Layer RPC to test fail-closed verification.';
    mute.setAttribute('aria-pressed', String(state.muted));
    mute.setAttribute('aria-label', state.muted ? 'Sound off' : 'Sound on');
    const consensus = state.rpcCut ? 'OFFLINE' : state.consensusMode !== 'OFFLINE' ? state.consensusMode : state.blockNumber !== null ? 'LIVE' : 'OFFLINE';
    text(xlText, `X LAYER #${CHAIN_ID} · ${consensus}${state.blockNumber === null ? '' : ` · #${state.blockNumber}`}`);
    xlChip.dataset.mode = state.rpcCut ? 'cut' : state.consensusMode === '1/2' ? 'degraded' : state.consensusMode === '2/2' || state.blockNumber !== null ? 'live' : 'cut';

    /* Never block play in portrait; mobile defaults cleanly to landscape-ready UI. */
    portrait.hidden = true;
    root.classList.remove('portrait-gated');
    for (const child of root.children) (child as HTMLElement).inert = false;
    touch.hidden = !playing || !state.isTouch;

    updateToast(state, inRun, now);

    if (screenName === 'title') { updateTitle(state); return; }
    if (screenName === 'victory') { showReceipt(state); return; }
    if (clearing) { showStageClear(state); intro.hidden = true; return; }
    updateCluster(state);

    if (state.stageIndex !== shownIntroStage) {
      shownIntroStage = state.stageIndex;
      introAt = now;
      text(introNum, `ISLAND ${two(stagePos(state) + 1)}`);
      text(introTitle, state.stageTitle);
      text(introSub, state.stageSubtitle);
      intro.hidden = false;
      intro.classList.remove('show'); void intro.offsetWidth; intro.classList.add('show');
    } else if (!intro.hidden && now - introAt > INTRO_MS) intro.hidden = true;

    text(whisper, state.whisper);
    whisper.hidden = state.whisper === '';
    for (const el of forms) {
      const on = el.dataset.form === state.form;
      if (el.getAttribute('aria-pressed') !== String(on)) el.setAttribute('aria-pressed', String(on));
    }
    const slam = state.form === 'DIE' && state.airborne;
    text(jumpLabel, slam ? 'SLAM' : 'JUMP');
    jump.dataset.slam = String(slam);
  };
}
