import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createUberToonMaterial } from './shaders/uberToon';
import { brushedTex, foamTex, rng } from './textures';

/** Key light direction (towards the sun). */
export const SUN_DIR = new THREE.Vector3(-60, 50, 26).normalize();
/** Visual sun sits low on the western horizon (golden hour); the water glint path runs towards it. */
export const SKY_SUN = new THREE.Vector3(-0.9, 0.14, -0.25).normalize();
export const HAZE = new THREE.Color('#cce7f3');

export function makeSky(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color('#1466d6') },
      uMid: { value: new THREE.Color('#58c4f4') },
      uHorizon: { value: new THREE.Color('#ffe0b4') },
      uWarm: { value: new THREE.Color('#ffb068') },
      uSun: { value: SKY_SUN },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith, uMid, uHorizon, uWarm, uSun;
      varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uMid, smoothstep(-0.01, 0.16, h));
        col = mix(col, uZenith, smoothstep(0.14, 0.72, h));
        float s = max(dot(d, uSun), 0.0);
        float band = exp(-abs(h) * 12.0);
        col = mix(col, uWarm, band * (0.18 + 0.45 * pow(max(0.0001, s), 3.0)));
        col += uWarm * pow(max(0.0001, s), 14.0) * 0.34;
        col += vec3(1.0, 0.9, 0.72) * pow(max(0.0001, s), 220.0) * 0.75;
        col += vec3(1.0, 0.95, 0.86) * smoothstep(0.9986, 0.9994, s) * 3.0;
        if (h < 0.0) col = mix(uHorizon, uHorizon * 0.92, smoothstep(0.0, 0.1, -h));
        gl_FragColor = vec4(col * 0.96, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 24), mat);
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

export interface Sea {
  mesh: THREE.Mesh;
  uniforms: { uTime: { value: number } };
}

/**
 * Sparkling sunlit Mediterranean bay: PBR-lit (takes skyway shadows + fog), animated multi-octave wave normals,
 * emerald→turquoise depth transition, fresnel sky reflection and an HDR golden glint road towards SKY_SUN.
 */
