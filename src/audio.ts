import { formToPhase, type PlayerForm, type PlayerPhase } from './types';

type Sound = 'jump' | 'doubleJump' | 'mantle' | 'slam' | 'land' | 'spring' | 'splash' | 'lever' | 'break' | 'relay' | 'unlock' | 'fail' | 'core' | 'stageClear'
  | 'boost' | 'phaseDash' | 'laserHit';
const pentatonic = [392, 440, 494, 587, 659, 784, 880, 988];
const MIN_GAIN = 0.0001;
let context: AudioContext | undefined;
let master: GainNode | undefined;
let motor: { tone: OscillatorNode; gain: GainNode; filter: BiquadFilterNode } | undefined;
let noise: AudioBuffer | undefined;
let muted = false;

export function unlockAudio() {
  try {
    if (!context) {
      const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) return;
      context = new Audio();
      master = context.createGain();
      master.gain.value = muted ? MIN_GAIN : 0.55;
      master.connect(context.destination);
      const tone = context.createOscillator(), gain = context.createGain(), filter = context.createBiquadFilter();
      tone.type = 'triangle';
      tone.frequency.value = 54;
      filter.type = 'lowpass';
      filter.frequency.value = 210;
      gain.gain.value = MIN_GAIN;
      tone.connect(filter).connect(gain).connect(master);
      tone.start();
      motor = { tone, gain, filter };
      noise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.45), context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (context.state === 'suspended') void context.resume().catch(() => {});
  } catch { /* Audio is optional; unsupported devices can still play. */ }
}
export function setMuted(value: boolean) {
  muted = value;
  if (context && master) master.gain.setTargetAtTime(muted ? MIN_GAIN : 0.55, context.currentTime, 0.03);
}
export function isMuted() { return muted; }

export function updateHoverHum(speed: number, phase: PlayerPhase, active = true) {
  if (!context || !motor || context.state !== 'running') return;
  const now = context.currentTime, speedRatio = Math.min(1, speed / 44);
  const base = phase === 'GROUND' ? 40 : phase === 'SIGNAL' ? 60 : 78;
  motor.tone.frequency.setTargetAtTime(base + speedRatio * 37, now, 0.1);
  motor.filter.frequency.setTargetAtTime(180 + speedRatio * 310, now, 0.1);
  motor.gain.gain.setTargetAtTime(active ? 0.012 + speedRatio * 0.033 : MIN_GAIN, now, 0.11);
}

function tone(freq: number, end: number, length: number, volume: number, type: OscillatorType = 'sine', delay = 0, attack = 0.009) {
  if (!context || !master || context.state === 'closed' || muted) return;
  const at = context.currentTime + delay;
  const osc = context.createOscillator(), gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  osc.frequency.exponentialRampToValueAtTime(end, at + length);
  gain.gain.setValueAtTime(MIN_GAIN, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + attack);
  gain.gain.exponentialRampToValueAtTime(MIN_GAIN, at + length);
  osc.connect(gain).connect(master);
  osc.start(at);
  osc.stop(at + length + 0.01);
}
function breath(startHz: number, endHz: number, length: number, volume: number, type: BiquadFilterType) {
  if (!context || !master || !noise || context.state === 'closed' || muted) return;
  const at = context.currentTime;
  const src = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
  src.buffer = noise;
  filter.type = type;
  filter.frequency.setValueAtTime(startHz, at);
  filter.frequency.exponentialRampToValueAtTime(endHz, at + length);
  gain.gain.setValueAtTime(MIN_GAIN, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.018);
  gain.gain.exponentialRampToValueAtTime(MIN_GAIN, at + length);
  src.connect(filter).connect(gain).connect(master);
  src.start(at);
  src.stop(at + length);
}

