import type { BoxDef, LevelDef, MovingPlatformDef, OrbDef, WorldDynamicState } from './types';

// Layouts are authored in floor heights; BoxDef and moving-platform transforms use centers.
const deck = (id: string, x: number, top: number, z: number, w: number, d: number,
  role: BoxDef['role'] = 'stone', h = 1, trim?: BoxDef['trim']): BoxDef =>
  ({ id, x, y: top - h / 2, z, w, h, d, role, trim });
const orbs = (...spots: [number, number, number, 0 | 1][]): OrbDef[] =>
  spots.map(([x, y, z, bitValue], id) => ({ id, x, y, z, bitValue }));

export const LEVELS: readonly LevelDef[] = [
  {
    stageIndex: 1, title: 'The Inverter Reef', subtitle: 'NOT · THE LIGHTHOUSE OF BIT 0',
    clearQuote: 'One quiet bit turns on the whole coast.', theme: 'reef', accent: '#b9ff39',
    skyZenith: '#1b7ced', skyMid: '#7ed6fa', skyHorizon: '#ffebc2', seaColor: '#12b5aa',
    hazardType: 'water', hazardY: -1.2, spawn: [0, 1.5, 20],
    checkpoints: [[0, 1.35, 7.1], [0, 1.9, -7.2]], altar: [0, 1.8, -22], landmarkCenter: [0, 1.8, -24.6],
    solids: [
      deck('reef-beach', 0, .8, 20, 10, 8, 'sand', 2.5),
      deck('reef-pier', 1.15, 1.1, 12.1, 5.5, 5.4, 'stone', 1.9, 'teal'),
      deck('reef-bar-deck', 0, 1.35, 5, 6.4, 6, 'stone', 2.1),
      deck('reef-courtyard', 0, 1.55, -2.5, 9, 7, 'grass', 2.1),
      deck('reef-upper-landing', 0, 1.9, -7.6, 7.4, 6, 'stone', 2.8, 'gold'),
      { ...deck('reef-drawbridge', 0, 1.85, -6.75, 4.8, 6.7, 'wood', .42, 'gold'), activeWhenLever: 'reef-lever', activeSlide: [0, 0, -5.5] },
      deck('reef-lighthouse-plaza', 0, 1.8, -22.5, 9, 7.6, 'stone', 2.7, 'lime'),
      deck('reef-spring-overlook', 6.5, 4.65, -23.4, 3.8, 4.1, 'grass', .65, 'gold'),
    ],
    movingPlatforms: [],
    lowBars: [{ id: 'reef-low-bar', x: 0, y: 1.35, z: 4.8, w: 7.2, d: .95, clearance: .64, barHeight: .46, kind: 'copper-bar' }],
    breakables: [{ id: 'reef-amber-glass', x: -2.75, y: 2.45, z: -2.9, w: 2.55, h: 1.8, d: 1.75, kind: 'amber-glass' }],
    levers: [{ id: 'reef-lever', x: .85, y: 1.9, z: -8.25, radius: 1.3, label: 'DRAWBRIDGE' }],
    updrafts: [], springs: [{ id: 'reef-spring', x: 3.15, y: 1.8, z: -23.4, radius: .92, boostVy: 15.5 }], relayRings: [],
    orbs: orbs([0, 1.55, 17.85, 1], [1.15, 1.82, 11.8, 0], [0, 1.67, 4.75, 1], [-2.75, 2.22, -2.9, 0], [6.5, 5.35, -23.4, 1]),
    whispers: [
      { id: 'reef-bar-tip', x: 0, y: 1.35, z: 6.8, radius: 3.25, text: 'SHIFT · FLOW slips under the copper bar.', hideWhenForm: 'FLOW' },
      { id: 'reef-glass-tip', x: -2.75, y: 1.55, z: -1.4, radius: 3, text: '2 · DIE smashes amber glass — run right through or double-tap SPACE to slam.', hideWhenBroken: 'reef-amber-glass' },
      { id: 'reef-lever-tip', x: .85, y: 1.9, z: -8.25, radius: 3.8, text: 'Stand on the drawbridge lever as DIE (2).', hideWhenLever: 'reef-lever' },
      { id: 'reef-altar-tip', x: 0, y: 1.8, z: -22, radius: 5, text: 'NOT inverts bit 0. Bring DIE (2) or FLOW (Shift) to the lighthouse altar.' },
    ],
  },
  {
    stageIndex: 2, title: 'The Terraced Sluice', subtitle: 'NAND · UPSTREAM TO THE AQUEDUCT',
    clearQuote: 'The spillway sings when the bus goes low.', theme: 'sluice', accent: '#ffcf73',
    skyZenith: '#1674dc', skyMid: '#72d2f7', skyHorizon: '#ffe6b8', seaColor: '#18bdb1',
    hazardType: 'water', hazardY: -1.2, spawn: [0, 1.5, 20.5],
    checkpoints: [[-.85, 2.65, 7.7], [0, 4, -7.4]], altar: [0, 6.1, -24.5], landmarkCenter: [5.1, 2.2, -6.1],
    solids: [
      deck('sluice-beach', 0, .85, 20.4, 9.2, 8.4, 'sand', 2.6),
      deck('sluice-grass-terrace', 1.2, 1.75, 12.65, 6, 6.5, 'grass', 2.8, 'gold'),
      deck('sluice-grate-terrace', -.85, 2.65, 5.9, 6.4, 6, 'stone', 3.4, 'teal'),
      deck('sluice-spillway-terrace', -1, 3.3, -.75, 7.45, 6, 'grass', 4.1),
      deck('sluice-wheel-court', 0, 4, -7.8, 8.3, 6.7, 'stone', 4.8, 'gold'),
      { ...deck('sluice-bridge', 0, 2.4, -14.3, 4.8, 6, 'copper', .55, 'teal'), activeWhenLever: 'sluice-lever', activeSlide: [0, 2.2, 0] },
      deck('sluice-aqueduct', 0, 6.1, -24.5, 8, 11, 'stone', 5, 'lime'),
    ],
    movingPlatforms: [],
    lowBars: [{ id: 'sluice-grate', x: -.85, y: 2.65, z: 5.5, w: 7.1, d: .95, clearance: .59, barHeight: .46, kind: 'sluice-grate' }],
    breakables: [], levers: [{ id: 'sluice-lever', x: 1.15, y: 4, z: -8.7, radius: 1.4, label: 'SLUICE LIFT' }],
    updrafts: [], springs: [], relayRings: [],
    orbs: orbs([1.2, 2.45, 12.5, 1], [-.85, 2.97, 5.55, 0], [-2.9, 4, -.85, 1], [0, 5.3, -14.6, 0], [2.5, 6.8, -22.2, 1]),
    whispers: [
      { id: 'sluice-grate-tip', x: -.85, y: 2.65, z: 7.3, radius: 3.65, text: 'SHIFT · FLOW through the sluice grate.', hideWhenForm: 'FLOW' },
      { id: 'sluice-lever-tip', x: 1.15, y: 4, z: -8.7, radius: 4, text: 'DIE (2) weighs down the lever to raise the sluice bridge.', hideWhenLever: 'sluice-lever' },
      { id: 'sluice-altar-tip', x: 0, y: 6.1, z: -24.5, radius: 5, text: 'NAND · Bring bit 0 in DIE (2) or FLOW (Shift).' },
    ],
  },
  {
    stageIndex: 3, title: 'The Clockwork Windmill', subtitle: 'TAPEOUT LIVE · THE COPPER SAILS',
    clearQuote: 'The wind carried a thought across the silicon.', theme: 'windmill', accent: '#66fbd8',
    skyZenith: '#2466c4', skyMid: '#ff9f66', skyHorizon: '#ffe4a3', seaColor: '#1ca6a6',
    hazardType: 'water', hazardY: -1.2, spawn: [0, 1.5, 20],
    checkpoints: [[0, 1.35, 6.65], [0, 7.05, -5.5]], altar: [0, 11.55, -17.5], landmarkCenter: [0, 4.65, 3.4],
    solids: [
      deck('mill-orchard', 0, .85, 20, 9.4, 8.2, 'grass', 2.4),
      deck('mill-orchard-path', -1.05, 1.1, 12.5, 6.4, 5.8, 'grass', 2.5),
      deck('mill-lower-dock', 0, 1.35, 8.45, 8.1, 5.9, 'wood', 1.25, 'gold'),
      deck('mill-upper-ridge', 0, 7.05, -3.7, 10.5, 6.8, 'grass', 1.7, 'gold'),
      deck('mill-steam-landing', 0, 7.05, -8.35, 5.6, 5.2, 'copper', 1.35, 'teal'),
      deck('mill-millstone', 0, 11.55, -17.5, 8.2, 10.3, 'stone', 1.8, 'lime'),
    ],
    movingPlatforms: Array.from({ length: 4 }, (_, i) => ({
      id: `mill-carriage-${i + 1}`, kind: 'windmill', motion: 'orbit', x: 0, y: 4.65, z: 3.4,
      radius: 4.35, angularSpeed: .55, angleOffset: i * Math.PI / 2, w: 3.8, h: .5, d: 3.4,
    })),
    lowBars: [], breakables: [], levers: [],
    updrafts: [{ id: 'mill-steam', x: 0, z: -8.75, minY: 7.05, maxY: 13.65, radius: 2.2, liftSpeed: 7.4, kind: 'steam' }],
    springs: [], relayRings: [{ id: 'mill-relay', x: 0, y: 10.45, z: -8.75, radius: 2.1 }],
    orbs: orbs([-1.05, 1.83, 12.5, 0], [-2.25, 2.05, 6.65, 1], [3.8, 7.78, -3.45, 1], [0, 11.55, -8.75, 0], [2.6, 12.24, -15.7, 1]),
    whispers: [
      { id: 'mill-wheel-tip', x: 0, y: 1.35, z: 6.65, radius: 4.35, text: 'Jump onto a low sail carriage. Ride it up, then jump toward the ridge.' },
      { id: 'mill-steam-tip', x: 0, y: 8.35, z: -8.75, radius: 4.5, text: 'CLOCK (3) rides the steam through the relay ring.', hideWhenForm: 'CLOCK' },
      { id: 'mill-altar-tip', x: 0, y: 11.55, z: -17.5, radius: 4.6, text: 'This mill reads your selected live chip. Latched chips step in CLOCK (3).' },
    ],
  },
  {
    stageIndex: 4, title: 'The Balloon Foundry', subtitle: 'FULL ADDER · A ROOFTOP DELIVERY',
    clearQuote: 'Three clean sparks, one perfect sum.', theme: 'foundry', accent: '#f4a5ff',
    skyZenith: '#2d3f8f', skyMid: '#f47c5f', skyHorizon: '#ffd28e', seaColor: '#1c7f8c',
    hazardType: 'water', hazardY: -1.2, spawn: [0, 1.5, 20.5],
    checkpoints: [[-1.75, 1.65, 8.65], [0, 6.9, -12.7]], altar: [0, 1.95, -22.5], landmarkCenter: [0, 1.95, -18.4],
    solids: [
      deck('foundry-quay', 0, .85, 20.5, 9.6, 8.1, 'brick', 2.5),
      deck('foundry-piers', 1, 1.2, 12.65, 6.4, 5.95, 'brick', 2.5, 'copper'),
      deck('foundry-spring-dock', 0, 1.65, 6.9, 6.8, 6.45, 'brick', 2.7, 'copper'),
      deck('foundry-roof-apron', 0, 6.9, -12.45, 9.8, 5, 'brick', .8, 'copper'),
      deck('foundry-roof-left', -3.7, 6.9, -17.7, 2.4, 5.5, 'brick', .8),
      deck('foundry-roof-right', 3.7, 6.9, -17.7, 2.4, 5.5, 'brick', .8),
      deck('foundry-roof-back', 0, 6.9, -23.2, 9.8, 5.5, 'brick', .8),
      deck('foundry-atrium', 0, 1.95, -19.4, 9.8, 13.1, 'brick', 2.8, 'lime'),
      // Side and end walls keep the atrium a skylight entry, not a drop from a roof edge.
      deck('foundry-side-west', -4.68, 6.52, -19.4, .44, 13.1, 'brick', 4.57),
      deck('foundry-side-east', 4.68, 6.52, -19.4, .44, 13.1, 'brick', 4.57),
      deck('foundry-front-wall', 0, 6.52, -12.99, 9.8, .44, 'brick', 4.57),
      deck('foundry-back-wall', 0, 6.52, -25.81, 9.8, .44, 'brick', 4.57),
    ],
    movingPlatforms: [
      { id: 'foundry-balloon-a', kind: 'balloon', motion: 'bob', x: 0, y: 5.28, z: .65, w: 5.1, h: .5, d: 4.7, amp: .53, speed: 1.05, phaseOffset: 0 },
      { id: 'foundry-balloon-b', kind: 'balloon', motion: 'bob', x: 0, y: 5.91, z: -6.25, w: 5.1, h: .5, d: 4.7, amp: .42, speed: .92, phaseOffset: 1.65 },
    ],
    lowBars: [], breakables: [{ id: 'foundry-skylight', x: 0, y: 6.73, z: -17.7, w: 5, h: .34, d: 5.5, kind: 'skylight' }],
    levers: [], updrafts: [{ id: 'foundry-steam', x: 0, z: 3.9, minY: 1.65, maxY: 7.05, radius: 2.05, liftSpeed: 7.6, kind: 'steam' }],
    springs: [{ id: 'foundry-spring', x: 0, y: 1.65, z: 6.0, radius: 1.05, boostVy: 15.5 }], relayRings: [],
    orbs: orbs([1, 1.95, 12.7, 1], [0, 4.25, 5.35, 0], [0, 7.1, -6.25, 1], [0, 7.65, -12.8, 1], [-2.5, 2.65, -19.95, 0]),
    whispers: [
      { id: 'foundry-steam-tip', x: 0, y: 2.5, z: 5, radius: 4.4, text: 'Bounce into the steam as CLOCK (3) to reach the balloons.', hideWhenForm: 'CLOCK' },
      { id: 'foundry-glass-tip', x: 0, y: 6.9, z: -15, radius: 4.9, text: 'DIE (2) · Jump above the skylight, then press SPACE again to slam through.', hideWhenBroken: 'foundry-skylight' },
      { id: 'foundry-altar-tip', x: 0, y: 1.95, z: -22.5, radius: 5.05, text: 'FULL ADDER · SPARK (1) or CLOCK (3) yields 0x03 and ×3.' },
    ],
  },
  {
    stageIndex: 5, title: 'The Ember Core', subtitle: 'FAB X · THE 62-GATE ALU',
    clearQuote: 'Five islands awake. One proof holds them together.', theme: 'core', accent: '#ff9c58',
    skyZenith: '#0f1733', skyMid: '#232d59', skyHorizon: '#ff7d47', seaColor: '#ff5a1f',
    hazardType: 'lava', hazardY: -1.4, spawn: [0, 1.5, 20],
    checkpoints: [[0, 2.05, 5.8], [0, 2.85, -10.15]], altar: [0, 10.8, -23.9], landmarkCenter: [0, 10.8, -25.4],
    solids: [
      deck('core-basalt-shore', 0, .8, 20, 8.3, 8.25, 'obsidian', 2.6, 'obsidian'),
      deck('core-basalt-1', -1.55, 1.05, 12.7, 4, 3.9, 'obsidian', 2.1),
      deck('core-basalt-2', 1.1, 1.55, 8.15, 4, 3.6, 'obsidian', 2.3),
      deck('core-vault', 0, 2.05, 3.4, 6.6, 6, 'obsidian', 3.25, 'copper'),
      deck('core-vault-steps', 0, 2.5, -3, 6.4, 5.4, 'obsidian', 3.7),
      deck('core-seal-apron', 0, 2.85, -9.25, 7.2, 5.5, 'obsidian', 4, 'gold'),
      deck('core-thermal-well', 0, 2.85, -13, 6.2, 5.4, 'obsidian', 4, 'copper'),
      deck('core-summit', 0, 10.8, -23, 9.4, 11.2, 'obsidian', 2.1, 'lime'),
    ],
    movingPlatforms: [],
    lowBars: [{ id: 'vault-beam', x: 0, y: 2.05, z: 3.4, w: 7.4, d: .95, clearance: .57, barHeight: .46, kind: 'vault-beam' }],
    breakables: [{ id: 'obsidian-seal', x: 0, y: 3.9, z: -13, w: 4.7, h: .58, d: 4.65, kind: 'obsidian-seal' }],
    levers: [], updrafts: [{ id: 'core-thermal', x: 0, z: -13, minY: 2.85, maxY: 12.5, radius: 2.3, liftSpeed: 10.5, kind: 'thermal', requiresBreakableId: 'obsidian-seal' }],
    springs: [], relayRings: [],
    orbs: orbs([-1.55, 1.77, 12.6, 1], [0, 2.37, 3.4, 0], [2.5, 3.53, -9.15, 1], [0, 9.15, -13, 0], [2.7, 11.55, -22.9, 1]),
    whispers: [
      { id: 'core-vault-tip', x: 0, y: 2.05, z: 5.2, radius: 3.7, text: 'SHIFT · FLOW under the vault beam.', hideWhenForm: 'FLOW' },
      { id: 'core-seal-tip', x: 0, y: 3.45, z: -11.75, radius: 3.5, text: 'Break the seal as DIE (2) to open the thermal vent.', hideWhenBroken: 'obsidian-seal' },
      { id: 'core-thermal-tip', x: 0, y: 5.5, z: -13, radius: 4.6, text: 'CLOCK (3) floats in the thermal. Drift toward the summit at the top.', hideWhenForm: 'CLOCK' },
      { id: 'core-altar-tip', x: 0, y: 10.8, z: -23.9, radius: 5.2, text: 'THE CORE · Four awake islands unlock the live Fab X ALU check.' },
    ],
  },
];

