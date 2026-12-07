import type { CircuitEvalRecord, CircuitKey, GameHudState, PlayerState } from './types';
import { CHAIN_ID, CIRCUITS, circuitInput, PROCESSORS, stampReceiptWithWallet } from './xlayer/tapeout';

export interface HudControls {
  setMoveInput(x: number, y: number): void;
  setPlayerState(state: PlayerState): void;
  triggerJump(): void;
  triggerAct(): void;
  resetRider(): void;
  setRpcCut(cut: boolean): void;
  setMuted(muted: boolean): void;
  allowPortrait(): void;
  /** Wipe circuits + receipt and start a fresh run (Victory → PLAY AGAIN). */
  resetRun(): void;
}

const squares = [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]];
/** The X Layer X|| mark, locally drawn with the same grid as the procedural textures. */
export function xMarkSVG(color: string, bars = true): string {
  const sq = squares.map(([x, y]) => `<rect x="${x * 10 + 0.175}" y="${y * 10 + 0.175}" width="9.65" height="9.65" rx=".6"/>`).join('');
  const sides = bars ? [0, 20].map(y => `<rect x="31.8" y="${y + .175}" width="3.9" height="9.65" rx=".36"/><rect x="37" y="${y + .175}" width="1.65" height="9.65" rx=".3" opacity=".62"/>`).join('') : '';
  return `<svg class="ico" viewBox="0 0 ${bars ? 38.7 : 30} 30" fill="${color}" aria-hidden="true">${sq}${sides}</svg>`;
}

/* ── inline icons (no fetched assets) ─────────────────────────────────── */
const svg = (body: string, box = '0 0 24 24') => `<svg class="ico" viewBox="${box}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" aria-hidden="true">${body}</svg>`;
const ICON = {
  soundOn: svg('<path d="M4 9.5h4l5-4v13l-5-4H4z" fill="currentColor" stroke="none"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.6 8.6 0 0 1 0 12"/>'),
  soundOff: svg('<path d="M4 9.5h4l5-4v13l-5-4H4z" fill="currentColor" stroke="none"/><path d="m16.5 9.5 5 5m0-5-5 5"/>'),
  reset: svg('<path d="M5 12a7 7 0 1 0 2.2-5.1"/><path d="M4.5 3.5v4.6h4.6" /><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/>'),
  receipt: svg('<path d="M5.5 3h13v18l-2.6-1.6L13.3 21l-2.6-1.6L8.1 21l-2.6-1.6z" stroke-linejoin="miter"/><path d="M8.6 8h6.8M8.6 11.5h6.8M8.6 15h4"/>'),
  help: svg('<path d="M9 9.2a3 3 0 1 1 4.4 2.6c-.9.5-1.4 1.1-1.4 2.1v.6"/><rect x="11" y="16.8" width="2" height="2.2" fill="currentColor" stroke="none"/>'),
  close: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
  rotate: svg('<rect x="7.5" y="2.5" width="9" height="15" rx="1.2"/><path d="M10.5 15h3"/><path d="M3.5 13.5a8.5 8.5 0 0 0 7 7.8"/><path d="m8.8 18.6 1.9 2.8-2.9 1.7"/><path d="M20.5 10.5a8.5 8.5 0 0 0-4-6.7" stroke-dasharray="2 2.4"/>', '0 0 24 24'),
  stamp: svg('<path d="M9 3h6v5l2.5 4.5h-11L9 8z" stroke-linejoin="miter"/><path d="M4 16h16v2.5H4zM6.5 21h11"/>'),
};

