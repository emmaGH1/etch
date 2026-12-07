import { PHASES, type CircuitProofRecord, type GameHudState, type GateSpec, type PlayerPhase, type ProcessorMeta } from './types';
import { CHAIN_ID, hasFeaturedTruthTable, PROCESSOR_COUNT, stampReceiptWithWallet, usesRelayXor } from './xlayer/tapeout';

export interface HudControls {
  start(): void;
  selectProcessor(id: ProcessorMeta['id']): Promise<void>;
  setMoveInput(x: number, y: number): void;
  setPhase(phase: PlayerPhase): void;
  triggerJump(): void;
  setRpcCut(cut: boolean): void;
  setMuted(muted: boolean): void;
  allowPortrait(): void;
  resetRun(): void;
  returnToTitle(): void;
}
const PHASE_VERB: Record<PlayerPhase, string> = { SIGNAL: 'JUMP', GROUND: 'MAGNET', CLOCK: 'TURBO' };
const format = new Intl.NumberFormat('en-US');
const text = (el: HTMLElement, value: string) => { if (el.textContent !== value) el.textContent = value; };
const XMARK = '<i class="xm" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><b></b><b></b></i>';
/** Bit-Buddy courier portrait. Inline SVG, no namespace attribute and no external refs (DeWEB §7); visor glyph reacts to #hud[data-phase]. */
const BUDDY = `<svg class="buddy" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
  <path class="bb-body" d="M10 64 L16 54 H48 L54 64 Z"/>
  <path class="bb-ant" d="M32 13 V6"/><circle class="bb-tip" cx="32" cy="5" r="3.2"/>
  <path class="bb-pod" d="M8 26 H14 V40 H8 Z M50 26 H56 V40 H50 Z"/>
  <path class="bb-head" d="M14 22 L22 13 H42 L50 22 V42 L42 51 H22 L14 42 Z"/>
  <path class="bb-visor" d="M18 24 H46 L44 40 H20 Z"/>
  <path class="bb-glow" d="M21 26.5 H43 L41.6 37.5 H22.4 Z"/>
  <path class="bb-g bb-g1" d="M29.5 29.5 L33 27.5 V36.5"/>
  <rect class="bb-g bb-g0" x="28.4" y="27.6" width="7.2" height="8.8" rx="3.2"/>
  <path class="bb-g bb-gc" d="M29 27.5 V36.5 M35 27.5 V36.5"/>
  <path class="bb-vent" d="M26 45.5 H38"/><path class="bb-cheek" d="M17 31 L15 35 M47 31 L49 35"/>
</svg>`;
type GuideMatch = 'scan' | 'ready' | 'switch';
/** Toast stays fully expanded this long after a new proof, then compacts to keep the skyway clear. */
const TOAST_FULL_MS = 4200;

function proofCall(r: CircuitProofRecord) {
  return `${r.method}(${r.circuitId}, ${r.inputHex}${r.method === 'step' ? `, ${r.stateHex ?? '0x'}` : ''}) → ${r.outputHex}${r.nextStateHex !== undefined ? ` · state ${r.nextStateHex}` : ''}`;
}
const chipTag = (r: Pick<CircuitProofRecord, 'processorName' | 'circuitId'>) => `${r.processorName.toUpperCase()} #${r.circuitId}`;

