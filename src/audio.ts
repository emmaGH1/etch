import { formToPhase, type GameScreen, type PlayerForm, type PlayerPhase } from './types';

type Sound = 'jump' | 'doubleJump' | 'mantle' | 'slam' | 'land' | 'spring' | 'splash' | 'lever' | 'break' | 'relay' | 'unlock' | 'fail' | 'core' | 'stageClear'
  | 'boost' | 'phaseDash' | 'laserHit';
type MusicTrack = 'title' | 'stage1' | 'stage2' | 'stage3' | 'stage4' | 'stage5' | 'victory';
const pentatonic = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
const MIN_GAIN = 0.0001;
const MASTER_VOL = 0.90;
const MUSIC_VOL = 0.68;
const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

let context: AudioContext | undefined;
let compressor: DynamicsCompressorNode | undefined;
let master: GainNode | undefined;
let musicGain: GainNode | undefined;
let musicFilter: BiquadFilterNode | undefined;
let motor: { tone: OscillatorNode; gain: GainNode; filter: BiquadFilterNode } | undefined;
let muted = false;
let desiredTrack: MusicTrack = 'title';
let activeTrack: MusicTrack = 'title';
let stepIndex = 0;
let nextNoteTime = 0;
let musicTimer: number | undefined;
let duckUntil = 0;
let introPlayed = false;
let visibilityBound = false;

interface TrackDef {
  bpm: number;
  steps: number;
  leadWave: OscillatorType;
  bassWave: OscillatorType;
  leadDur: number;
  leadVol: number;
  bassVol: number;
  chords: Record<number, readonly number[]>;
  lead: Record<number, number>;
  bass: Record<number, number>;
  perc: Record<number, 'kick' | 'rim' | 'tick'>;
}