const modes = [
  { state: 'HIGH', bit: '1', hint: 'AIRY', icon: xMarkSVG('#121212', false), key: '1' },
  { state: 'LOW', bit: '0', hint: 'SLAM', icon: `<svg class="ico" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3 28 9.5v13L16 29 4 22.5v-13Z" fill="#121212"/><path d="m4 9.5 12 6.4 12-6.4M16 16v13" fill="none" stroke="#707079" stroke-width="1.4"/></svg>`, key: '2' },
  { state: 'CLOCK', bit: '||', hint: 'TURBO', icon: `<svg class="ico" viewBox="0 0 32 32" fill="#121212" aria-hidden="true"><rect x="6" y="2" width="9.5" height="28" rx="1"/><rect x="19.5" y="2" width="5" height="28" rx=".8"/></svg>`, key: '3' },
] as const;
const morphButtons = modes.map(({ state, bit, hint, icon, key }) => `<div class="key-wrap"><button class="plate key" type="button" data-mode="${state}" aria-pressed="false" aria-keyshortcuts="${key}" aria-label="${state} (${bit}) · ${hint}">${icon}<span class="lbl"><b>${state} <i>· ${bit}</i></b><small>${hint}</small></span><span class="plate cap" aria-hidden="true">${key}</span></button></div>`).join('');
const pipLabels = ['01', '02', '03', '04', 'CORE'];

const blocks = new Intl.NumberFormat('en-US');
const PROCESSOR_NAME: Record<string, string> = { [PROCESSORS.FABX.toLowerCase()]: 'FABX', [PROCESSORS.TAPEOUT.toLowerCase()]: 'TAPEOUT' };
const procName = (address: string) => PROCESSOR_NAME[address.toLowerCase()] ?? 'CIRCUIT';
const shortAddr = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
const gateId = (r: Pick<CircuitEvalRecord, 'processor' | 'circuitId' | 'gateName'>) => `${procName(r.processor)} #${r.circuitId} ${r.gateName}`;
const fmtRecord = (r: CircuitEvalRecord) => `${r.label} · ${gateId(r)} · eval(${r.inputHex}) → ${r.outputHex} · block ${blocks.format(r.blockNumber)} · ${r.latencyMs} ms`;
const fmtTime = (sec: number) => {
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
};
const TOAST_MS = 12_000;
const OFFLINE_MSG = 'X LAYER RPC OFFLINE · CIRCUIT UNVERIFIED';

