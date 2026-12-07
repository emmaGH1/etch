import type { CircuitEvalRecord, GameHudState, PlayerState } from './types';
import { CHAIN_ID, stampReceiptWithWallet } from './xlayer/tapeout';

export interface HudControls {
  setMoveInput(x: number, y: number): void;
  setPlayerState(state: PlayerState): void;
  triggerJump(): void;
  triggerAct(): void;
  resetRider(): void;
  setRpcCut(cut: boolean): void;
  setMuted(muted: boolean): void;
  allowPortrait(): void;
}

const squares = [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]];
/** The X Layer X|| mark, locally drawn with the same grid as the procedural textures. */
export function xMarkSVG(color: string, bars = true): string {
  const sq = squares.map(([x, y]) => `<rect x="${x * 10 + 0.175}" y="${y * 10 + 0.175}" width="9.65" height="9.65" rx=".6"/>`).join('');
  const sides = bars ? [0, 20].map(y => `<rect x="31.8" y="${y + .175}" width="3.9" height="9.65" rx=".36"/><rect x="37" y="${y + .175}" width="1.65" height="9.65" rx=".3" opacity=".62"/>`).join('') : '';
  return `<svg class="ico" viewBox="0 0 ${bars ? 38.7 : 30} 30" fill="${color}" aria-hidden="true">${sq}${sides}</svg>`;
}
const modes = [
  { state: 'HIGH', hint: 'AIRY · 1', icon: xMarkSVG('#121212', false), key: '1' },
  { state: 'LOW', hint: 'SLAM · 0', icon: `<svg class="ico" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3 28 9.5v13L16 29 4 22.5v-13Z" fill="#121212"/><path d="m4 9.5 12 6.4 12-6.4M16 16v13" fill="none" stroke="#707079" stroke-width="1.4"/></svg>`, key: '2' },
  { state: 'CLOCK', hint: 'TURBO · ||', icon: `<svg class="ico" viewBox="0 0 32 32" fill="#121212" aria-hidden="true"><rect x="6" y="2" width="9.5" height="28" rx="1"/><rect x="19.5" y="2" width="5" height="28" rx=".8"/></svg>`, key: '3' },
] as const;
const morphButtons = modes.map(({ state, hint, icon, key }) => `<div class="key-wrap"><button class="plate key" type="button" data-mode="${state}" aria-pressed="false" aria-keyshortcuts="${key}">${icon}<span class="lbl"><b>${state}</b><small>${hint}</small></span><span class="plate cap" aria-hidden="true">${key}</span></button></div>`).join('');
const blocks = new Intl.NumberFormat('en-US');
const fmtRecord = (r: CircuitEvalRecord) => `${r.label} · ${r.gateName} #${r.circuitId} · ${r.inputHex} → ${r.outputHex} · block ${blocks.format(r.blockNumber)} · ${r.latencyMs} ms`;