const TRACKS: Record<MusicTrack, TrackDef> = {
  title: { // Heroic Em -> G -> Cmaj7 -> D6 Absolum-style adventure arpeggio
    bpm: 98, steps: 32, leadWave: 'triangle', bassWave: 'triangle', leadDur: 0.34, leadVol: 0.24, bassVol: 0.28,
    chords: { 0: [52, 59, 64, 67], 16: [48, 55, 60, 64], 24: [50, 57, 62, 66] },
    lead: { 0: 71, 3: 74, 6: 76, 8: 79, 11: 78, 14: 74, 16: 72, 19: 76, 22: 79, 24: 81, 27: 78, 30: 74 },
    bass: { 0: 40, 8: 47, 16: 36, 20: 43, 24: 38, 28: 45 },
    perc: { 0: 'kick', 4: 'tick', 8: 'rim', 12: 'tick', 16: 'kick', 20: 'tick', 24: 'rim', 28: 'tick' },
  },
  stage1: { // Reef — G Major sunny coastal marimba groove
    bpm: 114, steps: 32, leadWave: 'triangle', bassWave: 'triangle', leadDur: 0.22, leadVol: 0.28, bassVol: 0.30,
    chords: { 0: [55, 59, 62], 8: [50, 54, 57], 16: [52, 55, 59], 24: [48, 52, 55] },
    lead: { 0: 79, 3: 83, 6: 86, 8: 83, 10: 81, 12: 79, 16: 76, 19: 79, 22: 83, 24: 84, 27: 83, 30: 81 },
    bass: { 0: 43, 6: 43, 8: 50, 14: 48, 16: 40, 22: 43, 24: 48, 28: 50 },
    perc: { 0: 'kick', 4: 'rim', 8: 'kick', 12: 'rim', 16: 'kick', 20: 'rim', 24: 'kick', 28: 'rim', 30: 'tick' },
  },
  stage2: { // Sluice — D Mixolydian buoyant kalimba terrace pulse
    bpm: 118, steps: 32, leadWave: 'sine', bassWave: 'triangle', leadDur: 0.20, leadVol: 0.29, bassVol: 0.30,
    chords: { 0: [50, 54, 57], 16: [48, 52, 55] },
    lead: { 0: 74, 2: 78, 4: 81, 6: 79, 8: 78, 11: 74, 14: 76, 16: 72, 18: 76, 20: 79, 22: 81, 24: 79, 27: 76, 30: 74 },
    bass: { 0: 38, 4: 45, 8: 38, 12: 45, 16: 36, 20: 43, 24: 38, 28: 45 },
    perc: { 0: 'kick', 3: 'tick', 6: 'rim', 10: 'tick', 12: 'kick', 16: 'kick', 19: 'tick', 22: 'rim', 26: 'tick', 28: 'rim' },
  },
  stage3: { // Windmill — A Major / F#m playful 3/4 clockwork celesta waltz
    bpm: 124, steps: 24, leadWave: 'sine', bassWave: 'triangle', leadDur: 0.22, leadVol: 0.27, bassVol: 0.28,
    chords: { 0: [57, 61, 64], 12: [54, 57, 61] },
    lead: { 0: 81, 2: 85, 4: 88, 6: 85, 8: 83, 10: 81, 12: 78, 14: 81, 16: 85, 18: 83, 20: 81, 22: 76 },
    bass: { 0: 45, 4: 52, 8: 57, 12: 42, 16: 49, 20: 54 },
    perc: { 0: 'kick', 2: 'tick', 4: 'rim', 6: 'tick', 8: 'rim', 10: 'tick', 12: 'kick', 14: 'tick', 16: 'rim', 18: 'tick', 20: 'rim', 22: 'tick' },
  },
  stage4: { // Foundry — E Dorian warm sunset Rhodes chords & bell bounce
    bpm: 112, steps: 32, leadWave: 'triangle', bassWave: 'sine', leadDur: 0.25, leadVol: 0.26, bassVol: 0.31,
    chords: { 0: [52, 55, 59, 62], 16: [50, 54, 57, 61] },
    lead: { 0: 76, 4: 79, 6: 83, 10: 81, 12: 79, 16: 74, 20: 78, 22: 81, 26: 79, 28: 76, 30: 74 },
    bass: { 0: 40, 3: 40, 8: 47, 12: 45, 16: 38, 19: 38, 24: 45, 28: 43 },
    perc: { 0: 'kick', 6: 'tick', 8: 'rim', 14: 'tick', 16: 'kick', 22: 'tick', 24: 'rim', 28: 'tick' },
  },
  stage5: { // Ember Core — D Minor -> F Major heroic twilight synth arpeggio
    bpm: 128, steps: 32, leadWave: 'triangle', bassWave: 'triangle', leadDur: 0.18, leadVol: 0.25, bassVol: 0.32,
    chords: { 0: [50, 53, 57], 16: [53, 57, 60] },
    lead: { 0: 74, 2: 77, 4: 81, 6: 86, 8: 81, 10: 77, 12: 84, 14: 81, 16: 77, 18: 81, 20: 84, 22: 89, 24: 84, 26: 81, 28: 88, 30: 86 },
    bass: { 0: 38, 2: 38, 4: 50, 8: 38, 12: 45, 16: 41, 18: 41, 20: 53, 24: 41, 28: 48 },
    perc: { 0: 'kick', 2: 'tick', 4: 'rim', 6: 'tick', 8: 'kick', 10: 'tick', 12: 'rim', 14: 'tick', 16: 'kick', 18: 'tick', 20: 'rim', 22: 'tick', 24: 'kick', 26: 'tick', 28: 'rim', 30: 'tick' },
  },
  victory: { // Run Card — G Major triumphant shimmering cadence
    bpm: 104, steps: 32, leadWave: 'sine', bassWave: 'triangle', leadDur: 0.32, leadVol: 0.27, bassVol: 0.28,
    chords: { 0: [55, 59, 62, 66], 16: [52, 55, 59, 62] },
    lead: { 0: 79, 3: 83, 6: 86, 8: 91, 12: 86, 16: 83, 19: 86, 22: 88, 24: 91, 28: 86 },
    bass: { 0: 43, 8: 50, 16: 40, 24: 48 },
    perc: { 0: 'kick', 4: 'tick', 8: 'rim', 12: 'tick', 16: 'kick', 20: 'tick', 24: 'rim', 28: 'tick' },
  },
};

function scheduleVoice(freq: number, at: number, dur: number, vol: number, wave: OscillatorType, attack = 0.01) {
  if (!context || !musicGain || vol <= 0) return;
  const osc = context.createOscillator(), gain = context.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, at);
  gain.gain.setValueAtTime(MIN_GAIN, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + attack);
  gain.gain.exponentialRampToValueAtTime(MIN_GAIN, at + dur);
  osc.connect(gain).connect(musicGain);
  osc.start(at);
  osc.stop(at + dur + 0.025);
}

