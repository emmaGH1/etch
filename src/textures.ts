import * as THREE from 'three';
import type { BoxDef } from './types';

export const PAL = {
  obsidian: '#121212',
  lime: '#B9FF39',
  emerald: '#154538',
  gold: '#D9B85E',
  cream: '#F7F6F2',
  terracotta: '#99472F',
  navy: '#1b2547',
  ink: '#141821',
  concrete: '#d9c6a5',
  copper: '#e0873d',
};

/** Deterministic PRNG so every capture is identical. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cnv(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  return [c, ctx];
}

export function toTex(c: HTMLCanvasElement, opts: { repeat?: boolean; srgb?: boolean } = {}): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (opts.repeat !== false) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
  } else {
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  }
  t.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Pixel-exact X Layer `X ||` mark, measured from the official banner:
 *  5 squares on a 3×3 grid (pitch s) + two bars beside the right column rows. */
export function drawXMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  color: string,
  opts: { bars?: boolean; barAlpha?: [number, number]; barColor?: string } = {},
) {
  const gap = s * 0.035;
  const r = s * 0.06;
  ctx.fillStyle = color;
  const cells: [number, number][] = [
    [0, 0],
    [2, 0],
    [1, 1],
    [0, 2],
    [2, 2],
  ];
  for (const [cx, cy] of cells) {
    rrect(ctx, x + cx * s + gap / 2, y + cy * s + gap / 2, s - gap, s - gap, r);
    ctx.fill();
  }
  if (opts.bars) {
    const [a1, a2] = opts.barAlpha ?? [1, 1];
    ctx.fillStyle = opts.barColor ?? color;
    for (const row of [0, 2]) {
      ctx.globalAlpha = a1;
      rrect(ctx, x + 3.18 * s, y + row * s + gap / 2, 0.39 * s, s - gap, r * 0.6);
      ctx.fill();
      ctx.globalAlpha = a2;
      rrect(ctx, x + 3.7 * s, y + row * s + gap / 2, 0.165 * s, s - gap, r * 0.5);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}
export const XMARK_W = 3.87; // in units of s (with bars)

function grain(ctx: CanvasRenderingContext2D, w: number, h: number, amt: number, seed: number) {
  const r = rng(seed);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amt;
    d[i] += n;
    d[i + 1] += n * 0.95;
    d[i + 2] += n * 0.85;
  }
  ctx.putImageData(img, 0, 0);
}

/** Tileable blob painted with wrap-around so the texture repeats seamlessly. */
function wrapBlob(ctx: CanvasRenderingContext2D, w: number, h: number, x: number, y: number, rad: number, col: string) {
  for (const ox of [-w, 0, w])
    for (const oy of [-h, 0, h]) {
      const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
    }
}

/** Weathered warm poured concrete with expansion seams, cracks and grain. 1 tile = 8 world units. */
export function paintConcrete(ctx: CanvasRenderingContext2D, w: number, h: number, seed = 7, seams = true) {
  const r = rng(seed);
  ctx.fillStyle = PAL.concrete;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const dark = r() < 0.55;
    wrapBlob(
      ctx,
      w,
      h,
      r() * w,
      r() * h,
      30 + r() * 140,
      dark ? `rgba(120,92,64,${0.04 + r() * 0.07})` : `rgba(255,244,222,${0.05 + r() * 0.08})`,
    );
  }
  // pour-lift streaks
  ctx.globalAlpha = 0.05;
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = r() < 0.5 ? '#7a5a3c' : '#fff3dc';
    ctx.fillRect(0, r() * h, w, 1 + r() * 3);
  }
  ctx.globalAlpha = 1;
  // pebbles / aggregate
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = r() < 0.5 ? 'rgba(110,86,60,0.35)' : 'rgba(255,248,232,0.45)';
    const s = 1 + r() * 2.2;
    ctx.fillRect(r() * w, r() * h, s, s);
  }
  // hairline cracks
  ctx.strokeStyle = 'rgba(92,70,52,0.35)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    let x = r() * w;
    let y = r() * h;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 10; k++) {
      x += (r() - 0.5) * 34;
      y += (r() - 0.3) * 26;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  if (seams) {
    const step = w / 2;
    for (let k = 0; k <= 2; k++) {
      const p = k * step;
      ctx.fillStyle = 'rgba(86,64,46,0.55)';
      ctx.fillRect(p - 2, 0, 3, h);
      ctx.fillRect(0, p - 2, w, 3);
      ctx.fillStyle = 'rgba(255,246,226,0.55)';
      ctx.fillRect(p + 1, 0, 1, h);
      ctx.fillRect(0, p + 1, w, 1);
    }
  }
  grain(ctx, w, h, 16, seed + 1);
}

export function concreteTex(): THREE.CanvasTexture {
  const [c, ctx] = cnv(1024, 1024);
  paintConcrete(ctx, 1024, 1024, 7, true);
  return toTex(c);
}

