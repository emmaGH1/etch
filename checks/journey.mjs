import { chromium } from '/opt/npm/lib/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const artifacts = join(root, 'qa-artifacts');
export const url = process.env.LIVE_URL ?? 'http://127.0.0.1:4177';
export function deployId() { try { return `commit ${execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()}`; } catch { return 'unknown'; } }
const publicUrl = 'https://4177-agq3ndu665es5t4nn6gjyv7wca.instabox.tech';
const rpc = u => ['rpc.xlayer.tech', 'xlayerrpc.okx.com'].includes(new URL(u).hostname);
const desktop = { width: 1280, height: 720 }, mobile = { width: 844, height: 390 };
const state = p => p.evaluate(() => window.__GAME_QA__.getState());
const wait = (p, predicate, arg) => p.waitForFunction(predicate, arg, { timeout: 45000 });
const play = async p => { await p.getByTestId('play').click(); await wait(p, () => window.__GAME_QA__.getState().screen === 'playing'); };
const approach = (p, index, lateral = 0) => p.evaluate(({ index, lateral }) => window.__GAME_QA__.teleportToGate(index, lateral), { index, lateral });
const passed = (p, index) => wait(p, i => window.__GAME_QA__.getState().gates[i - 1].passed, index);
async function session(viewport, touch, fn, query = '?gfx=high') {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', env: { ...process.env, INSTABOX_HEADLESS: '1' }, headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
  const errors = [], requests = [], responses = [];
  try {
    const page = await browser.newPage({ viewport, hasTouch: touch });
    page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('request', r => { if (rpc(r.url())) requests.push(r); });
    page.on('requestfailed', r => { if (new URL(r.url()).origin === new URL(url).origin) errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`); });
    page.on('response', r => { if (rpc(r.url())) responses.push(r); else if (new URL(r.url()).origin === new URL(url).origin && r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`); });
    let result, failure;
    try {
      await page.goto(new URL(query, url).href, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await wait(page, () => window.__READY && !window.__GAME_QA__.getState().loadingProcessor);
      result = await fn(page, { requests, responses });
    } catch (e) { failure = e; }
    if (errors.length) throw new Error(`${failure ? `${failure.stack}; ` : ''}browser errors: ${errors.join('; ')}`);
    if (failure) throw failure;
    return result;
  } finally { await browser.close(); }
}
async function shot(p, name) {
  mkdirSync(artifacts, { recursive: true });
  await p.evaluate(async () => {
    await Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})));
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await p.screenshot({ path: join(artifacts, name), timeout: 120000 });
}
async function publicCheck() {
  const r = await fetch(publicUrl, { signal: AbortSignal.timeout(20000) });
  assert.equal(r.status, 200, `public URL HTTP ${r.status}`);
  assert.equal(await r.text(), readFileSync(join(root, 'dist/index.html'), 'utf8'), 'public deployment index differs from dist/index.html');
}
async function pixels(p) {
  assert.ok(await p.locator('#scene').isVisible());
  const buf = await p.screenshot({ timeout: 120000 });
  const stats = await p.evaluate(async data => {
    const img = new Image(); img.src = data; await img.decode(); const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 64, 64); const d = g.getImageData(0, 0, 64, 64).data; const colors = new Set(); let min = 255, max = 0; for (let i = 0; i < d.length; i += 4) { colors.add(`${d[i]},${d[i+1]},${d[i+2]}`); const v = (d[i]+d[i+1]+d[i+2])/3; min = Math.min(min,v); max = Math.max(max,v); } return { colors: colors.size, range: max-min };
  }, `data:image/png;base64,${buf.toString('base64')}`);
  assert.ok(stats.colors > 30 && stats.range > 30, `blank canvas: ${JSON.stringify(stats)}`);
}
const inBounds = (b, v) => b && b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width && b.y + b.height <= v.height;
const separate = (a,b) => a.x+a.width <= b.x || b.x+b.width <= a.x || a.y+a.height <= b.y || b.y+b.height <= a.y;
async function J1() {
  await publicCheck();
  let titleBlock;
  await session(desktop, false, async p => {
    await p.waitForFunction(() => { const g = window.__GAME_QA__.getState(); return g.blockNumber > 70000000 && g.processor.isLiveLoaded && !g.loadingProcessor; }, null, { timeout: 12000 }).catch(() => {});
    const titleState = await state(p); titleBlock = titleState.blockNumber;
    assert.equal(titleState.screen, 'title'); assert.equal(titleState.processor.isLiveLoaded, true, titleState.processorError); await pixels(p); await shot(p, '01-title-valley.png');
    await play(p); await p.keyboard.down('KeyW'); await p.keyboard.down('KeyA');
    try { await wait(p, () => { const g = window.__GAME_QA__.getState(); return g.s > 4 && g.lateral < -0.5 && g.speed > 20; }); } finally { await p.keyboard.up('KeyW'); await p.keyboard.up('KeyA'); }
    await shot(p, '02-desktop-gameplay.png');
  });
  await session(mobile, true, async p => {
    await play(p); assert.ok(await p.locator('[data-portrait]').isHidden()); await p.locator('[data-touch]').waitFor({state:'visible'});
    const [stick, dock, jump] = await Promise.all(['[data-stick]', '.dock', '[data-jump]'].map(s => p.locator(s).boundingBox()));
    assert.ok(stick && dock && jump && separate(stick,dock) && separate(stick,jump) && separate(dock,jump), `overlapping controls ${JSON.stringify({stick,dock,jump})}`);
    assert.ok(stick.x + stick.width < mobile.width / 2 && jump.x > mobile.width / 2 && dock.width < mobile.width * 0.7, 'controls obstruct center track');
    await p.waitForTimeout(500); await shot(p, '03-mobile-landscape-gameplay.png');
  }, '?gfx=high&touch=1');
  await session({width:390,height:844}, true, async p => { const gate = p.locator('[data-portrait]'); assert.ok(await gate.isVisible()); assert.ok(inBounds(await gate.boundingBox(), {width:390,height:844})); await shot(p, '07-portrait-gate.png'); });
  assert.ok(titleBlock > 70000000, `title blockNumber must exceed 70000000, got ${titleBlock}`);
  return 'public deployment matches; title, steering, mobile controls and portrait verified';
}
async function J2(ctx = {}) {
  return session(desktop, false, async (p, net) => {
    await p.locator('[data-preset]').selectOption('1');
    await wait(p, () => { const g = window.__GAME_QA__.getState(); return !g.loadingProcessor && g.processor.id === 1 && g.processor.isLiveLoaded && g.processor.latches === 2; });
    await play(p); await p.keyboard.press('Digit1'); await approach(p, 1, 2.3);
    await wait(p, () => window.__GAME_QA__.getState().lastProof?.outputHex === '0x00');
    let g = await state(p); assert.equal(g.lastProof.passed, false); assert.equal(g.gatesCleared, 0);
    await p.waitForTimeout(400); await p.keyboard.press('Digit2'); await approach(p, 1, 2.3); await passed(p, 1);
    g = await state(p); assert.equal(g.gates[0].lastProof.inputHex, '0x00'); assert.equal(g.gates[0].lastProof.outputHex, '0x01'); assert.equal(g.gates[0].lastProof.consensus, '2/2');
    await p.locator('[data-testid="eval-toast"]').waitFor({state:'visible'}); await shot(p, '04-gate-shatter-proof.png');
    await approach(p, 2, 2.3); await passed(p, 2); g = await state(p); assert.equal(g.gates[1].lastProof.inputHex, '0x01'); assert.equal(g.gates[1].lastProof.outputHex, '0x01');
    await p.keyboard.press('Digit3'); await approach(p, 3, 0); await passed(p, 3); g = await state(p); assert.equal(g.gates[2].lastProof.method, 'step'); assert.equal(g.gates[2].lastProof.outputHex, '0x01'); assert.equal(g.latchStateHex, '0x01'); assert.equal(g.gates[2].lastProof.consensus, '2/2');
    await p.keyboard.press('Digit1'); await approach(p, 4, 2.3); await passed(p, 4); g = await state(p); assert.equal(g.gates[3].lastProof.outputHex, '0x03'); assert.equal(g.gatesCleared, 4);
    const targets = new Set(['0x265e2580cb9c3fc059f2aa3cf20ad30f3f0a653c', g.processor.address.toLowerCase()]);
    const calls = net.responses.filter(r => { try { const b = r.request().postDataJSON(); return r.status() === 200 && r.request().method() === 'POST' && b.method === 'eth_call' && targets.has(b.params[0].to.toLowerCase()) && /^0x(934d06ea|e8281a1a)/.test(b.params[0].data); } catch { return false; } }).map(r => ({ host: new URL(r.url()).hostname, ...r.request().postDataJSON() }));
    assert.ok(calls.length >= 8, `only ${calls.length} verified responses`);
    for (const call of calls) { assert.match(call.params[1], /^0x[0-9a-f]+$/); assert.ok(calls.some(other => other.host !== call.host && JSON.stringify(other.params) === JSON.stringify(call.params)), `missing consensus pair ${JSON.stringify(call)}`); }
    assert.ok(calls.some(c => c.params[0].data.startsWith('0xe8281a1a'))); assert.ok(calls.some(c => c.params[0].data.startsWith('0x934d06ea')));
    ctx.save?.('J2-xlayer-proofs', { receipt: g.receipt, calls }); return `${calls.length} paired eth_call responses; four gates verified`;
  });
}
async function J3() {
  return session(mobile, true, async p => {
    await p.locator('[data-preset]').selectOption('1');
    await wait(p, () => { const g = window.__GAME_QA__.getState(); return !g.loadingProcessor && g.processor.id === 1 && g.processor.isLiveLoaded; });
    await play(p);
    for (const [index, phase] of [[1,'GROUND'],[2,'GROUND'],[3,'CLOCK'],[4,'SIGNAL'],[5,'SIGNAL']]) {
      await p.locator(`button[data-phase="${phase}"]`).click();
      const proof = await p.evaluate(i => window.__GAME_QA__.triggerGate(i), index); assert.equal(proof.passed, true, JSON.stringify(proof));
      if (index === 5) assert.equal(proof.outputHex, '0x08');
      await p.waitForTimeout(300);
    }
    await wait(p, () => window.__GAME_QA__.getState().screen === 'victory');
    const receipt = p.getByTestId('run-receipt'); await receipt.waitFor({ state: 'visible' }); assert.ok(await p.getByRole('dialog', {name:'Fab X Core awake'}).isVisible());
    assert.equal(await p.locator('[data-proofs] tr[data-passed="true"]').count(), 5); assert.equal(await p.locator('[data-proofs] tr').count(), 5); assert.match(await receipt.innerText(), /TapeKit §7 DeWEB/);
    const retry = receipt.getByRole('button', {name:'PLAY AGAIN'}); assert.ok(await retry.isVisible()); assert.ok(inBounds(await retry.boundingBox(), mobile)); await shot(p, '05-mobile-victory-receipt.png'); return 'five live proofs and mobile victory receipt verified';
  }, '?gfx=high&touch=1');
}
async function J3Fail() {
  await session(desktop, false, async (p, net) => { await play(p); await p.keyboard.press('Digit2'); await approach(p, 1); await wait(p, () => window.__GAME_QA__.getState().lastProof?.error?.includes('X LAYER RPC OFFLINE')); await wait(p, () => /X LAYER RPC OFFLINE · CIRCUIT UNVERIFIED/.test(document.querySelector('[data-testid="eval-toast"]')?.textContent ?? '')); const g = await state(p); assert.equal(net.requests.length, 0); assert.equal(g.gatesCleared, 0); assert.equal(g.receipt.length, 0); assert.match(await p.getByTestId('eval-toast').innerText(), /X LAYER RPC OFFLINE · CIRCUIT UNVERIFIED/); }, '?gfx=high&rpc=off');
  await session(desktop, false, async (p, net) => { await play(p); await p.getByTestId('rpc-toggle').click(); await wait(p, () => window.__GAME_QA__.getState().rpcCut); const count = net.requests.length; await p.keyboard.press('Digit2'); await approach(p, 1); await wait(p, () => window.__GAME_QA__.getState().lastProof?.error?.includes('X LAYER RPC OFFLINE')); await wait(p, () => /RPC CUT · FAIL-CLOSED/.test(document.querySelector('[data-testid="eval-toast"]')?.textContent ?? '')); const g = await state(p); assert.equal(net.requests.length, count); assert.equal(g.gatesCleared, 0); assert.equal(g.receipt.length, 0); assert.match(await p.getByTestId('eval-toast').innerText(), /RPC CUT · FAIL-CLOSED/); await shot(p, '06-fail-closed-rpc-cut.png'); });
  return 'URL and UI RPC cuts fail closed without new RPC requests';
}
export default { J1, J2, J3, 'J3!': J3Fail };
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let failed = 0;
  for (const [name, fn] of Object.entries({ J1, J2, J3, 'J3!': J3Fail })) { try { console.log(`${name} PASS: ${await fn({})}`); } catch (e) { failed++; console.error(`${name} FAIL: ${e.stack ?? e}`); } }
  console.log(`Journey summary: ${4-failed}/4 passed`); process.exitCode = failed ? 1 : 0;
}