type EqTone = 'pass' | 'fail' | 'probe' | 'scan' | 'cut' | 'core';
/** Live truth-table preview for the next gate: the call the current phase will make and what it returns. Mirrors tapeout.ts courseGateCall. */
function gateEquation(state: Readonly<GameHudState>, next: GateSpec | undefined): { eq: string; tone: EqTone } {
  const p = state.phase;
  if (state.evaluating) return { eq: `eth_call ${next?.method ?? 'eval'}() → 2/2 VERIFYING`, tone: 'scan' };
  if (state.rpcCut) return { eq: 'RPC OFFLINE → FAIL-CLOSED', tone: 'cut' };
  if (!next) return { eq: '62-GATE ALU → 0x08 CORE AWAKE ✓', tone: 'core' };
  const pick = (ok: boolean, pass: string, fail: string) => ok ? { eq: pass, tone: 'pass' as const } : { eq: fail, tone: 'fail' as const };
  switch (next.index) {
    case 1: return pick(p === 'GROUND', 'NOT(0) → 0x01 ✓ PASS', 'NOT(1) → 0x00 ✕ LOCKED');
    case 2: return pick(p === 'GROUND', 'NAND(0x01) → 0x01 ✓ PASS', 'NAND(0x03) → 0x00 ✕ LOCKED');
    case 3:
      if (next.relayBypass) return pick(p === (next.method === 'step' ? 'GROUND' : 'CLOCK'), 'XOR(0x02) → 0x01 ✓ PASS', `XOR BYPASS · NEED ${next.method === 'step' ? 'GROUND 0' : 'CLOCK ||'}`);
      if (next.method === 'step') return pick(p === 'CLOCK', 'CLK || · step() → 0x01 ✓', 'LATCH HOLD · NEED CLK || ✕');
      if (!hasFeaturedTruthTable(state.processor) && !usesRelayXor(state.processor)) return { eq: `${state.processor.name.toUpperCase()} · eval(${PHASES[p].bit})`, tone: 'probe' };
      return pick(p === 'GROUND', 'EVAL(0x01) → 0x01 ✓', 'EVAL(0x03) → 0x00 ✕');
    case 4: return pick(p === 'SIGNAL' || p === 'CLOCK', 'ADD(0x07) → 0x03 · ×3 ✓', 'ADD(0x00) → 0x00 ✕');
    default: return { eq: 'BUS ─[62 GATES]─▶ 0x08 AWAKE ✓', tone: 'core' };
  }
}
/** Split "CALL → RESULT" into styled segments with textContent only (chip names come from chain data). */
function renderEquation(el: HTMLElement, eq: string) {
  const parts = eq.split(' → ');
  const span = (cls: string, value: string) => { const s = document.createElement('span'); s.className = cls; s.textContent = value; return s; };
  el.replaceChildren(...(parts.length < 2 ? [span('eq-in', eq)] : [span('eq-in', parts[0]), span('eq-arrow', '→'), span('eq-out', parts.slice(1).join(' → '))]));
}