/** Dark-teal irregular stone paving (tileable voronoi). */
export function tealTileTex(): THREE.CanvasTexture {
  const W = 512;
  const [c, ctx] = cnv(W, W);
  const r = rng(31);
  const n = 46;
  const pts: { x: number; y: number; t: number }[] = [];
  for (let i = 0; i < n; i++) pts.push({ x: r() * W, y: r() * W, t: r() });
  const img = ctx.createImageData(W, W);
  const d = img.data;
  const base = [33, 92, 88];
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      let d1 = 1e9,
        d2 = 1e9,
        id = 0;
      for (let i = 0; i < n; i++) {
        let dx = Math.abs(x - pts[i].x);
        let dy = Math.abs(y - pts[i].y);
        if (dx > W / 2) dx = W - dx;
        if (dy > W / 2) dy = W - dy;
        const dd = dx * dx + dy * dy;
        if (dd < d1) {
          d2 = d1;
          d1 = dd;
          id = i;
        } else if (dd < d2) d2 = dd;
      }
      const e = Math.sqrt(d2) - Math.sqrt(d1);
      const t = pts[id].t;
      let k = 0.82 + t * 0.32;
      let rr = base[0] * k,
        gg = base[1] * k,
        bb = base[2] * k;
      if (e < 2.2) {
        rr = 14;
        gg = 40;
        bb = 42;
      } else if (e < 5) {
        rr *= 1.22;
        gg *= 1.16;
        bb *= 1.12;
      }
      const o = (y * W + x) * 4;
      d[o] = rr;
      d[o + 1] = gg;
      d[o + 2] = bb;
      d[o + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  grain(ctx, W, W, 14, 4);
  return toTex(c);
}

/** Cream stone ashlar bricks (#F7F6F2). 1 tile = 4 world units. */
export function creamBrickTex(): THREE.CanvasTexture {
  const W = 512;
  const [c, ctx] = cnv(W, W);
  const r = rng(12);
  ctx.fillStyle = '#cdbfa6';
  ctx.fillRect(0, 0, W, W);
  const bh = 42.666;
  const bw = 128;
  for (let row = 0; row < 12; row++) {
    const off = row % 2 ? bw / 2 : 0;
    for (let col = -1; col < 5; col++) {
      const x = col * bw + off + 2;
      const y = row * bh + 2;
      const v = 0.94 + r() * 0.06;
      const cr = Math.round(247 * v),
        cg = Math.round(246 * v),
        cb = Math.round(242 * v * 0.985);
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.fillRect(x, y, bw - 4, bh - 4);
      ctx.fillStyle = 'rgba(150,120,90,0.18)';
      ctx.fillRect(x, y + bh - 8, bw - 4, 4);
      ctx.fillRect(x + bw - 8, y, 4, bh - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillRect(x, y, bw - 4, 2);
    }
  }
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = `rgba(140,110,80,${0.1 + r() * 0.2})`;
    ctx.fillRect(r() * W, r() * W, 1.5, 1.5);
  }
  grain(ctx, W, W, 8, 9);
  return toTex(c);
}

/** Terracotta roof tiles (#99472F). */
export function terracottaTex(): THREE.CanvasTexture {
  const W = 256;
  const [c, ctx] = cnv(W, W);
  const r = rng(77);
  ctx.fillStyle = '#7d3622';
  ctx.fillRect(0, 0, W, W);
  const th = 32;
  const tw = 32;
  for (let row = 0; row < W / th + 1; row++) {
    const off = row % 2 ? tw / 2 : 0;
    for (let col = -1; col < W / tw + 1; col++) {
      const x = col * tw + off;
      const y = row * th;
      const v = 0.9 + r() * 0.15;
      ctx.fillStyle = `rgb(${Math.round(153 * v)},${Math.round(71 * v)},${Math.round(47 * v)})`;
      ctx.beginPath();
      ctx.moveTo(x + 1, y);
      ctx.lineTo(x + tw - 1, y);
      ctx.lineTo(x + tw - 1, y + th - 8);
      ctx.quadraticCurveTo(x + tw / 2, y + th + 2, x + 1, y + th - 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,200,160,0.18)';
      ctx.fillRect(x + 4, y + 2, 3, th - 12);
    }
  }
  grain(ctx, W, W, 10, 3);
  return toTex(c);
}

/** Brushed gold with crisp silicon circuit traces (for windmill sails). */
export function goldCircuitTex(): THREE.CanvasTexture {
  const w = 512,
    h = 1024;
  const [c, ctx] = cnv(w, h);
  const r = rng(5);
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#e6c873');
  g.addColorStop(0.5, '#d9b85e');
  g.addColorStop(1, '#c9a34a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // brushed streaks (along sail length)
  for (let i = 0; i < 700; i++) {
    ctx.fillStyle = r() < 0.5 ? `rgba(255,240,190,${0.08 + r() * 0.12})` : `rgba(130,96,30,${0.05 + r() * 0.1})`;
    ctx.fillRect(r() * w, r() * h, 1 + r(), 40 + r() * 260);
  }
  // inset border
  ctx.strokeStyle = '#8a6a22';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, w - 28, h - 28);
  ctx.strokeStyle = 'rgba(255,240,190,0.7)';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, w - 48, h - 48);
  // circuit traces: orthogonal + 45° routing, pads and vias
  const traces = (seed: number, col: string, lw: number) => {
    const rr = rng(seed);
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < 9; i++) {
      let x = 60 + Math.floor(rr() * 8) * 50;
      let y = h - 60;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const pts: [number, number][] = [[x, y]];
      for (let k = 0; k < 5; k++) {
        const len = 60 + rr() * 160;
        y -= len;
        ctx.lineTo(x, y);
        const dir = rr() < 0.5 ? -1 : 1;
        const jog = 30 + Math.floor(rr() * 2) * 30;
        if (x + dir * jog > 50 && x + dir * jog < w - 50) {
          x += dir * jog;
          y -= jog;
          ctx.lineTo(x, y);
        }
        pts.push([x, y]);
        if (y < 80) break;
      }
      ctx.stroke();
      const [ex, ey] = pts[pts.length - 1];
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(ex, ey, lw * 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f7e3a4';
      ctx.beginPath();
      ctx.arc(ex, ey, lw * 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  traces(11, 'rgba(255,238,180,0.55)', 9);
  traces(11, '#7b5b18', 5);
  // a die block
  ctx.fillStyle = '#6e5014';
  ctx.fillRect(w / 2 - 70, 120, 140, 140);
  ctx.fillStyle = '#d9b85e';
  ctx.fillRect(w / 2 - 56, 134, 112, 112);
  ctx.fillStyle = '#6e5014';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(w / 2 - 66 + i * 24, 100, 8, 20);
    ctx.fillRect(w / 2 - 66 + i * 24, 260, 8, 20);
  }
  drawXMark(ctx, w / 2 - 40, 158, 22, '#6e5014', { bars: false });
  return toTex(c);
}

export function checkerTex(nx = 16, ny = 2, a = '#121212', b = '#F7F6F2'): THREE.CanvasTexture {
  const cs = 32;
  const [c, ctx] = cnv(nx * cs, ny * cs);
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      ctx.fillStyle = (x + y) % 2 ? a : b;
      ctx.fillRect(x * cs, y * cs, cs, cs);
    }
  const t = toTex(c);
  t.magFilter = THREE.NearestFilter;
  return t;
}

export function flagTex(kind: 'lime' | 'checker'): THREE.CanvasTexture {
  const w = 256,
    h = 512;
  const [c, ctx] = cnv(w, h);
  if (kind === 'lime') {
    ctx.fillStyle = PAL.lime;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = PAL.obsidian;
    ctx.fillRect(0, 0, w, 26);
    const s = 52;
    drawXMark(ctx, (w - s * XMARK_W) / 2, 150, s, PAL.obsidian, { bars: true, barAlpha: [1, 0.72] });
    ctx.fillRect(0, h - 14, w, 14);
  } else {
    ctx.fillStyle = PAL.cream;
    ctx.fillRect(0, 0, w, h);
    const cs = 64;
    for (let y = 0; y < h / cs; y++)
      for (let x = 0; x < w / cs; x++) {
        if ((x + y) % 2) {
          ctx.fillStyle = PAL.obsidian;
          ctx.fillRect(x * cs, y * cs + 26, cs, cs);
        }
      }
    ctx.fillStyle = PAL.obsidian;
    ctx.fillRect(0, 0, w, 26);
  }
  return toTex(c, { repeat: false });
}

/** Quarter-pipe surface: concrete base + clean X Layer mural (obsidian on acid lime). */
export function rampMuralTex(lenUnits: number, arcUnits: number): THREE.CanvasTexture {
  const W = 2048;
  const H = Math.round((W * arcUnits) / lenUnits / 4) * 4;
  const [c, ctx] = cnv(W, H);
  // tile concrete at the same world scale (8 units per 1024 px tile => 128 px / unit)
  const [tc, tctx] = cnv(512, 512);
  paintConcrete(tctx, 512, 512, 21, false);
  const pxPerUnit = W / lenUnits;
  const tileUnits = 4;
  const tilePx = tileUnits * pxPerUnit;
  for (let x = 0; x < W; x += tilePx) for (let y = 0; y < H; y += tilePx) ctx.drawImage(tc, x, y, tilePx, tilePx);
  // concrete pour seams across the ramp every 4 units
  for (let x = 0; x < W; x += tilePx) {
    ctx.fillStyle = 'rgba(86,64,46,0.5)';
    ctx.fillRect(x, 0, 3, H);
    ctx.fillStyle = 'rgba(255,246,226,0.45)';
    ctx.fillRect(x + 3, 0, 1, H);
  }
  // Mural panel (v: 0 bottom -> 1 top; canvas y inverted)
  const u0 = 0.03 * W,
    u1 = 0.37 * W;
  const v0 = 0.14 * H,
    v1 = 0.9 * H;
  const px = u0,
    py = H - v1,
    pw = u1 - u0,
    ph = v1 - v0;
  // soft overspray halo
  ctx.save();
  ctx.filter = 'blur(6px)';
  ctx.fillStyle = 'rgba(185,255,57,0.35)';
  rrect(ctx, px - 6, py - 6, pw + 12, ph + 12, 22);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = PAL.lime;
  rrect(ctx, px, py, pw, ph, 16);
  ctx.fill();
  // mark
  const s = Math.min(ph * 0.25, (pw * 0.84) / XMARK_W);
  const mx = px + (pw - s * XMARK_W) / 2;
  const my = py + (ph - s * 3) / 2;
  drawXMark(ctx, mx, my, s, PAL.obsidian, { bars: true, barAlpha: [1, 0.72] });
  // ink keyline around panel
  ctx.strokeStyle = PAL.obsidian;
  ctx.lineWidth = 6;
  rrect(ctx, px, py, pw, ph, 16);
  ctx.stroke();
  // micro tag
  ctx.fillStyle = PAL.obsidian;
  ctx.font = '700 30px "Space Grotesk", sans-serif';
  ctx.fillText('X YARD · 04', px + 18, py + ph - 18);
  grain(ctx, W, H, 6, 99);
  const t = toTex(c, { repeat: false });
  return t;
}

/** Fab X double-arch F emblem from the official SVG paths. */
const FAB_P1 =
  'M5610 5674 c-475 -76 -872 -422 -1004 -876 -42 -146 -45 -230 -38 -1058 l7 -775 110 0 110 0 0 860 c0 947 -5 872 64 1036 167 400 630 664 1067 609 253 -31 455 -130 620 -301 118 -124 188 -246 232 -408 l26 -96 4 -847 3 -848 110 0 110 0 -3 878 -4 877 -27 95 c-90 313 -304 573 -595 723 -243 126 -530 173 -792 131z';
const FAB_P2 =
  'M5625 5120 c-38 -10 -108 -38 -155 -62 -154 -77 -293 -243 -337 -402 -11 -41 -13 -153 -12 -576 1 -289 4 -658 8 -820 l6 -295 105 0 105 0 3 428 2 427 43 1 c23 1 197 5 387 8 l345 6 0 100 0 100 -390 5 -390 5 -3 229 c-2 143 1 253 8 295 30 170 164 308 345 356 183 47 390 -29 497 -183 34 -49 68 -142 68 -186 0 -54 7 -57 121 -54 l104 3 -3 60 c-10 256 -231 498 -509 559 -99 22 -259 20 -348 -4z';

export function drawFabF(ctx: CanvasRenderingContext2D, size: number, color: string) {
  // replicate SVG transform chain inside a 512 viewBox, scaled to `size`
  ctx.save();
  ctx.scale(size / 512, size / 512);
  ctx.translate(256, 256);
  ctx.scale(1.22, 1.22);
  ctx.translate(-534.8, -364.7);
  ctx.translate(0, 826);
  ctx.scale(0.1, -0.1);
  ctx.translate(-1667.51, -622.65);
  ctx.scale(1.21, 1.21);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 61 / 1.21;
  ctx.lineJoin = 'round';
  for (const p of [FAB_P1, FAB_P2]) {
    const path = new Path2D(p);
    ctx.fill(path);
    ctx.stroke(path);
  }
  ctx.restore();
}

export function fabEmblemTex(): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const S = 1024;
  const [c, ctx] = cnv(S, S);
  ctx.clearRect(0, 0, S, S);
  // dark gold keyline for crispness, then gold
  ctx.save();
  ctx.translate(S * 0.0, S * 0.0);
  ctx.shadowColor = 'rgba(0,0,0,0)';
  drawFabF(ctx, S, '#D9B85E');
  ctx.restore();
  const [e, ectx] = cnv(S, S);
  ectx.fillStyle = '#000';
  ectx.fillRect(0, 0, S, S);
  drawFabF(ectx, S, '#7a5f1e');
  return { map: toTex(c, { repeat: false }), emissive: toTex(e, { repeat: false }) };
}

