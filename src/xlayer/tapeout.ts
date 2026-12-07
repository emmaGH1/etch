import type { CircuitEvalRecord, CircuitKey, CircuitZoneState, PlayerState } from '../types';

export const CHAIN_ID = 196;
export const PRIMARY_RPC = 'https://rpc.xlayer.tech';
export const FALLBACK_RPC = 'https://xlayerrpc.okx.com';
export const PROCESSORS = Object.freeze({
  FABX: '0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C',
  TAPEOUT: '0x839bdD6fa7A66416A609A735e11DE5411B98574e',
});

function circuit(zone: CircuitKey, id: string, label: string, gateName: string, processor: string, circuitId: number) {
  return Object.freeze({ zone, id, label, gateName, processor, circuitId }) satisfies Omit<CircuitZoneState, 'unlocked' | 'lastRecord'>;
}
export const CIRCUITS = Object.freeze({
  1: circuit(1, 'not', '01 · BUS TERRACE', 'NOT', PROCESSORS.FABX, 1),
  2: circuit(2, 'nand', '02 · WAFER REEF', 'NAND', PROCESSORS.FABX, 2),
  3: circuit(3, 'xor', '03 · COPPER SAILS', 'XOR', PROCESSORS.TAPEOUT, 1),
  4: circuit(4, 'and', '04 · X YARD', 'AND', PROCESSORS.FABX, 3),
  5: circuit(5, 'core', '05 · FAB X CORE', 'OR', PROCESSORS.FABX, 4),
});
export const CIRCUIT_KEYS = Object.freeze([1, 2, 3, 4, 5] as const);

export interface CircuitInputs {
  playerState: PlayerState;
  relayCharged: boolean;
  yardTermALatched: boolean;
  litCount: number;
}

export function circuitInput(zone: CircuitKey, state: CircuitInputs): { inputHex: string; hint?: string; blocked?: boolean } {
  const low = state.playerState === 'LOW';
  switch (zone) {
    case 1: return { inputHex: low ? '0x00' : '0x01', hint: low ? undefined : 'NOT(1)=0 · SWITCH TO LOW (0)' };
    case 2: return { inputHex: low ? '0x01' : '0x03', hint: low ? undefined : 'NAND(1,1)=0 · SLAM IN LOW (0)' };
    case 3: {
      const a = Number(state.relayCharged), b = Number(!low);
      return { inputHex: `0x0${(a << 1) | b}`, hint: a !== b ? undefined : a ? 'XOR(1,1)=0 · SWITCH TO LOW (0)' : 'DASH TAPERELAY GATE OR SWITCH HIGH (1)' };
    }
    case 4: {
      const a = Number(state.yardTermALatched), b = Number(state.playerState === 'HIGH');
      return { inputHex: `0x0${(a << 1) | b}`, hint: !a ? 'TAG RAMP TERMINAL A FIRST' : !b ? 'AND NEEDS HIGH (1)' : undefined };
    }
    case 5: return state.litCount === 4 ? { inputHex: '0x03' } : { inputHex: '0x', blocked: true, hint: 'LIGHT ALL FOUR BUS LINES FIRST' };
  }
}

export class XLayerRpcOfflineError extends Error {
  constructor() {
    super('X LAYER RPC OFFLINE · CIRCUIT UNVERIFIED');
    this.name = 'XLayerRpcOfflineError';
  }
}

let rpcCut = typeof location !== 'undefined' && new URLSearchParams(location.search).get('rpc') === 'off';
let generation = 0;
let inFlight: AbortController | undefined;
let tail: Promise<unknown> = Promise.resolve();
let nextRequestAt = 0;
let nextEvalAt = 0;
let id = 0;
let latestBlock: { number: number; tag: string; time: number } | null = null;
let liveRpc = PRIMARY_RPC;
let verifiedChainUrl: string | null = null;
let blockJob: Promise<number> | null = null;
const evalJobs = new Map<string, Promise<CircuitEvalRecord>>();

export function getRpcCut() { return rpcCut; }
export function getRpcUrl() { return liveRpc; }
export function setRpcCut(cut: boolean) {
  if (rpcCut === cut) return;
  rpcCut = cut;
  generation++;
  inFlight?.abort();
  latestBlock = null;
  verifiedChainUrl = null;
  blockJob = null;
  evalJobs.clear();
}

function assertOnline(epoch: number) {
  if (rpcCut || epoch !== generation) throw new XLayerRpcOfflineError();
}
function serial<T>(job: (epoch: number) => Promise<T>): Promise<T> {
  if (rpcCut) return Promise.reject(new XLayerRpcOfflineError());
  const epoch = generation;
  const work = tail.then(() => {
    assertOnline(epoch);
    return job(epoch);
  });
  tail = work.catch(() => {});
  return work;
}
async function waitUntil(time: number) {
  const delay = time - performance.now();
  if (delay > 0) await new Promise<void>(resolve => setTimeout(resolve, delay));
}