function schedulePerc(kind: 'kick' | 'rim' | 'tick', at: number) {
  if (!context || !musicGain) return;
  const osc = context.createOscillator(), g = context.createGain();
  if (kind === 'kick') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(128, at);
    osc.frequency.exponentialRampToValueAtTime(42, at + 0.09);
    g.gain.setValueAtTime(MIN_GAIN, at);
    g.gain.exponentialRampToValueAtTime(0.24, at + 0.004);
    g.gain.exponentialRampToValueAtTime(MIN_GAIN, at + 0.11);
    osc.connect(g).connect(musicGain);
    osc.start(at);
    osc.stop(at + 0.12);
    return;
  }
  osc.type = kind === 'tick' ? 'sine' : 'triangle';
  const startHz = kind === 'tick' ? 3200 : 880, endHz = kind === 'tick' ? 2400 : 440;
  const dur = kind === 'tick' ? 0.022 : 0.045, vol = kind === 'tick' ? 0.055 : 0.11;
  osc.frequency.setValueAtTime(startHz, at);
  osc.frequency.exponentialRampToValueAtTime(endHz, at + dur);
  g.gain.setValueAtTime(MIN_GAIN, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.003);
  g.gain.exponentialRampToValueAtTime(MIN_GAIN, at + dur);
  osc.connect(g).connect(musicGain);
  osc.start(at);
  osc.stop(at + dur + 0.012);
}

function playTitleIntro() {
  if (!context || !musicGain || introPlayed || muted) return;
  introPlayed = true;
  const base = context.currentTime + 0.02;
  [196, 246.94, 293.66].forEach(f => scheduleVoice(f, base, 1.3, 0.09, 'sine', 0.08));
  [329.63, 392, 493.88, 587.33, 739.99, 783.99].forEach((f, i) => {
    const t = base + i * 0.075;
    scheduleVoice(f, t, 0.52, 0.20, 'triangle', 0.008);
    scheduleVoice(f * 2, t, 0.35, 0.07, 'sine', 0.006);
  });
}

function tickMusic() {
  if (!context || !musicGain || context.state !== 'running' || muted) return;
  if (typeof document !== 'undefined' && document.hidden) return;
  const def = TRACKS[activeTrack];
  const stepSec = 60 / def.bpm / 4;
  const now = context.currentTime;
  if (nextNoteTime < now - 0.15) nextNoteTime = now + 0.02;
  while (nextNoteTime < now + 0.18) {
    const s = stepIndex % def.steps;
    const chord = def.chords[s];
    if (chord) chord.forEach(m => scheduleVoice(midiHz(m), nextNoteTime, 1.05, 0.085, 'sine', 0.055));
    const lead = def.lead[s];
    if (lead !== undefined) {
      const f = midiHz(lead);
      scheduleVoice(f, nextNoteTime, def.leadDur, def.leadVol, def.leadWave, 0.008);
      scheduleVoice(f * 2, nextNoteTime, def.leadDur * 0.65, def.leadVol * 0.28, 'sine', 0.006);
    }
    const bass = def.bass[s];
    if (bass !== undefined) scheduleVoice(midiHz(bass), nextNoteTime, stepSec * 2.2, def.bassVol, def.bassWave, 0.008);
    const perc = def.perc[s];
    if (perc) schedulePerc(perc, nextNoteTime);
    nextNoteTime += stepSec;
    stepIndex = (stepIndex + 1) % def.steps;
  }
}

export function isAudioUnlocked() {
  return Boolean(context && context.state === 'running');
}

export function duckMusic(durationSec = 1.0) {
  if (!context || !musicGain || context.state !== 'running' || muted) return;
  const now = context.currentTime;
  duckUntil = Math.max(duckUntil, now + durationSec);
  musicGain.gain.cancelScheduledValues(now);
  musicGain.gain.setTargetAtTime(0.22, now, 0.03);
  musicGain.gain.setTargetAtTime(MUSIC_VOL, duckUntil, 0.16);
}

export function setMusicState(screen: GameScreen, stageIndex: number) {
  const idx = Math.max(1, Math.min(5, Math.trunc(stageIndex) || 1));
  desiredTrack = screen === 'title' ? 'title' : screen === 'victory' ? 'victory' : (`stage${idx}` as MusicTrack);
  if (desiredTrack === activeTrack) return;
  activeTrack = desiredTrack;
  stepIndex = 0;
  if (!context || !musicGain) return;
  const now = context.currentTime;
  nextNoteTime = now + 0.06;
  if (context.state === 'running' && !muted && (typeof document === 'undefined' || !document.hidden)) {
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setTargetAtTime(0.18, now, 0.03);
    musicGain.gain.setTargetAtTime(MUSIC_VOL, now + 0.1, 0.1);
    tickMusic();
  }
}