/** Obsidian hero cube faces with inset acid-lime seam. */
export function heroSeamTex(aspect = 1, H = 256): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const W = Math.round(H * aspect);
  const [c, ctx] = cnv(W, H);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#262628');
  g.addColorStop(1, '#101010');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const inset = 26;
  ctx.strokeStyle = '#0a0a0a';
  ctx.lineWidth = 14;
  ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  ctx.strokeStyle = PAL.lime;
  ctx.lineWidth = 6;
  ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  // tiny corner vias
  ctx.fillStyle = PAL.lime;
  for (const [x, y] of [
    [inset, inset],
    [W - inset, inset],
    [inset, H - inset],
    [W - inset, H - inset],
  ])
    ctx.fillRect(x - 7, y - 7, 14, 14);
  const [e, ectx] = cnv(W, H);
  ectx.fillStyle = '#000';
  ectx.fillRect(0, 0, W, H);
  ectx.strokeStyle = PAL.lime;
  ectx.lineWidth = 6;
  ectx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  ectx.fillStyle = PAL.lime;
  for (const [x, y] of [
    [inset, inset],
    [W - inset, inset],
    [inset, H - inset],
    [W - inset, H - inset],
  ])
    ectx.fillRect(x - 7, y - 7, 14, 14);
  return { map: toTex(c, { repeat: false }), emissive: toTex(e, { repeat: false }) };
}

