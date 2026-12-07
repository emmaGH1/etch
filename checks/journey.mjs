import { chromium } from '/opt/npm/lib/node_modules/playwright-core/index.mjs';
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const artifacts = join(root, 'qa-artifacts');
export const url = process.env.LIVE_URL ?? 'http://127.0.0.1:4177';
export function deployId() { try { return `commit ${execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()}`; } catch { return 'unknown'; } }
const publicUrl = 'https://4177-agq3ndu665es5t4nn6gjyv7wca.instabox.tech';
const rpc = u => { try { return ['rpc.xlayer.tech', 'xlayerrpc.okx.com'].includes(new URL(u).hostname); } catch { return false; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function session(viewport, touch, fn, { blockRpc = false, query = '' } = {}) {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', env: { ...process.env, INSTABOX_HEADLESS: '1' }, headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
  try {
    const context = await browser.newContext({ viewport, hasTouch: touch });
    const page = await context.newPage(), errors = [], requests = [], responses = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('request', r => { if (rpc(r.url())) requests.push(r); });
    page.on('requestfailed', r => { if (!blockRpc) errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`); });
    page.on('response', r => { if (rpc(r.url())) responses.push(r); else if (r.status() >= 400 && new URL(r.url()).origin === new URL(url).origin) errors.push(`HTTP ${r.status()}: ${r.url()}`); });
    await page.goto(url + query, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => window.__READY === true, null, { timeout: 45000 });
    let result, failure;
    try { result = await fn(page, { requests, responses }); } catch (e) { failure = e; }
    if (errors.length) throw new Error(`${failure ? `${failure.message}; ` : ''}browser errors: ${errors.join('; ')}`);
    if (failure) throw failure;
    return result;
  } finally { await browser.close(); }
}
const desktop = { width: 1280, height: 720 }, mobile = { width: 844, height: 390 };
const shot = async (p, name) => {
  mkdirSync(artifacts, { recursive: true });
  await p.evaluate(async () => {
    await Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})));
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await p.screenshot({ path: join(artifacts, name) });
};
const state = p => p.evaluate(() => window.__GAME_QA__.getState());
const block = p => p.waitForFunction(() => window.__GAME_QA__.getState().blockNumber > 70000000, null, { timeout: 30000 });
async function publicCheck() {
  const r = await fetch(publicUrl, { signal: AbortSignal.timeout(20000) });
  assert.equal(r.status, 200, `public URL HTTP ${r.status}`);
  assert.equal(await r.text(), readFileSync(join(root, 'dist/index.html'), 'utf8'), 'public deployment index differs from dist/index.html');
}
async function pixels(p) {
  const buf = await p.locator('#scene').screenshot();
  const stats = await p.evaluate(async data => {
    const img = new Image(); img.src = data; await img.decode(); const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 64, 64); const d = g.getImageData(0, 0, 64, 64).data; const colors = new Set(); let min = 255, max = 0; for (let i = 0; i < d.length; i += 4) { colors.add(`${d[i]},${d[i+1]},${d[i+2]}`); const v = (d[i]+d[i+1]+d[i+2])/3; min = Math.min(min,v); max = Math.max(max,v); } return { colors: colors.size, range: max-min }; }, `data:image/png;base64,${buf.toString('base64')}`);
  assert.ok(stats.colors > 30 && stats.range > 30, `blank canvas: ${JSON.stringify(stats)}`);
}
async function J1() {
  await publicCheck();
  await session(desktop, false, async p => {
    await block(p);
    await pixels(p);
    const key = await p.locator('[data-mode="CLOCK"] .cap').boundingBox(), parent = await p.locator('[data-mode="CLOCK"]').boundingBox();
    assert.ok(key && parent && key.width >= 22 && key.x >= parent.x - 0.5 && key.x + key.width <= parent.x + parent.width + 0.5 && key.y >= parent.y - 0.5 && key.y + key.height <= parent.y + parent.height + 0.5, `CLOCK key clipped: ${JSON.stringify({ key, parent })}`);
    await shot(p, '01-desktop-terrace.png');
    const before = (await state(p)).pos[2];
    await p.keyboard.down('KeyW');
    await p.waitForFunction(z0 => z0 - window.__GAME_QA__.getState().pos[2] > 1.5, before, { timeout: 15000 });
    await p.keyboard.up('KeyW');
  });
  await session(mobile, true, async p => { await block(p); await pixels(p); assert.equal(await p.locator('.portrait-gate').isHidden(), true); assert.equal(await p.locator('.touch-controls').isVisible(), true); const [dock, joy, act] = await Promise.all(['.dock','.joystick','.touch-actions'].map(s => p.locator(s).boundingBox())); assert.ok(dock && joy && act); const separate = (a,b) => a.x+a.width <= b.x+2 || b.x+b.width <= a.x+2 || a.y+a.height <= b.y+2 || b.y+b.height <= a.y+2; assert.ok(separate(dock,joy) && separate(dock,act) && separate(joy,act), `overlapping controls: ${JSON.stringify({dock,joy,act})}`); assert.ok(joy.x+joy.width < mobile.width/2 && act.x > mobile.width/2 && dock.width < mobile.width*0.7, 'HUD obstructs center'); await shot(p, '02-mobile-landscape-terrace.png'); });
  await session({ width: 390, height: 844 }, true, async p => { assert.ok(await p.locator('.portrait-gate').isVisible()); const b = await p.locator('.pg').boundingBox(); assert.ok(b && b.x >= 0 && b.y >= 0 && b.x+b.width <= 390 && b.y+b.height <= 844, `portrait card outside viewport: ${JSON.stringify(b)}`); await shot(p, '06-portrait-gate.png'); });
  return 'public deployment matches; desktop/mobile rendered, controls and portrait gate verified';
}
async function trigger(p, zone, mode, setup) {
  await sleep(700);
  await p.locator(`button[data-mode="${mode}"]`).click();
  return p.evaluate(async ({ zone, setup }) => { const q = window.__GAME_QA__; q.teleportToZone(zone); if (setup === 'relay') q.setRelayCharged(true); if (setup === 'yard') q.setYardTermA(true); return q.triggerZoneCircuit(zone); }, { zone, setup });
}
async function unlockFour(p, proof = false) {
  const records = [];
  for (const [zone, mode, setup, input] of [[1,'LOW',null,'0x00'],[2,'LOW',null,'0x01'],[3,'LOW','relay','0x02'],[4,'HIGH','yard','0x03']]) {
    const r = await trigger(p, zone, mode, setup); assert.equal(r.inputHex, input); assert.equal(r.outputHex, '0x01'); assert.equal(r.unlocked, true); assert.ok(r.blockNumber > 70000000); records.push(r);
    if (proof && zone === 1) { await sleep(200); const toast = p.locator('[data-testid="eval-toast"]'); await toast.waitFor({ state: 'visible' }); const text = await toast.innerText(); assert.match(text, /FABX #1 NOT/); assert.match(text, /0x01/); assert.match(text, /BLOCK #/); await shot(p, '03-proof-frame-eval.png'); }
  }
  assert.equal((await state(p)).litCount, 4); return records;
}
async function J2(ctx = {}) {
  const validTargets = new Set(['0x265e2580cb9c3fc059f2aa3cf20ad30f3f0a653c', '0x839bdd6fa7a66416a609a735e11de5411b98574e']);
  return session(desktop, false, async (p, net) => {
    await block(p);
    const neg = await trigger(p, 1, 'HIGH');
    assert.equal(neg.outputHex, '0x00');
    assert.equal(neg.unlocked, false);
    assert.equal((await state(p)).litCount, 0);
    await p.waitForFunction(() => document.querySelector('[data-testid="eval-toast"]').innerText.includes('LOCKED'));
    const records = await unlockFour(p, true);
    const calls = net.responses.filter(r => r.status() === 200 && r.request().method() === 'POST' && (() => {
      try {
        const body = r.request().postDataJSON();
        const tx = body?.params?.[0];
        return body?.method === 'eth_call' && typeof tx?.to === 'string' && validTargets.has(tx.to.toLowerCase()) && typeof tx?.data === 'string' && tx.data.startsWith('0x934d06ea');
      } catch { return false; }
    })());
    assert.ok(calls.length >= 5, `only ${calls.length} verified FabX/TapeOut eth_call HTTP 200 responses`);
    ctx.save?.('J2-xlayer-proofs', { negative: neg, records, http200EthCalls: calls.length });
    return `${calls.length} verified FabX/TapeOut eth_call HTTP 200 responses, 4 lines lit`;
  });
}
async function J3() { return session(mobile, true, async p => { await block(p); await unlockFour(p); const r = await trigger(p, 5, 'HIGH'); assert.equal(r.outputHex, '0x01'); assert.equal((await state(p)).coreAwakened, true); const receipt = p.locator('[data-testid="run-receipt"]'); await receipt.waitFor({ state: 'visible' }); assert.equal(await receipt.locator('tbody tr.ok').count(), 5); assert.match(await receipt.innerText(), /TapeKit §7 DeWEB/); assert.ok(await receipt.getByRole('button', { name: 'PLAY AGAIN' }).isVisible()); await shot(p, '04-mobile-landscape-receipt.png'); return 'all five live circuits verified; mobile receipt visible'; }); }
async function offlineTrigger(p, zone) { await p.locator('button[data-mode="LOW"]').click(); const msg = await p.evaluate(async zone => { const q = window.__GAME_QA__; q.teleportToZone(zone); try { await q.triggerZoneCircuit(zone); return 'NO REJECTION'; } catch (e) { return e.message; } }, zone); assert.match(msg, /X LAYER RPC OFFLINE · CIRCUIT UNVERIFIED/); assert.equal((await state(p)).litCount, 0); const toast = p.locator('[data-testid="eval-toast"]'); await toast.waitFor({ state: 'visible' }); await p.waitForFunction(() => document.querySelector('[data-testid="eval-toast"]').innerText.includes('X LAYER RPC OFFLINE · CIRCUIT UNVERIFIED')); }
async function J3Fail() {
  await session(desktop, false, async (p, n) => { await offlineTrigger(p, 1); assert.equal(n.requests.length, 0, 'rpc=off made RPC requests'); }, { blockRpc: true, query: '?rpc=off' });
  await session(desktop, false, async (p, n) => { await block(p); await p.locator('[data-testid="rpc-toggle"]').click(); await p.waitForFunction(() => window.__GAME_QA__.getState().rpcCut); const count = n.requests.length; await offlineTrigger(p, 2); await sleep(300); assert.equal(n.requests.length, count, 'new RPC requests after cut'); assert.match(await p.locator('[data-testid="rpc-toggle"]').innerText(), /RPC:\s*CUT/); await shot(p, '05-fail-closed-rpc-cut.png'); }, { blockRpc: true });
  return 'URL cut and UI cut reject verification without RPC requests';
}
export default { J1, J2, J3, 'J3!': J3Fail };
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let failed = 0;
  for (const [name, fn] of Object.entries({ J1, J2, J3, 'J3!': J3Fail })) { try { console.log(`${name} PASS: ${await fn({})}`); } catch (e) { failed++; console.error(`${name} FAIL: ${e.stack ?? e}`); } }
  console.log(`Journey summary: ${4-failed}/4 passed`); process.exitCode = failed ? 1 : 0;
}
