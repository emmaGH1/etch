import type { HeroOption } from './hero';

/** 1-of-1 hardware-architectural HUD: chamfered cream/obsidian plates with ink borders. */

/** Pixel-exact X Layer `X ||` mark (grid pitch 10). */
export function xMarkSVG(color: string, bars = true, barColor = color): string {
  const s = 10,
    gap = 0.35,
    r = 0.6;
  const sq = [
    [0, 0],
    [2, 0],
    [1, 1],
    [0, 2],
    [2, 2],
  ]
    .map(([x, y]) => `<rect x="${x * s + gap / 2}" y="${y * s + gap / 2}" width="${s - gap}" height="${s - gap}" rx="${r}"/>`)
    .join('');
  const b = bars
    ? [0, 2]
        .map(
          (row) =>
            `<rect x="${3.18 * s}" y="${row * s + gap / 2}" width="${0.39 * s}" height="${s - gap}" rx="0.36" fill="${barColor}"/>` +
            `<rect x="${3.7 * s}" y="${row * s + gap / 2}" width="${0.165 * s}" height="${s - gap}" rx="0.3" fill="${barColor}" opacity="0.62"/>`,
        )
        .join('')
    : '';
  const w = bars ? 38.7 : 30;
  return `<svg viewBox="0 0 ${w} 30" xmlns="http://www.w3.org/2000/svg" fill="${color}" aria-hidden="true">${sq}${b}</svg>`;
}

const icoHigh = `<svg class="ico" viewBox="-1 -1 32 32" fill="#121212">${[
  [0, 0],
  [2, 0],
  [1, 1],
  [0, 2],
  [2, 2],
]
  .map(([x, y]) => `<rect x="${x * 10 + 0.4}" y="${y * 10 + 0.4}" width="9.2" height="9.2" rx="0.8"/>`)
  .join('')}</svg>`;

const icoLow = `<svg class="ico" viewBox="0 0 32 32" stroke="#121212" stroke-width="2" stroke-linejoin="round">
  <path d="M16 3 L28 9.5 L28 22.5 L16 29 L4 22.5 L4 9.5 Z" fill="#121212"/>
  <path d="M16 3 L28 9.5 L16 16 L4 9.5 Z" fill="#3a3a3c"/>
  <path d="M16 16 L16 29" stroke="#6b6b6e" stroke-width="1.4"/>
  <path d="M7.5 11.4 L16 16 L24.5 11.4" fill="none" stroke="#6b6b6e" stroke-width="1.2"/>
</svg>`;

const icoClock = `<svg class="ico" viewBox="0 0 32 32" fill="#121212">
  <rect x="6" y="2" width="9.5" height="28" rx="1"/>
  <rect x="19.5" y="2" width="5" height="28" rx="0.8"/>
</svg>`;

const bolt = (c: string) =>
  `<svg viewBox="0 0 12 14"><path d="M7.2 0 L1 8 H5.2 L4.4 14 L11 5.6 H6.6 Z" fill="${c}"/></svg>`;

function key(label: string, sub: string, cap: string, ico: string, active: boolean) {
  return `<div class="key-wrap ${active ? 'active' : ''}">
    <div class="plate key ${active ? 'active' : ''}">
      ${ico}
      <div class="lbl"><b>${label}</b><small>${sub}</small></div>
      <div class="plate cap">${cap}</div>
    </div></div>`;
}

function switcher(params: URLSearchParams, shot: number, option: HeroOption) {
  function link(key: 'hero' | 'shot', value: string, label: string, name: string, active: boolean) {
    const next = new URLSearchParams(params);
    next.set('shot', String(shot));
    next.set('hero', option);
    next.set(key, value);
    const href = `?${next.toString().replaceAll('&', '&amp;')}`;
    return `<a href="${href}" aria-label="${name}"${active ? ' aria-current="page"' : ''}>${label}</a>`;
  }
  const dots = '<i aria-hidden="true">·</i>';
  const heroes = (['a', 'b', 'c'] as const).map((h, i) => link('hero', h, h.toUpperCase(), [
    'Hero A: Ceramic courier bot', 'Hero B: Silicon spark critter', 'Hero C: Bus disc rider',
  ][i], h === option));
  const shots = [1, 2].map(s => link('shot', String(s), String(s), `Shot ${s}`, s === shot));
  return `<nav class="look-switch lift" aria-label="Look development views">
    <div class="plate">
      <span class="switch-group" role="group" aria-label="Hero"><b>HERO:</b>${heroes.join(dots)}</span>
      <span class="switch-group" role="group" aria-label="Shot"><b>SHOT:</b>${shots.join(dots)}</span>
    </div>
  </nav>`;
}

export function renderHUD(root: HTMLElement, shot: number, option: HeroOption, liveParams?: URLSearchParams) {
  const zone = shot === 2 ? '03 · COPPER SAILS' : '01 · BUS TERRACE';
  const lit = shot === 2 ? 3 : 2;
  const pips = Array.from({ length: 5 }, (_, i) => `<span class="pip ${i < lit ? 'on' : ''}"></span>`).join('');
  const whisper =
    shot === 1
      ? `<div class="whisper lift"><div class="plate">
           <svg class="glyph" viewBox="0 0 18 18"><rect x="1" y="1" width="16" height="16" fill="#121212"/><rect x="5" y="5" width="3" height="8" fill="#B9FF39"/><rect x="10" y="5" width="3" height="8" fill="#B9FF39" opacity=".7"/></svg>
           <p>“Four bus lines feed the <b>Fab X Core</b>. Flip the <b>NAND sluice</b> to wake the circuit.”</p>
         </div></div>`
      : '';
  root.innerHTML = `
    <div class="status">
      <div class="lift">
        <div class="plate">
          <div class="chip">${xMarkSVG('#B9FF39', true)}</div>
          <div class="body">
            <div class="title"><b>DIE ZERO</b><span><i>·</i> ${zone}</span></div>
            <div class="meter"><div class="pips">${pips}</div><span class="count">${lit}/5 CIRCUITS</span></div>
          </div>
        </div>
      </div>
      <div class="tag"><div class="plate dark"><span class="dot"></span>DeWEB <em>·</em> X LAYER <em>#1952</em></div></div>
    </div>
    ${liveParams ? switcher(liveParams, shot, option) : ''}
    ${whisper}
    <div class="dock lift">
      <div class="plate dark tray">
        ${key('HIGH', 'EXPAND · X', '1', icoHigh, shot === 1)}
        ${key('LOW', 'DENSE · CUBE', '0', icoLow, false)}
        ${key('CLOCK', 'SPEED · ||', bolt(shot === 2 ? '#B9FF39' : '#121212'), icoClock, shot === 2)}
      </div>
    </div>`;
}