export function renderHUD(root: HTMLElement, controls: HudControls) {
  root.innerHTML = `
    <div class="status">
      <div class="lift"><div class="plate">
        <div class="chip">${xMarkSVG('#B9FF39')}</div>
        <div class="body"><div class="title"><b>ETCH</b><span data-zone></span></div>
        <div class="meter"><div class="pips" aria-hidden="true">${'<span class="pip"></span>'.repeat(5)}</div><span class="count"></span></div></div>
      </div></div>
      <div class="tag"><div class="plate dark"><span class="dot"></span>X LAYER <em>#${CHAIN_ID}</em><span data-block></span></div></div>
    </div>
    <div class="toolbar">
      <button class="plate control" type="button" data-testid="rpc-toggle" aria-pressed="true">RPC ON</button>
      <button class="plate control" type="button" data-mute aria-pressed="false">SOUND ON</button>
      <button class="plate control" type="button" data-reset aria-keyshortcuts="R" title="Back to Bus Terrace (keeps progress)">RESET</button>
    </div>
    <details class="receipt lift" data-testid="run-receipt">
      <summary class="plate dark" data-receipt-title>RUN RECEIPT · 0</summary>
      <div class="receipt-body"><p data-receipt-empty>Verify a circuit to record its result at a live X Layer block.</p><ol data-receipt-rows></ol>
      <button class="control" data-stamp type="button" hidden>STAMP WITH WALLET</button><p data-signature role="status"></p></div>
    </details>
    <div class="eval-toast lift" data-testid="eval-toast" role="status" aria-live="polite" hidden><div class="plate dark"><b data-eval-title></b><small data-eval-detail></small></div></div>
    <div class="keyboard-help">WASD / ←↑↓→ · MOVE<br>SPACE · JUMP / LOW SLAM<br>F / ENTER · ACT<br>DRAG RIGHT SIDE · ORBIT</div>
    <div class="whisper lift"><div class="plate"><p data-hint></p></div></div>
    <div class="dock lift"><div class="plate dark tray">${morphButtons}</div></div>
    <div class="touch-controls" hidden>
      <div class="joystick" aria-label="Movement joystick"><div class="stick"></div></div>
      <div class="touch-actions"><button class="plate control" type="button" data-jump>JUMP</button><button class="plate control" type="button" data-act>ACT</button></div>
    </div>
    <div class="portrait-gate" role="dialog" aria-modal="true" aria-labelledby="portrait-title" hidden>
      <div class="plate"><b>ETCH</b><h1 id="portrait-title">Rotate to landscape</h1><p>See more of Silicon Foundry Valley and ride with both thumbs.</p>
      <button class="control" data-fullscreen type="button">Enter fullscreen landscape</button>
      <button class="control" data-portrait type="button">Play portrait anyway</button><small data-rotate-note role="status"></small></div>
    </div>`;

  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const hint = $('[data-hint]'), zone = $('[data-zone]'), block = $('[data-block]'), count = $('.count');
  const modeEls = [...root.querySelectorAll<HTMLButtonElement>('button[data-mode]')];
  const pips = [...root.querySelectorAll('.pip')];
  const toast = $('[data-testid="eval-toast"]'), toastTitle = $('[data-eval-title]'), toastDetail = $('[data-eval-detail]');
  const rpc = $<HTMLButtonElement>('[data-testid="rpc-toggle"]'), mute = $<HTMLButtonElement>('[data-mute]');
  const receiptTitle = $('[data-receipt-title]'), receiptRows = $('[data-receipt-rows]'), receiptEmpty = $('[data-receipt-empty]');
  const stamp = $<HTMLButtonElement>('[data-stamp]'), signature = $('[data-signature]');
  const touch = $('.touch-controls'), joystick = $('.joystick'), stick = $('.stick');
  const overlay = $('.portrait-gate');
  let latest: Readonly<GameHudState> | null = null;
  let lastReceipt: CircuitEvalRecord[] | undefined, receiptCount = -1, lastCore = false, lastSecond = -1;
  let pointer: number | null = null;

  function button(buttonEl: HTMLElement, action: () => void) {
    buttonEl.addEventListener('click', e => {
      action();
      if (e.detail > 0 || e.pointerType === 'touch') buttonEl.blur();
    });
  }
  for (const b of modeEls) button(b, () => controls.setPlayerState(b.dataset.mode as PlayerState));
  button(rpc, () => controls.setRpcCut(!latest?.rpcCut));
  button(mute, () => controls.setMuted(!latest?.muted));
  button($('[data-reset]'), controls.resetRider);
  button($('[data-jump]'), controls.triggerJump);
  button($('[data-act]'), controls.triggerAct);
  button($('[data-portrait]'), controls.allowPortrait);
  button($('[data-fullscreen]'), () => {
    void (async () => {
      try {
        if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
        const orientation = screen.orientation as ScreenOrientation & { lock?(value: 'landscape'): Promise<void> };
        if (!orientation?.lock) throw new Error('Orientation lock unavailable');
        await orientation.lock('landscape');
      } catch { $('[data-rotate-note]').textContent = 'Rotate the device or choose Play portrait anyway.'; }
    })();
  });
  button(stamp, () => {
    if (!latest?.coreAwakened || !latest.receipt.length) return;
    const receipt = [...latest.receipt];
    signature.textContent = 'Awaiting wallet…';
    stamp.disabled = true;
    const summary = `ETCH / X Layer Mainnet (${CHAIN_ID})\n${receipt.map(r => `${fmtRecord(r)} · ${r.processor}`).join('\n')}`;
    void stampReceiptWithWallet(summary).then(value => { signature.textContent = `Signed: ${value}`; }, error => {
      signature.textContent = error instanceof Error ? error.message : 'Wallet stamp declined';
    }).finally(() => { stamp.disabled = false; });
  });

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
    controls.setMoveInput(0, 0);
  }
  joystick.addEventListener('pointerdown', e => {
    if (pointer !== null || e.button !== 0) return;
    e.preventDefault();
    pointer = e.pointerId;
    joystick.setPointerCapture(e.pointerId);
    moveStick(e);
  });
  joystick.addEventListener('pointermove', moveStick);
  joystick.addEventListener('pointerup', endStick);
  joystick.addEventListener('pointercancel', endStick);
  joystick.addEventListener('lostpointercapture', endStick);
  window.addEventListener('blur', () => endStick());

  function setText(el: HTMLElement, text: string) { if (el.textContent !== text) el.textContent = text; }
  return {
    update(state: Readonly<GameHudState>, showPortraitGate: boolean) {
      latest = state;
      setText(zone, state.zoneName);
      setText(count, `${state.litCount + Number(state.coreAwakened)}/5 CIRCUITS`);
      setText(hint, state.nearbyHint);
      setText(block, state.rpcCut ? '· OFFLINE' : state.blockNumber === null ? '· NO BLOCK YET' : `· ${blocks.format(state.blockNumber)}`);
      setText(rpc, state.rpcCut ? 'RPC OFF' : 'RPC ON');
      rpc.title = state.rpcCut ? 'Reconnect X Layer RPC' : state.rpcUrl;
      rpc.setAttribute('aria-pressed', String(!state.rpcCut));
      setText(mute, state.muted ? 'SOUND OFF' : 'SOUND ON');
      mute.setAttribute('aria-pressed', String(!state.muted));
      pips.forEach((el, i) => el.classList.toggle('on', state.circuits[i].unlocked));
      for (const b of modeEls) {
        const active = b.dataset.mode === state.playerState;
        b.classList.toggle('active', active);
        b.parentElement!.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      }
      root.classList.toggle('touch-ui', state.isTouch);
      root.classList.toggle('rpc-off', state.rpcCut);
      touch.hidden = !state.isTouch || showPortraitGate;
      overlay.hidden = !showPortraitGate;
      for (const item of root.children) if (item !== overlay) (item as HTMLElement).inert = showPortraitGate;
      const r = state.lastEval;
      toast.hidden = !state.evaluating && (!r || Date.now() - r.timestamp > 9_000);
      if (state.evaluating) {
        toast.dataset.result = 'pending';
        setText(toastTitle, 'VERIFYING ON X LAYER…');
        setText(toastDetail, 'Read-only circuit evaluation · no wallet needed');
      } else if (r) {
        toast.dataset.result = r.unlocked ? 'unlocked' : 'failed';
        setText(toastTitle, r.error ?? (r.unlocked ? `${r.gateName} ${r.outputHex} · ${r.zone === 5 ? 'WAFER GLOBE AWAKE' : 'VERIFIED'}` : `${r.gateName} ${r.outputHex} · CIRCUIT LOCKED`));
        setText(toastDetail, r.error ? `${r.gateName} #${r.circuitId} · no evaluation receipt` : `${fmtRecord(r)}${r.hint ? ` · ${r.hint}` : ''}`);
      }
      const seconds = Math.floor(state.elapsedSec);
      if (lastReceipt !== state.receipt || receiptCount !== state.receipt.length) {
        if (lastReceipt !== state.receipt) { receiptRows.replaceChildren(); receiptCount = 0; signature.textContent = ''; }
        for (let i = receiptCount; i < state.receipt.length; i++) {
          const r = state.receipt[i];
          const row = document.createElement('li');
          const evidence = document.createElement('small');
          row.textContent = fmtRecord(r);
          evidence.textContent = `${r.processor} · ${r.rpcUrl}`;
          row.append(evidence);
          receiptRows.prepend(row);
        }
        receiptEmpty.hidden = state.receipt.length > 0;
      }
      if (seconds !== lastSecond || lastCore !== state.coreAwakened || receiptCount !== state.receipt.length) {
        setText(receiptTitle, `${state.coreAwakened ? 'COMPLETE' : 'RUN RECEIPT'} · ${state.receipt.length} · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
        lastSecond = seconds;
      }
      stamp.hidden = !state.coreAwakened || !('ethereum' in window);
      lastCore = state.coreAwakened;
      lastReceipt = state.receipt;
      receiptCount = state.receipt.length;
    },
  };
}