export function renderHUD(root: HTMLElement, controls: HudControls) {
  root.innerHTML = `
    <div class="status">
      <div class="lift"><div class="plate status-plate">
        <div class="chip">${xMarkSVG('#B9FF39')}</div>
        <div class="body"><div class="title"><b>ETCH</b><span data-zone></span></div>
        <div class="meter"><div class="pips" aria-hidden="true">${pipLabels.map(l => `<span class="pip${l === 'CORE' ? ' core' : ''}"><i>${l}</i></span>`).join('')}</div><span class="count"></span></div></div>
      </div></div>
      <div class="tag lift"><div class="plate dark"><span class="dot"></span><span class="tag-txt"><em class="deweb">DeWEB</em> · X LAYER <em>#${CHAIN_ID}</em> · <span data-block></span></span></div></div>
    </div>

    <nav class="toolbar" aria-label="Game controls">
      <button class="plate control rpc" type="button" data-testid="rpc-toggle" aria-pressed="true"><span class="led"></span><span class="rpc-txt">RPC: <b data-rpc-label>LIVE</b></span></button>
      <button class="plate control icon" type="button" data-mute aria-pressed="false" aria-label="Sound on" title="Sound"></button>
      <button class="plate control icon" type="button" data-reset aria-keyshortcuts="R" aria-label="Reset rider" title="Reset rider to Bus Terrace (keeps progress)">${ICON.reset}</button>
      <button class="plate control receipt-chip" type="button" data-receipt-toggle aria-expanded="false" aria-controls="run-receipt" title="Run receipt">${ICON.receipt}<span class="rc-txt">RECEIPT</span><b data-receipt-count>0</b></button>
      <button class="plate control icon" type="button" data-help aria-expanded="false" aria-controls="controls-pop" aria-label="Controls" title="Controls">${ICON.help}</button>
    </nav>
    <div class="controls-pop lift" id="controls-pop" hidden><div class="plate dark">
      <b class="pop-h">CONTROLS</b>
      <dl class="keys-desk">
        <dt>WASD / ←↑↓→</dt><dd>Move · carve</dd>
        <dt>SPACE</dt><dd>Jump · in LOW mid-air = SLAM</dd>
        <dt>F / ENTER</dt><dd>Act · verify circuit pad</dd>
        <dt>1 · 2 · 3 / Q E</dt><dd>Morph HIGH · LOW · CLOCK</dd>
        <dt>R</dt><dd>Reset rider</dd>
        <dt>DRAG RIGHT</dt><dd>Orbit camera</dd>
      </dl>
      <dl class="keys-touch">
        <dt>LEFT STICK</dt><dd>Move · carve</dd>
        <dt>JUMP</dt><dd>Jump</dd>
        <dt>ACT / SLAM</dt><dd>Verify pad · LOW mid-air slam</dd>
        <dt>DOCK</dt><dd>Morph HIGH · LOW · CLOCK</dd>
        <dt>DRAG RIGHT</dt><dd>Orbit camera</dd>
      </dl>
    </div></div>

    <div class="eval-toast lift" data-testid="eval-toast" role="status" aria-live="polite" hidden><div class="plate dark toast">
      <div class="t-head"><span class="badge" data-t-badge></span><button class="t-x" type="button" data-t-close aria-label="Dismiss">${ICON.close}</button></div>
      <div class="t-id"><b data-t-gate></b><span data-t-addr></span></div>
      <code class="t-call" data-t-call></code>
      <div class="t-meta"><span data-t-block></span><span data-t-lat></span><span data-t-gas>0 GAS</span></div>
      <small class="t-hint" data-t-hint></small>
    </div></div>

    <div class="whisper lift"><div class="plate"><p data-hint></p></div></div>
    <div class="dock lift"><div class="plate dark tray">${morphButtons}</div></div>

    <div class="touch-controls" hidden>
      <div class="joystick" aria-label="Movement joystick"><div class="ring"></div><div class="stick"></div></div>
      <div class="touch-actions">
        <button class="plate control t-btn" type="button" data-jump>JUMP</button>
        <button class="plate control t-btn act" type="button" data-act>ACT</button>
      </div>
    </div>

    <div class="receipt-modal" id="run-receipt" data-testid="run-receipt" role="dialog" aria-modal="true" aria-labelledby="rm-title" hidden>
      <div class="rm-card lift"><div class="plate rm">
        <button class="rm-x" type="button" data-rm-close aria-label="Close receipt">${ICON.close}</button>
        <header class="rm-head">
          <div class="rm-chip">${xMarkSVG('#B9FF39')}</div>
          <div class="rm-titles"><small class="rm-kicker">ETCH · VERIFIABLE RUN RECEIPT</small><h2 id="rm-title" data-rm-title>RUN IN PROGRESS</h2></div>
          <span class="rm-chain"><span class="dot"></span>X LAYER MAINNET · chainId: ${CHAIN_ID}</span>
        </header>
        <div class="rm-stats">
          <div><small>RUN TIME</small><b data-rm-time>00:00.0</b></div>
          <div><small>CIRCUITS</small><b data-rm-count>0/5</b></div>
          <div><small>PROOFS</small><b data-rm-proofs>0</b></div>
          <div><small>GAS</small><b>0 · READ-ONLY</b></div>
        </div>
        <div class="rm-table-wrap">
          <table><thead><tr><th>Zone</th><th>Gate &amp; Circuit</th><th>Contract</th><th>eval(in) → out</th><th>Block #</th><th>Latency</th></tr></thead><tbody data-rm-rows></tbody></table>
          <p class="rm-empty" data-rm-empty>Verify a circuit pad to record its eval at a live X Layer block.</p>
        </div>
        <div class="rm-pill"><span class="dot"></span>TapeKit §7 DeWEB · 100% ON-CHAIN · ZERO EXTERNAL ASSETS</div>
        <footer class="rm-foot">
          <div class="rm-stamp"><button class="plate control" type="button" data-stamp>${ICON.stamp}STAMP RECEIPT WITH WALLET</button><small data-signature role="status"></small></div>
          <button class="plate control primary" type="button" data-play-again>PLAY AGAIN</button>
        </footer>
      </div></div>
    </div>

    <div class="portrait-gate" role="dialog" aria-modal="true" aria-labelledby="portrait-title" hidden>
      <div class="lift"><div class="plate pg">
        <div class="pg-brand"><span class="rm-chip">${xMarkSVG('#B9FF39')}</span><b>ETCH</b></div>
        <div class="pg-rotate">${ICON.rotate}</div>
        <h1 id="portrait-title">ROTATE TO LANDSCAPE</h1>
        <p>Silicon Foundry Valley plays wide — turn your phone to see the whole bus and ride with both thumbs.</p>
        <button class="plate control primary" data-fullscreen type="button">ENTER LANDSCAPE FULLSCREEN</button>
        <button class="plate control" data-portrait type="button">PLAY PORTRAIT ANYWAY</button>
        <small data-rotate-note role="status"></small>
      </div></div>
    </div>`;

  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const hint = $('[data-hint]'), whisper = $('.whisper'), zone = $('[data-zone]'), block = $('[data-block]'), count = $('.count');
  const modeEls = [...root.querySelectorAll<HTMLButtonElement>('button[data-mode]')];
  const pips = [...root.querySelectorAll('.pip')];
  const rpc = $<HTMLButtonElement>('[data-testid="rpc-toggle"]'), rpcLabel = $('[data-rpc-label]'), mute = $<HTMLButtonElement>('[data-mute]');
  const receiptToggle = $<HTMLButtonElement>('[data-receipt-toggle]'), receiptCountEl = $('[data-receipt-count]');
  const help = $<HTMLButtonElement>('[data-help]'), pop = $('.controls-pop');
  const toast = $('[data-testid="eval-toast"]');
  const tBadge = $('[data-t-badge]'), tGate = $('[data-t-gate]'), tAddr = $('[data-t-addr]'), tCall = $('[data-t-call]');
  const tBlock = $('[data-t-block]'), tLat = $('[data-t-lat]'), tGas = $('[data-t-gas]'), tHint = $('[data-t-hint]');
  const modal = $('[data-testid="run-receipt"]'), rmTitle = $('[data-rm-title]'), rmTime = $('[data-rm-time]'), rmCount = $('[data-rm-count]');
  const rmProofs = $('[data-rm-proofs]'), rmRows = $('[data-rm-rows]'), rmEmpty = $('[data-rm-empty]');
  const stamp = $<HTMLButtonElement>('[data-stamp]'), signature = $('[data-signature]');
  const touch = $('.touch-controls'), joystick = $('.joystick'), stick = $('.stick'), act = $<HTMLButtonElement>('[data-act]');
  const overlay = $('.portrait-gate');
  let latest: Readonly<GameHudState> | null = null;
  let lastReceipt: CircuitEvalRecord[] | undefined, receiptCount = -1, lastCore = false, lastTenth = -1;
  let dismissedAt = -1, modalOpen = false, popOpen = false, stamping = false, lastMuted: boolean | null = null;
  let pointer: number | null = null;

  function button(buttonEl: HTMLElement, action: () => void) {
    buttonEl.addEventListener('click', e => {
      action();
      if (e.detail > 0 || e.pointerType === 'touch') buttonEl.blur();
    });
  }
  function setModal(open: boolean, focus = false) {
    modalOpen = open;
    modal.hidden = !open;
    receiptToggle.setAttribute('aria-expanded', String(open));
    root.classList.toggle('modal-open', open);
    if (open) setPop(false);
    // Never auto-focus on victory: Space would then activate PLAY AGAIN instead of jumping.
    if (open && focus) $<HTMLButtonElement>('[data-rm-close]').focus({ preventScroll: true });
  }
  function setPop(open: boolean) {
    popOpen = open;
    pop.hidden = !open;
    help.setAttribute('aria-expanded', String(open));
  }

  for (const b of modeEls) button(b, () => controls.setPlayerState(b.dataset.mode as PlayerState));
  button(rpc, () => controls.setRpcCut(!latest?.rpcCut));
  button(mute, () => controls.setMuted(!latest?.muted));
  button($('[data-reset]'), controls.resetRider);
  button(receiptToggle, () => setModal(!modalOpen, true));
  button(help, () => setPop(!popOpen));
  button($('[data-rm-close]'), () => setModal(false));
  button($('[data-t-close]'), () => { dismissedAt = latest?.lastEval?.timestamp ?? -1; toast.hidden = true; });
  button($('[data-play-again]'), () => { setModal(false); dismissedAt = -1; controls.resetRun(); });
  button($('[data-jump]'), controls.triggerJump);
  // Mid-air in LOW the ACT thumb becomes SLAM (the dive lives on the jump intent).
  button(act, () => (latest?.airborne && latest.playerState === 'LOW' ? controls.triggerJump() : controls.triggerAct()));
  button($('[data-portrait]'), controls.allowPortrait);
  button($('[data-fullscreen]'), () => {
    void (async () => {
      try {
        if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
        const orientation = screen.orientation as ScreenOrientation & { lock?(value: 'landscape'): Promise<void> };
        if (!orientation?.lock) throw new Error('Orientation lock unavailable');
        await orientation.lock('landscape');
      } catch { $('[data-rotate-note]').textContent = 'Rotate the device, or choose Play portrait anyway.'; }
    })();
  });
  button(stamp, () => {
    if (!latest?.coreAwakened || !latest.receipt.length || !('ethereum' in window)) return;
    const receipt = [...latest.receipt];
    signature.textContent = 'Awaiting wallet signature…';
    stamping = true;
    stamp.disabled = true;
    const summary = `ETCH / X Layer Mainnet (chainId ${CHAIN_ID}) · run ${fmtTime(latest.elapsedSec)}\n${receipt.map(r => `${fmtRecord(r)} · ${r.processor}`).join('\n')}`;
    void stampReceiptWithWallet(summary).then(value => { signature.textContent = `Signed · ${value.slice(0, 18)}…${value.slice(-8)}`; signature.title = value; }, error => {
      signature.textContent = error instanceof Error ? error.message : 'Wallet stamp declined';
    }).finally(() => { stamping = false; stamp.disabled = false; });
  });
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (modalOpen) setModal(false);
    else if (popOpen) setPop(false);
  });
  root.addEventListener('pointerdown', e => {
    if (popOpen && !(e.target as HTMLElement).closest('.controls-pop,[data-help]')) setPop(false);
  });
  modal.addEventListener('pointerdown', e => { if (e.target === modal) setModal(false); });

  function moveStick(e: PointerEvent) {
    if (pointer !== e.pointerId) return;
    const rect = joystick.getBoundingClientRect(), radius = rect.width * 0.34;
    const x = (e.clientX - (rect.left + rect.width / 2)) / radius;
    const y = (e.clientY - (rect.top + rect.height / 2)) / radius;
    const mag = Math.hypot(x, y), capped = Math.max(1, mag);
    stick.style.transform = `translate(${(x / capped) * radius}px, ${(y / capped) * radius}px)`;
    const strength = Math.max(0, Math.min(1, (mag - 0.1) / 0.9));
    controls.setMoveInput(mag ? x / mag * strength : 0, mag ? -y / mag * strength : 0);
  }
  function endStick(e?: PointerEvent) {
    if (e && e.pointerId !== pointer) return;
    pointer = null;
    stick.style.transform = '';
    joystick.classList.remove('held');
    controls.setMoveInput(0, 0);
  }
  joystick.addEventListener('pointerdown', e => {
    if (pointer !== null || e.button !== 0) return;
    e.preventDefault();
    pointer = e.pointerId;
    joystick.classList.add('held');
    joystick.setPointerCapture(e.pointerId);
    moveStick(e);
  });
  joystick.addEventListener('pointermove', moveStick);
  joystick.addEventListener('pointerup', endStick);
  joystick.addEventListener('pointercancel', endStick);
  joystick.addEventListener('lostpointercapture', endStick);
  window.addEventListener('blur', () => endStick());

  function setText(el: HTMLElement, text: string) { if (el.textContent !== text) el.textContent = text; }
  function cell(row: HTMLTableRowElement, text: string, cls?: string, title?: string) {
    const td = row.insertCell();
    td.textContent = text;
    if (cls) td.className = cls;
    if (title) td.title = title;
  }

  function renderToast(state: Readonly<GameHudState>) {
    const r = state.lastEval;
    const visible = !modalOpen && (state.evaluating || (!!r && Date.now() - r.timestamp < TOAST_MS && r.timestamp !== dismissedAt));
    toast.hidden = !visible;
    if (!visible) return;
    if (state.evaluating) {
      const key = (state.nearbyZone ?? r?.zone ?? 1) as CircuitKey;
      const def = CIRCUITS[key];
      toast.dataset.result = 'pending';
      setText(tBadge, 'VERIFYING · eth_call ON X LAYER…');
      setText(tGate, gateId(def));
      setText(tAddr, shortAddr(def.processor));
      setText(tCall, `eval(${circuitInput(key, state).inputHex}) → …`);
      setText(tBlock, state.blockNumber ? `BLOCK #${blocks.format(state.blockNumber)}` : 'BLOCK #…');
      setText(tLat, '… ms');
      setText(tGas, '0 GAS');
      setText(tHint, 'Read-only circuit evaluation · no wallet needed');
      return;
    }
    if (!r) return;
    const offline = r.error === OFFLINE_MSG;
    toast.dataset.result = r.error ? (offline ? 'offline' : 'error') : r.unlocked ? 'unlocked' : 'locked';
    setText(tGate, gateId(r));
    setText(tAddr, shortAddr(r.processor));
    tAddr.title = r.processor;
    if (r.error) {
      setText(tBadge, offline ? 'RPC CUT · FAIL-CLOSED' : 'CIRCUIT UNVERIFIED');
      setText(tCall, `eval(${r.inputHex}) → ✕ NO CALL`);
      setText(tBlock, offline ? 'NO BLOCK · OFFLINE' : 'NO BLOCK');
      setText(tLat, `${r.latencyMs} ms`);
      setText(tGas, '0 GAS');
      setText(tHint, offline ? OFFLINE_MSG : r.error);
    } else {
      setText(tBadge, r.unlocked ? (r.zone === 5 ? 'VERIFIED · FAB X CORE AWAKE' : 'VERIFIED · BUS LINE LIT') : `${r.outputHex} · LOCKED`);
      setText(tCall, `eval(${r.inputHex}) → ${r.outputHex}`);
      setText(tBlock, `BLOCK #${blocks.format(r.blockNumber)}`);
      setText(tLat, `${r.latencyMs} ms`);
      setText(tGas, '0 GAS');
      setText(tHint, r.unlocked ? `X Layer Mainnet · chainId ${CHAIN_ID}` : (r.hint ?? 'Circuit returned 0x00'));
    }
  }

  function renderReceipt(state: Readonly<GameHudState>) {
    const reset = lastReceipt !== undefined && lastReceipt !== state.receipt;
    if (reset) {
      rmRows.replaceChildren();
      receiptCount = 0;
      signature.textContent = '';
      signature.title = '';
      if (!state.coreAwakened) setModal(false);
    }
    if (receiptCount < 0) receiptCount = 0;
    for (let i = receiptCount; i < state.receipt.length; i++) {
      const r = state.receipt[i];
      const row = (rmRows as HTMLTableSectionElement).insertRow();
      row.className = r.unlocked ? 'ok' : 'lock';
      cell(row, r.label, 'z');
      cell(row, gateId(r), 'g');
      cell(row, shortAddr(r.processor), 'c', r.processor);
      cell(row, `eval(${r.inputHex}) → ${r.outputHex}`, 'e');
      cell(row, `#${blocks.format(r.blockNumber)}`, 'b', r.rpcUrl);
      cell(row, `${r.latencyMs} ms`, 'l');
    }
    receiptCount = state.receipt.length;
    rmEmpty.hidden = receiptCount > 0;
    setText(receiptCountEl, String(receiptCount));

    const lit = state.litCount + Number(state.coreAwakened);
    setText(rmTitle, state.coreAwakened ? 'FAB X CORE AWAKENED' : 'RUN IN PROGRESS');
    setText(rmCount, `${lit}/5`);
    setText(rmProofs, String(receiptCount));
    const tenth = Math.floor(state.elapsedSec * 10);
    if (tenth !== lastTenth) { setText(rmTime, fmtTime(state.elapsedSec)); lastTenth = tenth; }
    modal.classList.toggle('won', state.coreAwakened);

    const wallet = 'ethereum' in window;
    if (!stamping) stamp.disabled = !wallet || !state.coreAwakened;
    if (!stamping && !signature.title) {
      setText(signature, !wallet ? 'Optional: connect EIP-1193 wallet to sign run receipt'
        : state.coreAwakened ? 'Optional: personal_sign this receipt (no transaction, no gas)'
        : 'Awaken Fab X Core to stamp the receipt');
    }

    // Victory: open the receipt exactly once on the false → true edge.
    if (state.coreAwakened && !lastCore) setModal(true);
    lastCore = state.coreAwakened;
    lastReceipt = state.receipt;
  }

  return {
    update(state: Readonly<GameHudState>, showPortraitGate: boolean) {
      latest = state;
      setText(zone, state.zoneName);
      const lit = state.litCount + Number(state.coreAwakened);
      setText(count, `${lit}/5 CIRCUITS`);
      setText(hint, state.nearbyHint);
      whisper.hidden = !state.nearbyHint || modalOpen;
      setText(block, state.rpcCut ? 'RPC CUT · FAIL-CLOSED' : state.blockNumber === null ? 'SYNCING…' : `#${blocks.format(state.blockNumber)}`);
      setText(rpcLabel, state.rpcCut ? 'CUT' : 'LIVE');
      rpc.title = state.rpcCut ? 'X Layer RPC cut — circuits fail closed. Click to reconnect.' : `Live: ${state.rpcUrl} — click to cut (judge test)`;
      rpc.setAttribute('aria-pressed', String(!state.rpcCut));
      rpc.setAttribute('aria-label', state.rpcCut ? 'RPC cut, fail-closed. Reconnect X Layer RPC' : 'RPC live. Cut X Layer RPC');
      if (lastMuted !== state.muted) {
        mute.innerHTML = state.muted ? ICON.soundOff : ICON.soundOn;
        mute.setAttribute('aria-pressed', String(!state.muted));
        mute.setAttribute('aria-label', state.muted ? 'Sound off' : 'Sound on');
        lastMuted = state.muted;
      }
      pips.forEach((el, i) => el.classList.toggle('on', state.circuits[i].unlocked));
      for (const b of modeEls) {
        const active = b.dataset.mode === state.playerState;
        b.classList.toggle('active', active);
        b.parentElement!.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      }
      root.dataset.mode = state.playerState;
      root.classList.toggle('touch-ui', state.isTouch);
      root.classList.toggle('rpc-off', state.rpcCut);
      root.classList.toggle('portrait-play', state.portraitFallback);
      const slam = (state.airborne && state.playerState === 'LOW') || state.nearbyZone !== null;
      setText(act, slam ? 'SLAM' : 'ACT');
      act.classList.toggle('hot', slam);
      touch.hidden = !state.isTouch || showPortraitGate;
      overlay.hidden = !showPortraitGate;
      root.classList.toggle('gated', showPortraitGate);
      for (const item of root.children) if (item !== overlay) (item as HTMLElement).inert = showPortraitGate;
      renderReceipt(state);
      renderToast(state);
    },
  };
}
