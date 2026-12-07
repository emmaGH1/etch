import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toon } from './kit';
import { rng } from './textures';
import type { LevelDef } from './types';

export const SUN_DIR = new THREE.Vector3(-0.62, 0.82, 0.48).normalize();
const SKY_SUN = new THREE.Vector3(-0.58, 0.39, -0.59).normalize();
const TAU = Math.PI * 2;
const haze = new THREE.Color('#bcebe7');

const projection = /* glsl */ `
  varying vec3 vWorld;
  void main(){
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

function makeSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
    uniforms: {
      uZenith: { value: new THREE.Color('#279bdc') }, uMid: { value: new THREE.Color('#72d7ef') },
      uHorizon: { value: haze.clone() }, uSun: { value: SKY_SUN }, uNight: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith, uMid, uHorizon, uSun;
      uniform float uNight;
      varying vec3 vDir;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main(){
        vec3 d = normalize(vDir);
        float band = mix(.154,.30,uNight);
        vec3 col = mix(uHorizon, uMid, smoothstep(-.025, band, d.y));
        col = mix(col, uZenith, smoothstep(.12, .79, d.y));
        float angle = dot(d, uSun);
        col = mix(col, vec3(1., .83, .48), pow(max(angle, 0.), 14.) * .27 * (1. - uNight));
        col = mix(col, vec3(1., .96, .75), smoothstep(.99805,.99843,angle) * (1. - uNight));
        if (uNight > .01 && d.y > 0.) {
          vec2 p = vec2(atan(d.z,d.x), asin(d.y))*67.;
          vec2 id = floor(p), st = fract(p);
          float n = hash(id);
          vec2 o = vec2(.2) + vec2(hash(id+15.3),hash(id-16.7))*.6;
          float dist = length(st-o);
          float star = (1.-smoothstep(.018,.074,dist))*step(.92,n)*smoothstep(.015,.29,d.y);
          col += vec3(.64,.82,1.) * star * uNight;
        }
        gl_FragColor = vec4(col, 1.);
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(260, 40, 20), material);
  sky.name = 'Palette sky dome';
  sky.frustumCulled = false;
  sky.renderOrder = -30;
  return sky;
}

function makeSea() {
  const material = new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 }, uColor: { value: new THREE.Color('#16bccc') }, uHorizon: { value: haze.clone() },
      uLava: { value: 0 }, uBay: { value: new THREE.Vector2() }, uBayRadius: { value: 25 },
      uSeaBright: { value: new THREE.Color('#9ff6ed') }, uShallow: { value: new THREE.Color('#39dcb2') },
      uBasalt: { value: new THREE.Color('#292039') }, uEmber: { value: new THREE.Color('#ff6a1a') },
      uHot: { value: new THREE.Color('#ffc23b') },
    },
    vertexShader: projection,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld;
      uniform float uTime, uLava, uBayRadius;
      uniform vec2 uBay;
      uniform vec3 uColor, uHorizon, uSeaBright, uShallow, uBasalt, uEmber, uHot;
      vec2 hash(vec2 p){ p = vec2(dot(p,vec2(127.1,311.7)), dot(p,vec2(269.5,183.3))); return fract(sin(p)*43758.5453); }
      vec3 cells(vec2 p, float t, float hex){
        p.x -= p.y * .5 * hex; p.y /= mix(1.,.8660254,hex);
        vec2 cell = floor(p), f = fract(p);
        float a = 9., b = 9., shade = 0.;
        for(int y=-1; y<=1; y++) for(int x=-1; x<=1; x++){
          vec2 g = vec2(float(x),float(y));
          vec2 n = hash(cell+g);
          vec2 q = g + .5 + mix(.31,.068,hex)*sin(t+6.2831853*n)-f;
          q.x += .5 * q.y * hex; q.y *= mix(1.,.8660254,hex);
          float d = dot(q,q);
          if(d < a){ b=a; a=d; shade=n.x; } else if(d < b) b=d;
        }
        return vec3(sqrt(b)-sqrt(a),sqrt(a),shade);
      }
      void main(){
        vec2 p = vWorld.xz;
        float dist = length(vWorld-cameraPosition);
        float coastal = (1.-smoothstep(uBayRadius*.6, uBayRadius*1.65, length(p-uBay))) * .77;
        float swell = sin(p.x*.16+p.y*.1+uTime*.47) * sin(p.x*.067-p.y*.21+uTime*.36);
        float banks = smoothstep(-.72,.89,sin(p.x*.11+p.y*.146+sin(p.y*.074)*.61) * sin(p.y*.179-p.x*.057));
        vec3 sea = mix(uColor*.69,uShallow,coastal*(.78+.22*banks)) * (.87+.12*swell+.15*banks);
        vec3 lava = uBasalt;
        float detail = 1.-smoothstep(24.,78.,dist);
        if(detail > .001) {
          // Warped cellular refraction in water, mostly fixed triangular lattice in magma.
          vec2 warp = vec2(sin(p.y*.73+uTime*.6),cos(p.x*.85-uTime*.75));
          if(uLava < .999) {
            vec3 v = cells(p*.65+warp*.085, uTime*.78,0.);
            float aa = max(.012,fwidth(v.x));
            float net = 1.-smoothstep(.009,.026+aa*.66,v.x);
            float sheen = 1.-smoothstep(.034,.119+aa*.8,v.x);
            float pulse = .65+.35*sin(p.x*.18-p.y*.12+uTime*1.2+v.z*3.);
            float scatter = .63+.37*coastal;
            sea += (uSeaBright*sheen*.21 + mix(uSeaBright,vec3(.93,1.,1.),.68)*net*.66)*detail*pulse*scatter;
            float glint = (1.-smoothstep(.035,.09,v.y)) * step(.84,v.z) * pow(.5+.5*sin(uTime*3.+v.z*44.),4.);
            sea += vec3(.62,.91,.94)*glint*detail;
          }
          if(uLava > .001) {
            vec3 h = cells(p*.87+warp*.036, uTime*.32,1.);
            float aa = max(.008,fwidth(h.x));
            float seam = 1.-smoothstep(.045,.077+aa,h.x);
            float fissure = 1.-smoothstep(.013,.032+aa,h.x);
            float crust = smoothstep(.075,.16,h.x);
            float t = sin(uTime*1.6+h.z*9.+p.x*.16)*.5+.5;
            lava = mix(uBasalt*(.65+h.z*.46),uEmber*.57,(1.-crust)*.44);
            lava = mix(lava,uEmber,seam*(.63+.3*t));
            lava = mix(lava,uHot,fissure*(.45+.54*t));
            float bubble = smoothstep(.018,.035,h.y)*(1.-smoothstep(.045,.083,h.y))*step(.7,h.z)*pow(t,7.);
            lava = mix(lava,uHot,bubble*.68);
            lava = mix(uBasalt*.9,lava,detail);
          }
        }
        vec3 color = mix(sea,lava,uLava);
        float mist = smoothstep(61.,335.,dist);
        vec3 air = mix(mix(uColor*.83,uHorizon,.72),uHorizon,uLava);
        color = mix(color,air,mist);
        color = mix(color,uHorizon,smoothstep(235.,560.,dist));
        gl_FragColor = vec4(color,1.);
        #include <colorspace_fragment>
      }
    `,
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1250, 1250).rotateX(-Math.PI / 2), material);
  sea.name = 'Living hazard surface';
  return sea;
}

