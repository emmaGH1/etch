import * as THREE from 'three';
import { toon, hull } from './kit';
import { rng } from './textures';

export const SUN_DIR = new THREE.Vector3(-60, 50, 26).normalize();
/** Visual sun glow sits low on the left horizon (golden hour); the key light comes from the same side. */
export const SKY_SUN = new THREE.Vector3(-0.9, 0.12, -0.25).normalize();
export const HAZE = new THREE.Color('#f6dcc0');

export function makeSky(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color('#2b86d6') },
      uMid: { value: new THREE.Color('#8fd1f2') },
      uHorizon: { value: new THREE.Color('#ffe3bd') },
      uWarm: { value: new THREE.Color('#ffb877') },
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
        col = mix(col, uZenith, smoothstep(0.14, 0.75, h));
        float s = max(dot(d, uSun), 0.0);
        float band = exp(-abs(h) * 14.0);
        col = mix(col, uWarm, band * (0.25 + 0.6 * pow(s, 3.0)));
        col += uWarm * pow(s, 10.0) * 0.55;
        col += vec3(1.0, 0.92, 0.75) * smoothstep(0.9985, 0.9993, s) * 1.6;
        if (h < 0.0) col = mix(uHorizon, uHorizon * 0.95, smoothstep(0.0, -0.1, h));
        gl_FragColor = vec4(col, 1.0);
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

/** Puffy cel-shaded cumulus built from squashed spheres with ink hulls. */
export function makeCloud(seed: number, scale = 1): THREE.Group {
  const r = rng(seed);
  const g = new THREE.Group();
  const mat = toon({ color: '#ffffff', emissive: '#fff1e2', emissiveIntensity: 0.25, fog: false });
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const n = 7 + Math.floor(r() * 5);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const rad = (3.2 + Math.sin(t * Math.PI) * 4.5 + r() * 2) * scale;
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(rad, rad * 0.82, rad);
    m.position.set((t - 0.5) * 26 * scale + (r() - 0.5) * 3, rad * 0.45 + Math.sin(t * Math.PI) * 3 * scale, (r() - 0.5) * 6 * scale);
    m.castShadow = false;
    m.receiveShadow = false;
    hull(m, 0.05);
    g.add(m);
  }
  return g;
}

export interface Sea {
  mesh: THREE.Mesh;
  uniforms: { uTime: { value: number } };
}

/** Luminous turquoise-emerald lagoon with procedural cel caustics (toon lit, so it takes shadows + fog). */
export function makeSea(): Sea {
  const uniforms = { uTime: { value: 0 } };
  const mat = toon({ color: '#22c5a6' });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSeaW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSeaW = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vSeaW; uniform float uTime;
        vec2 h2(vec2 p){ p = vec2(dot(p,vec2(127.1,311.7)), dot(p,vec2(269.5,183.3))); return fract(sin(p)*43758.5453); }
        vec2 vor(vec2 x, float t){
          vec2 n = floor(x), f = fract(x); float d1 = 8.0, d2 = 8.0;
          for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
            vec2 g = vec2(float(i),float(j));
            vec2 o = h2(n+g); o = 0.5 + 0.42*sin(t + 6.2831*o);
            float d = length(g + o - f);
            if(d < d1){ d2 = d1; d1 = d; } else if(d < d2){ d2 = d; }
          }
          return vec2(d1, d2);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float camD = length(vSeaW - cameraPosition);
        vec3 shallow = vec3(0.016, 0.565, 0.38);  // #22c5a6 linear-ish
        vec3 deep = vec3(0.0075, 0.29, 0.27);     // #0d9488 linear-ish
        float depthMix = smoothstep(14.0, 150.0, camD);
        diffuseColor.rgb = mix(shallow, deep, depthMix);
        // big soft swell bands
        float swell = sin(vSeaW.x*0.05 + vSeaW.z*0.08 + uTime*0.4)*0.5+0.5;
        diffuseColor.rgb *= 0.94 + swell*0.08;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        {
          float camD2 = length(vSeaW - cameraPosition);
          vec2 p = vSeaW.xz * 0.21;
          vec2 v = vor(p, uTime*0.6);
          float e = v.y - v.x;
          float line = 1.0 - smoothstep(0.05, 0.085, e);
          vec2 v2 = vor(p*2.1 + 3.7, uTime*0.8 + 1.3);
          float line2 = 1.0 - smoothstep(0.04, 0.07, v2.y - v2.x);
          float fade = 1.0 - smoothstep(40.0, 140.0, camD2);
          float fade2 = 1.0 - smoothstep(20.0, 70.0, camD2);
          vec3 caust = vec3(0.45, 1.0, 0.85);
          totalEmissiveRadiance += caust * (line * 0.42 * fade + line2 * 0.18 * fade2);
          // distant glitter band toward the low sun
          float far = smoothstep(90.0, 260.0, camD2);
          totalEmissiveRadiance += vec3(0.9,0.75,0.5) * far * line * 0.25;
        }`,
      );
  };
  const geo = new THREE.PlaneGeometry(3000, 3000, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return { mesh, uniforms };
}

/** Distant stylised mesas/hills that wrap the valley (fog turns them lavender). */
export function makeHills(): THREE.Group {
  const g = new THREE.Group();
  const r = rng(404);
  const cols = ['#c8b089', '#a9b27a', '#b99c7a', '#97a873'];
  const spots: [number, number, number, number][] = [
    // angle(deg, 0 = -Z), distance, height, width
    [-78, 260, 26, 90],
    [-55, 300, 34, 110],
    [-32, 340, 22, 120],
    [-14, 380, 30, 90],
    [14, 360, 28, 110],
    [36, 310, 38, 120],
    [58, 270, 30, 100],
    [80, 250, 24, 90],
    [105, 240, 20, 80],
    [-105, 240, 20, 80],
  ];
  for (const [ang, dist, h, w] of spots) {
    const a = (ang * Math.PI) / 180;
    const geo = new THREE.CylinderGeometry(w * 0.32, w * 0.5, h, 9, 1);
    const m = new THREE.Mesh(geo, toon({ color: cols[Math.floor(r() * cols.length)] }));
    m.position.set(Math.sin(a) * dist, h / 2 - 2, -Math.cos(a) * dist);
    m.scale.z = 0.5;
    m.rotation.y = -a;
    m.castShadow = false;
    m.receiveShadow = false;
    g.add(m);
    // a second, rounder shoulder
    const s = new THREE.Mesh(new THREE.SphereGeometry(w * 0.36, 10, 6), m.material);
    s.scale.set(1, (h * 0.9) / (w * 0.36), 0.5);
    s.position.copy(m.position).add(new THREE.Vector3(Math.cos(a) * w * 0.45, -h * 0.2, Math.sin(a) * w * 0.45));
    s.rotation.y = -a;
    g.add(s);
  }
  return g;
}
