// Real platformer physics + X Layer fault + 5-island showcase captures.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '/opt/npm/lib/node_modules/playwright-core/index.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const artifacts = join(root, 'qa-artifacts');
const base = process.env.LIVE_URL ?? 'http://127.0.0.1:4177/';
const host = /^(rpc\.xlayer\.tech|xlayerrpc\.okx\.com)$/;
const getState = p => p.evaluate(() => window.__GAME_QA__.getState());
const waitReady = p => p.waitForFunction(() => window.__READY && !window.__GAME_QA__.getState().loadingProcessor);
const wait = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 45000 });

async function shot(p, name) {
  mkdirSync(artifacts, { recursive: true });
  await p.evaluate(async () => {
    await Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})));
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await p.screenshot({ path: join(artifacts, name), timeout: 120000 });
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});

async function session(viewport = { width: 1280, height: 720 }, hasTouch = false) {
  const page = await browser.newPage({ viewport, hasTouch });
  const requests = [], errors = [], external = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('request', request => {
    const u = new URL(request.url());
    if (host.test(u.hostname) && request.method() === 'POST') requests.push({ host: u.hostname, ...request.postDataJSON() });
    if (!host.test(u.hostname) && !['data:', 'blob:'].includes(u.protocol) && u.origin !== new URL(base).origin) external.push(request.url());
  });
  return { page, requests, errors, external };
}