export function renderHUD(root: HTMLElement, controls: HudControls) {
  root.innerHTML = `
    <nav class="toolbar" aria-label="Session controls">
      <button type="button" class="tb rpc" data-testid="rpc-toggle" aria-pressed="true"><i class="led" aria-hidden="true"></i><span>RPC</span><b data-rpc>LIVE</b></button>
      <button type="button" class="tb snd" data-mute aria-pressed="false"><i aria-hidden="true">♪</i><span data-mute-label>SOUND ON</span></button>
      <button type="button" class="tb quit" data-quit hidden>CHIPS</button>
      <details class="help" data-help>
        <summary class="tb" aria-label="Controls" title="Controls">?</summary>
        <div class="help-pop" role="note">
          <b>CONTROLS</b>
          <dl>
            <dt>A D · ← →</dt><dd>Carve lanes</dd>
            <dt>W S · ↑ ↓</dt><dd>Throttle / brake</dd>
            <dt>SPACE</dt><dd>Jump · SLAM in GROUND</dd>
            <dt>1 · 2 · 3</dt><dd>SIGNAL · GROUND · CLOCK</dd>
            <dt>R</dt><dd>Restart run</dd>
          </dl>
          <small>Each gate is a live read-only <code>eval()</code> / <code>step()</code> on X Layer, checked by two RPC operators.</small>
        </div>
      </details>
    </nav>

    <section class="title-card" data-title aria-labelledby="title-header">
      <div class="tc-hero">
        <p class="tc-tag">${XMARK}<span>X LAYER × ${PROCESSOR_COUNT} CHIPS</span><small>#${CHAIN_ID}</small></p>
        <h1 id="title-header"><span class="mark">ETCH</span><span class="kicker">SILICON SKYWAY</span></h1>
        <p class="hook">Surf live silicon. Match each gate's bit to flip it. No login, no gas.</p>
        <button class="cta play" type="button" data-testid="play"><span>PLAY</span><i aria-hidden="true">▸</i></button>
      </div>
      <details class="chip-drawer" data-chip-drawer>
        <summary class="chip-summary"><span class="chip-dot" aria-hidden="true"></span><span class="chip-sum-label">CHIP</span><b data-chip-pill></b><small data-chip-toggle>CHANGE ▾</small></summary>
        <div class="picker">
          <div class="picker-head"><span>SWAP PROCESSOR</span><span class="spec" data-spec aria-label="Hardware spec"></span></div>
          <div class="chip-row">
            <select id="chip-preset" data-preset aria-label="Featured processors"></select>
            <form data-chip-form class="chip-input">
              <input id="chip-id" data-chip-id type="number" min="0" max="${PROCESSOR_COUNT - 1}" step="1" required placeholder="#0–${PROCESSOR_COUNT - 1}" aria-label="Any TapeOut processor (0–${PROCESSOR_COUNT - 1})">
              <button type="submit" data-load>LOAD CHIP</button>
            </form>
          </div>
          <p class="chip-meta" data-meta></p>
          <p class="status-note" data-load-note role="status"></p>
        </div>
      </details>
    </section>

    <section class="run-hud" data-run hidden aria-label="Run status">
      <div class="plate">
        <div class="pilot">${BUDDY}</div>
        <div class="plate-body">
          <div class="plate-head">${XMARK}<b>ETCH</b><span data-processor></span></div>
          <div class="score-row"><div class="score-box"><small>SCORE</small><strong data-score>0</strong></div><span class="combo" data-combo>×1</span></div>
          <div class="gate-pips" aria-label="Completed gates">${[1, 2, 3, 4, 5].map(i => `<span data-pip="${i}"><i>${i}</i></span>`).join('')}</div>
          <small class="chain" data-rpc-state></small>
          <small class="run-detail" data-detail></small>
        </div>
      </div>
      <div class="gate-guide" data-guide data-match="ready"><b data-gate-title></b><div class="gate-eq" data-gate-eq></div><strong class="gate-action" data-gate-action></strong><small data-gate-hint></small></div>
      <p class="banner" data-banner role="status" hidden></p>
      <div class="dock">
        <div class="phase-dock" aria-label="Rider phase">${(Object.keys(PHASES) as PlayerPhase[]).map(key =>
          `<button type="button" data-phase="${key}" data-needed="false" aria-pressed="false" aria-label="${key} phase, bit ${PHASES[key].bit}, key ${PHASES[key].key}" style="--pc:${PHASES[key].color}"><span class="bit">${PHASES[key].bit}</span><b>${key}</b><small><kbd>${PHASES[key].key}</kbd>${PHASE_VERB[key]}</small></button>`).join('')}</div>
        <div class="speedbar"><strong data-speed>0</strong><small>KM/H</small><progress data-progress value="0" max="100" aria-label="Course progress"></progress></div>
      </div>
    </section>
    <div class="eval-toast" data-testid="eval-toast" role="status" aria-live="polite" hidden><i class="led" aria-hidden="true"></i><span data-toast-text></span></div>

    <div class="touch-controls" data-touch hidden>
      <div class="joystick" data-stick aria-label="Steer and change speed"><span></span></div>
      <button type="button" data-jump>JUMP</button>
    </div>

    <section class="victory" data-victory data-testid="run-receipt" role="dialog" aria-modal="true" aria-labelledby="victory-heading" hidden>
      <header class="v-head">
        <div class="rank" data-rank aria-label="Rank">S</div>
        <div class="v-title">
          <small>${XMARK}VERIFIABLE RUN CARD · CHAIN #${CHAIN_ID}</small>
          <h2 id="victory-heading">Fab X Core awake</h2>
          <p class="v-chip" data-v-chip></p>
        </div>
      </header>
      <dl class="v-stats">
        <div><dt>SCORE</dt><dd data-v-score></dd></div>
        <div><dt>TIME</dt><dd data-v-time></dd></div>
        <div><dt>ORBS</dt><dd data-v-orbs></dd></div>
        <div><dt>CONSENSUS</dt><dd data-v-consensus></dd></div>
      </dl>
      <div class="actions"><button class="cta" type="button" data-retry>PLAY AGAIN</button><button type="button" data-title-back>CHOOSE CHIP</button><button type="button" class="stamp" data-stamp>STAMP WITH WALLET</button></div>
      <p class="v-result" data-result></p>
      <div class="proof-scroll"><table><thead><tr><th>Gate</th><th>Read-only call</th><th>Pinned block</th><th>Operators</th></tr></thead><tbody data-proofs></tbody></table></div>
      <footer class="v-foot"><p class="deweb">${XMARK}<span>TapeKit §7 DeWEB · 100% ON-CHAIN · ZERO EXTERNAL ASSETS</span></p><small class="signature" data-signature role="status"></small></footer>
    </section>

    <section class="portrait" data-portrait role="dialog" aria-modal="true" aria-labelledby="portrait-heading" hidden>
      <div class="rotate" aria-hidden="true"><i></i></div>
      <h2 id="portrait-heading">Rotate for a wider view</h2>
      <p>Landscape shows more of the skyway, the upcoming lanes and the live gate proofs.</p>
      <button class="cta" data-fullscreen type="button">ENTER LANDSCAPE FULLSCREEN</button>
      <button data-portrait-ok type="button">PLAY IN PORTRAIT</button>
    </section>`;
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const title = $('[data-title]'), run = $('[data-run]'), victory = $('[data-victory]'), portrait = $('[data-portrait]');
  const preset = $<HTMLSelectElement>('[data-preset]'), chipId = $<HTMLInputElement>('[data-chip-id]');
  const load = $<HTMLButtonElement>('[data-load]'), play = $<HTMLButtonElement>('[data-testid="play"]');
  const rpc = $('[data-testid="rpc-toggle"]'), rpcLabel = $('[data-rpc]'), mute = $('[data-mute]'), quit = $('[data-quit]');
  const help = $<HTMLDetailsElement>('[data-help]');
  const chipDrawer = $<HTMLDetailsElement>('[data-chip-drawer]'), chipPill = $('[data-chip-pill]'), chipToggle = $('[data-chip-toggle]');
  const gateEq = $('[data-gate-eq]');
  const phases = [...root.querySelectorAll<HTMLButtonElement>('[data-phase]')], pips = [...root.querySelectorAll<HTMLElement>('[data-pip]')];
  const banner = $('[data-banner]'), guide = $('[data-guide]'), touch = $('[data-touch]'), stick = $('[data-stick]'), jump = $('[data-jump]');
  const gateTitle = $('[data-gate-title]'), gateHint = $('[data-gate-hint]'), gateAction = $('[data-gate-action]'), muteLabel = $('[data-mute-label]'), progress = $<HTMLProgressElement>('[data-progress]');
  const processor = $('[data-processor]'), rpcState = $('[data-rpc-state]'), speed = $('[data-speed]'), score = $('[data-score]'), combo = $('[data-combo]'), detail = $('[data-detail]');
  const loadNote = $('[data-load-note]'), meta = $('[data-meta]'), spec = $('[data-spec]'), result = $('[data-result]');
  const toast = $('[data-testid="eval-toast"]'), toastText = $('[data-toast-text]');
  const rank = $('[data-rank]'), vChip = $('[data-v-chip]'), vScore = $('[data-v-score]'), vTime = $('[data-v-time]'), vOrbs = $('[data-v-orbs]'), vConsensus = $('[data-v-consensus]');
  const stamp = $<HTMLButtonElement>('[data-stamp]'), signature = $('[data-signature]');
  const proofs = $<HTMLTableSectionElement>('[data-proofs]');
  let latest: Readonly<GameHudState> | undefined;
  let shownScreen: GameHudState['screen'] | undefined;
  let shownReceipt: CircuitProofRecord[] | undefined;
  let shownProof: CircuitProofRecord | null = null;
  let proofAt = 0;
  let pointer: number | null = null;
  let stamping = false;
  let lastScore = -1;
  let shownBanner = '';
  let shownAction = '';
  let shownEq = '';

  function button(el: HTMLElement, action: () => void) {
    el.addEventListener('click', e => { action(); if (e.detail > 0) el.blur(); });
  }
  button(play, controls.start);
  button(rpc, () => controls.setRpcCut(!latest?.rpcCut));
  button(quit, controls.returnToTitle);
  button(mute, () => controls.setMuted(!latest?.muted));
  button(jump, controls.triggerJump);
  button($('[data-retry]'), controls.resetRun);
  button($('[data-title-back]'), controls.returnToTitle);
  button($('[data-portrait-ok]'), controls.allowPortrait);
  button($('[data-fullscreen]'), () => {
    const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    void document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
      .then(() => orientation.lock?.('landscape'))
      .catch(() => { /* Fullscreen/orientation lock is best-effort; rotating the device still works. */ });
  });
  for (const phase of phases) button(phase, () => controls.setPhase(phase.dataset.phase as PlayerPhase));
  document.addEventListener('pointerdown', e => { if (help.open && !help.contains(e.target as Node)) help.open = false; });
  /* Collapsed drawer stays keyboard-reachable: focusing any chip control (Tab, autofill) slides it open. */
  chipDrawer.addEventListener('focusin', e => { if (!chipDrawer.open && e.target !== chipDrawer.firstElementChild) chipDrawer.open = true; });
  chipDrawer.addEventListener('toggle', () => text(chipToggle, chipDrawer.open ? 'CLOSE ▴' : 'CHANGE ▾'));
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

  const stickDot = stick.firstElementChild as HTMLElement;
  const clamp = (x: number) => Math.min(1, Math.max(-1, x));
  function move(e: PointerEvent) {
    if (e.pointerId !== pointer) return;
    const r = stick.getBoundingClientRect(), range = r.width * 0.36;
    const x = clamp((e.clientX - r.left - r.width / 2) / range), y = clamp((e.clientY - r.top - r.height / 2) / range);
    stickDot.style.transform = `translate(${x * range}px, ${y * range}px)`;
    controls.setMoveInput(Math.abs(x) >= 0.08 ? x : 0, Math.abs(y) >= 0.08 ? -y : 0);
  }
  const release = (e?: PointerEvent) => {
    if (e && e.pointerId !== pointer) return;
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

  function showReceipt(state: Readonly<GameHudState>) {
    text(rank, state.grade);
    rank.dataset.grade = state.grade;
    text(vChip, `${state.processor.label} · ${state.processor.inputs} IN / ${state.processor.outputs} OUT · ${state.processor.latches} LATCHES · ${state.processor.gates} GATES`);
    text(vScore, format.format(state.score));
    text(vTime, `${state.elapsedSec.toFixed(1)} s`);
    text(vOrbs, `${state.orbsCollected}/${state.totalOrbs}`);
    const verified = state.receipt.filter(r => r.passed && !r.error);
    const full = verified.filter(r => r.consensus === '2/2').length;
    text(vConsensus, `${full}/${verified.length} · 2/2`);
    text(result, `GRADE ${state.grade} · ${format.format(state.score)} POINTS · MAX ×${state.maxCombo} COMBO · ${state.receipt.length} LIVE PROOFS`);
    if (shownReceipt !== state.receipt) {
      shownReceipt = state.receipt;
      proofs.replaceChildren();
      signature.title = '';
      text(signature, 'ethereum' in window ? 'Optional signature · no transaction and no gas.' : 'No wallet detected. The run card needs no wallet.');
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

  function updateToast(state: Readonly<GameHudState>, playing: boolean) {
    const now = performance.now();
    if (state.lastProof !== shownProof) { shownProof = state.lastProof; proofAt = now; }
    let tone = 'live', message = '', short = '';
    const p = state.lastProof;
    if (state.evaluating) {
      const next = state.gates.find(g => !g.passed);
      tone = 'scan';
      message = `SCANNING · ${next?.method ?? 'eval'}() · ${next ? `${next.processorName.toUpperCase()} #${next.circuitId}` : ''} · 2 OPERATORS · X LAYER #${CHAIN_ID}`;
      proofAt = now;
    } else if (p?.error) {
      tone = 'fail';
      message = state.rpcCut || /OFFLINE/.test(p.error) ? `RPC CUT · FAIL-CLOSED · ${p.error}` : `FAIL-CLOSED · ${p.error}`;
      short = state.rpcCut || /OFFLINE/.test(p.error) ? 'RPC CUT · FAIL-CLOSED' : 'FAIL-CLOSED · UNVERIFIED';
    } else if (p) {
      tone = p.passed ? 'live' : 'locked';
      message = `${p.passed ? `${p.consensus} CONSENSUS` : 'LOCKED'} · ${chipTag(p)} · ${p.method}(${p.inputHex}${p.method === 'step' ? `, ${p.stateHex ?? '0x'}` : ''}) → ${p.outputHex} · BLOCK #${format.format(p.blockNumber)}`;
      short = `${p.passed ? `✓ ${p.consensus}` : 'LOCKED'} · ${chipTag(p)} → ${p.outputHex} · #${format.format(p.blockNumber)}`;
    } else if (state.rpcCut) {
      tone = 'fail';
      message = 'RPC CUT · FAIL-CLOSED · X LAYER RPC OFFLINE · CIRCUIT UNVERIFIED';
      short = 'RPC CUT · FAIL-CLOSED · UNVERIFIED';
      proofAt = 0;
    }
    toast.hidden = !playing || !message;
    toast.dataset.tone = tone;
    const compact = !state.evaluating && now - proofAt > TOAST_FULL_MS && !!short;
    toast.classList.toggle('compact', compact);
    text(toastText, compact ? short : message);
    toast.title = message;
  }

  return { update(state: Readonly<GameHudState>, portraitVisible: boolean) {
    latest = state;
    const playing = state.screen === 'playing';
    if (shownScreen !== state.screen) {
      title.hidden = state.screen !== 'title';
      run.hidden = !playing;
      victory.hidden = state.screen !== 'victory';
      quit.hidden = !playing;
      shownScreen = state.screen;
      help.open = false;
      if (!playing) release();
    }
    root.dataset.screen = state.screen;
    root.dataset.phase = state.phase;
    root.classList.toggle('touch-ui', state.isTouch);
    root.classList.toggle('portrait-ui', state.portraitFallback);
    root.classList.toggle('rpc-cut', state.rpcCut);
    text(rpcLabel, state.rpcCut ? 'CUT' : 'LIVE');
    rpc.setAttribute('aria-pressed', String(!state.rpcCut));
    rpc.title = state.rpcCut ? 'Reconnect X Layer RPC. Closed gates do not open offline.' : 'Cut X Layer RPC to test fail-closed verification.';
    text(muteLabel, state.muted ? 'SOUND OFF' : 'SOUND ON');
    mute.setAttribute('aria-pressed', String(state.muted));
    portrait.hidden = !portraitVisible;
    root.classList.toggle('portrait-gated', portraitVisible);
    for (const child of root.children) if (child !== portrait) (child as HTMLElement).inert = portraitVisible;
    touch.hidden = !playing || !state.isTouch || portraitVisible;
    updateToast(state, playing);
    if (state.screen === 'title') {
      if (!preset.options.length) {
        const prompt = new Option('Custom processor', ''); prompt.disabled = true; preset.add(prompt);
        for (const chip of state.featuredProcessors) preset.add(new Option(`${chip.name} · ${chip.id === 'fabx' ? 'Fab X RefBench' : `TapeOut #${chip.id}`}`, String(chip.id)));
      }
      if (!state.loadingProcessor) preset.value = state.featuredProcessors.some(p => p.id === state.processor.id) ? String(state.processor.id) : '';
      play.disabled = state.loadingProcessor;
      title.classList.toggle('loading', state.loadingProcessor);
      text(chipPill, state.loadingProcessor ? 'LOADING CHIP…' : `${state.processor.name.toUpperCase()} · ${state.processor.gates} GATES`);
      chipDrawer.dataset.loading = String(state.loadingProcessor);
      chipDrawer.dataset.error = String(Boolean(state.processorError || state.rpcCut));
      preset.disabled = load.disabled = state.loadingProcessor || state.rpcCut;
      const chip = state.processor;
      const specHtml = `<b>IN</b>${chip.inputs}<i></i><b>OUT</b>${chip.outputs}<i></i><b>LATCHES</b>${chip.latches}<i></i><b>GATES</b>${chip.gates}`;
      if (spec.innerHTML !== specHtml) spec.innerHTML = specHtml;
      text(meta, `${chip.label} · ${chip.address.slice(0, 8)}…${chip.address.slice(-4)}`);
      text(loadNote, state.loadingProcessor ? 'Loading processor from X Layer…' : state.processorError || (state.rpcCut ? 'RPC cut: no verification. Reconnect to open gates.' : chip.circuit1Available === false ? 'Live chip has no circuit #1. Gate 3 uses the live TapeOut XOR.' : chip.isLiveLoaded ? 'Processor loaded live from X Layer.' : 'RefBench preset selected. Gates still require live verification.'));
    }
    if (state.screen === 'victory') showReceipt(state);
    if (!playing) return;
    text(processor, state.processor.name.toUpperCase());
    text(rpcState, `X LAYER #${CHAIN_ID} · ${state.rpcCut ? 'RPC CUT' : `${state.consensusMode === 'OFFLINE' ? '2/2' : state.consensusMode}`}${state.blockNumber === null ? '' : ` · #${format.format(state.blockNumber)}`}`);
    text(speed, String(Math.round(state.speedKmh)));
    if (state.score !== lastScore) {
      if (lastScore >= 0 && state.score > lastScore) { score.classList.remove('bump'); void score.offsetWidth; score.classList.add('bump'); }
      lastScore = state.score;
      text(score, format.format(state.score));
    }
    text(combo, `×${state.combo || 1}`);
    combo.classList.toggle('hot', state.combo >= 4);
    text(detail, `ORBS ${state.orbsCollected}/${state.totalOrbs} · BUS ${state.busChargeBits.toString(2).padStart(4, '0')}${state.latchStateHex !== '0x' ? ` · LATCH ${state.latchStateHex}` : ''}`);
    progress.value = state.progressPct;
    pips.forEach((pip, i) => pip.classList.toggle('on', state.gates[i].passed));
    for (const el of phases) el.setAttribute('aria-pressed', String(el.dataset.phase === state.phase));
    const next = state.gates.find(g => !g.passed);
    const s = state.progressPct * 5.6, distance = next ? Math.max(0, Math.round(next.s - s)) : 0;
    pips.forEach((pip, i) => pip.classList.toggle('next', state.gates[i] === next));
    text(gateTitle, next ? `${next.title} · ${distance} m` : 'CORE AWAKE · RIDE THROUGH');
    /* Which phase passes the next gate? Mirrors game.ts attemptGate / courseGateCall rules. */
    let needed: PlayerPhase | null = null, anyLane = false;
    let lane: GateSpec['lanes'][number] | undefined;
    if (next && next.index !== 5) {
      if (next.relayBypass) { needed = next.method === 'step' ? 'GROUND' : 'CLOCK'; anyLane = true; }
      else if (next.index === 3 && next.method === 'step') { needed = 'CLOCK'; anyLane = true; }
      else if (next.index === 3 && !hasFeaturedTruthTable(state.processor) && !usesRelayXor(state.processor)) anyLane = true;
      else { lane = next.lanes.find(l => l.isCorrect); needed = next.index === 4 ? 'SIGNAL' : lane?.phase ?? null; }
    }
    const matched = !needed || state.phase === needed || (next?.index === 4 && state.phase === 'CLOCK');
    const match: GuideMatch = state.evaluating ? 'scan' : !next ? 'ready' : matched ? 'ready' : 'switch';
    guide.dataset.match = match;
    root.dataset.match = match;
    const { eq, tone } = gateEquation(state, next);
    gateEq.dataset.tone = tone;
    if (eq !== shownEq) { shownEq = eq; renderEquation(gateEq, eq); gateEq.title = eq; }
    for (const el of phases) el.dataset.needed = String(Boolean(!matched && needed === el.dataset.phase));
    const verb = state.isTouch ? 'TAP' : 'PRESS';
    const laneHint = !next ? '' : next.relayBypass ? 'LIVE XOR BYPASS · ANY LANE' : anyLane ? (next.method === 'step' ? 'ANY LANE · ADVANCE LATCHES' : 'ANY LANE · PROBE THE CHIP')
      : lane ? (lane.offset < 0 ? '◀ LEFT LANE FOR ×2 BONUS' : 'RIGHT LANE FOR ×2 BONUS ▶') : '';
    let action: string, hint: string;
    if (state.evaluating) { action = `SCANNING · ${next?.method ?? 'eval'}() ON X LAYER`; hint = '2 RPC OPERATORS VERIFYING'; }
    else if (!next) { action = '✓ FINISH LINE AHEAD'; hint = 'Verifiable run card at the finish'; }
    else if (state.rpcCut) { action = 'RPC CUT · GATES FAIL CLOSED'; hint = 'Reconnect RPC ▲ top right'; }
    else if (next.index === 5) { action = '✓ ANY PHASE · RIDE THROUGH'; hint = 'Your bus bits wake the core'; }
    else if (!needed) { action = `${verb} <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> · TRY ANY PHASE`; hint = laneHint; }
    else if (!matched) {
      action = `${verb} <kbd>${PHASES[needed].key}</kbd> · ${needed} ${PHASES[needed].bit}`;
      hint = next.index === 4 ? `OR <kbd>3</kbd> CLOCK || · ${laneHint}` : laneHint;
    } else {
      action = `✓ ${state.phase} ${PHASES[state.phase].bit} READY`;
      hint = laneHint.replace(' FOR ×2 BONUS', ' ×2');
    }
    if (action + hint !== shownAction) { shownAction = action + hint; gateAction.innerHTML = action; gateHint.innerHTML = hint; }
    guide.classList.toggle('near', distance < 32);
    guide.classList.toggle('far', distance > 70 && !state.evaluating);
    banner.hidden = !state.feedbackBanner;
    if (state.feedbackBanner) {
      banner.dataset.tone = state.feedbackBanner.tone;
      if (state.feedbackBanner.text !== shownBanner) {
        shownBanner = state.feedbackBanner.text;
        text(banner, shownBanner);
        banner.classList.remove('pop'); void banner.offsetWidth; banner.classList.add('pop');
      }
    } else shownBanner = '';
    text(jump, state.phase === 'GROUND' && state.airborne ? 'SLAM' : 'JUMP');
  } };
}
