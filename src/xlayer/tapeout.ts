import { PHASES, type CircuitProofRecord, type GateLane, type GateSpec, type PlayerPhase, type ProcessorMeta } from '../types';

export const CHAIN_ID = 196;
export const PRIMARY_RPC = 'https://rpc.xlayer.tech';
export const FALLBACK_RPC = 'https://xlayerrpc.okx.com';
export const FABX_FACTORY = '0x82935793a854fA2F2e8A9d2B3F17BbfBf81D6C05';
export const FABX_CPU0 = '0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C';
export const TAPEOUT_FACTORY = '0x1f09daefa827f02cbb40967cc91b259763760761';
export const PROCESSOR_COUNT = 495;
const XOR = '0x839bdD6fa7A66416A609A735e11DE5411B98574e';
const RPC_URLS = [PRIMARY_RPC, FALLBACK_RPC] as const;
const SELECTOR = { cpuAt: '0x4bc7cbbd', name: '0x06fdde03', info: '0x084d60f1', eval: '0x934d06ea', step: '0xe8281a1a' };
const accents = ['#b9ff39', '#ffcf73', '#66fbd8', '#f4a5ff', '#94c8ff'];
const featured = (id: number | 'fabx', name: string, address: string, inputs: number, outputs: number, latches: number, gates: number): ProcessorMeta => ({
  id, name, address, inputs, outputs, latches, gates, label: id === 'fabx' ? 'FAB X · REFBENCH' : `TAPEOUT #${id} · ${name}`,
  accentColor: id === 'fabx' ? accents[0] : accents[id % accents.length], isLiveLoaded: false,
});
export const FEATURED_PROCESSORS: ProcessorMeta[] = [
  featured('fabx', 'RefBench', FABX_CPU0, 4, 4, 0, 62),
  featured(1, 'My4004', '0x0565EA48CA41Ae559d8d491dbb0a9ec945DB551b', 0, 1, 2, 10),
  featured(4, 'RTX', '0x68f65046fDEab90d8dB376C27B5E6AE159d240cc', 2, 1, 0, 3),
  featured(10, 'XDOG', '0x5CA58d1ee9BABf7C716E55a37A6f2e780250a1ba', 0, 1, 2, 10),
  featured(2, 'Xehemoth', '0xE0EF4FffD869cBD24b2F83E6d2d83109937E05ff', 2, 1, 0, 3),
  featured(494, 'Afterlight', '0xeb8fd696dB3659713FDfcd582D676ecFac688fc1', 1, 1, 0, 1),
];

export class XLayerRpcOfflineError extends Error {
  constructor() {
    super('X LAYER RPC OFFLINE · CIRCUIT UNVERIFIED');
    this.name = 'XLayerRpcOfflineError';
  }
}
class TransportError extends Error {}
class RpcRejectedError extends Error {
  constructor(method: string, readonly code: number | undefined, readonly reason: string) {
    super(`X LAYER RPC REJECTED ${method} (${code ?? 'unknown'})`);
  }
  get noCircuit() { return /\bno circuit\b/i.test(this.reason) && (this.code === 3 || this.code === -32000); }
}
let rpcCut = typeof location !== 'undefined' && new URLSearchParams(location.search).get('rpc') === 'off';
let epoch = 0, callId = 0;
const activeRequests = new Set<AbortController>();
const verifiedEndpoints = new Set<string>();
const verifyingEndpoints = new Map<string, Promise<void>>();
const processorCache = new Map<ProcessorMeta['id'], ProcessorMeta>();
const processorJobs = new Map<ProcessorMeta['id'], Promise<ProcessorMeta>>();
interface BlockPin { number: number; tag: string; time: number }
let lastPin: BlockPin | undefined;
let pinJob: Promise<BlockPin> | undefined;