class RetryableTransportError extends Error {}
async function request(url: string, method: string, params: unknown[], epoch: number): Promise<string> {
  await waitUntil(nextRequestAt);
  assertOnline(epoch);
  // At most seven starts in any one-second window, including polls and retries.
  nextRequestAt = performance.now() + 160;
  const callId = ++id;
  const abort = new AbortController();
  inFlight = abort;
  const timeout = setTimeout(() => abort.abort(), 5000);
  try {
    const response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: abort.signal,
      body: JSON.stringify({ jsonrpc: '2.0', id: callId, method, params }),
    }).catch(() => {
      assertOnline(epoch);
      throw new RetryableTransportError('X LAYER RPC COULD NOT BE REACHED');
    });
    assertOnline(epoch);
    if (response.status === 429) throw new RetryableTransportError('X LAYER RPC RATE LIMITED');
    if (!response.ok) throw new Error(`X LAYER RPC HTTP ${response.status}`);
    const text = await response.text().catch(() => {
      assertOnline(epoch);
      throw new RetryableTransportError('X LAYER RPC RESPONSE INTERRUPTED');
    });
    assertOnline(epoch);
    const body = JSON.parse(text) as { id?: number; result?: unknown; error?: { code?: unknown } };
    if (body?.error) throw new Error(`X LAYER RPC REJECTED ${method} (${body.error.code ?? 'unknown'})`);
    if (body?.id !== callId || typeof body.result !== 'string') throw new Error('INVALID X LAYER RPC RESPONSE');
    return body.result;
  } finally {
    clearTimeout(timeout);
    if (inFlight === abort) inFlight = undefined;
  }
}
async function verifyChain(url: string, epoch: number): Promise<void> {
  if (verifiedChainUrl === url) return;
  const cid = await request(url, 'eth_chainId', [], epoch);
  assertOnline(epoch);
  const parsed = /^0x[\da-f]+$/i.test(cid) ? Number(cid) : NaN;
  if (parsed !== CHAIN_ID) throw new Error(`WRONG NETWORK · EXPECTED X LAYER #${CHAIN_ID}`);
  verifiedChainUrl = url;
}
async function rpc(method: string, params: unknown[], epoch: number) {
  let url = PRIMARY_RPC;
  let value: string;
  try {
    await verifyChain(url, epoch);
    value = await request(url, method, params, epoch);
  } catch (error) {
    assertOnline(epoch);
    if (!(error instanceof RetryableTransportError)) throw error;
    url = FALLBACK_RPC;
    await verifyChain(url, epoch);
    value = await request(url, method, params, epoch);
  }
  liveRpc = url;
  return { value, url };
}
async function readBlock(epoch: number) {
  const { value } = await rpc('eth_blockNumber', [], epoch);
  assertOnline(epoch);
  const number = /^0x[\da-f]+$/i.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(number) || number <= 70_000_000) throw new Error('INVALID X LAYER MAINNET BLOCK');
  latestBlock = { number, tag: `0x${number.toString(16)}`, time: performance.now() };
  return latestBlock;
}
export function fetchBlockNumber(): Promise<number> {
  if (rpcCut) return Promise.reject(new XLayerRpcOfflineError());
  if (blockJob) return blockJob;
  const work = serial(async epoch => (await readBlock(epoch)).number);
  blockJob = work;
  const clear = () => { if (blockJob === work) blockJob = null; };
  void work.then(clear, clear);
  return work;
}

export function encodeEval(circuitId: number, inputHex: string): string {
  if (!Number.isSafeInteger(circuitId) || circuitId < 0 || !/^0x[\da-f]{2}$/i.test(inputHex)) throw new Error('INVALID CIRCUIT INPUT');
  const word = (n: number) => n.toString(16).padStart(64, '0');
  return `0x934d06ea${word(circuitId)}${word(0x40)}${word(1)}${inputHex.slice(2).padEnd(64, '0')}`;
}

export function decodeEval(value: string): string {
  if (!/^0x[\da-f]+$/i.test(value) || (value.length - 2) % 64 !== 0 || value.length < 130 || BigInt(value.slice(0, 66)) !== 32n) {
    throw new Error('INVALID EVAL BYTES OFFSET');
  }
  const length = BigInt(`0x${value.slice(66, 130)}`);
  const paddedBytes = ((length + 31n) / 32n) * 32n;
  if (paddedBytes * 2n !== BigInt(value.length - 130)) throw new Error('INVALID EVAL BYTES LENGTH');
  const end = 130 + Number(length) * 2;
  if (!/^0*$/.test(value.slice(end))) throw new Error('INVALID EVAL BYTES PADDING');
  return `0x${value.slice(130, end).toLowerCase()}`;
}

export function evalCircuit(zone: CircuitKey, inputHex: string, hint?: string): Promise<CircuitEvalRecord> {
  if (rpcCut) return Promise.reject(new XLayerRpcOfflineError());
  const key = `${zone}:${inputHex}`;
  const pending = evalJobs.get(key);
  if (pending) return pending;
  const started = performance.now();
  const def = CIRCUITS[zone];
  const work = serial(async epoch => {
    const data = encodeEval(def.circuitId, inputHex);
    await waitUntil(nextEvalAt);
    assertOnline(epoch);
    nextEvalAt = performance.now() + 600;
    const block = latestBlock && performance.now() - latestBlock.time <= 5000 ? latestBlock : await readBlock(epoch);
    // Pin eth_call to the displayed block instead of labelling an unpinned latest call.
    const { value, url } = await rpc('eth_call', [{ to: def.processor, data }, block.tag], epoch);
    assertOnline(epoch);
    const outputHex = decodeEval(value);
    if (outputHex !== '0x00' && outputHex !== '0x01') throw new Error('UNEXPECTED CIRCUIT OUTPUT · CIRCUIT UNVERIFIED');
    const unlocked = outputHex === '0x01';
    return {
      zone, label: def.label, gateName: def.gateName, processor: def.processor, circuitId: def.circuitId,
      inputHex, outputHex, unlocked, blockNumber: block.number, latencyMs: Math.round(performance.now() - started),
      rpcUrl: url, hint: unlocked ? undefined : hint, timestamp: Date.now(),
    };
  });
  evalJobs.set(key, work);
  const clear = () => { if (evalJobs.get(key) === work) evalJobs.delete(key); };
  void work.then(clear, clear);
  return work;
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