function cloudBanks() {
  const r = rng(91), parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 13; i++) {
    const a = i * TAU / 13 + r() * .18, radius = 145 + r() * 100;
    const x = Math.cos(a) * radius, z = Math.sin(a) * radius, y = 22 + r() * 26;
    for (let j = 0; j < 6; j++) {
      const n = 1 - Math.abs(j - 2.5) / 3, size = 4 + r() * 3 + n * 2;
      parts.push(new THREE.SphereGeometry(1, 12, 8)
        .scale(size * 1.6, 1.2 + size * .54 * n, size * .82)
        .translate(x + (j - 2.5) * Math.sin(a) * 5, y + n * 2.3, z - (j - 2.5) * Math.cos(a) * 5));
    }
  }
  const skyClouds = new THREE.Mesh(mergeGeometries(parts)!, toon({ color: '#fff1d4', emissive: '#bbebff', emissiveIntensity: .43, fog: false }));
  parts.forEach(part => part.dispose());
  skyClouds.name = 'Cumulus silhouettes';
  return skyClouds;
}

function islands() {
  const r = rng(1857), lower: THREE.BufferGeometry[] = [], upper: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 18; i++) {
    const a = i * TAU / 18 + r() * .25, radius = 86 + r() * 138;
    const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
    const w = 8 + r() * 21, h = 2 + r() * 5, depth = .45 + r() * .46;
    lower.push(new THREE.CylinderGeometry(w * .82, w * 1.05, h, 7).scale(1, 1, depth).rotateY(a).translate(x, h * .19 - .5, z));
    upper.push(new THREE.DodecahedronGeometry(1).scale(w * .83, h * .67, depth * w * .79).rotateY(a).translate(x, h * .45, z));
  }
  const base = new THREE.MeshBasicMaterial({ color: '#7eb7a6' });
  const cap = new THREE.MeshBasicMaterial({ color: '#5cad95' });
  const g = new THREE.Group();
  g.name = 'Horizon archipelago';
  g.add(new THREE.Mesh(mergeGeometries(lower)!, base), new THREE.Mesh(mergeGeometries(upper)!, cap));
  [...lower, ...upper].forEach(part => part.dispose());
  return { g, base, cap };
}