export function playOrb(combo: number) {
  const f = pentatonic[Math.max(0, Math.min(pentatonic.length - 1, combo - 1))];
  tone(f, f, 0.17, 0.12, 'triangle', 0, 0.004);
  tone(f * 2, f * 2, 0.1, 0.05, 'sine', 0.028);
}
export function playMorph(phase: PlayerPhase) {
  breath(650, 1900, 0.092, 0.04, 'bandpass');
  if (phase === 'GROUND') tone(164, 85, 0.12, 0.10, 'triangle');
  if (phase === 'SIGNAL') tone(460, 710, 0.11, 0.07, 'triangle');
  if (phase === 'CLOCK') {
    tone(520, 540, 0.068, 0.07, 'square');
    tone(760, 780, 0.095, 0.065, 'triangle', 0.06);
  }
}
export function playFormShift(form: PlayerForm) {
  if (form !== 'FLOW') { playMorph(formToPhase(form)); return; }
  breath(2350, 480, .16, .075, 'bandpass');
  tone(380, 185, .14, .075, 'sine');
}
export function playSound(sound: Sound) {
  switch (sound) {
    case 'jump':
      breath(400, 2550, 0.25, 0.12, 'bandpass');
      tone(140, 290, 0.19, 0.055, 'sine');
      break;
    case 'doubleJump':
      breath(620, 3200, .2, .11, 'bandpass');
      tone(330, 620, .14, .09, 'triangle');
      tone(520, 920, .13, .065, 'sine', .035);
      break;
    case 'mantle':
      breath(420, 1200, .08, .06, 'bandpass');
      tone(210, 340, .09, .07, 'triangle');
      break;
    case 'slam':
      breath(480, 74, 0.29, 0.20, 'lowpass');
      tone(100, 31, 0.32, 0.32, 'sine');
      break;
    case 'land':
      breath(580, 130, .095, .09, 'lowpass');
      tone(119, 48, .105, .13, 'sine');
      break;
    case 'splash':
      breath(2150, 180, .36, .22, 'bandpass');
      tone(490, 110, .19, .065, 'sine', .04);
      tone(290, 95, .22, .055, 'sine', .12);
      break;
    case 'lever':
      breath(1450, 290, .12, .09, 'bandpass');
      tone(220, 98, .13, .14, 'triangle');
      tone(342, 310, .12, .075, 'triangle', .085);
      break;
    case 'break':
      breath(5400, 670, .34, .2, 'bandpass');
      [1220, 1640, 930].forEach((f, i) => tone(f, f * .71, .13 + i * .034, .065, 'triangle', i * .028, .004));
      break;
    case 'relay':
      [440, 660, 880].forEach((f, i) => tone(f, f * 1.03, .23, .105, 'triangle', i * .055));
      break;
    case 'stageClear':
      [349.23, 440, 523.25, 698.46].forEach((f, i) => tone(f, f, .32 + i * .04, .079, 'triangle', .13 + i * .071));
      break;
    case 'spring':
    case 'boost':
      breath(280, 3150, 0.43, 0.12, 'bandpass');
      tone(270, 850, 0.28, 0.12, 'triangle');
      tone(880, 950, 0.46, 0.11, 'sine', 0.10);
      break;
    case 'unlock':
      breath(2400, 620, 0.22, 0.13, 'bandpass');
      [196, 293.66, 392].forEach(f => tone(f, f, 0.32, 0.105, 'triangle'));
      [246.94, 369.99, 493.88, 739.99].forEach(f => tone(f, f, 0.44, 0.08, 'triangle', 0.11));
      break;
    case 'phaseDash':
      tone(660, 1240, 0.15, 0.11, 'triangle');
      tone(1180, 1830, 0.14, 0.07, 'sine', 0.04);
      break;
    case 'laserHit':
      breath(1720, 155, 0.17, 0.15, 'bandpass');
      tone(175, 90, 0.15, 0.08, 'triangle');
      break;
    case 'fail':
      tone(107, 75, 0.25, 0.12, 'sawtooth');
      tone(142, 98, 0.19, 0.06, 'triangle', 0.035);
      break;
    case 'core':
      [196, 293.66, 392, 493.88, 587.33, 783.99].forEach((f, i) => {
        tone(f, f, 0.82 + i * 0.058, i < 2 ? 0.14 : 0.095, i < 3 ? 'triangle' : 'sine', i * 0.038, 0.075);
      });
      break;
  }
}