export function makeSea(low = false): Sea {
  const uniforms = { uTime: { value: 0 } };
  const mat = new THREE.MeshStandardMaterial({ color: '#14b2aa', roughness: 0.16, metalness: 0, envMapIntensity: 0.25 });
  if (low) mat.defines = { SEA_LOW: '' };
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.uniforms.uSun = { value: SKY_SUN };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSeaW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSeaW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vSeaW; uniform float uTime; uniform vec3 uSun;
        vec2 h2(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
        float vor(vec2 x, float t){
          vec2 n = floor(x), f = fract(x); float d1 = 8.0, d2 = 8.0;
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j)); vec2 o = h2(n + g); o = 0.5 + 0.42 * sin(t + 6.2831 * o);
            float d = length(g + o - f);
            if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
          }
          return d2 - d1;
        }
        vec3 seaNormal(vec2 p, float t, float dist){
          vec2 g = vec2(0.0);
          float far = 1.0 - smoothstep(80.0, 520.0, dist), near = 1.0 - smoothstep(25.0, 160.0, dist);
          vec2 d;
          d = normalize(vec2(1.0, 0.35));  g += d * 0.045 * cos(dot(d, p) * 0.32 + t * 0.9);
          d = normalize(vec2(-0.45, 1.0)); g += d * 0.04 * cos(dot(d, p) * 0.55 + t * 1.3);
          d = normalize(vec2(0.8, -0.65)); g += d * 0.05 * cos(dot(d, p) * 1.25 + t * 2.0) * far;
          d = normalize(vec2(-0.9, -0.3)); g += d * 0.05 * cos(dot(d, p) * 2.3 + t * 2.7) * far;
          d = normalize(vec2(0.2, 1.0));   g += d * 0.06 * cos(dot(d, p) * 4.6 + t * 3.9) * near;
          d = normalize(vec2(1.0, -0.15)); g += d * 0.05 * cos(dot(d, p) * 7.9 + t * 5.1) * near;
          return normalize(vec3(-g.x, 1.0, -g.y));
        }`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        float seaDist = length(vSeaW - cameraPosition);
        vec3 seaN = seaNormal(vSeaW.xz, uTime, seaDist);
        normal = normalize((viewMatrix * vec4(seaN, 0.0)).xyz);`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        {
          float dd = length(vSeaW - cameraPosition);
          vec3 shallow = vec3(0.02, 0.68, 0.60);
          vec3 mid = vec3(0.01, 0.40, 0.48);
          vec3 deep = vec3(0.008, 0.20, 0.36);
          diffuseColor.rgb = mix(shallow, mid, smoothstep(10.0, 90.0, dd));
          diffuseColor.rgb = mix(diffuseColor.rgb, deep, smoothstep(120.0, 520.0, dd));
          float swell = sin(vSeaW.x * 0.045 + vSeaW.z * 0.07 + uTime * 0.35) * 0.5 + 0.5;
          diffuseColor.rgb *= 0.92 + swell * 0.12;
        }`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        {
          vec3 V = normalize(vSeaW - cameraPosition);
          float dd = length(vSeaW - cameraPosition);
          vec3 N = seaNormal(vSeaW.xz, uTime, dd);
          vec3 R = reflect(V, N);
          float fres = 0.02 + 0.98 * pow(max(0.0001, 1.0 - max(dot(N, -V), 0.0)), 5.0);
          vec3 sky = mix(vec3(1.0, 0.86, 0.68), vec3(0.28, 0.64, 0.98), smoothstep(0.0, 0.55, R.y));
          totalEmissiveRadiance += sky * fres * 0.34;
          float s = max(dot(R, uSun), 0.0);
          float road = pow(max(0.0001, s), 60.0) * 0.45 + pow(max(0.0001, s), 700.0) * 4.5;
          float spark = step(0.86, fract(sin(dot(floor(vSeaW.xz * 2.3) + floor(uTime * 7.0), vec2(12.9898, 78.233))) * 43758.5453));
          totalEmissiveRadiance += vec3(1.0, 0.80, 0.48) * road * (0.55 + 1.4 * spark);
          #ifndef SEA_LOW
          float near = 1.0 - smoothstep(18.0, 110.0, dd);
          float caust = 1.0 - smoothstep(0.04, 0.09, vor(vSeaW.xz * 0.22, uTime * 0.6));
          float caust2 = 1.0 - smoothstep(0.03, 0.07, vor(vSeaW.xz * 0.47 + 3.7, uTime * 0.8 + 1.3));
          totalEmissiveRadiance += vec3(0.5, 1.0, 0.92) * (caust * 0.18 + caust2 * 0.09) * near;
          #endif
        }`);
  };
  mat.customProgramCacheKey = () => (low ? 'etch-sea-low' : 'etch-sea-hi');
  const geo = new THREE.PlaneGeometry(3200, 3200, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'sea';
  return { mesh, uniforms };
}