export function makeEnvironment(scene: THREE.Scene) {
  const sky = makeSky(), sea = makeSea(), clouds = cloudBanks(), archipelago = islands();
  const fog = new THREE.Fog(haze, 37, 191);
  scene.fog = fog;
  scene.add(sky, sea, clouds, archipelago.g);
  const su = sky.material.uniforms, wu = sea.material.uniforms;
  const zenith = new THREE.Color(), mid = new THREE.Color(), horizon = new THREE.Color(), seaTone = new THREE.Color();
  const archBase = new THREE.Color(), archTop = new THREE.Color();
  let night = 0, lava = 0, first = true, cx = 0, cz = 0;
  return {
    setLevel(level: LevelDef) {
      zenith.set(level.skyZenith); mid.set(level.skyMid); horizon.set(level.skyHorizon); seaTone.set(level.seaColor);
      night = level.theme === 'core' ? 1 : 0; lava = level.hazardType === 'lava' ? 1 : 0;
      archBase.set(lava ? '#655372' : '#7eb7a6'); archTop.set(lava ? '#493e62' : '#5cad95');
      cx = (level.spawn[0] + level.landmarkCenter[0] + level.altar[0]) / 3;
      cz = (level.spawn[2] + level.landmarkCenter[2] + level.altar[2]) / 3;
      sea.position.set(cx, level.hazardY, cz);
      wu.uBay.value.set(cx, cz);
      wu.uBayRadius.value = Math.max(15, Math.hypot(level.spawn[0] - level.altar[0], level.spawn[2] - level.altar[2]) * .53);
      archipelago.g.position.set(cx, level.hazardY, cz);
    },
    update(time: number, dt: number, camera: THREE.Camera) {
      const blend = first ? 1 : 1 - Math.exp(-3 * dt);
      first = false;
      sky.position.copy(camera.position);
      su.uZenith.value.lerp(zenith, blend); su.uMid.value.lerp(mid, blend); su.uHorizon.value.lerp(horizon, blend);
      su.uNight.value = THREE.MathUtils.lerp(su.uNight.value, night, blend);
      wu.uLava.value = THREE.MathUtils.lerp(wu.uLava.value, lava, blend);
      wu.uColor.value.lerp(seaTone, blend);
      wu.uHorizon.value.copy(su.uHorizon.value);
      fog.color.copy(su.uHorizon.value);
      archipelago.base.color.lerp(archBase, blend); archipelago.cap.color.lerp(archTop, blend);
      clouds.position.set(cx + 4 * Math.sin(time * .054), 0, cz + 2 * Math.cos(time * .09));
      clouds.material.color.setRGB(1 - .89 * su.uNight.value, .93 - .85 * su.uNight.value, .80 - .63 * su.uNight.value);
      clouds.material.emissiveIntensity = .43 - su.uNight.value * .39;
      wu.uTime.value = time;
    },
  };
}

export function waterfallMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uBlue: { value: new THREE.Color('#33ced1') }, uFoam: { value: new THREE.Color('#efffff') } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uBlue,uFoam; varying vec2 vUv;
      void main(){
        float stripe=sin(vUv.x*64. + sin(vUv.y*11.+uTime*2.)*.5);
        float current=fract(vUv.y*4.1+uTime*1.55+stripe*.26);
        float edge=(1.-smoothstep(.78,1.,abs(vUv.x*2.-1.)));
        float fleck=smoothstep(.68,.78,current)*smoothstep(-.3,.2,stripe);
        float lip=smoothstep(.93,1.,vUv.y)+(1.-smoothstep(.03,.16,vUv.y));
        gl_FragColor=vec4(mix(uBlue,uFoam,clamp(.2+fleck*.7+lip,0.,1.)),(.89-.19*fleck)*edge);
        #include <colorspace_fragment>
      }
    `,
  });
}