export function getLevel(stageIndex: number): LevelDef {
  const level = LEVELS[stageIndex - 1];
  if (!level) throw new RangeError(`Unknown island ${stageIndex}`);
  return level;
}

export function createWorldState(stageIndex: number): WorldDynamicState {
  const level = getLevel(stageIndex);
  return {
    stageIndex, orbsCollected: level.orbs.map(() => false),
    leversFlipped: Object.fromEntries(level.levers.map(l => [l.id, false])),
    leverTilt: Object.fromEntries(level.levers.map(l => [l.id, 0])),
    breakablesBroken: Object.fromEntries(level.breakables.map(b => [b.id, false])),
    relayCharged: false, altarPassed: false, evaluating: false, simTime: 0,
  };
}

export function sampleMovingPlatform(def: MovingPlatformDef, simTime: number, out: { x: number; y: number; z: number }): void {
  if (def.motion === 'orbit') {
    const angle = simTime * (def.angularSpeed ?? .55) + (def.angleOffset ?? 0);
    const r = def.radius ?? 1;
    out.x = def.x + Math.cos(angle) * r;
    out.y = def.y + Math.sin(angle) * r;
    out.z = def.z;
    return;
  }
  const angle = simTime * (def.speed ?? 1) + (def.phaseOffset ?? 0);
  const axis = def.axis ?? (def.motion === 'bob' ? [0, 1, 0] : [0, 0, 1]);
  const wave = Math.sin(angle);
  const offset = (def.amp ?? 1) * (def.motion === 'bob' ? wave : Math.asin(wave) * (2 / Math.PI));
  out.x = def.x + axis[0] * offset;
  out.y = def.y + axis[1] * offset;
  out.z = def.z + axis[2] * offset;
}

export function boxBounds(box: BoxDef, leverTilt: number) {
  const [sx, sy, sz] = box.activeSlide ?? [0, 0, 0];
  const x = box.x + sx * leverTilt, y = box.y + sy * leverTilt, z = box.z + sz * leverTilt;
  return { x, y, z, minX: x - box.w / 2, maxX: x + box.w / 2, minY: y - box.h / 2, maxY: y + box.h / 2, minZ: z - box.d / 2, maxZ: z + box.d / 2 };
}