/** Inlaid lime X|| pad for the Wafer Reef. */
export function padTex(): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const W = 512,
    H = 512;
  const make = (glowOnly: boolean) => {
    const [c, ctx] = cnv(W, H);
    ctx.fillStyle = glowOnly ? '#000' : '#10201f';
    ctx.fillRect(0, 0, W, H);
    if (!glowOnly) {
      ctx.strokeStyle = '#3c4f4d';
      ctx.lineWidth = 16;
      ctx.strokeRect(8, 8, W - 16, H - 16);
    }
    const s = 96;
    drawXMark(ctx, (W - s * XMARK_W) / 2, (H - s * 3) / 2, s, PAL.lime, { bars: true, barAlpha: [1, 0.7] });
    return toTex(c, { repeat: false });
  };
  return { map: make(false), emissive: make(true) };
}

/** Hot-air balloon envelope: obsidian gores + lime band with X|| marks. u = around, v = up. */
export function balloonTex(kind: 'xlayer' | 'stripe'): THREE.CanvasTexture {
  const W = 1024,
    H = 512;
  const [c, ctx] = cnv(W, H);
  if (kind === 'xlayer') {
    ctx.fillStyle = '#151515';
    ctx.fillRect(0, 0, W, H);
    const b0 = H * 0.34,
      b1 = H * 0.6;
    ctx.fillStyle = PAL.lime;
    ctx.fillRect(0, b0, W, b1 - b0);
    ctx.fillStyle = '#0b0b0b';
    ctx.fillRect(0, b0 - 6, W, 6);
    ctx.fillRect(0, b1, W, 6);
    const s = (b1 - b0) * 0.25;
    for (let i = 0; i < 3; i++) {
      const cx = ((i + 0.5) / 3) * W;
      drawXMark(ctx, cx - (s * XMARK_W) / 2, b0 + (b1 - b0 - 3 * s) / 2, s, PAL.obsidian, {
        bars: true,
        barAlpha: [1, 0.7],
      });
    }
  } else {
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 ? PAL.cream : '#c9e86a';
      ctx.fillRect((i / 12) * W, 0, W / 12 + 1, H);
    }
  }
  // gores
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 12; i++) {
    const x = (i / 12) * W;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  return toTex(c);
}

export function sandTex(): THREE.CanvasTexture {
  const W = 256;
  const [c, ctx] = cnv(W, W);
  ctx.fillStyle = '#f1dcaf';
  ctx.fillRect(0, 0, W, W);
  const r = rng(8);
  for (let i = 0; i < 30; i++) wrapBlob(ctx, W, W, r() * W, r() * W, 20 + r() * 50, 'rgba(210,170,110,0.12)');
  grain(ctx, W, W, 18, 2);
  return toTex(c);
}

/* ───────────────────────── ETCH v2 · Phase 2 PBR surface kit ───────────────────────── */