export function unlockAudio() {
  try {
    const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) return;
    if (!context) {
      context = new Audio();
      compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 12;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.14;
      compressor.connect(context.destination);

      master = context.createGain();
      master.gain.value = muted ? MIN_GAIN : MASTER_VOL;
      master.connect(compressor);

      musicFilter = context.createBiquadFilter();
      musicFilter.type = 'lowpass';
      musicFilter.frequency.value = 4800;
      musicGain = context.createGain();
      musicGain.gain.value = muted ? MIN_GAIN : MUSIC_VOL;
      musicGain.connect(musicFilter).connect(master);

      const tone = context.createOscillator(), gain = context.createGain(), filter = context.createBiquadFilter();
      tone.type = 'triangle';
      tone.frequency.value = 54;
      filter.type = 'lowpass';
      filter.frequency.value = 210;
      gain.gain.value = MIN_GAIN;
      tone.connect(filter).connect(gain).connect(master);
      tone.start();
      motor = { tone, gain, filter };

      activeTrack = desiredTrack;
      stepIndex = 0;
      nextNoteTime = context.currentTime + 0.04;
      if (musicTimer === undefined) musicTimer = window.setInterval(tickMusic, 60);
      if (!visibilityBound && typeof document !== 'undefined') {
        visibilityBound = true;
        document.addEventListener('visibilitychange', () => {
          if (!context || !musicGain) return;
          const now = context.currentTime;
          if (document.hidden) {
            musicGain.gain.setTargetAtTime(MIN_GAIN, now, 0.04);
          } else {
            nextNoteTime = now + 0.05;
            if (!muted) musicGain.gain.setTargetAtTime(MUSIC_VOL, now, 0.1);
          }
        });
      }
    }
    // Silent 1-sample buffer wakes mobile Safari/Chrome hardware audio synchronously inside user gesture.
    if (context.state !== 'running') {
      const silent = context.createBuffer(1, 1, 22050);
      const src = context.createBufferSource();
      src.buffer = silent;
      src.connect(context.destination);
      src.start(0);
    }
    const startLoop = () => {
      if (!context) return;
      nextNoteTime = context.currentTime + 0.04;
      if (!introPlayed && desiredTrack === 'title') {
        playTitleIntro();
        nextNoteTime = context.currentTime + 0.55;
      }
      tickMusic();
    };
    if (context.state === 'suspended') {
      void context.resume().then(startLoop, () => {});
    } else if (context.state === 'running') {
      startLoop();
    }
  } catch { /* Audio is optional; unsupported devices can still play. */ }
}
export function setMuted(value: boolean) {
  muted = value;
  if (context && master) master.gain.setTargetAtTime(muted ? MIN_GAIN : MASTER_VOL, context.currentTime, 0.03);
  if (context && musicGain) {
    const now = context.currentTime;
    if (!muted) nextNoteTime = now + 0.04;
    musicGain.gain.setTargetAtTime(muted ? MIN_GAIN : MUSIC_VOL, now, 0.04);
    if (!muted) tickMusic();
  }
}
export function isMuted() { return muted; }

export function updateHoverHum(speed: number, phase: PlayerPhase, active = true) {
  if (!context || !motor || context.state !== 'running') return;
  const now = context.currentTime, speedRatio = Math.min(1, speed / 44);
  const base = phase === 'GROUND' ? 40 : phase === 'SIGNAL' ? 60 : 78;
  motor.tone.frequency.setTargetAtTime(base + speedRatio * 37, now, 0.1);
  motor.filter.frequency.setTargetAtTime(180 + speedRatio * 310, now, 0.1);
  motor.gain.gain.setTargetAtTime(active ? 0.008 + speedRatio * 0.022 : MIN_GAIN, now, 0.11);
}

function tone(freq: number, end: number, length: number, volume: number, type: OscillatorType = 'sine', delay = 0, attack = 0.006) {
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
  osc.stop(at + length + 0.012);
}

