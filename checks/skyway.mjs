// Run against `pnpm preview` after `pnpm build`. Set LIVE_URL to test a different server.
import assert from 'node:assert/strict';
import { chromium } from '/opt/npm/lib/node_modules/playwright-core/index.mjs';

const base = process.env.LIVE_URL ?? 'http://127.0.0.1:4177/';
const host = /^(rpc\.xlayer\.tech|xlayerrpc\.okx\.com)$/;
const getState = page => page.evaluate(() => window.__GAME_QA__.getState());
const gatePassed = (page, index) => page.waitForFunction(i => window.__GAME_QA__.getState().gates[i - 1].passed, index);
const press = (page, code) => page.keyboard.press(code);
const approach = (page, index, lateral = 0) => page.evaluate(({ index, lateral }) => window.__GAME_QA__.teleportToGate(index, lateral), { index, lateral });
const trigger = (page, i) => page.evaluate(index => window.__GAME_QA__.triggerGate(index), i);
const waitReady = page => page.waitForFunction(() => window.__READY && !window.__GAME_QA__.getState().loadingProcessor);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium', headless: true,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });

async function session(viewport = { width: 760, height: 440 }, hasTouch = false) {
  const page = await browser.newPage({ viewport, hasTouch });
  const requests = [], errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (host.test(url.hostname) && request.method() === 'POST') requests.push({ host: url.hostname, ...request.postDataJSON() });
    if (!host.test(url.hostname) && !['data:', 'blob:'].includes(url.protocol) && url.origin !== new URL(base).origin) external.push(request.url());
  });
  return { page, requests, errors, external };
}