export function getRpcCut() { return rpcCut; }
export function setRpcCut(cut: boolean) {
  if (rpcCut === cut) return;
  rpcCut = cut;
  epoch++;
  for (const controller of activeRequests) controller.abort();
  activeRequests.clear();
  verifyingEndpoints.clear();
  processorJobs.clear();
  lastPin = pinJob = undefined;
}
function assertOnline(token: number) {
  if (rpcCut || token !== epoch) throw new XLayerRpcOfflineError();
}
async function request(url: string, method: string, params: unknown[], token: number): Promise<string> {
  assertOnline(token);
  const id = ++callId, controller = new AbortController();
  activeRequests.add(controller);
  const timeout = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    }).catch(() => {
      assertOnline(token);
      throw new TransportError('X LAYER RPC UNREACHABLE OR TIMED OUT');
    });
    assertOnline(token);
    if ([408, 429, 502, 503, 504].includes(response.status)) throw new TransportError(`X LAYER RPC TEMPORARILY UNAVAILABLE (${response.status})`);
    if (!response.ok) throw new Error(`X LAYER RPC HTTP ${response.status}`);
    const text = await response.text().catch(() => {
      assertOnline(token);
      throw new TransportError('X LAYER RPC RESPONSE INTERRUPTED');
    });
    assertOnline(token);
    let body: { jsonrpc?: string; id?: number; result?: unknown; error?: { code?: number; message?: unknown } };
    try { body = JSON.parse(text); } catch { throw new Error('INVALID X LAYER RPC JSON'); }
    if (body?.id !== id || body.jsonrpc !== '2.0') throw new Error('INVALID X LAYER RPC RESPONSE');
    if (body.error) {
      const message = String(body.error.message ?? '');
      if (body.error.code === 429 || body.error.code === -32005 || /rate limit|too many requests|timed?\s*out|header not found|block not found/i.test(message)) {
        throw new TransportError(`X LAYER RPC TEMPORARILY UNAVAILABLE (${body.error.code})`);
      }
      throw new RpcRejectedError(method, body.error.code, message);
    }
    if (typeof body.result !== 'string') throw new Error('INVALID X LAYER RPC RESULT');
    return body.result;
  } finally {
    clearTimeout(timeout);
    activeRequests.delete(controller);
  }
}
function forget<K, V>(map: Map<K, Promise<V>>, key: K, job: Promise<V>) {
  const cleanup = () => { if (map.get(key) === job) map.delete(key); };
  void job.then(cleanup, cleanup);
  return job;
}
function readChain(url: string, token: number): Promise<void> {
  assertOnline(token);
  if (verifiedEndpoints.has(url)) return Promise.resolve();
  const known = verifyingEndpoints.get(url);
  if (known) return known;
  const job = request(url, 'eth_chainId', [], token).then(value => {
    assertOnline(token);
    if (!/^0x[\da-f]+$/i.test(value) || Number(value) !== CHAIN_ID) throw new Error('WRONG NETWORK · EXPECTED X LAYER #196');
    verifiedEndpoints.add(url);
  });
  verifyingEndpoints.set(url, job);
  return forget(verifyingEndpoints, url, job);
}
async function ethCall(url: string, to: string, data: string, tag: string, token: number) {
  await readChain(url, token);
  return request(url, 'eth_call', [{ to, data }, tag], token);
}
async function metadataCall(to: string, data: string, token: number) {
  try { return await ethCall(PRIMARY_RPC, to, data, 'latest', token); }
  catch (error) {
    assertOnline(token);
    if (!(error instanceof TransportError)) throw error;
    return ethCall(FALLBACK_RPC, to, data, 'latest', token);
  }
}
/** A single tag shared by both operators, no newer than either reported head. */
function pinnedBlock(token: number): Promise<BlockPin> {
  assertOnline(token);
  if (lastPin && performance.now() - lastPin.time <= 8_000) return Promise.resolve(lastPin);
  if (pinJob) return pinJob;
  const job = Promise.allSettled(RPC_URLS.map(async url => {
    await readChain(url, token);
    const value = await request(url, 'eth_blockNumber', [], token);
    const number = /^0x[\da-f]+$/i.test(value) ? Number(value) : NaN;
    if (!Number.isSafeInteger(number) || number <= 0) throw new Error('INVALID X LAYER BLOCK');
    return number;
  })).then(results => {
    assertOnline(token);
    const heads = collectSuccessful(results);
    const number = Math.min(...heads.map(item => item.value));
    return lastPin = { number, tag: `0x${number.toString(16)}`, time: performance.now() };
  });
  pinJob = job;
  const cleanup = () => { if (pinJob === job) pinJob = undefined; };
  void job.then(cleanup, cleanup);
  return job;
}
function collectSuccessful<T>(results: PromiseSettledResult<T>[]) {
  const values: { value: T; url: string }[] = [];
  let transient: unknown;
  results.forEach((result, i) => {
    if (result.status === 'fulfilled') values.push({ value: result.value, url: RPC_URLS[i] });
    else if (result.reason instanceof TransportError) transient = result.reason;
    else throw result.reason;
  });
  if (!values.length) throw transient ?? new Error('NO X LAYER RPC OPERATORS AVAILABLE');
  return values;
}
export async function fetchBlockNumber() { return (await pinnedBlock(epoch)).number; }