/** Warm sunlit travertine paving inlaid with etched copper TapeOut PCB bus lines & vias. Tileable, 1 tile ≈ 9 m. */
export function travertineTex(): THREE.CanvasTexture {
  const W = 512;
  const [c, ctx] = cnv(W, W);
  const r = rng(77);
  ctx.fillStyle = '#ead8b8';
  ctx.fillRect(0, 0, W, W);
  for (let i = 0; i < 70; i++) wrapBlob(ctx, W, W, r() * W, r() * W, 24 + r() * 120, r() < 0.5 ? `rgba(196,160,112,${0.05 + r() * 0.07})` : `rgba(255,246,226,${0.06 + r() * 0.09})`);
  // banded sedimentary veins running along the deck
  for (let i = 0; i < 26; i++) {
    const x = r() * W, wv = 1 + r() * 4;
    ctx.fillStyle = r() < 0.6 ? `rgba(170,128,82,${0.06 + r() * 0.1})` : `rgba(255,250,236,${0.12 + r() * 0.14})`;
    for (let y = 0; y < W; y += 4) ctx.fillRect(x + Math.sin(y * 0.02 + i) * 5, y, wv, 4);
  }
  // etched silicon-copper PCB traces & micro-vias running cleanly along stone channels
  ctx.strokeStyle = 'rgba(184,116,58,0.42)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const laneX of [W * 0.16, W * 0.84]) {
    ctx.beginPath();
    ctx.moveTo(laneX, 0);
    ctx.lineTo(laneX, W * 0.34);
    ctx.lineTo(laneX + (laneX < W / 2 ? 22 : -22), W * 0.44);
    ctx.lineTo(laneX + (laneX < W / 2 ? 22 : -22), W * 0.72);
    ctx.lineTo(laneX, W * 0.82);
    ctx.lineTo(laneX, W);
    ctx.stroke();
    for (const vy of [W * 0.25, W * 0.58, W * 0.92]) {
      const vx = vy > W * 0.4 && vy < W * 0.75 ? laneX + (laneX < W / 2 ? 22 : -22) : laneX;
      ctx.fillStyle = '#c88b3a';
      ctx.beginPath(); ctx.arc(vx, vy, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff0cc';
      ctx.beginPath(); ctx.arc(vx, vy, 2.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  // travertine pores
  for (let i = 0; i < 520; i++) {
    const x = r() * W, y = r() * W, l = 2 + r() * 9;
    ctx.fillStyle = `rgba(128,94,60,${0.22 + r() * 0.3})`;
    ctx.fillRect(x, y, 1.3, l);
  }
  // slab joints (3 slabs across, 2 along)
  ctx.fillStyle = 'rgba(110,78,48,0.58)';
  for (const p of [0, W / 3, (2 * W) / 3]) ctx.fillRect(p, 0, 2, W);
  for (const p of [0, W / 2]) ctx.fillRect(0, p, W, 2);
  ctx.fillStyle = 'rgba(255,248,232,0.62)';
  for (const p of [0, W / 3, (2 * W) / 3]) ctx.fillRect(p + 2, 0, 1, W);
  for (const p of [0, W / 2]) ctx.fillRect(0, p + 2, W, 1);
  grain(ctx, W, W, 12, 78);
  return toTex(c);
}

/** Directional brushed-metal albedo (copper / gold / steel). Streaks run along +v. */
export function brushedTex(dark: string, mid: string, light: string, seed = 3): THREE.CanvasTexture {
  const W = 256;
  const [c, ctx] = cnv(W, W);
  const r = rng(seed);
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, dark); g.addColorStop(0.45, mid); g.addColorStop(0.7, light); g.addColorStop(1, mid);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, W);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = r() < 0.5 ? `rgba(255,255,255,${0.04 + r() * 0.1})` : `rgba(0,0,0,${0.04 + r() * 0.09})`;
    ctx.fillRect(r() * W, r() * W, 1, 20 + r() * 140);
  }
  return toTex(c);
}

/** Alpha chevron strip (`> > >` pointing to +v) with a solid centre bus trace. White on transparent; tint via material. */
export function chevronTex(bus = true): THREE.CanvasTexture {
  const W = 128, H = 128;
  const [c, ctx] = cnv(W, H);
  ctx.clearRect(0, 0, W, H);
  if (bus) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fillRect(W / 2 - 4, 0, 8, H);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(W / 2 - 9, 0, 18, H);
  }
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 11;
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(10, 84); ctx.lineTo(W / 2, 36); ctx.lineTo(W - 10, 84);
  ctx.stroke();
  const t = toTex(c);
  t.anisotropy = 8;
  return t;
}

/** Launch kicker runway: dark copper with lime hazard edges and glowing sky-launch arrows. u across, v along. */
export function runwayTex(): THREE.CanvasTexture {
  const W = 256, H = 256;
  const [c, ctx] = cnv(W, H);
  ctx.fillStyle = '#3b2416';
  ctx.fillRect(0, 0, W, H);
  const r = rng(12);
  for (let i = 0; i < 400; i++) { ctx.fillStyle = `rgba(230,150,90,${0.05 + r() * 0.08})`; ctx.fillRect(r() * W, r() * H, 1, 8 + r() * 40); }
  for (const x0 of [0, W - 30]) {
    for (let y = -30; y < H + 30; y += 30) {
      ctx.fillStyle = PAL.lime;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + 30, y - 15); ctx.lineTo(x0 + 30, y); ctx.lineTo(x0, y + 15); ctx.fill();
    }
  }
  ctx.fillStyle = '#e0873d';
  ctx.fillRect(40, 0, 6, H); ctx.fillRect(W - 46, 0, 6, H);
  ctx.fillStyle = PAL.lime;
  for (const y of [70, 190]) {
    ctx.beginPath(); ctx.moveTo(W / 2, y - 46); ctx.lineTo(W / 2 + 56, y + 14); ctx.lineTo(W / 2 + 26, y + 14); ctx.lineTo(W / 2 + 26, y + 46);
    ctx.lineTo(W / 2 - 26, y + 46); ctx.lineTo(W / 2 - 26, y + 14); ctx.lineTo(W / 2 - 56, y + 14); ctx.closePath(); ctx.fill();
  }
  return toTex(c);
}

/** Soft white radial glow, clamped. */
export function glowTex(): THREE.CanvasTexture {
  const [c, ctx] = cnv(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 63);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.55)'); g.addColorStop(0.6, 'rgba(255,255,255,0.14)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  return toTex(c, { repeat: false });
}