function makeWaterfallMat(uTime: { value: number }) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime,
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float streak = sin(vUv.x * 26.0) * 0.5 + 0.5;
        float flow = fract(vUv.y * 4.5 + uTime * 2.2 + streak * 0.35);
        float foam = smoothstep(0.62, 0.95, flow) + (1.0 - smoothstep(0.0, 0.16, vUv.y));
        float sideFade = 1.0 - smoothstep(0.75, 1.0, abs(vUv.x * 2.0 - 1.0));
        vec3 col = mix(vec3(0.18, 0.88, 0.92), vec3(0.95, 1.0, 1.0), clamp(foam * 0.85, 0.0, 1.0));
        gl_FragColor = vec4(col * 1.15, sideFade * 0.88);
        #include <fog_fragment>
      }`,
  });
}

/**
 * Stylized cel-shaded grassy coastal headlands + 4 overgrown patina-teal TapeOut silicon monuments
 * dripping with moss vines and cascading waterfalls.
 */
export function makeCoast(timeUniform: { value: number } = { value: 0 }): THREE.Group {
  const g = new THREE.Group();
  g.name = 'coast';
  const r = rng(404);
  const strata = [new THREE.Color('#e2be8e'), new THREE.Color('#cf9f6e'), new THREE.Color('#ebcfa4'), new THREE.Color('#ba8b60')];
  const grassBright = new THREE.Color('#53c654'), grassMid = new THREE.Color('#349d40');

  // Distant headlands + 4 closer bay islet bases for giant tilted silicon chip ruins
  const distantSpots: [number, number, number, number][] = [
    [250, 260, 95, 46], [300, 60, 120, 70], [260, -150, 105, 58], [320, -360, 140, 84],
    [80, -560, 150, 72], [-150, -520, 120, 54], [-420, 120, 70, 26], [-400, -260, 90, 34],
    [-90, 560, 130, 48], [170, 520, 120, 60], [-330, 430, 80, 30],
  ];
  const ruinIslets: [number, number, number, number, number][] = [
    [108, 118, 22, 7.6, -0.6],
    [-116, -32, 23, 8.2, 0.75],
    [-122, -188, 24, 8.6, 0.48],
    [116, -308, 28, 10.2, -0.82],
  ];

  const cliffParts: THREE.BufferGeometry[] = [];
  const foams: THREE.BufferGeometry[] = [];

  const pushLandmass = (x: number, z: number, rad: number, h: number, lushBands: number) => {
    const geo = new THREE.CylinderGeometry(rad * 0.64, rad, h, 22, 6).toNonIndexed();
    const pos = geo.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const seed = r() * 10;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const a = Math.atan2(pz, px), t = (py + h / 2) / h;
      const k = 1 + 0.12 * Math.sin(a * 5 + seed) + 0.07 * Math.sin(a * 13 + seed * 2) + 0.05 * Math.sin(py * 0.3 + a * 3);
      const top = t > 0.98 ? 1 + 0.08 * Math.sin(px * 0.05 + pz * 0.04 + seed) : 1;
      pos.setXYZ(i, px * k, py * top + (t > 0.98 ? h * 0.05 * Math.sin(a * 3 + seed) : 0), pz * k * 0.82);
      const band = strata[Math.floor(t * 9 + Math.sin(a * 2 + seed)) & 3];
      const c = t > lushBands ? (Math.sin(a * 7 + seed) > -0.25 ? grassBright : grassMid) : band;
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geo.translate(x, h / 2 - 2.6, z);
    cliffParts.push(geo);
    foams.push(new THREE.PlaneGeometry(rad * 2.55, rad * 2.1).rotateX(-Math.PI / 2).translate(x, 0.08, z));
  };

  for (const [x, z, rad, h] of distantSpots) pushLandmass(x, z, rad, h, 0.83);
  for (const [x, z, rad, h] of ruinIslets) pushLandmass(x, z, rad, h, 0.42);

  const cliffs = new THREE.Mesh(
    mergeGeometries(cliffParts)!,
    createUberToonMaterial({
      colorA: '#ffffff',
      colorB: '#f2ede0',
      patternMode: 2,
      vertexColors: true,
      sunDir: SUN_DIR,
      rimColor: '#7ef9ff',
      rimStrength: 0.18,
      inkStrength: 0.35,
      flatShading: true,
    }),
  );
  cliffs.receiveShadow = false;
  g.add(cliffs);
  cliffParts.forEach(p => p.dispose());

  // Colossal tilted weathered patina-teal TapeOut Chip Monuments on the 4 ruin islets
  const slabs: THREE.BufferGeometry[] = [];
  const pins: THREE.BufferGeometry[] = [];
  const cores: THREE.BufferGeometry[] = [];
  const mosses: THREE.BufferGeometry[] = [];
  const falls: THREE.BufferGeometry[] = [];

  for (let idx = 0; idx < ruinIslets.length; idx++) {
    const [ix, iz, rad, h, yaw] = ruinIslets[idx];
    const scale = rad / 22;
    const baseY = h * 0.55;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, yaw, (idx % 2 ? -1 : 1) * 0.22));
    const center = new THREE.Vector3(ix, baseY + 5.2 * scale, iz);
    m.compose(center, q, new THREE.Vector3(scale, scale, scale));

    const body = new THREE.BoxGeometry(24, 18, 4.2);
    body.applyMatrix4(m);
    slabs.push(body);

    const frame = new THREE.BoxGeometry(10.6, 8.2, 4.5);
    frame.translate(0, 1.5, 0);
    frame.applyMatrix4(m);
    slabs.push(frame);

    const windowDie = new THREE.BoxGeometry(9.2, 6.8, 4.75);
    windowDie.translate(0, 1.5, 0);
    windowDie.applyMatrix4(m);
    cores.push(windowDie);

    // Protruding copper DIP pins along top & side crown
    for (let k = -3; k <= 3; k++) {
      const pin = new THREE.BoxGeometry(1.3, 4.2, 1.4);
      pin.translate(k * 3.1, 10.6, 0);
      pin.applyMatrix4(m);
      pins.push(pin);
    }

    // Lush mossy foliage mounds hugging the chip crown and flanking left/right of the waterfall
    for (let k = 0; k < 7; k++) {
      const a = k * 1.1 + idx * 1.7;
      const puff = new THREE.IcosahedronGeometry(2.6 + (k % 3) * 1.1, 1);
      const px = k < 4 ? (k - 1.5) * 6.0 : k === 4 ? -7.8 : k === 5 ? 7.8 : -4.8;
      const py = k < 4 ? 7.8 + (k % 2) * 1.6 : -4.6;
      const pz = k < 4 ? (k % 2 ? 1.8 : -1.8) : 2.5;
      puff.translate(px, py, pz + Math.sin(a) * 0.6);
      puff.applyMatrix4(m);
      mosses.push(puff);
    }

    // Scrolling waterfall pouring off the monument's front face down into the sea foam pool
    const localFront = new THREE.Vector3(0, 1.4, 2.95).applyMatrix4(m);
    const waterH = Math.max(8, localFront.y + 0.5);
    const fall = new THREE.PlaneGeometry(3.8 * scale, waterH, 1, 6);
    fall.rotateY(yaw);
    fall.translate(localFront.x, waterH * 0.5 - 0.1, localFront.z);
    falls.push(fall);
    foams.push(new THREE.PlaneGeometry(8 * scale, 8 * scale).rotateX(-Math.PI / 2).translate(localFront.x, 0.14, localFront.z));
  }

  const slabMesh = new THREE.Mesh(
    mergeGeometries(slabs)!,
    createUberToonMaterial({
      colorA: '#3b9f91',
      colorB: '#256c64',
      patternMode: 0,
      patternScale: 0.22,
      sunDir: SUN_DIR,
      rimColor: '#b9ff39',
      rimStrength: 0.24,
      inkStrength: 0.45,
    }),
  );
  const pinMesh = new THREE.Mesh(
    mergeGeometries(pins)!,
    new THREE.MeshStandardMaterial({ map: brushedTex('#5a2a15', '#b86c40', '#f4b88e', 21), color: '#e6a57c', metalness: 0.9, roughness: 0.3 }),
  );
  const coreMesh = new THREE.Mesh(
    mergeGeometries(cores)!,
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#66fbd8').multiplyScalar(1.45) }),
  );
  const mossMesh = new THREE.Mesh(
    mergeGeometries(mosses)!,
    createUberToonMaterial({
      colorA: '#55ce56',
      colorB: '#2c8e3c',
      patternMode: 2,
      sunDir: SUN_DIR,
      rimColor: '#d9ff70',
      rimStrength: 0.22,
      inkStrength: 0.38,
      flatShading: true,
    }),
  );
  const fallMesh = new THREE.Mesh(mergeGeometries(falls)!, makeWaterfallMat(timeUniform));
  fallMesh.renderOrder = 2;

  const foam = new THREE.Mesh(mergeGeometries(foams)!, new THREE.MeshBasicMaterial({ map: foamTex(), transparent: true, depthWrite: false, opacity: 0.78 }));
  foam.renderOrder = 1;

  g.add(slabMesh, pinMesh, coreMesh, mossMesh, fallMesh, foam);
  [...slabs, ...pins, ...cores, ...mosses, ...falls, ...foams].forEach(p => p.dispose());
  return g;
}

/** Warm cream cumulus banks floating above the horizon (unfogged so they stay crisp). */
export function makeClouds(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'clouds';
  const r = rng(77);
  const mat = new THREE.MeshStandardMaterial({ color: '#fff8ef', emissive: '#cde6ff', emissiveIntensity: 0.26, roughness: 0.95, fog: false });
  const puffs: THREE.BufferGeometry[] = [];
  for (let c = 0; c < 13; c++) {
    const ang = (c / 13) * Math.PI * 2 + r() * 0.3, dist = 620 + r() * 380, y = 95 + r() * 120, scale = 0.8 + r() * 1.3;
    const cx = Math.cos(ang) * dist, cz = Math.sin(ang) * dist;
    const n = 6 + Math.floor(r() * 5);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), rad = (9 + Math.sin(t * Math.PI) * 14 + r() * 6) * scale;
      const p = new THREE.IcosahedronGeometry(1, 2);
      p.scale(rad, rad * 0.72, rad);
      p.translate(cx + (t - 0.5) * 80 * scale * -Math.sin(ang), y + Math.sin(t * Math.PI) * 8 * scale, cz + (t - 0.5) * 80 * scale * Math.cos(ang) + (r() - 0.5) * 10);
      puffs.push(p);
    }
  }
  const mesh = new THREE.Mesh(mergeGeometries(puffs)!, mat);
  puffs.forEach(p => p.dispose());
  mesh.frustumCulled = false;
  g.add(mesh);
  return g;
}