const word = (n: number) => n.toString(16).padStart(64, '0');
function circuitWord(n: number) {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('INVALID CIRCUIT ID');
  return word(n);
}
function dynamicBytes(value: string) {
  if (!/^0x(?:[\da-f]{2})*$/i.test(value)) throw new Error('INVALID CIRCUIT BYTES');
  const bytes = value.slice(2).toLowerCase();
  return word(bytes.length / 2) + bytes.padEnd(Math.ceil(bytes.length / 64) * 64, '0');
}
export function encodeEval(circuitId: number, inputHex: string) {
  return SELECTOR.eval + circuitWord(circuitId) + word(64) + dynamicBytes(inputHex);
}
export function encodeStep(circuitId: number, inputHex: string, stateHex: string) {
  const input = dynamicBytes(inputHex);
  return SELECTOR.step + circuitWord(circuitId) + word(96) + word(96 + input.length / 2) + input + dynamicBytes(stateHex);
}
function abiBody(value: string) {
  if (!/^0x(?:[\da-f]{64})+$/i.test(value)) throw new Error('INVALID ABI WORDS');
  return value.slice(2).toLowerCase();
}
function readWord(body: string, offset: number) {
  const end = offset * 2 + 64;
  if (end > body.length) throw new Error('TRUNCATED ABI WORD');
  const n = Number(BigInt(`0x${body.slice(offset * 2, end)}`));
  if (!Number.isSafeInteger(n)) throw new Error('INVALID ABI WORD RANGE');
  return n;
}
function readBytes(body: string, offset: number) {
  const length = readWord(body, offset);
  if (length > body.length / 2 - offset - 32) throw new Error('INVALID ABI BYTE LENGTH');
  const start = (offset + 32) * 2, end = start + length * 2;
  const next = offset + 32 + Math.ceil(length / 32) * 32;
  if (next * 2 > body.length || !/^0*$/.test(body.slice(end, next * 2))) throw new Error('INVALID ABI BYTE PADDING');
  return { hex: `0x${body.slice(start, end)}`, next };
}
export function decodeEval(value: string) {
  const body = abiBody(value);
  if (readWord(body, 0) !== 32) throw new Error('INVALID EVAL BYTES OFFSET');
  const output = readBytes(body, 32);
  if (output.next * 2 !== body.length) throw new Error('TRAILING EVAL BYTES');
  return output.hex;
}
export function decodeStep(value: string) {
  const body = abiBody(value);
  if (readWord(body, 0) !== 64) throw new Error('INVALID STEP OUTPUT OFFSET');
  const output = readBytes(body, 64);
  if (readWord(body, 32) !== output.next) throw new Error('INVALID STEP STATE OFFSET');
  const state = readBytes(body, output.next);
  if (state.next * 2 !== body.length) throw new Error('TRAILING STEP BYTES');
  return { outputHex: output.hex, nextStateHex: state.hex };
}
function parseInfo(value: string) {
  const body = abiBody(value);
  if (body.length !== 256) throw new Error('INVALID PROCESSOR CIRCUIT INFO');
  return { inputs: readWord(body, 0), outputs: readWord(body, 32), latches: readWord(body, 64), gates: readWord(body, 96) };
}
export async function loadProcessor(id: ProcessorMeta['id']): Promise<ProcessorMeta> {
  const token = epoch;
  assertOnline(token);
  if (id !== 'fabx' && (!Number.isInteger(id) || id < 0 || id >= PROCESSOR_COUNT)) throw new Error('UNKNOWN TAPEOUT PROCESSOR · ENTER 0–494');
  const cached = processorCache.get(id);
  if (cached) return { ...cached };
  const pending = processorJobs.get(id);
  if (pending) return { ...await pending };
  const job = (async () => {
    let address = FABX_CPU0;
    if (id !== 'fabx') {
      const raw = await metadataCall(TAPEOUT_FACTORY, SELECTOR.cpuAt + word(id), token);
      if (!/^0x0{24}[\da-f]{40}$/i.test(raw)) throw new Error('INVALID FACTORY ADDRESS WORD');
      address = `0x${raw.slice(26)}`;
      if (/^0x0+$/.test(address)) throw new Error('TAPEOUT PROCESSOR ADDRESS IS ZERO');
    }
    const [rawName, circuit1, core] = await Promise.all([
      metadataCall(address, SELECTOR.name, token), metadataCall(address, SELECTOR.info + word(1), token).catch(error => {
        // A factory address can be live without a programmed first circuit (e.g. #173).
        if (id !== 'fabx' && error instanceof RpcRejectedError && error.noCircuit) return null;
        throw error;
      }), id === 'fabx' ? metadataCall(address, SELECTOR.info + word(12), token) : undefined,
    ]);
    assertOnline(token);
    const nameBytes = decodeEval(rawName).slice(2).match(/../g) ?? [];
    const name = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(nameBytes, x => parseInt(x, 16))).trim();
    const info = circuit1 ? parseInfo(circuit1) : { inputs: 0, outputs: 0, latches: 0, gates: 0 };
    // RefBench's card represents its flagship ALU, not the tutorial NOT circuit.
    const { inputs, outputs, latches, gates } = core ? parseInfo(core) : info;
    const meta = { ...featured(id, name || `Processor ${id}`, address, inputs, outputs, latches, gates),
      isLiveLoaded: true, circuit1Available: circuit1 !== null };
    processorCache.set(id, meta);
    return meta;
  })();
  processorJobs.set(id, job);
  return { ...await forget(processorJobs, id, job) };
}