export function playOrb(combo: number) {
  const f = pentatonic[Math.max(0, Math.min(pentatonic.length - 1, combo - 1))];
  tone(f, f * 1.02, 0.16, 0.22, 'sine', 0, 0.004);
  tone(f * 2, f * 2, 0.11, 0.09, 'sine', 0.025, 0.004);
}
export function playMorph(phase: PlayerPhase) {
  if (phase === 'GROUND') {
    tone(220, 146.83, 0.11, 0.22, 'triangle', 0, 0.005);
    tone(110, 73.42, 0.12, 0.14, 'sine', 0.01);
  } else if (phase === 'SIGNAL') {
    tone(587.33, 880, 0.10, 0.18, 'triangle', 0, 0.004);
    tone(1174.66, 1318.51, 0.08, 0.08, 'sine', 0.03);
  } else {
    tone(783.99, 783.99, 0.06, 0.16, 'sine', 0, 0.004);
    tone(1174.66, 1174.66, 0.08, 0.14, 'sine', 0.055, 0.004);
  }
}
export function playFormShift(form: PlayerForm) {
  if (form !== 'FLOW') { playMorph(formToPhase(form)); return; }
  tone(340, 640, 0.075, 0.18, 'sine', 0, 0.004);
  tone(640, 440, 0.095, 0.14, 'sine', 0.055, 0.004);
}
export function playSound(sound: Sound) {
  switch (sound) {
    case 'jump':
      tone(240, 580, 0.13, 0.22, 'sine', 0, 0.005);
      tone(480, 780, 0.10, 0.09, 'triangle', 0.015, 0.005);
      break;
    case 'doubleJump':
      tone(523.25, 783.99, 0.12, 0.22, 'triangle', 0, 0.004);
      tone(1046.5, 1318.51, 0.13, 0.14, 'sine', 0.04, 0.004);
      break;
    case 'mantle':
      tone(320, 480, 0.08, 0.16, 'triangle', 0, 0.004);
      break;
    case 'slam':
      tone(115, 36, 0.24, 0.34, 'sine', 0, 0.005);
      tone(220, 110, 0.16, 0.16, 'triangle', 0, 0.004);
      break;
    case 'land':
      tone(125, 52, 0.07, 0.18, 'sine', 0, 0.004);
      break;
    case 'splash':
      tone(520, 210, 0.16, 0.18, 'sine', 0, 0.005);
      tone(380, 160, 0.18, 0.14, 'sine', 0.07, 0.005);
      break;
    case 'lever':
      tone(293.66, 440, 0.10, 0.20, 'triangle', 0, 0.004);
      tone(440, 587.33, 0.12, 0.18, 'sine', 0.06, 0.004);
      break;
    case 'break':
      [1046.5, 1318.51, 1567.98, 2093].forEach((f, i) => tone(f, f * 0.92, 0.12, 0.14, 'sine', i * 0.026, 0.003));
      break;
    case 'relay':
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, f * 1.02, 0.22, 0.18, 'triangle', i * 0.048));
      break;
    case 'stageClear':
      duckMusic(1.1);
      [392, 493.88, 587.33, 783.99, 987.77].forEach((f, i) => tone(f, f, 0.34 + i * 0.05, 0.18, 'triangle', 0.08 + i * 0.075));
      break;
    case 'spring':
    case 'boost':
      tone(220, 680, 0.22, 0.22, 'sine', 0, 0.005);
      tone(660, 990, 0.24, 0.14, 'triangle', 0.06, 0.005);
      break;
    case 'unlock':
      duckMusic(1.1);
      [261.63, 329.63, 392].forEach(f => tone(f, f, 0.26, 0.18, 'triangle'));
      [392, 493.88, 587.33, 783.99].forEach(f => tone(f, f, 0.38, 0.16, 'sine', 0.09));
      break;
    case 'phaseDash':
      tone(660, 1240, 0.14, 0.18, 'triangle');
      tone(1180, 1760, 0.13, 0.11, 'sine', 0.035);
      break;
    case 'laserHit':
      tone(210, 115, 0.14, 0.18, 'triangle');
      break;
    case 'fail':
      tone(260, 195, 0.13, 0.18, 'triangle', 0, 0.005);
      tone(210, 150, 0.15, 0.14, 'sine', 0.09, 0.005);
      break;
    case 'core':
      duckMusic(1.3);
      [261.63, 329.63, 392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        tone(f, f, 0.72 + i * 0.06, i < 2 ? 0.22 : 0.16, i < 3 ? 'triangle' : 'sine', i * 0.045, 0.02);
      });
      break;
  }
}
