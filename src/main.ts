import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { renderHUD } from './hud';
import { makeSky, makeCloud, makeSea, makeHills, SUN_DIR, HAZE } from './env';
import { buildLandmarks } from './landmarks';
import { buildHero } from './hero';
import { Game, type GameQA } from './game';
import { VfxSystem } from './vfx';

declare global {
  interface Window {
    __READY?: boolean;
    __GAME_QA__?: GameQA;
  }
}

/** Favicon drawn locally (no data-URI SVG namespace strings, no fetched asset). */
function installFavicon() {
  const c = document.createElement('canvas');
  c.width = 40; c.height = 32;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#121212';
  ctx.beginPath(); ctx.roundRect(0, 0, 40, 32, 4); ctx.fill();
  ctx.fillStyle = '#B9FF39';
  for (const [x, y] of [[4, 4], [19.2, 4], [11.6, 12.2], [4, 20.4], [19.2, 20.4]]) ctx.fillRect(x, y, 7.6, 7.6);
  for (const y of [4, 20.4]) { ctx.fillRect(28.3, y, 3, 7.6); ctx.globalAlpha = 0.7; ctx.fillRect(32.3, y, 1.3, 7.6); ctx.globalAlpha = 1; }
  const link = document.createElement('link');
  link.rel = 'icon';
  link.type = 'image/png';
  link.href = c.toDataURL('image/png');
  document.head.append(link);
}

async function boot() {
  installFavicon();
  await Promise.all([
    document.fonts.load('700 30px "Space Grotesk"'),
    document.fonts.load('500 16px "Space Grotesk"'),
    document.fonts.load('700 12px "JetBrains Mono"'),
  ]);
  await document.fonts.ready;

  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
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
  scene.add(sun, sun.target);
  sun.castShadow = true;
  const ext = 36;
  Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 85, far: 240 });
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
  const anim = buildLandmarks(world);
  const hero = buildHero();
  scene.add(hero.group);
  const vfx = new VfxSystem();
  scene.add(vfx.group);
  const game = new Game(camera, hero, anim, canvas, vfx);
  if (import.meta.env.DEV || navigator.webdriver || new URLSearchParams(location.search).get('qa') === '1') {
    window.__GAME_QA__ = game.qa;
  }
  const hud = renderHUD(document.getElementById('hud')!, game);
  const shadowSize = game.hudState.isTouch ? 1536 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);

  // HDR target → bloom on emissive (>1) → tone map + sRGB.
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: game.hudState.isTouch ? 0 : 2 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.29, 0.32, 1.0));
  composer.addPass(new OutputPass());

  const onResize = () => {
    game.resize();
    const width = window.innerWidth, height = window.innerHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, game.hudState.isTouch ? 1.5 : 1.75);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
    hud.update(game.hudState, game.showPortraitGate);
  };
  window.addEventListener('resize', onResize);
  onResize();

  // Quantize in the light's view plane, not world XZ, to avoid creeping shadow edges.
  const shadowRight = new THREE.Vector3(0, 1, 0).cross(SUN_DIR).normalize();
  const shadowUp = SUN_DIR.clone().cross(shadowRight).normalize();
  const focus = new THREE.Vector3();
  const texel = 2 * ext / shadowSize;
  const snap = (value: number) => Math.round(value / texel) * texel;
  const timer = new THREE.Timer();
  timer.connect(document);
  let nextHudUpdate = 0;
  const frame = (now: number) => {
    timer.update(now);
    const dt = Math.min(timer.getDelta(), 0.1), t = 2.1 + timer.getElapsed();
    game.update(dt, t);
    vfx.update(dt);
    const p = game.position;
    focus.copy(SUN_DIR).multiplyScalar(p.dot(SUN_DIR));
    focus.addScaledVector(shadowRight, snap(p.dot(shadowRight)));
    focus.addScaledVector(shadowUp, snap(p.dot(shadowUp)));
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(SUN_DIR, 160);
    sea.uniforms.uTime.value = t;
    anim.update(t, dt);
    composer.render(dt);
    if (now >= nextHudUpdate) {
      hud.update(game.hudState, game.showPortraitGate);
      nextHudUpdate = now + 65;
    }
    if (!window.__READY) {
      game.setReady();
      window.__READY = true;
      document.body.dataset.ready = '1';
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

boot().catch((e) => {
  console.error(e);
});