export interface GateCall { inputHex: string; stateHex?: string; multiplier: number; hint?: string }
export async function verifyCircuitGate(gate: GateSpec, call: GateCall): Promise<CircuitProofRecord> {
  const token = epoch, started = performance.now();
  assertOnline(token);
  const { inputHex, stateHex, multiplier, hint } = call;
  const data = gate.method === 'step' ? encodeStep(gate.circuitId, inputHex, stateHex ?? '0x') : encodeEval(gate.circuitId, inputHex);
  const block = await pinnedBlock(token);
  const results = await Promise.allSettled(RPC_URLS.map(async url => {
    const result = await ethCall(url, gate.processor, data, block.tag, token);
    return gate.method === 'step' ? decodeStep(result) : { outputHex: decodeEval(result), nextStateHex: undefined };
  }));
  assertOnline(token);
  const operators = collectSuccessful(results);
  const [{ value: { outputHex, nextStateHex } }] = operators;
  if (operators.some(({ value }) => value.outputHex !== outputHex || value.nextStateHex !== nextStateHex)) {
    throw new Error('RPC CONSENSUS MISMATCH · CIRCUIT UNVERIFIED');
  }
  const passed = /[1-9a-f]/.test(outputHex.slice(2));
  return {
    gateIndex: gate.index, zoneName: gate.name, gateLabel: gate.title, method: gate.method, processorName: gate.processorName,
    processor: gate.processor, circuitId: gate.circuitId, inputHex, outputHex, stateHex, nextStateHex, passed,
    multiplier: passed ? multiplier : 1, blockNumber: block.number, latencyMs: Math.round(performance.now() - started),
    consensus: operators.length === 2 ? '2/2' : '1/2', rpcUrls: operators.map(({ url }) => url), timestamp: Date.now(), hint: passed ? undefined : hint,
  };
}