/** Frothy sea-foam ring (white on transparent) for piers, islands and landmarks at the waterline. */
export function foamTex(): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = cnv(S, S);
  const r = rng(91);
  ctx.clearRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) {
    const a = r() * Math.PI * 2, rad = S * (0.3 + 0.17 * Math.pow(r(), 0.7));
    const x = S / 2 + Math.cos(a) * rad, y = S / 2 + Math.sin(a) * rad, s = 2 + r() * 7;
    ctx.fillStyle = `rgba(255,255,255,${0.18 + r() * 0.5})`;
    ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill();
  }
  const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.27, S / 2, S / 2, S * 0.5);
  g.addColorStop(0, 'rgba(255,255,255,0.75)'); g.addColorStop(0.35, 'rgba(255,255,255,0.25)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(S / 2, S / 2, S * 0.5, 0, Math.PI * 2); ctx.arc(S / 2, S / 2, S * 0.27, 0, Math.PI * 2, true); ctx.fill();
  return toTex(c, { repeat: false });
}

/** Wafer die grid for the TapeOut globe: pearl base with fine gold scribe lines. */
export function waferTex(): THREE.CanvasTexture {
  const W = 512, H = 256;
  const [c, ctx] = cnv(W, H);
  ctx.fillStyle = '#f2eee8';
  ctx.fillRect(0, 0, W, H);
  const r = rng(55);
  for (let y = 0; y < H; y += 16) for (let x = 0; x < W; x += 16) {
    ctx.fillStyle = r() < 0.08 ? 'rgba(185,255,57,0.35)' : `rgba(${200 + r() * 40},${190 + r() * 40},${230 + r() * 25},0.35)`;
    ctx.fillRect(x + 2, y + 2, 12, 12);
  }
  ctx.fillStyle = 'rgba(190,150,70,0.75)';
  for (let x = 0; x < W; x += 16) ctx.fillRect(x, 0, 1.5, H);
  for (let y = 0; y < H; y += 16) ctx.fillRect(0, y, W, 1.5);
  return toTex(c);
}

/** Small tileable painted surfaces for the island dioramas. A tile covers four metres. */
export function surfaceTex(role: BoxDef['role']): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = cnv(S, S);
  const r = rng(137 + role.charCodeAt(0) * 11 + role.charCodeAt(1));
  const palette: Record<BoxDef['role'], string[]> = {
    stone: ['#c59869', '#ffedbf', '#f2d5a6', '#f8dfb3', '#eac399'],
    grass: ['#53b66a', '#44ab65', '#68c86e', '#7bd378', '#398e58'],
    wood: ['#72422b', '#eeb969', '#cf8946', '#df9c51', '#f3c97e'],
    copper: ['#aa654f', '#de9760', '#f1b77b', '#d1804e', '#ffdb91'],
    obsidian: ['#252039', '#42405d', '#51516f', '#383651', '#686685'],
    sand: ['#f6dfad', '#f0cc91', '#ffedc3', '#e0b985', '#ffe3ad'],
    brick: ['#e6a47e', '#c86946', '#df855a', '#e98563', '#d17752'],
  };
  const p = palette[role];
  ctx.fillStyle = p[0]; ctx.fillRect(0, 0, S, S);
  const pick = () => p[1 + Math.floor(r() * 4)];
  if (role === 'grass' || role === 'sand') {
    // Small, sparse brush marks rather than noisy photoreal texture grain.
    for (let i = 0; i < 105; i++) {
      const x = r() * S, y = r() * S, s = 1 + r() * (i < 24 ? 7 : 2.4);
      ctx.fillStyle = pick(); ctx.globalAlpha = i < 24 ? 0.42 : 0.73;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        ctx.beginPath(); ctx.ellipse(x + ox, y + oy, s, s * 0.58, -0.4, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    if (role === 'grass') {
      ctx.strokeStyle = '#388a52'; ctx.lineWidth = 1.4;
      for (let i = 0; i < 16; i++) {
        const x = 8 + r() * 240, y = 8 + r() * 240;
        ctx.beginPath(); ctx.moveTo(x - 4, y - 4); ctx.lineTo(x, y); ctx.lineTo(x + 2, y - 6); ctx.stroke();
      }
    }
  } else {
    const rows = role === 'brick' ? 10 : role === 'wood' ? 6 : role === 'obsidian' ? 3 : 4;
    const cols = role === 'wood' ? 2 : role === 'brick' ? 5 : 4;
    const w = S / cols, h = S / rows;
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      const x = (col - (row % 2) * 0.5) * w, y = row * h;
      const fill = pick();
      const draw = (px: number) => {
        ctx.fillStyle = fill; rrect(ctx, px + 1.2, y + 1.3, w - 2.4, h - 2.6, 1.8); ctx.fill();
        ctx.fillStyle = 'rgba(255,245,215,.30)'; ctx.fillRect(px + 3, y + 2.2, w - 6, 1.8);
        ctx.fillStyle = 'rgba(51,28,36,.14)'; ctx.fillRect(px + 2.5, y + h - 4, w - 5, 2);
      };
      draw(x); if (x < 0) draw(x + S);
    }
    if (role === 'wood') {
      for (let i = 0; i < 62; i++) {
        const x = r() * S, y = r() * S, wv = 8 + r() * 54;
        ctx.strokeStyle = i % 2 ? '#754d3055' : '#fff4c27a'; ctx.lineWidth = 1.2;
        for (const px of [x, x - S]) {
          ctx.beginPath(); ctx.moveTo(px, y); ctx.bezierCurveTo(px + wv * .25, y - 2.4, px + wv * .62, y + 2.1, px + wv, y); ctx.stroke();
        }
      }
    } else if (role === 'copper' || role === 'obsidian') {
      for (let i = 0; i < 13; i++) {
        const x = 8 + (i % 7) * 37, y = i < 7 ? 13 : 143;
        ctx.strokeStyle = role === 'copper' ? '#823d315e' : '#d0935c91'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 24); ctx.lineTo(x + 12, y + 36); ctx.lineTo(x + 12, y + 62); ctx.stroke();
        for (const [vx, vy] of [[x, y], [x + 12, y + 62]]) {
          ctx.fillStyle = role === 'copper' ? '#ffdc94' : '#e6b177'; ctx.beginPath(); ctx.arc(vx, vy, 3, 0, Math.PI * 2); ctx.fill();
        }
      }
    } else {
      ctx.fillStyle = '#9c6b4149';
      for (let i = 0; i < 120; i++) ctx.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 1.5);
    }
  }
  return toTex(c);
}