try {
  const { page, requests, errors, external } = await session();
  await page.goto(base);
  await waitReady(page);
  const initial = await getState(page);
  assert.equal(initial.screen, 'title');
  assert.equal(initial.processor.isLiveLoaded, true, initial.processorError);
  await page.locator('[data-chip-id]').fill('173');
  await page.getByRole('button', { name: 'LOAD CHIP' }).click();
  await page.waitForFunction(() => window.__GAME_QA__.getState().processor.id === 173);
  assert.equal((await getState(page)).processor.circuit1Available, false);
  assert.match((await getState(page)).gates[2].title, /XOR BYPASS/);
  await page.locator('[data-preset]').selectOption('1');
  await page.waitForFunction(() => window.__GAME_QA__.getState().processor.id === 1);
  assert.equal((await getState(page)).processor.inputs, 0);
  await page.getByTestId('play').click();
  const start = await getState(page);
  await page.keyboard.down('KeyW');
  await page.keyboard.down('KeyA');
  await page.waitForFunction(s => {
    const g = window.__GAME_QA__.getState();
    return g.screen === 'playing' && g.lateral < -0.65 && g.s > s + 2 && g.speed > 20;
  }, start.s);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('KeyA');
  // Opposite lane: phase (not position) must determine the live argument.
  await press(page, 'Digit2');
  await approach(page, 1, 2.3);
  await gatePassed(page, 1);
  const gate1 = (await getState(page)).gates[0].lastProof;
  assert.equal(gate1.inputHex, '0x00');
  assert.equal(gate1.outputHex, '0x01');
  assert.equal(gate1.consensus, '2/2');
  await approach(page, 2, 2.3);
  await gatePassed(page, 2);
  // No Jump or boost input: the physical full-width kicker must carry the rider.
  await page.evaluate(() => window.__GAME_QA__.teleportTo(235));
  await page.waitForFunction(() => {
    const g = window.__GAME_QA__.getState();
    return g.s > 285 && !g.airborne && g.relayCharged;
  });
  await press(page, 'Digit3');
  await approach(page, 3, -3);
  await gatePassed(page, 3);
  const result = await getState(page), step = result.gates[2].lastProof;
  assert.equal(step.method, 'step');
  assert.equal(step.processor, result.processor.address);
  assert.equal(step.inputHex, '0x');
  assert.equal(step.outputHex, '0x01');
  assert.equal(result.latchStateHex, '0x01');
  assert.equal(step.consensus, '2/2');
  await approach(page, 4, 2.3);
  await gatePassed(page, 4);
  assert.equal((await getState(page)).gates[3].lastProof.outputHex, '0x03');
  await approach(page, 5);
  await page.waitForFunction(() => window.__GAME_QA__.getState().screen === 'victory');
  assert.equal((await getState(page)).gates[4].lastProof.outputHex, '0x08');
  await page.getByRole('dialog', { name: 'Fab X Core awake' }).waitFor();
  const calls = requests.filter(r => r.method === 'eth_call' && /^0x(934d06ea|e8281a1a)/.test(r.params[0].data));
  assert.equal(calls.length, 10);
  for (let i = 0; i < calls.length; i += 2) {
    assert.notEqual(calls[i].host, calls[i + 1].host);
    assert.deepEqual(calls[i].params, calls[i + 1].params);
    assert.match(calls[i].params[1], /^0x[0-9a-f]+$/);
  }
  console.log(`Live run: title, chip #173 and #1, W/A carve, relay jump, five 2/2 proofs, victory. NOT ${gate1.outputHex} @ ${gate1.blockNumber}; step ${step.outputHex}, latch ${step.nextStateHex} @ ${step.blockNumber}.`);

  await page.getByRole('button', { name: 'PLAY AGAIN' }).click();
  await page.getByTestId('rpc-toggle').click();
  await page.waitForFunction(() => window.__GAME_QA__.getState().rpcCut);
  const cutCount = requests.length;
  await press(page, 'Digit2');
  await approach(page, 1);
  await page.waitForFunction(() => window.__GAME_QA__.getState().lastProof?.error?.includes('X LAYER RPC OFFLINE'));
  assert.equal((await getState(page)).receipt.length, 0);
  assert.equal((await getState(page)).gatesCleared, 0);
  assert.equal(requests.length, cutCount);

  await page.getByTestId('rpc-toggle').click();
  const fallback = url => url.hostname === 'xlayerrpc.okx.com';
  let fault = 'rate';
  await page.route(fallback, async route => {
    const request = route.request();
    const body = request.method() === 'POST' && request.postDataJSON();
    if (body?.method !== 'eth_call' || !body.params[0].data.startsWith('0x934d06ea')) return route.continue();
    const headers = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (fault === 'rate') return route.fulfill({ status: 429, headers, body: '{}' });
    const output = `0x${(32).toString(16).padStart(64, '0')}${'1'.padStart(64, '0')}${'00'.padEnd(64, '0')}`;
    return route.fulfill({ headers, json: { jsonrpc: '2.0', id: body.id, result: output } });
  });
  const partial = await trigger(page, 1);
  assert.equal(partial.passed, true, partial.error);
  assert.equal(partial.consensus, '1/2');
  fault = 'mismatch';
  const mismatch = await trigger(page, 2);
  assert.equal(mismatch.passed, false);
  assert.equal(mismatch.error, 'RPC CONSENSUS MISMATCH · CIRCUIT UNVERIFIED');
  assert.equal((await getState(page)).receipt.length, 1);
  await page.unroute(fallback);

  let releaseHeld, pairSeen;
  const held = new Promise(resolve => { releaseHeld = resolve; });
  const bothStarted = new Promise(resolve => { pairSeen = resolve; });
  let pending = 0;
  const operator = url => host.test(url.hostname);
  await page.route(operator, async route => {
    const request = route.request();
    const body = request.method() === 'POST' && request.postDataJSON();
    if (body?.method !== 'eth_call' || !body.params[0].data.startsWith('0x934d06ea')) return route.continue();
    if (++pending === 2) pairSeen();
    await held;
    await route.abort().catch(() => {});
  });
  await page.evaluate(() => { void window.__GAME_QA__.triggerGate(2); });
  try {
    await Promise.race([bothStarted, page.waitForTimeout(3000).then(() => { throw new Error('Both operators did not start'); })]);
    await page.getByTestId('rpc-toggle').click();
    await page.waitForFunction(() => window.__GAME_QA__.getState().lastProof?.error?.includes('OFFLINE'));
    assert.equal((await getState(page)).evaluating, false);
    assert.equal((await getState(page)).receipt.length, 1);
  } finally { releaseHeld(); }
  await page.unroute(operator);
  console.log('Consensus faults: 429 degrades to 1/2; disagreement fails closed; Cut blocks new requests and cancels a two-operator scan.');

  await page.getByTestId('rpc-toggle').click();
  await page.getByRole('button', { name: 'CHIPS' }).click();
  await page.locator('[data-chip-id]').fill('200');
  await page.getByRole('button', { name: 'LOAD CHIP' }).click();
  await page.waitForFunction(() => window.__GAME_QA__.getState().processor.id === 200);
  await page.getByTestId('play').click();
  for (const [phase, input] of [['Digit2', '0x0100'], ['Digit1', '0x0300'], ['Digit3', '0x0200']]) {
    await press(page, phase);
    const proof = await trigger(page, 3);
    assert.equal(proof.passed, false);
    assert.equal(proof.inputHex, input);
    assert.equal(proof.outputHex, '0x0000');
  }
  assert.equal((await getState(page)).gates[2].relayBypass, true);
  const reroute = await trigger(page, 3);
  assert.equal(reroute.passed, true, reroute.error);
  assert.equal(reroute.outputHex, '0x01');
  assert.match(reroute.gateLabel, /XOR BYPASS/);
  assert.notEqual(reroute.processor, (await getState(page)).processor.address);
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log('Chip #200: three genuine 16-bit zero outputs bounce; explicit CLOCK bypass uses a distinct live contract.');
  await page.close();

  const touch = await session({ width: 760, height: 400 }, true);
  const url = new URL(base); url.searchParams.set('rpc', 'off'); url.searchParams.set('touch', '1');
  await touch.page.goto(url.href);
  await touch.page.getByTestId('play').tap();
  await touch.page.locator('[data-phase="GROUND"]').tap();
  assert.equal((await getState(touch.page)).phase, 'GROUND');
  const rect = await touch.page.locator('[data-stick]').boundingBox();
  assert.ok(rect);
  await touch.page.mouse.move(rect.x + rect.width * 0.18, rect.y + rect.height * 0.5);
  await touch.page.mouse.down();
  await touch.page.waitForFunction(() => window.__GAME_QA__.getState().lateral < -1);
  await touch.page.mouse.up();
  await touch.page.locator('[data-jump]').tap();
  await touch.page.waitForFunction(() => window.__GAME_QA__.getState().airborne);
  assert.match((await trigger(touch.page, 1)).error, /X LAYER RPC OFFLINE/);
  assert.equal(touch.requests.length, 0);
  assert.deepEqual(touch.errors, []);
  assert.deepEqual(touch.external, []);
  console.log('Touch: phase button, joystick carve, Jump and initial rpc=off passed.');
} finally { await browser.close(); }