const lane = (offset: number, phase: PlayerPhase, tag: string, isCorrect = false, width = 4.2): GateLane =>
  ({ offset, phase, tag, isCorrect, width, bitLabel: PHASES[phase].bit });
export const hasFeaturedTruthTable = (p: ProcessorMeta) => [2, 4, 494].some(id => id === p.id);
export const usesRelayXor = (p: ProcessorMeta) => p.circuit1Available === false || p.id === 'fabx' || (p.latches === 0 && (p.id === 0 || p.name === 'OnlyTestXLayer'));
export function relayBypassGate(gate: GateSpec): GateSpec {
  return { ...gate, method: 'eval', processor: XOR, processorName: 'TAPEOUT XOR', circuitId: 1, gatesCount: 4, title: '03 · TAPEOUT XOR BYPASS' };
}
export function buildCourseGates(processor: ProcessorMeta): GateSpec[] {
  const gate = (index: number, s: number, name: string, title: string, circuitId: number, gatesCount: number, lanes: GateLane[],
    target = { address: FABX_CPU0, name: 'FABX' }, method: GateSpec['method'] = 'eval', subtitle = `${target.name.toUpperCase()} #${circuitId} · ${gatesCount} GATES`): GateSpec =>
    ({ index, s, name, title, circuitId, gatesCount, lanes, processor: target.address, processorName: target.name, method, subtitle, passed: false, blockedAt: 0 });
  const liveTitle = `03 · ${processor.name.toUpperCase()} LIVE`;
  const liveA = processor.inputs >= 2 ? '01' : '00', liveB = processor.inputs >= 2 ? '03' : '01';
  const liveGate = processor.latches > 0 ? gate(3, 310, 'COPPER SAILS', liveTitle, 1, processor.gates, [
    lane(-3, 'GROUND', 'NEEDS CLOCK ||', false, 2.7), lane(0, 'CLOCK', 'STEP() · LATCH ADVANCE', true, 3.3), lane(3, 'SIGNAL', 'NEEDS CLOCK ||', false, 2.7),
  ], processor, 'step') : usesRelayXor(processor) ? gate(3, 310, 'COPPER SAILS', processor.circuit1Available === false ? '03 · TAPEOUT XOR BYPASS' : '03 · TAPEOUT XOR LIVE', 1, 4, [
    lane(-2.4, 'GROUND', '0x02 → 0x01 · PASS', true), lane(2.4, 'SIGNAL', '0x03 → 0x00 · BLOCKED'),
  ], { address: XOR, name: 'TAPEOUT' }, 'eval', processor.circuit1Available === false ? 'SELECTED CHIP HAS NO CIRCUIT #1' : 'TAPEOUT #1 · 4 GATES') : gate(3, 310, 'COPPER SAILS', liveTitle, 1, processor.gates, [
    lane(-2.4, 'GROUND', hasFeaturedTruthTable(processor) ? `0x${liveA} → 0x01 · PASS` : `IN ${processor.inputs ? `0x${liveA}` : '0x'} · TRY GROUND`, true),
    lane(2.4, 'SIGNAL', hasFeaturedTruthTable(processor) ? `0x${liveB} → 0x00 · BLOCKED` : `IN ${processor.inputs ? `0x${liveB}` : '0x'} · TRY SIGNAL`),
  ], processor);
  return [
    gate(1, 90, 'BUS TERRACE', '01 · NOT INVERTER', 1, 3, [lane(-2.4, 'GROUND', '0x00 → 0x01 · PASS', true), lane(2.4, 'SIGNAL', '0x01 → 0x00 · BLOCKED')]),
    gate(2, 195, 'WAFER REEF', '02 · NAND BUS', 2, 3, [lane(-2.4, 'SIGNAL', '0x03 → 0x00 · BLOCKED'), lane(2.4, 'GROUND', '0x01 → 0x01 · PASS', true)]),
    liveGate,
    gate(4, 425, 'X YARD', '04 · MULTI-BIT ADDER', 18, 13, [lane(-2.4, 'GROUND', '0x00 → 0x00 · BLOCKED'), lane(2.4, 'SIGNAL', '0x07 → 0x03 · ×3 SCORE', true)]),
    gate(5, 535, 'FAB X CORE', '05 · 62-GATE ALU · FAB X CORE', 12, 62, [lane(0, 'CLOCK', 'ANY PHASE · 0x08 CORE AWAKE', true, 9)]),
  ];
}