/** Printed balloon fabric with contrasting gores and repeating X Layer badge. */
export function islandBalloonTex(index: number): THREE.CanvasTexture {
  const W = 512, H = 256;
  const [c, ctx] = cnv(W, H);
  const colors = [
    ['#ff755b', '#ffce72', '#fff1c8'], ['#17baad', '#74e8d4', '#fff1ce'], ['#826bdd', '#f5a252', '#ffe4bb'],
  ][index % 3];
  for (let i = 0; i < 12; i++) {
    const x = i * W / 12;
    ctx.fillStyle = colors[i % colors.length]; ctx.fillRect(x, 0, W / 12 + 1, H);
    ctx.fillStyle = '#14182144'; ctx.fillRect(x, 0, 2, H);
    ctx.fillStyle = '#ffffff48'; ctx.fillRect(x + 4, 0, 1, H);
  }
  ctx.fillStyle = PAL.ink; ctx.fillRect(0, 101, W, 61);
  ctx.fillStyle = colors[2]; ctx.fillRect(0, 106, W, 51);
  for (let i = 0; i < 4; i++) drawXMark(ctx, 42 + i * 128, 115, 11, PAL.ink, { bars: true });
  return toTex(c);
}

export type LogicGateKind = 'NOT' | 'NAND' | 'STEP' | 'XOR' | 'ADD' | 'ALU';

/**
 * Dark anodized architectural silicon skyway deck: machined obsidian-slate slabs, ink panel seams,
 * and inlaid copper-gold PCB bus traces + glowing micro-vias (1 tile ≈ 9 m).
 */
