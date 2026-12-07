import { FORMS, FORM_ORDER, type CircuitProofRecord, type GameHudState, type PlayerForm, type PlayerPhase, type ProcessorMeta, type StageProgressSummary } from './types';
import { CHAIN_ID, PROCESSOR_COUNT, stampReceiptWithWallet } from './xlayer/tapeout';

/* ETCH v3 HUD: cream comic pills on a sunlit diorama. The 3D world gets the screen;
   the HUD keeps to a top-left island cluster, a top-right toolbar, a centre proof toast
   and a bottom form dock. No external URLs anywhere (TapeKit §7 DeWEB). */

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
/** Pass / locked proofs stay on screen this long; errors and RPC cuts persist but compact after it. */
const TOAST_HOLD_MS = 5200;
const TOAST_FULL_MS = 4200;
const INTRO_MS = 2900;

/** Dock copy per form. Only DIE carries data-phase="GROUND" so `button[data-phase="GROUND"]` stays a single element. */
const DOCK: Record<PlayerForm, { key: string; verb: string; phaseAttr: string }> = {
  SPARK: { key: '1', verb: 'JUMP', phaseAttr: 'data-phase="SIGNAL"' },
  DIE: { key: '2', verb: 'SLAM', phaseAttr: 'data-phase="GROUND"' },
  FLOW: { key: 'SHIFT', verb: 'SLIP', phaseAttr: 'data-alt-phase="GROUND"' },
  CLOCK: { key: '3', verb: 'FLOAT', phaseAttr: 'data-phase="CLOCK"' },
};