/** Position can earn a style bonus, but only the player's phase selects the actual call. */
export function courseGateCall(gate: GateSpec, processor: ProcessorMeta, phase: PlayerPhase, bus: number, latch: string, relayCharged: boolean): GateCall | null {
  let inputHex = '0x', multiplier = 1, hint: string | undefined;
  switch (gate.index) {
    case 1: inputHex = phase === 'GROUND' ? '0x00' : '0x01'; hint = 'SWITCH TO GROUND (2)'; break;
    case 2: inputHex = phase === 'GROUND' ? '0x01' : '0x03'; hint = 'SWITCH TO GROUND (2)'; break;
    case 3: {
      if (gate.method === 'step' && phase !== 'CLOCK') return null;
      if (usesRelayXor(processor)) {
        inputHex = `0x0${(relayCharged ? 2 : 0) | Number(phase !== 'GROUND')}`;
        hint = relayCharged ? 'SWITCH TO GROUND (2)' : 'RELAY NOT CHARGED · RIDE THROUGH THE JUMP RING';
      } else {
        const value = gate.method === 'step' ? bus : processor.inputs >= 2 ? (phase === 'GROUND' ? 1 : phase === 'CLOCK' ? 2 : 3) : Number(phase !== 'GROUND');
        const size = Math.ceil(processor.inputs / 8);
        if (size > 0) {
          const bits = value & ((1 << Math.min(4, processor.inputs)) - 1);
          inputHex = `0x${bits.toString(16).padStart(2, '0')}${'00'.repeat(size - 1)}`;
        }
        hint = gate.method === 'step' ? 'LATCH ADVANCED · RIDE THROUGH IN CLOCK AGAIN' : hasFeaturedTruthTable(processor) ? 'SWITCH TO GROUND (2)' : 'TRY ANOTHER PHASE FOR A DIFFERENT INPUT';
      }
      break;
    }
    case 4: inputHex = phase === 'GROUND' ? '0x00' : '0x07'; multiplier = 3; hint = 'SWITCH TO SIGNAL (1) OR CLOCK (3)'; break;
    case 5: inputHex = bus & 1 ? '0x03' : '0x0a'; break;
  }
  return { inputHex, stateHex: gate.method === 'step' ? latch : undefined, multiplier, hint };
}

export async function stampReceiptWithWallet(summaryText: string): Promise<string> {
  const provider = (window as Window & { ethereum?: { request(args: { method: string; params?: string[] }): Promise<unknown> } }).ethereum;
  if (!provider) throw new Error('NO WALLET DETECTED');
  const accounts = await provider.request({ method: 'eth_requestAccounts' });
  const address = Array.isArray(accounts) ? accounts[0] : null;
  if (typeof address !== 'string') throw new Error('NO WALLET ACCOUNT');
  const message = `0x${Array.from(new TextEncoder().encode(summaryText), b => b.toString(16).padStart(2, '0')).join('')}`;
  const signature = await provider.request({ method: 'personal_sign', params: [message, address] });
  if (typeof signature !== 'string') throw new Error('WALLET DID NOT SIGN');
  return signature;
}
