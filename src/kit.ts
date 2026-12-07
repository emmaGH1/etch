import * as THREE from 'three';
import { PAL } from './textures';

let gradient: THREE.DataTexture | null = null;
/** 3-step cel ramp shared by every toon material. */
export function toonRamp(): THREE.DataTexture {
  if (!gradient) {
    gradient = new THREE.DataTexture(new Uint8Array([72, 161, 255]), 3, 1, THREE.RedFormat);
    gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
    gradient.generateMipmaps = false;
    gradient.needsUpdate = true;
  }
  return gradient;
}

export function toon(
  opts: {
    color?: THREE.ColorRepresentation;
    map?: THREE.Texture | null;
    emissive?: THREE.ColorRepresentation;
    emissiveMap?: THREE.Texture | null;
    emissiveIntensity?: number;
    side?: THREE.Side;
    transparent?: boolean;
    opacity?: number;
    depthWrite?: boolean;
    fog?: boolean;
  } = {},
): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color: opts.color ?? 0xffffff,
    map: opts.map ?? null,
    gradientMap: toonRamp(),
    emissive: opts.emissive ?? 0x000000,
    emissiveMap: opts.emissiveMap ?? null,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    side: opts.side ?? THREE.FrontSide,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    depthWrite: opts.depthWrite ?? true,
    fog: opts.fog ?? true,
  });
}

/** Self-lit pigment: remains punchy under ACES without a bloom pass. */
export function glow(hex: THREE.ColorRepresentation, intensity = 2.2, additive = false, opacity = 1): THREE.MeshBasicMaterial {
  const c = new THREE.Color(hex).multiplyScalar(intensity);
  return new THREE.MeshBasicMaterial({
    color: c,
    toneMapped: true,
    transparent: additive || opacity < 1,
    opacity,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: !additive,
    fog: false,
  });
}

const inkHull = new THREE.MeshBasicMaterial({ color: PAL.ink, side: THREE.BackSide, toneMapped: false });
const inkLine = new THREE.LineBasicMaterial({ color: PAL.ink, transparent: true, opacity: 0.85, toneMapped: false });
const inkLineSoft = new THREE.LineBasicMaterial({ color: PAL.ink, transparent: true, opacity: 0.48, toneMapped: false });

export function isSharedInk(mat: THREE.Material) {
  return mat === inkHull || mat === inkLine || mat === inkLineSoft;
}

/** Back-face inverted-hull ink outline with constant world thickness. */
export function hull(mesh: THREE.Mesh, t = 0.06): THREE.Mesh {
  const g = mesh.geometry;
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const size = bb.getSize(new THREE.Vector3());
  const c = bb.getCenter(new THREE.Vector3());
  const o = new THREE.Mesh(g, inkHull);
  const sx = size.x > 1e-4 ? (size.x + 2 * t) / size.x : 1;
  const sy = size.y > 1e-4 ? (size.y + 2 * t) / size.y : 1;
  const sz = size.z > 1e-4 ? (size.z + 2 * t) / size.z : 1;
  o.scale.set(sx, sy, sz);
  o.position.set(c.x - c.x * sx, c.y - c.y * sy, c.z - c.z * sz);
  o.castShadow = false;
  o.receiveShadow = false;
  o.userData.ink = true;
  mesh.add(o);
  return o;
}

/** Crisp crease lines (1px ink) on hard edges. */
export function edges(mesh: THREE.Mesh, angle = 30, soft = false): THREE.LineSegments {
  const l = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, angle), soft ? inkLineSoft : inkLine);
  l.userData.ink = true;
  mesh.add(l);
  return l;
}

export function mesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  opts: { cast?: boolean; receive?: boolean; hull?: number; edges?: number | false; softEdges?: boolean } = {},
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = opts.receive ?? true;
  if (opts.hull) hull(m, opts.hull);
  if (opts.edges !== undefined && opts.edges !== false) edges(m, opts.edges, opts.softEdges);
  return m;
}

/** Box with UVs scaled to world units so tiling textures keep a constant texel density. */
export function boxUV(w: number, h: number, d: number, unit = 4): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // face order: px, nx, py, ny, pz, nz — 4 verts each
  const dims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++)
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / unit, (uv.getY(i) * dims[f][1]) / unit);
    }
  uv.needsUpdate = true;
  return g;
}

/** Thin flat ribbon along a polyline (in XZ) used for bus traces. */
export function traceGeometry(pts: THREE.Vector2[], width: number, y: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    const dir = new THREE.Vector2().subVectors(next, prev).normalize();
    // miter
    let nx = -dir.y,
      ny = dir.x;
    let scale = 1;
    if (i > 0 && i < n - 1) {
      const d1 = new THREE.Vector2().subVectors(p, prev).normalize();
      const n1 = new THREE.Vector2(-d1.y, d1.x);
      const m = new THREE.Vector2(nx, ny);
      scale = 1 / Math.max(0.5, m.dot(n1));
    }
    nx *= (width / 2) * scale;
    ny *= (width / 2) * scale;
    pos.push(p.x + nx, y, p.y + ny, p.x - nx, y, p.y - ny);
    if (i < n - 1) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Additive fading ribbon (speed ribbons / spark trails). uv.x 0 = head, 1 = tail. */
export function ribbon(
  curve: THREE.Curve<THREE.Vector3>,
  width: number,
  color: THREE.ColorRepresentation,
  opts: { segments?: number; up?: THREE.Vector3; intensity?: number; taper?: number } = {},
): THREE.Mesh {
  const seg = opts.segments ?? 64;
  const up = opts.up ?? new THREE.Vector3(0, 1, 0);
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t);
    const side = new THREE.Vector3().crossVectors(tan, up).normalize();
    const w = width * (1 - t * (opts.taper ?? 0.85));
    pos.push(p.x + side.x * w, p.y + side.y * w, p.z + side.z * w, p.x - side.x * w, p.y - side.y * w, p.z - side.z * w);
    uvs.push(t, 0, t, 1);
    if (i < seg) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  const col = new THREE.Color(color).multiplyScalar(opts.intensity ?? 2.4);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: col } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; varying vec2 vUv;
      void main(){
        float edge = 1.0 - abs(vUv.y*2.0-1.0);
        float core = smoothstep(0.0, 0.35, edge);
        float hot = smoothstep(0.55, 0.9, edge);
        float fade = pow(1.0 - vUv.x, 1.4) * smoothstep(0.0, 0.2, vUv.x);
        vec3 c = mix(uColor, vec3(1.6,1.7,1.4), hot*0.55);
        gl_FragColor = vec4(c, core * fade);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  return m;
}