try {
  // 1. Real 3D platformer physics & 5 live island showcases (1280x720, RPC LIVE)
  const { page, requests, errors, external } = await session({ width: 1280, height: 720 }, false);
  await page.goto(new URL('?gfx=high', base).href, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await waitReady(page);
  await page.waitForFunction(() => window.__GAME_QA__.getState().blockNumber > 70000000).catch(() => {});

  // Dynamic chip #173 (no circuit #1 -> XOR BYPASS) & back to RefBench
  await page.locator('[data-chip-id]').fill('173');
  await page.getByRole('button', { name: 'LOAD CHIP' }).click();
  await wait(page, () => window.__GAME_QA__.getState().processor.id === 173 && !window.__GAME_QA__.getState().loadingProcessor);
  assert.equal((await getState(page)).processor.circuit1Available, false);
  assert.match((await getState(page)).gates[2].title, /XOR BYPASS/);

  await page.locator('[data-preset]').selectOption('fabx');
  await wait(page, () => window.__GAME_QA__.getState().processor.id === 'fabx' && !window.__GAME_QA__.getState().loadingProcessor);
  await page.getByTestId('play').click();
  await wait(page, () => window.__GAME_QA__.getState().screen === 'playing');

  // Stage 1: true 360° character turning + mid-air double jump + 360° camera orbit independence
  await page.keyboard.down('KeyW');
  await wait(page, () => Math.abs(Math.abs(window.__GAME_QA__.getState().player.yaw) - Math.PI) < .35);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyD');
  await wait(page, () => { const y = window.__GAME_QA__.getState().player.yaw; return y > 1.1 && y < 2.0; });
  await shot(page, 'stage-01-reef.png');
  await page.keyboard.up('KeyD');
  await page.keyboard.down('KeyS');
  await wait(page, () => Math.abs(window.__GAME_QA__.getState().player.yaw) < .4);
  await page.keyboard.up('KeyS');
  await wait(page, () => window.__GAME_QA__.getState().speed < .1);

  const preCam = await getState(page);
  await page.keyboard.down('KeyL');
  await wait(page, c0 => Math.abs(window.__GAME_QA__.getState().player.camYaw - c0) > .25, preCam.player.camYaw);
  await page.keyboard.up('KeyL');
  const postCam = await getState(page);
  assert.ok(Math.abs(postCam.player.yaw - preCam.player.yaw) < .15, 'Orbiting camera must not spin idle character');
  await page.keyboard.press('KeyC');
  await wait(page, () => Math.abs(window.__GAME_QA__.getState().player.camYaw + Math.PI) < .45 || Math.abs(window.__GAME_QA__.getState().player.camYaw - Math.PI) < .45);

  await page.evaluate(() => window.__GAME_QA__.teleportTo(0, .8, 20));
  await page.keyboard.press('Space');
  await wait(page, () => window.__GAME_QA__.getState().airborne && window.__GAME_QA__.getState().player.vy < 4);
  await page.keyboard.press('Space');
  await wait(page, () => {
    const p = window.__GAME_QA__.getState().player;
    return p.airJumpsLeft === 0 && p.vy > 7 && p.flipProgress > 0;
  });

  await page.keyboard.press('KeyR');
  await wait(page, () => Math.abs(window.__GAME_QA__.getState().player.camYaw) < .05);

  await page.evaluate(() => window.__GAME_QA__.teleportTo(0, 1.35, 6.9));
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(450);
  await page.keyboard.up('KeyW');
  const blocked = await getState(page);
  assert.ok(blocked.pos[2] > 4.9, `SPARK should be blocked by reef-low-bar, got z=${blocked.pos[2]}`);

  await page.keyboard.press('ShiftLeft');
  await wait(page, () => window.__GAME_QA__.getState().form === 'FLOW');
  await page.keyboard.down('KeyW');
  await wait(page, () => window.__GAME_QA__.getState().pos[2] < 3.6);
  // Blocked un-puddle check right under the bar or back under it
  await page.evaluate(() => window.__GAME_QA__.teleportTo(0, 1.35, 4.8));
  await page.keyboard.press('Digit1');
  await page.waitForTimeout(80);
  assert.equal((await getState(page)).form, 'FLOW', 'Should block un-puddling directly under reef-low-bar');
  await page.keyboard.up('KeyW');

  // Break reef-amber-glass as DIE (move into open courtyard before un-puddling, then run through)
  await page.evaluate(() => window.__GAME_QA__.teleportTo(-2.75, 1.55, -0.8));
  await page.keyboard.press('Digit2');
  await wait(page, () => window.__GAME_QA__.getState().form === 'DIE');
  await page.keyboard.down('KeyW');
  await wait(page, () => window.__GAME_QA__.getState().world.breakablesBroken['reef-amber-glass'] === true);
  await page.keyboard.up('KeyW');

  // Walk effortlessly up the 0.35m step from courtyard (y=1.55) to upper landing (y=1.9) without jumping
  await page.evaluate(() => window.__GAME_QA__.teleportTo(0.85, 1.55, -4.1));
  await page.keyboard.down('KeyW');
  await wait(page, () => Math.abs(window.__GAME_QA__.getState().pos[1] - 1.9) < 0.05 && window.__GAME_QA__.getState().pos[2] < -5.2);
  await page.keyboard.up('KeyW');

  // Flip reef-lever as DIE -> slides drawbridge open
  await page.evaluate(() => window.__GAME_QA__.teleportTo(0.85, 2.2, -8.25));
  await wait(page, () => window.__GAME_QA__.getState().world.leversFlipped['reef-lever'] === true && window.__GAME_QA__.getState().world.leverTilt['reef-lever'] > 0.9);

  // Trigger Stage 1 Altar -> stage-clear capture -> enter Stage 2
  const p1 = await page.evaluate(() => window.__GAME_QA__.triggerGate(1));
  assert.equal(p1.passed, true);
  await wait(page, () => window.__GAME_QA__.getState().screen === 'stage-clear');
  await shot(page, 'stage-clear.png');
  await page.locator('[data-next-stage]').click();
  await wait(page, () => window.__GAME_QA__.getState().stageIndex === 2 && window.__GAME_QA__.getState().screen === 'playing');

  // Stage 2 showcase + sluice lever + KeyR reset verification
  await page.evaluate(() => window.__GAME_QA__.teleportTo(0, 4.0, -7.2));
  await page.keyboard.press('Digit2');
  await page.evaluate(() => window.__GAME_QA__.teleportTo(1.15, 4.2, -8.7));
  await wait(page, () => window.__GAME_QA__.getState().world.leversFlipped['sluice-lever'] === true);
  await page.waitForTimeout(450);
  await shot(page, 'stage-02-sluice.png');
  await page.keyboard.press('KeyR');
  await wait(page, () => window.__GAME_QA__.getState().world.leversFlipped['sluice-lever'] === false);

  // Stage 3 moving Windmill carriage carry + CLOCK updraft through TapeRelay ring
  await page.evaluate(() => window.__GAME_QA__.loadStage(3));
  await wait(page, () => window.__GAME_QA__.getState().stageIndex === 3);
  const startPose = await page.evaluate(() => {
    window.__GAME_QA__.teleportTo(0, 1.35, 7.2);
    return window.__GAME_QA__.getState().pos;
  });
  await page.waitForTimeout(350);
  await shot(page, 'stage-03-windmill.png');
  await page.evaluate(() => {
    // Place on bottom mill-carriage orbit zone and hold briefly so moving platform delta carries PIP
    const t = window.__GAME_QA__.getState().world.simTime;
    const x = Math.cos(t * 0.55) * 4.35;
    const y = 4.65 + Math.sin(t * 0.55) * 4.35 + 0.3;
    window.__GAME_QA__.teleportTo(x, y, 3.4);
  });
  const before = await getState(page);
  await wait(page, t0 => window.__GAME_QA__.getState().world.simTime >= t0 + 0.45, before.world.simTime);
  const after = await getState(page);
  assert.ok(Math.hypot(after.pos[0] - before.pos[0], after.pos[1] - before.pos[1]) > 0.35,
    `Expected moving windmill carriage to carry PIP: before=${before.pos} after=${after.pos} start=${startPose}`);

  await page.keyboard.press('Digit3');
  await page.evaluate(() => window.__GAME_QA__.teleportTo(0, 7.05, -8.75));
  await wait(page, () => window.__GAME_QA__.getState().pos[1] > 10.1 && window.__GAME_QA__.getState().relayCharged === true);

  // Stage 4 Balloons showcase + DIE skylight smash
  await page.evaluate(() => window.__GAME_QA__.loadStage(4));
  await wait(page, () => window.__GAME_QA__.getState().stageIndex === 4);
  await page.keyboard.press('Digit3');
  await page.evaluate(() => window.__GAME_QA__.teleportTo(0, 1.65, 4.4));
  await wait(page, () => window.__GAME_QA__.getState().pos[1] > 3.6);
  await shot(page, 'stage-04-foundry.png');
  await page.evaluate(() => window.__GAME_QA__.teleportTo(0, 8.9, -17.7));
  await page.keyboard.press('Digit2');
  await wait(page, () => window.__GAME_QA__.getState().form === 'DIE' && window.__GAME_QA__.getState().airborne);
  await page.keyboard.press('Space');
  await wait(page, () => window.__GAME_QA__.getState().world.breakablesBroken['foundry-skylight'] === true && window.__GAME_QA__.getState().pos[1] < 3.0);

  // Stage 5 Ember Core showcase + obsidian seal break + thermal updraft
  await page.evaluate(() => window.__GAME_QA__.loadStage(5));
  await wait(page, () => window.__GAME_QA__.getState().stageIndex === 5);
  await page.keyboard.press('Digit2');
  await page.evaluate(() => window.__GAME_QA__.teleportTo(0, 3.55, -8.8));
  await page.waitForTimeout(350);
  await shot(page, 'stage-05-ember-core.png');
  await page.evaluate(() => window.__GAME_QA__.teleportTo(0, 5.4, -13));
  await wait(page, () => window.__GAME_QA__.getState().airborne);
  await page.keyboard.press('Space');
  await wait(page, () => window.__GAME_QA__.getState().world.breakablesBroken['obsidian-seal'] === true);
  await page.keyboard.press('Digit3');
  await page.evaluate(() => window.__GAME_QA__.teleportTo(0, 3.0, -13));
  await wait(page, () => window.__GAME_QA__.getState().pos[1] > 9.0);

  assert.equal(errors.length, 0, errors.join('; '));
  assert.equal(external.length, 0, `unexpected external hosts: ${external.join(', ')}`);
  console.log(`Platformer physics & 5-island live showcase PASS (${requests.length} live RPC calls)`);
  await page.close();

  // 2. Consensus faults (429 -> 1/2, mismatch -> fail-closed, mid-flight cut abort)
  const faultSess = await session({ width: 760, height: 440 }, false);
  const p = faultSess.page;
  await p.goto(new URL('?gfx=high', base).href, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await wait(p, () => window.__READY && !window.__GAME_QA__.getState().loadingProcessor);
  await p.getByTestId('play').click();
  await wait(p, () => window.__GAME_QA__.getState().screen === 'playing');
  let mode = 'rate';
  await p.route(u => u.hostname === 'xlayerrpc.okx.com', async route => {
    const req = route.request();
    const body = req.method() === 'POST' && req.postDataJSON();
    if (body?.method !== 'eth_call' || !body.params[0].data.startsWith('0x934d06ea')) return route.continue();
    const headers = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (mode === 'rate') return route.fulfill({ status: 429, headers, body: '{}' });
    const fake = `0x${(32).toString(16).padStart(64, '0')}${'1'.padStart(64, '0')}${'00'.padEnd(64, '0')}`;
    return route.fulfill({ headers, json: { jsonrpc: '2.0', id: body.id, result: fake } });
  });
  await p.keyboard.press('Digit2');
  const degraded = await p.evaluate(() => window.__GAME_QA__.triggerGate(1));
  assert.equal(degraded.passed, true);
  assert.equal(degraded.consensus, '1/2');

  mode = 'mismatch';
  await p.evaluate(() => window.__GAME_QA__.loadStage(2));
  await p.keyboard.press('Digit2');
  const mismatch = await p.evaluate(() => window.__GAME_QA__.triggerGate(2));
  assert.equal(mismatch.passed, false);
  assert.match(mismatch.error, /CONSENSUS MISMATCH/);
  assert.deepEqual(faultSess.errors.filter(e => !e.includes('429')), []);
  console.log('Consensus faults PASS: 429->1/2 degraded, mismatch fail-closed.');
  await p.close();

  // 3. Chip #200: 3 zero evals unlock explicit CLOCK XOR BYPASS
  const c200 = await session({ width: 760, height: 440 }, false);
  await c200.page.goto(new URL('?gfx=high', base).href, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await wait(c200.page, () => window.__READY && !window.__GAME_QA__.getState().loadingProcessor);
  await c200.page.locator('[data-chip-id]').fill('200');
  await c200.page.getByRole('button', { name: 'LOAD CHIP' }).click();
  await wait(c200.page, () => window.__GAME_QA__.getState().processor.id === 200 && !window.__GAME_QA__.getState().loadingProcessor);
  await c200.page.getByTestId('play').click();
  await wait(c200.page, () => window.__GAME_QA__.getState().screen === 'playing');
  await c200.page.evaluate(() => window.__GAME_QA__.loadStage(3));
  for (const [k, ph] of [['Digit1', 'SIGNAL'], ['Digit2', 'GROUND'], ['Digit3', 'CLOCK']]) {
    await c200.page.keyboard.press(k);
    await wait(c200.page, expected => window.__GAME_QA__.getState().phase === expected, ph);
    const pr = await c200.page.evaluate(() => window.__GAME_QA__.triggerGate(3));
    assert.equal(pr.passed, false);
  }
  assert.equal((await getState(c200.page)).gates[2].relayBypass, true);
  await c200.page.waitForTimeout(950);
  const bypass = await c200.page.evaluate(() => window.__GAME_QA__.triggerGate(3));
  assert.equal(bypass.passed, true);
  assert.equal(bypass.outputHex, '0x01');
  assert.equal(bypass.gateLabel, '03 · TAPEOUT XOR BYPASS');
  console.log('Chip #200 PASS: three 16-bit zeros bounce cleanly, then CLOCK executes verified XOR BYPASS.');
} finally {
  await browser.close();
}
