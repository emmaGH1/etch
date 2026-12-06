import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/700.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/700.css';
import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { renderHUD } from './hud';
import { makeSky, makeCloud, makeSea, makeHills, SUN_DIR, HAZE } from './env';
import { buildLandmarks, GATE, GATE_DIR, GATE_ACROSS } from './landmarks';
import { buildHero, type HeroOption } from './hero';

declare global {
  interface Window {
    __READY?: boolean;
  }
}

const params = new URLSearchParams(location.search);
const shot = params.get('shot') === '2' ? 2 : 1;
const requestedHero = params.get('hero');
const option: HeroOption = requestedHero === 'b' || requestedHero === 'c' ? requestedHero : 'a';
const capture = navigator.webdriver || params.has('freeze');

async function boot() {
  renderHUD(document.getElementById('hud')!, shot, option, capture ? undefined : params);
  await Promise.all([
    document.fonts.load('700 30px "Space Grotesk"'),
    document.fonts.load('500 16px "Space Grotesk"'),
    document.fonts.load('700 12px "JetBrains Mono"'),
  ]);
  await document.fonts.ready;

  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  const pr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE, 110, 560);
  scene.background = new THREE.Color('#8fd1f2');

  const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.3, 3000);

  // lights: warm golden-hour key + blue-violet ambient
  const hemi = new THREE.HemisphereLight('#aab4ff', '#9a7a8e', 1.2);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffe2b4', 3.7);
  const focus = shot === 2 ? GATE.clone() : new THREE.Vector3(0, 0, -12);
  sun.position.copy(focus).addScaledVector(SUN_DIR, 160);
  sun.target.position.copy(focus);
  scene.add(sun, sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const ext = shot === 2 ? 62 : 72;
  Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 20, far: 360 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.035;

  scene.add(makeSky());
  const sea = makeSea();
  scene.add(sea.mesh);
  scene.add(makeHills());
  const cloudSpots: [number, number, number, number, number][] = [
    // angle(deg from -Z), dist, height, seed, scale
    [-38, 330, 72, 1, 1.4],
    [-12, 380, 98, 2, 1.1],
    [10, 360, 64, 3, 1.25],
    [30, 320, 92, 4, 1.0],
    [52, 300, 60, 5, 1.3],
    [-62, 300, 56, 6, 1.15],
    [78, 300, 84, 7, 1.2],
    [100, 320, 58, 8, 1.3],
    [-88, 320, 88, 9, 1.0],
  ];
  for (const [ang, dist, h, seed, sc] of cloudSpots) {
    const c = makeCloud(seed, sc * 1.6);
    const a = (ang * Math.PI) / 180;
    c.position.set(Math.sin(a) * dist, h, -Math.cos(a) * dist);
    c.lookAt(0, h, 0);
    scene.add(c);
  }

  const world = new THREE.Group();
  scene.add(world);
  const anim = buildLandmarks(world, shot);
  const hero = buildHero(shot, option);
  scene.add(hero.group);

  if (shot === 1) {
    // Lower the eye line so the close, grounded hero has room above the dock.
    camera.position.set(-0.6, 6.65, 34.5);
    camera.lookAt(-3.0, 0.5, -20);
  } else {
    const h = hero.pos;
    // See over the ramp lip to the hero, between the pylons and against the Copper Sails.
    camera.position.copy(h).addScaledVector(GATE_DIR, -10.8).addScaledVector(GATE_ACROSS, -2.3).setY(7.2);
    const look = h.clone().addScaledVector(GATE_DIR, 22).addScaledVector(GATE_ACROSS, 3.3).setY(4.8);
    camera.lookAt(look);
  }

  // post: MSAA HDR target → bloom on emissive (>1) → tone map + sRGB
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), shot === 2 ? 0.26 : 0.36, 0.32, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    composer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', onResize);

  const timer = new THREE.Timer();
  const t0 = shot === 1 ? 2.1 : 3.4;
  let frames = 0;
  const frame = () => {
    timer.update();
    const t = capture ? t0 : t0 + timer.getElapsed();
    sea.uniforms.uTime.value = t;
    anim.update(t);
    hero.update(t);
    composer.render();
    frames++;
    if (frames === 3) {
      window.__READY = true;
      document.body.dataset.ready = '1';
    }
    if (!capture || frames < 3) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

boot().catch((e) => {
  console.error(e);
});