export function siliconDeckTex(): THREE.CanvasTexture {
  const W = 512;
  const [c, ctx] = cnv(W, W);
  const r = rng(109);
  const bg = ctx.createLinearGradient(0, 0, W, 0);
  bg.addColorStop(0, '#18202b');
  bg.addColorStop(0.5, '#222d3c');
  bg.addColorStop(1, '#18202b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, W);

  for (let i = 0; i < 65; i++) {
    wrapBlob(ctx, W, W, r() * W, r() * W, 28 + r() * 110, r() < 0.5 ? 'rgba(9,13,18,0.16)' : 'rgba(66,92,124,0.09)');
  }
  // Machined wafer brushing lines along the track travel axis
  for (let i = 0; i < 480; i++) {
    ctx.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.028)' : 'rgba(6,10,14,0.065)';
    ctx.fillRect(r() * W, r() * W, 1.4, 24 + r() * 110);
  }
  // Subtle micro-grid etched inside each silicon tile
  ctx.strokeStyle = 'rgba(102, 251, 216, 0.065)';
  ctx.lineWidth = 1;
  for (let p = 64; p < W; p += 64) {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, W); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(W, p); ctx.stroke();
  }
  // Etched copper-gold PCB bus traces + vias along lane rails
  for (const [laneX, dir] of [[W * 0.14, 1], [W * 0.24, -1], [W * 0.76, 1], [W * 0.86, -1]] as const) {
    ctx.strokeStyle = 'rgba(214, 134, 62, 0.42)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(laneX, 0);
    ctx.lineTo(laneX, W * 0.34);
    ctx.lineTo(laneX + dir * 20, W * 0.43);
    ctx.lineTo(laneX + dir * 20, W * 0.72);
    ctx.lineTo(laneX, W * 0.81);
    ctx.lineTo(laneX, W);
    ctx.stroke();
    for (const [vy, lit] of [[W * 0.24, false], [W * 0.58, true], [W * 0.9, false]] as const) {
      const vx = vy > W * 0.4 && vy < W * 0.76 ? laneX + dir * 20 : laneX;
      ctx.fillStyle = '#d9963e';
      ctx.beginPath(); ctx.arc(vx, vy, 5.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = lit ? '#b9ff39' : '#fff0c2';
      ctx.beginPath(); ctx.arc(vx, vy, 2.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Slab expansion joints: crisp ink grooves + subtle slate bevel edge
  ctx.fillStyle = '#090c11';
  for (const p of [0, W / 3, (2 * W) / 3]) ctx.fillRect(p, 0, 3, W);
  for (const p of [0, W / 2]) ctx.fillRect(0, p, W, 3);
  ctx.fillStyle = 'rgba(130, 168, 206, 0.22)';
  for (const p of [0, W / 3, (2 * W) / 3]) ctx.fillRect(p + 3, 0, 1, W);
  for (const p of [0, W / 2]) ctx.fillRect(0, p + 3, W, 1);
  grain(ctx, W, W, 10, 113);
  return toTex(c);
}

/**
 * Crisp graphic hardware billboard: obsidian plate, brushed-gold + ink keylines, bold accent bar and shadowed lettering.
 * Returned texture is unique; callers own disposal.
 */
export function labelTex(title: string, sub: string, accent: string, opts: { w?: number; h?: number; align?: 'center' | 'left'; titleColor?: string } = {}): THREE.CanvasTexture {
  const W = opts.w ?? 1024, H = opts.h ?? 160;
  const [c, ctx] = cnv(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#18202a'); g.addColorStop(1, '#0b0f15');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#07090d'; ctx.lineWidth = 10; ctx.strokeRect(3, 3, W - 6, H - 6);
  ctx.strokeStyle = '#d9b85e'; ctx.lineWidth = 4; ctx.strokeRect(8, 8, W - 16, H - 16);
  ctx.fillStyle = accent; ctx.fillRect(14, 14, W - 28, Math.max(9, Math.round(H * 0.065)));
  const cx = opts.align === 'left' ? 44 : W / 2;
  ctx.textAlign = opts.align === 'left' ? 'left' : 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(H * 0.36)}px "Space Grotesk", sans-serif`;
  ctx.fillStyle = '#05070a';
  ctx.fillText(title, cx, H * (sub ? 0.44 : 0.56) + 3, W - 64);
  ctx.fillStyle = opts.titleColor ?? '#fbf8ef';
  ctx.fillText(title, cx, H * (sub ? 0.44 : 0.56), W - 64);
  if (sub) {
    ctx.fillStyle = accent;
    ctx.font = `700 ${Math.round(H * 0.21)}px "JetBrains Mono", monospace`;
    ctx.fillText(sub, cx, H * 0.77, W - 64);
  }
  const t = toTex(c, { repeat: false });
  t.anisotropy = 8;
  return t;
}

/**
 * Diegetic logic-gate overhead marquee: draws an IEEE logic symbol schematic + live truth-table equation.
 */
export function gateMarqueeTex(
  title: string,
  gateKind: LogicGateKind,
  formula: string,
  sub: string,
  accent: string,
  w = 1024,
  h = 160,
): THREE.CanvasTexture {
  const [c, ctx] = cnv(w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#141c26'); g.addColorStop(1, '#090d13');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#05070a'; ctx.lineWidth = 10; ctx.strokeRect(3, 3, w - 6, h - 6);
  ctx.strokeStyle = '#d9b85e'; ctx.lineWidth = 4; ctx.strokeRect(8, 8, w - 16, h - 16);
  ctx.fillStyle = accent; ctx.fillRect(14, 14, w - 28, Math.max(8, Math.round(h * 0.06)));

  // Left IEEE gate symbol schematic bay
  const bx = 26, by = 28, bw = 152, bh = h - 46;
  ctx.fillStyle = 'rgba(11, 16, 23, 0.9)';
  rrect(ctx, bx, by, bw, bh, 8); ctx.fill();
  ctx.strokeStyle = accent; ctx.lineWidth = 3; rrect(ctx, bx, by, bw, bh, 8); ctx.stroke();

  const sx = bx + bw * 0.5, sy = by + bh * 0.5;
  ctx.strokeStyle = '#f7f6f2'; ctx.fillStyle = accent; ctx.lineWidth = 4.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (gateKind === 'NOT') {
    ctx.beginPath(); ctx.moveTo(sx - 44, sy); ctx.lineTo(sx - 22, sy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx - 22, sy - 24); ctx.lineTo(sx + 18, sy); ctx.lineTo(sx - 22, sy + 24); ctx.closePath();
    ctx.fillStyle = 'rgba(185,255,57,0.2)'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(sx + 25, sy, 6.5, 0, Math.PI * 2); ctx.fillStyle = accent; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx + 32, sy); ctx.lineTo(sx + 48, sy); ctx.stroke();
  } else if (gateKind === 'NAND') {
    ctx.beginPath(); ctx.moveTo(sx - 44, sy - 12); ctx.lineTo(sx - 20, sy - 12); ctx.moveTo(sx - 44, sy + 12); ctx.lineTo(sx - 20, sy + 12); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx - 20, sy - 24); ctx.lineTo(sx, sy - 24); ctx.arc(sx, sy, 24, -Math.PI / 2, Math.PI / 2); ctx.lineTo(sx - 20, sy + 24); ctx.closePath();
    ctx.fillStyle = 'rgba(102,251,216,0.18)'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(sx + 31, sy, 6.5, 0, Math.PI * 2); ctx.fillStyle = accent; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx + 38, sy); ctx.lineTo(sx + 50, sy); ctx.stroke();
  } else if (gateKind === 'STEP') {
    ctx.fillStyle = 'rgba(102,251,216,0.16)';
    ctx.fillRect(sx - 28, sy - 26, 56, 52); ctx.strokeRect(sx - 28, sy - 26, 56, 52);
    ctx.beginPath(); ctx.moveTo(sx - 28, sy + 6); ctx.lineTo(sx - 15, sy + 14); ctx.lineTo(sx - 28, sy + 22); ctx.stroke();
    ctx.fillStyle = accent; ctx.font = '700 20px "JetBrains Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('CLK', sx + 4, sy);
  } else if (gateKind === 'XOR') {
    ctx.beginPath(); ctx.moveTo(sx - 32, sy - 24); ctx.quadraticCurveTo(sx - 18, sy, sx - 32, sy + 24); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx - 21, sy - 24); ctx.quadraticCurveTo(sx - 7, sy, sx - 21, sy + 24);
    ctx.quadraticCurveTo(sx + 16, sy + 24, sx + 34, sy); ctx.quadraticCurveTo(sx + 16, sy - 24, sx - 21, sy - 24);
    ctx.fillStyle = 'rgba(255,207,115,0.2)'; ctx.fill(); ctx.stroke();
  } else if (gateKind === 'ADD') {
    ctx.beginPath(); ctx.moveTo(sx - 30, sy - 26); ctx.lineTo(sx + 30, sy - 14); ctx.lineTo(sx + 30, sy + 14); ctx.lineTo(sx - 30, sy + 26); ctx.closePath();
    ctx.fillStyle = 'rgba(185,255,57,0.2)'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = accent; ctx.font = '700 28px "JetBrains Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('+', sx, sy + 1);
  } else {
    drawXMark(ctx, sx - 22, sy - 17, 11, accent, { bars: true, barAlpha: [1, 0.7] });
  }

  // Right text stack: gate title + large logic formula + subtitle
  const tx = bx + bw + 26, maxW = w - tx - 28;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(h * 0.25)}px "Space Grotesk", sans-serif`;
  ctx.fillStyle = '#05070a'; ctx.fillText(title, tx, h * 0.31 + 2, maxW);
  ctx.fillStyle = '#fbf8ef'; ctx.fillText(title, tx, h * 0.31, maxW);

  ctx.font = `700 ${Math.round(h * 0.27)}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#05070a'; ctx.fillText(formula, tx, h * 0.61 + 2, maxW);
  ctx.fillStyle = accent; ctx.fillText(formula, tx, h * 0.61, maxW);

  ctx.font = `600 ${Math.round(h * 0.145)}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#aab7c2'; ctx.fillText(sub, tx, h * 0.85, maxW);

  const t = toTex(c, { repeat: false });
  t.anisotropy = 8;
  return t;
}
