import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { foamTex, rng } from './textures';

/** Key light direction (towards the sun). */
export const SUN_DIR = new THREE.Vector3(-60, 50, 26).normalize();
/** Visual sun sits low on the western horizon (golden hour); the water glint path runs towards it. */
export const SKY_SUN = new THREE.Vector3(-0.9, 0.12, -0.25).normalize();
export const HAZE = new THREE.Color('#ecd5bb');

export function makeSky(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color('#2a7fd0') },
      uMid: { value: new THREE.Color('#8fcff0') },
      uHorizon: { value: new THREE.Color('#ffe2bb') },
      uWarm: { value: new THREE.Color('#ffb36e') },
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
        vec3 col = mix(uHorizon, uMid, smoothstep(-0.01, 0.17, h));
        col = mix(col, uZenith, smoothstep(0.15, 0.8, h));
        float s = max(dot(d, uSun), 0.0);
        float band = exp(-abs(h) * 12.0);
        col = mix(col, uWarm, band * (0.22 + 0.62 * pow(s, 3.0)));
        col += uWarm * pow(s, 14.0) * 0.45;
        col += vec3(1.0, 0.9, 0.72) * pow(s, 220.0) * 1.6;
        col += vec3(1.0, 0.95, 0.85) * smoothstep(0.9986, 0.9994, s) * 9.0;
        if (h < 0.0) col = mix(uHorizon, uHorizon * 0.92, smoothstep(0.0, 0.1, -h));
        gl_FragColor = vec4(col * 1.04, 1.0);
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
 * Sparkling sunlit Mediterranean sea: PBR-lit (takes skyway shadows + fog), animated multi-octave wave normals,
 * emerald→turquoise depth transition, fresnel sky reflection and an HDR golden glint road towards SKY_SUN.
 */
export function makeSea(low = false): Sea {
  const uniforms = { uTime: { value: 0 } };
  const mat = new THREE.MeshStandardMaterial({ color: '#16a6a0', roughness: 0.16, metalness: 0, envMapIntensity: 0.25 });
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
          vec3 shallow = vec3(0.03, 0.62, 0.55);
          vec3 mid = vec3(0.012, 0.36, 0.40);
          vec3 deep = vec3(0.006, 0.17, 0.27);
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
          float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, -V), 0.0), 5.0);
          vec3 sky = mix(vec3(1.0, 0.86, 0.68), vec3(0.32, 0.6, 0.95), smoothstep(0.0, 0.55, R.y));
          totalEmissiveRadiance += sky * fres * 0.36;
          float s = max(dot(R, uSun), 0.0);
          float road = pow(s, 60.0) * 0.6 + pow(s, 700.0) * 9.0;
          float spark = step(0.86, fract(sin(dot(floor(vSeaW.xz * 2.3) + floor(uTime * 7.0), vec2(12.9898, 78.233))) * 43758.5453));
          totalEmissiveRadiance += vec3(1.0, 0.78, 0.45) * road * (0.55 + 1.6 * spark);
          #ifndef SEA_LOW
          float near = 1.0 - smoothstep(18.0, 110.0, dd);
          float caust = 1.0 - smoothstep(0.04, 0.09, vor(vSeaW.xz * 0.22, uTime * 0.6));
          float caust2 = 1.0 - smoothstep(0.03, 0.07, vor(vSeaW.xz * 0.47 + 3.7, uTime * 0.8 + 1.3));
          totalEmissiveRadiance += vec3(0.5, 1.0, 0.9) * (caust * 0.16 + caust2 * 0.08) * near;
          #endif
        }`);
  };
  const geo = new THREE.PlaneGeometry(3200, 3200, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'sea';
  return { mesh, uniforms };
}

/** Distant stratified coastal cliffs/headlands (single draw call, vertex-coloured, flat-shaded) + foam skirts. */
export function makeCoast(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'coast';
  const r = rng(404);
  const strata = [new THREE.Color('#e2bf92'), new THREE.Color('#cf9f70'), new THREE.Color('#e8cfa6'), new THREE.Color('#b98a60')];
  const green = new THREE.Color('#7aa45a'), greenDark = new THREE.Color('#5c8a4a');
  // x, z, radius, height
  const spots: [number, number, number, number][] = [
    [250, 260, 95, 46], [300, 60, 120, 70], [260, -150, 105, 58], [320, -360, 140, 84],
    [80, -560, 150, 72], [-150, -520, 120, 54], [-420, 120, 70, 26], [-400, -260, 90, 34],
    [-90, 560, 130, 48], [170, 520, 120, 60], [-330, 430, 80, 30],
  ];
  const parts: THREE.BufferGeometry[] = [];
  const foams: THREE.BufferGeometry[] = [];
  for (const [x, z, rad, h] of spots) {
    const geo = new THREE.CylinderGeometry(rad * 0.62, rad, h, 22, 6).toNonIndexed();
    const pos = geo.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const seed = r() * 10;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const a = Math.atan2(pz, px), t = (py + h / 2) / h;
      const k = 1 + 0.12 * Math.sin(a * 5 + seed) + 0.07 * Math.sin(a * 13 + seed * 2) + 0.05 * Math.sin(py * 0.3 + a * 3);
      const top = t > 0.98 ? 1 + 0.08 * Math.sin(px * 0.05 + pz * 0.04 + seed) : 1;
      pos.setXYZ(i, px * k, py * top + (t > 0.98 ? h * 0.04 * Math.sin(a * 3 + seed) : 0), pz * k * 0.8);
      const band = strata[Math.floor(t * 9 + Math.sin(a * 2 + seed)) & 3];
      const c = t > 0.9 ? (Math.sin(a * 7 + seed) > 0 ? green : greenDark) : band;
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geo.translate(x, h / 2 - 3, z);
    parts.push(geo);
    foams.push(new THREE.PlaneGeometry(rad * 2.5, rad * 2.0).rotateX(-Math.PI / 2).translate(x, 0.08, z));
  }
  const cliffs = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
  cliffs.receiveShadow = false;
  g.add(cliffs);
  const foam = new THREE.Mesh(mergeGeometries(foams)!, new THREE.MeshBasicMaterial({ map: foamTex(), transparent: true, depthWrite: false, opacity: 0.7 }));
  foam.renderOrder = 1;
  g.add(foam);
  parts.forEach(p => p.dispose());
  foams.forEach(p => p.dispose());
  return g;
}

/** Warm golden cumulus banks floating above the horizon (unfogged so they stay crisp). */
export function makeClouds(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'clouds';
  const r = rng(77);
  const mat = new THREE.MeshStandardMaterial({ color: '#fff4e6', emissive: '#ffd6a3', emissiveIntensity: 0.42, roughness: 1, fog: false });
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