/** Reads as `WASD Move · SPACE ×2 Air Jump / Slam · … · Drag / J L 360° Camera` in textContent. */
const HELP_KEYS: readonly [string, string][] = [['WASD', 'Move'], ['SPACE ×2', 'Air Jump / Slam'], ['1', 'SPARK'], ['2', 'DIE'], ['SHIFT', 'FLOW'], ['3', 'CLOCK'], ['R', 'Reset'], ['Drag / J L', '360° Camera'], ['Wheel / C', 'Zoom / Center']];
const format = new Intl.NumberFormat('en-US');
const text = (el: HTMLElement, value: string) => { if (el.textContent !== value) el.textContent = value; };
const two = (n: number) => String(n).padStart(2, '0');
const clock = (sec: number) => { const s = Math.max(0, sec); return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`; };
const chipTag = (r: Pick<CircuitProofRecord, 'processorName' | 'circuitId'>) => `${r.processorName.toUpperCase()} #${r.circuitId}`;
const callOf = (r: CircuitProofRecord) => `${r.method}(${r.inputHex})`;
function proofCall(r: CircuitProofRecord) {
  return `${r.method}(${r.circuitId}, ${r.inputHex}${r.method === 'step' ? `, ${r.stateHex ?? '0x'}` : ''}) → ${r.outputHex}${r.nextStateHex !== undefined ? ` · state ${r.nextStateHex}` : ''}`;
}

/** Tiny X Layer mark, inline SVG with no namespace attribute and no external refs (DeWEB §7). */
const XMARK = `<svg class="xm" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M2 2h3.4L8 5.6 10.6 2H14L9.7 8 14 14h-3.4L8 10.4 5.4 14H2l4.3-6z"/></svg>`;
const BOLT = `<svg class="bolt" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M9.4 1 3 9.2h4.2L6.4 15 13 6.6H8.7z"/></svg>`;

export function renderHUD(root: HTMLElement, controls: HudControls): (state: Readonly<GameHudState>, time: number) => void {
  root.innerHTML = `
    <header class="cluster" data-cluster hidden aria-label="Island status">
      <div class="pill dew" data-stage-orbs aria-label="Bit-Dew collected">${BOLT}<span class="vh">⚡ </span><span data-orb-count>0 / 5</span></div>
      <div class="stage-row">
        <div class="pill stage" data-stage-pill>01 · —</div>
        <nav class="stage-dots" aria-label="Islands">${Array.from({ length: STAGES }, (_, i) =>
          `<button type="button" data-stage-btn="${i + 1}" aria-label="Island ${i + 1}" data-state="locked"><i></i></button>`).join('')}</nav>
      </div>
    </header>

    <nav class="toolbar" data-toolbar aria-label="Session controls">
      <span class="pill xl-chip" data-xl-chip title="X Layer mainnet · dual-RPC consensus"><i class="led" aria-hidden="true"></i><span data-xl-text>X LAYER #${CHAIN_ID}</span></span>
      <button type="button" class="pill tb rpc" data-testid="rpc-toggle" aria-pressed="true"><span>RPC</span> <b data-rpc>LIVE</b></button>
      <button type="button" class="pill tb icon" data-mute aria-pressed="false" aria-label="Sound on" title="Mute / unmute"><span aria-hidden="true">♪</span></button>
      <button type="button" class="pill tb icon" data-reset-stage aria-label="Reset island (R)" title="Reset island (R)"><b aria-hidden="true">R</b></button>
      <button type="button" class="pill tb" data-quit title="Back to chip select">CHIPS</button>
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

    <section class="title-card" data-title aria-labelledby="title-header">
      <p class="pill tag">${XMARK}<span>X LAYER #${CHAIN_ID} × ${PROCESSOR_COUNT} CHIPS</span></p>
      <h1 id="title-header"><span class="mark">ETCH</span><span class="pill kicker">SHAPESHIFT PLATFORMER</span></h1>
      <p class="hook">Morph Spark, Die, Flow &amp; Clock across 5 live X Layer circuit islands.</p>
      <div class="form-swatches" aria-hidden="true">${FORM_ORDER.map(form => `<i style="--fc:${FORMS[form].color}">${FORMS[form].label}</i>`).join('')}</div>
      <p class="title-keys"><kbd>WASD</kbd> Move · <kbd>SPACE×2</kbd> Air Jump · <kbd>1–3</kbd>/<kbd>SHIFT</kbd> Morph · Drag Orbit</p>
      <button class="cta play" type="button" data-testid="play"><span>PLAY</span><i aria-hidden="true">▸</i></button>
      <details class="chip-drawer" data-chip-drawer>
        <summary class="chip-summary"><span class="chip-label">CHIP</span><b data-chip-pill></b><small data-chip-toggle>CHANGE ▾</small></summary>
        <div class="picker">
          <div class="spec" data-spec aria-label="Hardware spec"></div>
          <select id="chip-preset" data-preset aria-label="Featured processors"></select>
          <form data-chip-form class="chip-input">
            <input id="chip-id" data-chip-id type="number" min="0" max="${PROCESSOR_COUNT - 1}" step="1" required placeholder="#0–${PROCESSOR_COUNT - 1}" aria-label="Any TapeOut processor (0–${PROCESSOR_COUNT - 1})">
            <button type="submit" data-load>LOAD CHIP</button>
          </form>
          <p class="chip-meta" data-meta></p>
          <p class="status-note" data-load-note role="status"></p>
        </div>
      </details>
    </section>

    <section class="stage-clear" data-stage-clear role="dialog" aria-labelledby="clear-heading" hidden>
      <p class="pill clear-tag"><span data-clear-num>01</span> · ISLAND AWAKE</p>
      <h2 id="clear-heading" data-clear-quote></h2>
      <p class="clear-sub" data-clear-sub></p>
      <div class="clear-actions">
        <button type="button" class="cta next" data-next-stage></button>
        <button type="button" class="pill ghost" data-replay>REPLAY (R)</button>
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
        <div class="actions"><button class="cta" type="button" data-retry>PLAY AGAIN</button><button type="button" class="pill ghost" data-title-back>CHIPS</button><button type="button" class="pill ghost stamp" data-stamp>STAMP WITH WALLET</button></div>
        <p class="v-result" data-result></p>
      </div>
      <div class="v-side">
        <div class="proof-scroll"><table><thead><tr><th>Gate</th><th>Read-only call</th><th>Block</th><th>Operators</th></tr></thead><tbody data-proofs></tbody></table></div>
        <footer class="v-foot"><p class="pill deweb">${XMARK}<span>TapeKit §7 DeWEB · 100% ON-CHAIN · ZERO EXTERNAL ASSETS</span></p><small class="signature" data-signature role="status"></small></footer>
      </div>
    </section>

    <section class="portrait" data-portrait role="dialog" aria-modal="true" aria-labelledby="portrait-heading" hidden>
      <div class="rotate" aria-hidden="true"><i></i></div>
      <h2 id="portrait-heading">Turn sideways</h2>
      <p>Landscape shows the whole island, the altar and the live proofs.</p>
      <button class="cta" data-fullscreen type="button">LANDSCAPE FULLSCREEN</button>
      <button class="pill ghost" data-portrait-ok type="button">PLAY IN PORTRAIT</button>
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
  const loadNote = $('[data-load-note]'), meta = $('[data-meta]'), spec = $('[data-spec]');
  const orbsPill = $('[data-stage-orbs]'), orbCount = $('[data-orb-count]'), stagePill = $('[data-stage-pill]'), stageBtns = $$<HTMLButtonElement>('[data-stage-btn]');
  const toast = $('[data-testid="eval-toast"]'), toastText = $('[data-toast-text]'), toastKicker = $('[data-toast-kicker]');
  const intro = $('[data-stage-intro]'), introNum = $('[data-intro-num]'), introTitle = $('[data-intro-title]'), introSub = $('[data-intro-sub]');
  const whisper = $('[data-whisper]'), forms = $$<HTMLButtonElement>('[data-form]');
  const touch = $('[data-touch]'), stick = $('[data-stick]'), jump = $('[data-jump]'), jumpLabel = $('[data-jump-label]');
  const clearNum = $('[data-clear-num]'), clearQuote = $('[data-clear-quote]'), clearSub = $('[data-clear-sub]'), nextBtn = $<HTMLButtonElement>('[data-next-stage]');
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
  let shownIntroStage = -1;
  let introAt = -Infinity;
  let proofAt = -Infinity;
  let cutAt = -Infinity;
  let pointer: number | null = null;
  let stamping = false;

  function button(el: HTMLElement, action: () => void) {
    el.addEventListener('click', e => { action(); if (e.detail > 0) el.blur(); });
  }
  /** Button n maps to stageProgress[n-1] so the HUD never guesses whether stage indices are 0- or 1-based. */
  const stageIndexAt = (pos: number) => latest?.stageProgress[pos]?.stageIndex ?? pos;
  const stagePos = (state: Readonly<GameHudState>) => {
    const pos = state.stageProgress.findIndex(s => s.stageIndex === state.stageIndex);
    return pos >= 0 ? pos : Math.max(0, Math.min(STAGES - 1, state.stageIndex));
  };

  button(play, controls.start);
  button(rpc, () => controls.setRpcCut(!latest?.rpcCut));
  button(mute, () => controls.setMuted(!latest?.muted));
  button($('[data-reset-stage]'), controls.resetStage);
  button(quit, controls.returnToTitle);
  button(jump, controls.triggerJump);
  button(nextBtn, controls.nextStage);
  button($('[data-replay]'), controls.resetStage);
  button($('[data-retry]'), controls.resetRun);
  button($('[data-title-back]'), controls.returnToTitle);
  button($('[data-portrait-ok]'), controls.allowPortrait);
  button($('[data-fullscreen]'), () => {
    const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    void document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
      .then(() => orientation.lock?.('landscape'))
      .catch(() => { /* Fullscreen/orientation lock is best-effort; rotating the device still works. */ });
  });
  stageBtns.forEach((btn, pos) => button(btn, () => controls.loadStage(stageIndexAt(pos))));
  for (const el of forms) button(el, () => controls.setForm(el.dataset.form as PlayerForm));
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

  /** Split "A · B · C" into styled segments, keeping the exact text (QA matches substrings of textContent). */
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

  function updateToast(state: Readonly<GameHudState>, playing: boolean, now: number) {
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
    toast.hidden = !playing || !msg;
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
  }

  function showStageClear(state: Readonly<GameHudState>) {
    const pos = stagePos(state);
    const gate = state.gates[pos];
    const proof = gate?.lastProof ?? state.lastProof;
    text(clearNum, two(pos + 1));
    text(clearQuote, state.stageClearQuote || `${state.stageTitle} is awake.`);
    const chip = proof ? `${chipTag(proof)} → ${proof.outputHex}` : `${state.processor.name.toUpperCase()}`;
    text(clearSub, `${state.stageOrbsCollected}/${state.stageTotalOrbs} bits · ${clock(state.stageElapsedSec)} · ${chip} · R to replay`);
    const next = state.stageProgress[pos + 1];
    text(nextBtn, next ? `ENTER — NEXT: ${two(pos + 2)} · ${next.title}` : 'ENTER — WAKE THE CORE ▸');
  }

  function showReceipt(state: Readonly<GameHudState>) {
    text(rank, state.grade);
    rank.dataset.grade = state.grade;
    text(vChip, `${state.processor.label} · ${state.processor.inputs} IN / ${state.processor.outputs} OUT · ${state.processor.latches} LATCHES · ${state.processor.gates} GATES`);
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
    chipDrawer.dataset.loading = String(state.loadingProcessor);
    chipDrawer.dataset.error = String(Boolean(state.processorError || state.rpcCut));
    preset.disabled = load.disabled = state.loadingProcessor || state.rpcCut;
    const chip = state.processor;
    const specHtml = `<span><b>IN</b>${chip.inputs}</span><span><b>OUT</b>${chip.outputs}</span><span><b>LATCH</b>${chip.latches}</span><span><b>GATES</b>${chip.gates}</span>`;
    if (spec.innerHTML !== specHtml) spec.innerHTML = specHtml;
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
      cluster.hidden = !inRun;
      bottom.hidden = !playing;
      stageClear.hidden = !clearing;
      victory.hidden = screenName !== 'victory';
      toolbar.hidden = screenName === 'victory';
      quit.hidden = !inRun;
      $('[data-reset-stage]').hidden = !inRun;
      help.open = false;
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

    /* Toolbar */
    text(rpcLabel, state.rpcCut ? 'CUT' : 'LIVE');
    rpc.setAttribute('aria-pressed', String(!state.rpcCut));
    rpc.title = state.rpcCut ? 'Reconnect X Layer RPC. Altars stay locked offline.' : 'Cut X Layer RPC to test fail-closed verification.';
    mute.setAttribute('aria-pressed', String(state.muted));
    mute.setAttribute('aria-label', state.muted ? 'Sound off' : 'Sound on');
    const consensus = state.rpcCut ? 'OFFLINE' : state.consensusMode !== 'OFFLINE' ? state.consensusMode : state.blockNumber !== null ? 'LIVE' : 'OFFLINE';
    text(xlText, `X LAYER #${CHAIN_ID} · ${consensus}${state.blockNumber === null ? '' : ` · #${state.blockNumber}`}`);
    xlChip.dataset.mode = state.rpcCut ? 'cut' : state.consensusMode === '1/2' ? 'degraded' : state.consensusMode === '2/2' || state.blockNumber !== null ? 'live' : 'cut';

    /* Portrait gate */
    const portraitVisible = innerHeight > innerWidth && (state.isTouch || innerWidth <= 640) && !state.portraitFallback;
    portrait.hidden = !portraitVisible;
    root.classList.toggle('portrait-gated', portraitVisible);
    for (const child of root.children) if (child !== portrait) (child as HTMLElement).inert = portraitVisible;
    touch.hidden = !playing || !state.isTouch || portraitVisible;

    updateToast(state, inRun, now);

    if (screenName === 'title') { updateTitle(state); return; }
    if (screenName === 'victory') { showReceipt(state); return; }
    updateCluster(state);
    if (clearing) { showStageClear(state); intro.hidden = true; return; }

    /* Stage intro: big outlined island name for a beat when an island starts. */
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
