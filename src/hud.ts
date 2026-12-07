import { PHASES, type CircuitProofRecord, type GameHudState, type PlayerPhase, type ProcessorMeta } from './types';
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
/** Toast stays fully expanded this long after a new proof, then compacts to keep the skyway clear. */
const TOAST_FULL_MS = 4200;

function proofCall(r: CircuitProofRecord) {
  return `${r.method}(${r.circuitId}, ${r.inputHex}${r.method === 'step' ? `, ${r.stateHex ?? '0x'}` : ''}) → ${r.outputHex}${r.nextStateHex !== undefined ? ` · state ${r.nextStateHex}` : ''}`;
}
const chipTag = (r: Pick<CircuitProofRecord, 'processorName' | 'circuitId'>) => `${r.processorName.toUpperCase()} #${r.circuitId}`;

export function renderHUD(root: HTMLElement, controls: HudControls) {
  root.innerHTML = `
    <nav class="toolbar" aria-label="Session controls">
      <button type="button" class="tb rpc" data-testid="rpc-toggle" aria-pressed="true"><i class="led" aria-hidden="true"></i>RPC: <b data-rpc>LIVE</b></button>
      <button type="button" class="tb" data-mute aria-pressed="false">SOUND ON</button>
      <button type="button" class="tb quit" data-quit hidden>CHIPS</button>
      <details class="help" data-help>
        <summary class="tb" aria-label="Controls" title="Controls">?</summary>
        <div class="help-pop hw" role="note">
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

    <section class="title-card hw" data-title aria-labelledby="title-header">
      <div class="badge">${XMARK}<span>ETCH · X ||</span><small>v2 · X LAYER #${CHAIN_ID}</small></div>
      <h1 id="title-header">SILICON SKYWAY</h1>
      <p class="sub">Surf 560m over live X Layer × TapeOut silicon chips — zero login, zero gas</p>
      <ul class="quick" aria-label="Phase keys">${(Object.keys(PHASES) as PlayerPhase[]).map(key =>
        `<li style="--pc:${PHASES[key].color}"><kbd>${PHASES[key].key}</kbd><b>${key}</b><span>${PHASE_VERB[key][0]}${PHASE_VERB[key].slice(1).toLowerCase()}</span></li>`).join('')}</ul>
      <div class="picker">
        <div class="picker-head"><span>PROCESSOR</span><span class="spec" data-spec aria-label="Hardware spec"></span></div>
        <select id="chip-preset" data-preset aria-label="Featured processors"></select>
        <form data-chip-form class="chip-input">
          <input id="chip-id" data-chip-id type="number" min="0" max="${PROCESSOR_COUNT - 1}" step="1" required placeholder="#0–${PROCESSOR_COUNT - 1}" aria-label="Any TapeOut processor (0–${PROCESSOR_COUNT - 1})">
          <button type="submit" data-load>LOAD CHIP</button>
        </form>
        <p class="chip-meta" data-meta></p>
        <p class="status-note" data-load-note role="status"></p>
      </div>
      <button class="cta play" type="button" data-testid="play"><span>PLAY</span><i aria-hidden="true">▸</i></button>
      <div class="title-controls">A/D carve · W boost · SPACE jump · 1/2/3 phase · ENTER play</div>
    </section>

    <section class="run-hud" data-run hidden aria-label="Run status">
      <div class="plate hw">
        <div class="plate-head">${XMARK}<b>ETCH</b><i>·</i><span data-processor></span></div>
        <div class="score-row"><small>SCORE</small><strong data-score>0</strong><span class="combo" data-combo>×1</span></div>
        <div class="gate-pips" aria-label="Completed gates">${[1, 2, 3, 4, 5].map(i => `<span data-pip="${i}">${i}</span>`).join('')}</div>
        <small class="chain" data-rpc-state></small>
        <small class="run-detail" data-detail></small>
      </div>
      <div class="gate-guide" data-guide><b data-gate-title></b><small data-gate-hint></small></div>
      <p class="banner" data-banner role="status" hidden></p>
      <div class="dock hw">
        <div class="phase-dock" aria-label="Rider phase">${(Object.keys(PHASES) as PlayerPhase[]).map(key =>
          `<button type="button" data-phase="${key}" aria-pressed="false" style="--pc:${PHASES[key].color}"><kbd>${PHASES[key].key}</kbd><b>${key}${key === 'CLOCK' ? ' ||' : ''}</b><small>${PHASE_VERB[key]}</small></button>`).join('')}</div>
        <div class="speedbar"><strong data-speed>0</strong><small>KM/H</small><progress data-progress value="0" max="100" aria-label="Course progress"></progress></div>
      </div>
    </section>
    <div class="eval-toast" data-testid="eval-toast" role="status" aria-live="polite" hidden><i class="led" aria-hidden="true"></i><span data-toast-text></span></div>

    <div class="touch-controls" data-touch hidden>
      <div class="joystick" data-stick aria-label="Steer and change speed"><span></span></div>
      <button type="button" data-jump>JUMP</button>
    </div>

    <section class="victory hw" data-victory data-testid="run-receipt" role="dialog" aria-modal="true" aria-labelledby="victory-heading" hidden>
      <header class="v-head">
        <div class="rank" data-rank aria-label="Rank">S</div>
        <div class="v-title">
          <small>ETCH · VERIFIABLE RUN CARD · CHAIN #${CHAIN_ID}</small>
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
      <p class="v-result" data-result></p>
      <div class="proof-scroll"><table><thead><tr><th>Gate</th><th>Read-only call</th><th>Pinned block</th><th>Operators</th></tr></thead><tbody data-proofs></tbody></table></div>
      <p class="deweb">${XMARK}<span>TapeKit §7 DeWEB · 100% ON-CHAIN · ZERO EXTERNAL ASSETS</span></p>
      <div class="actions"><button class="cta" type="button" data-retry>PLAY AGAIN</button><button type="button" data-title-back>CHOOSE CHIP</button><button type="button" data-stamp>STAMP WITH WALLET</button></div>
      <small class="signature" data-signature role="status"></small>
    </section>

    <section class="portrait hw" data-portrait role="dialog" aria-modal="true" aria-labelledby="portrait-heading" hidden>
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
  const phases = [...root.querySelectorAll<HTMLButtonElement>('[data-phase]')], pips = [...root.querySelectorAll<HTMLElement>('[data-pip]')];
  const banner = $('[data-banner]'), guide = $('[data-guide]'), touch = $('[data-touch]'), stick = $('[data-stick]'), jump = $('[data-jump]');
  const gateTitle = $('[data-gate-title]'), gateHint = $('[data-gate-hint]'), progress = $<HTMLProgressElement>('[data-progress]');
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
    text(mute, state.muted ? 'SOUND OFF' : 'SOUND ON');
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
    text(rpcState, `DeWEB · X LAYER #${CHAIN_ID} · ${state.rpcCut ? 'RPC CUT' : `${state.consensusMode === 'OFFLINE' ? '2/2 READY' : `${state.consensusMode} RPC`}`}${state.blockNumber === null ? '' : ` · #${format.format(state.blockNumber)}`}`);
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
    let hint = '';
    if (state.evaluating) hint = `SCAN · ${next?.method ?? 'eval'}() ON X LAYER`;
    else if (!next) hint = 'Verifiable run card at the finish';
    else if (state.rpcCut) hint = 'Reconnect RPC above · gates fail closed';
    else if (next.index === 5) hint = 'Any phase · ride through with your bus bits';
    else if (next.relayBypass) hint = next.method === 'step' ? 'GROUND (2) · live XOR bypass / CLOCK (3) · keep stepping' : 'CLOCK (3) · live XOR bypass / 1–2 · keep testing chip';
    else if (next.index === 3 && next.method === 'step') hint = `${state.isTouch ? 'TAP' : 'PRESS 3 ·'} CLOCK || · any lane · advance latches`;
    else if (next.index === 3 && !hasFeaturedTruthTable(state.processor) && !usesRelayXor(state.processor)) hint = 'Try GROUND (2), SIGNAL (1) or CLOCK (3) · any lane';
    else if (next.index === 4) hint = `${state.isTouch ? 'TAP' : 'PRESS 1 OR 3 ·'} SIGNAL or CLOCK · right lane for bonus`;
    else {
      const lane = next.lanes.find(l => l.isCorrect)!;
      hint = `${state.phase === lane.phase ? 'READY' : state.isTouch ? 'TAP GROUND' : 'PRESS 2 · GROUND 0'} · ${lane.offset < 0 ? 'left' : 'right'} lane for bonus`;
    }
    guide.classList.toggle('near', distance < 32);
    guide.classList.toggle('far', distance > 70 && !state.evaluating);
    text(gateHint, hint);
    banner.hidden = !state.feedbackBanner;
    if (state.feedbackBanner) {
      banner.dataset.tone = state.feedbackBanner.tone;
      text(banner, state.feedbackBanner.text);
    }
    text(jump, state.phase === 'GROUND' && state.airborne ? 'SLAM' : 'JUMP');
  } };
}
