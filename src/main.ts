import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import './style.css';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CourseView } from './course-view';
import { HAZE, makeClouds, makeCoast, makeSea, makeSky, SUN_DIR } from './env';
import { Game, type GameQA, type RiderFrame, type WorldEvent } from './game';
import { buildHero } from './hero';
import { renderHUD } from './hud';
import { TRACK_LENGTH, type SiliconTrack } from './track';
import { PHASES, type GameHudState } from './types';
import { VfxSystem } from './vfx';
import { createImpactPostPass, resetImpactPostUniforms, setImpactTargetWorldPos } from './vfx-kit';

declare global {
  interface Window {
    __READY?: boolean;
    __GAME_QA__?: GameQA;
  }
}

function installFavicon() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#101b23'; ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = '#b9ff39';
  for (const [x, y] of [[4, 4], [20, 4], [12, 12], [4, 20], [20, 20]]) ctx.fillRect(x, y, 8, 8);
  const link = document.createElement('link'); link.rel = 'icon'; link.href = canvas.toDataURL('image/png');
  document.head.append(link);
}

/** Warm the neutral RoomEnvironment so copper, gold, obsidian and the board trim reflect a golden-hour sky. */
function warmRoom(room: THREE.Scene) {
  const warm = new THREE.Color('#ffd9a6'), sky = new THREE.Color('#bfdcff');
  room.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mat = obj.material as THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
    if (mat instanceof THREE.MeshBasicMaterial) mat.color.multiply(obj.position.y > 10 ? sky : warm);
    else if (mat instanceof THREE.MeshStandardMaterial) mat.color.multiply(new THREE.Color('#d8c2a4'));
  });
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);

async function boot() {
  installFavicon();
  await Promise.all([document.fonts.load('700 30px "Space Grotesk"'), document.fonts.load('700 12px "JetBrains Mono"')]);
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  const gl = renderer.getContext();
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : '';
  const software = /swiftshader|llvmpipe|software|basic render/i.test(gpu);
  const coarse = matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const params = new URLSearchParams(location.search);
  const forced = params.get('gfx');
  /** high = desktop GPU · medium = touch GPU · low = software rasteriser (headless CI) or ?gfx=low. */
  const tier = forced === 'high' || forced === 'medium' || forced === 'low' ? forced : software ? 'low' : coarse ? 'medium' : 'high';
  document.documentElement.dataset.gfx = tier;
  const shadowSize = tier === 'high' ? 2048 : 1024;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = tier !== 'low';
  // r187 folded PCFSoftShadowMap into PCFShadowMap (soft Vogel-disk PCF); `shadow.radius` sets the softness.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(HAZE);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE, 195, 840);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  warmRoom(room);
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.4;
  room.dispose();
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.25, 2600);
  const sun = new THREE.DirectionalLight('#ffe2bb', 2.25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  const EXTENT = 52;
  Object.assign(sun.shadow.camera, { left: -EXTENT, right: EXTENT, top: EXTENT, bottom: -EXTENT, near: 1, far: 340 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.045;
  sun.shadow.radius = 2.5;
  scene.add(sun, sun.target, new THREE.HemisphereLight('#c8e8ff', '#5d8a96', 0.44));

  const sky = makeSky(), sea = makeSea(tier === 'low');
  scene.add(sky, sea.mesh, makeCoast(sea.uniforms.uTime), makeClouds());
  const hero = buildHero();
  hero.group.traverse(o => { if (o instanceof THREE.Mesh && o.castShadow) o.receiveShadow = true; });
  const vfx = new VfxSystem(tier !== 'high');
  scene.add(hero.group, vfx.group);

  /* Post: HDR scene → selective bloom (only > 1.04 linear) → ACES + sRGB OutputPass → studio vfx-kit ImpactPostPass. */
  const samples = tier === 'low' ? 0 : tier === 'medium' ? 2 : 4;
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.26, 0.34, 1.04);
  bloom.enabled = tier !== 'low' || params.get('bloom') === '1';
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const impactPass = createImpactPostPass(innerWidth / Math.max(1, innerHeight));
  composer.addPass(impactPass);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const fxTarget = new THREE.Vector3();
  const fx = { shockP: 0, shockS: 0, impactT: 0, impactDur: 0.06, impactMode: 1, washT: 0, washDur: 0.25, chroma: 0, flash: 0 };
  const triggerFx = (pos: THREE.Vector3, colA: string, colB: string, opts: { shock?: number; impact?: number; mode?: number; wash?: number; chroma?: number; flash?: number }) => {
    fxTarget.copy(pos);
    if (opts.shock) { fx.shockS = opts.shock; fx.shockP = 0.001; }
    if (opts.impact && !reducedMotion.matches) { fx.impactT = opts.impact; fx.impactDur = opts.impact; fx.impactMode = opts.mode ?? 1; }
    if (opts.wash) { fx.washT = opts.wash; fx.washDur = opts.wash; }
    if (opts.chroma) fx.chroma = Math.max(fx.chroma, opts.chroma);
    if (opts.flash) fx.flash = Math.max(fx.flash, opts.flash);
    (impactPass.uniforms.uWashColorA.value as THREE.Color).set(colA);
    (impactPass.uniforms.uWashColorB.value as THREE.Color).set(colB);
  };

  /* Follow sun: texel-snapped orthographic shadow frustum centred on the action. */
  const axisR = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize();
  const axisU = new THREE.Vector3().crossVectors(SUN_DIR, axisR).normalize();
  const texel = (2 * EXTENT) / shadowSize;
  const snapped = new THREE.Vector3();
  const sideCam = params.get('cam') === 'side' && (import.meta.env.DEV || navigator.webdriver);
  const followSun = (center: THREE.Vector3) => {
    const r = Math.round(center.dot(axisR) / texel) * texel, u = Math.round(center.dot(axisU) / texel) * texel, f = center.dot(SUN_DIR);
    snapped.copy(axisR).multiplyScalar(r).addScaledVector(axisU, u).addScaledVector(SUN_DIR, f);
    sun.target.position.copy(snapped);
    sun.position.copy(snapped).addScaledVector(SUN_DIR, 170);
    sun.target.updateMatrixWorld();
  };

  let course: CourseView | undefined;
  let track: SiliconTrack;
  let resetCamera = true;
  /** 1 = cinematic establishing orbit; decays to 0 as the camera swoops behind the surfer. */
  let titleMix = 1, swoopFrom = -1;
  const cleanCam = new THREE.Vector3(), desired = new THREE.Vector3(), look = new THREE.Vector3(), aim = new THREE.Vector3();
  const orbitPos = new THREE.Vector3(), orbitLook = new THREE.Vector3(), camRight = new THREE.Vector3(), camDir = new THREE.Vector3();
  const finalPos = new THREE.Vector3(), finalLook = new THREE.Vector3(), shadowCenter = new THREE.Vector3();
  const endFrame = { back: new THREE.Vector3(), right: new THREE.Vector3() };
  let chaseFov = 46;

  const chaseCamera = (rider: Readonly<RiderFrame>, dt: number, portrait: boolean) => {
    const { tangent, right } = rider.trackFrame;
    const reach = 7.1 + Math.min(rider.speed / 44, 1) * 2.35;
    desired.copy(rider.position).addScaledVector(tangent, -reach).addScaledVector(right, -rider.steer * 0.22);
    desired.y = Math.max(rider.groundY + 3.4, rider.position.y + 2.85);
    const ahead = Math.min(TRACK_LENGTH, rider.s + 15.0);
    track.surfacePoint(ahead, rider.lateral * 0.49, 1.42, aim);
    aim.y += Math.min(1.6, Math.max(0, rider.position.y - rider.groundY) * 0.45);
    cleanCam.lerp(desired, resetCamera ? 1 : 1 - Math.exp(-13 * dt));
    look.lerp(aim, resetCamera ? 1 : 1 - Math.exp(-12 * dt));
    const nextFov = (portrait ? 59 : 46) + Math.max(0, rider.speed - 17) * 0.23;
    chaseFov = resetCamera ? nextFov : THREE.MathUtils.damp(chaseFov, nextFov, 6, dt);
    resetCamera = false;
  };
  const orbitCamera = (time: number, portrait: boolean) => {
    if (!course) return;
    const f = track.sample(TRACK_LENGTH);
    endFrame.back.set(-f.tangent.x, 0, -f.tangent.z).normalize();
    endFrame.right.set(-f.tangent.z, 0, f.tangent.x).normalize();
    const theta = 0.42 + Math.sin(time * 0.05) * 0.62;
    const radius = portrait ? 104 : 86;
    const base = course.coreBase;
    orbitPos.copy(base).addScaledVector(endFrame.back, Math.cos(theta) * radius).addScaledVector(endFrame.right, Math.sin(theta) * radius);
    orbitPos.y = base.y + 17 + 4 * Math.sin(time * 0.08);
    orbitLook.copy(base).lerp(course.corePoint, 0.42);
    // Keep the monument on the right third: the title card owns the left.
    camDir.subVectors(orbitLook, orbitPos).normalize();
    camRight.crossVectors(camDir, WORLD_UP).normalize();
    orbitLook.addScaledVector(camRight, portrait ? 0 : -radius * 0.17);
  };

  const effects = (event: WorldEvent) => {
    course?.event(event);
    const tangent = track.sample(event.s).tangent;
    switch (event.type) {
      case 'reset': resetCamera = true; break;
      case 'orb': {
        const bit = track.orbs[event.id]?.bitValue;
        vfx.spawnPop(event.position.setY(event.position.y + 0.55), bit === 0 ? '#ffcf73' : '#b9ff39');
        break;
      }
      case 'phase':
        vfx.spawnRing(event.position, PHASES[event.phase].color, 1.9, 0.34);
        vfx.spawnVortex(event.position, PHASES[event.phase].color, 2.2, 0.48);
        vfx.spawnFlash(event.position.setY(event.position.y + 0.9), PHASES[event.phase].color, 1.2, 0.22);
        break;
      case 'jump': vfx.spawnRing(event.position, '#fff4da', 1.6, 0.32); break;
      case 'land': vfx.spawnRing(event.position, '#fff4da', 1.1, 0.24, undefined, 0, 0.7); break;
      case 'slam':
        vfx.spawnShockwave(event.position, '#ffcf73', 3.4);
        vfx.spawnVortex(event.position, '#ffb838', 3.6, 0.55);
        vfx.spawnBurst(event.position, '#ffcf73', 10, 0.8);
        break;
      case 'boost':
        vfx.spawnRing(event.position, '#66fbd8', event.source === 'ramp' ? 5 : 3.6, 0.55);
        vfx.spawnSlash(event.position, '#38f5ff', event.source === 'ramp' ? 3.2 : 2.3, 0.42, tangent);
        vfx.spawnStreaks(event.position, tangent, '#66fbd8', event.source === 'ramp' ? 26 : 16);
        if (event.source === 'ramp') triggerFx(event.position, '#38f5ff', '#b9ff39', { shock: 0.55, chroma: 0.008, flash: 0.35 });
        break;
      case 'relay':
        vfx.spawnShockwave(event.position, '#b9ff39', 6, tangent);
        vfx.spawnSlash(event.position, '#b9ff39', 4.4, 0.52, tangent);
        vfx.spawnShards(event.position, '#ffcf73', 14, 5, tangent);
        triggerFx(event.position, '#b9ff39', '#ffcf73', { shock: 0.75, wash: 0.24, chroma: 0.008 });
        break;
      case 'sweeper': vfx.spawnBurst(event.position, event.phased ? '#66fbd8' : '#ff6485', event.phased ? 10 : 14); break;
      case 'gate-scan': vfx.spawnRing(track.surfacePoint(event.gate.s, 0, 3), '#66fbd8', 5.2, 0.6, tangent); break;
      case 'gate-resolved': {
        const p = track.surfacePoint(event.gate.s, 0, 3);
        const gateTangent = track.sample(event.gate.s).tangent;
        if (event.proof.passed) {
          vfx.spawnShockwave(p, '#b9ff39', 7, gateTangent);
          vfx.spawnVortex(p, '#b9ff39', 4.6, 0.7, gateTangent);
          vfx.spawnSlash(p, '#38f5ff', 4.8, 0.52, gateTangent);
          vfx.spawnShards(p, '#b9ff39', 24, 8, gateTangent);
          vfx.spawnFlash(p, '#b9ff39', 3.5, 0.3);
          vfx.spawnBurst(p, '#b9ff39', 18);
          triggerFx(p, '#b9ff39', '#ffcf73', { shock: 0.85, impact: 0.06, mode: event.gate.index % 2 ? 1 : 3, wash: 0.26, chroma: 0.009, flash: 0.5 });
          const curve = course?.conduitCurve(event.gate.index);
          if (curve) vfx.spawnTravel(curve, '#ffcf73', 1.7);
          if (event.gate.index === 5 && course) {
            vfx.spawnShockwave(course.corePoint, '#ffcf73', 16);
            vfx.spawnShards(course.corePoint, '#ffcf73', 26, 7);
          }
        } else {
          vfx.spawnRing(p, '#ff6485', 3.4, 0.5, gateTangent);
          vfx.spawnVortex(p, '#ff3d5e', 3.4, 0.55, gateTangent);
          vfx.spawnBurst(p, '#ff886a', 10, 0.7);
          triggerFx(p, '#ff3d5e', '#ffcf73', { impact: 0.055, mode: 4, wash: 0.22, chroma: 0.016 });
        }
        break;
      }
      case 'core':
        if (course) {
          vfx.spawnShockwave(course.corePoint, '#ffcf73', 18);
          vfx.spawnVortex(course.corePoint, '#ffcf73', 12, 1.1);
          vfx.spawnSlash(course.corePoint, '#b9ff39', 9, 0.75);
          vfx.spawnShards(course.corePoint, '#ffcf73', 30, 9);
          vfx.spawnFlash(course.corePoint, '#fff4da', 7, 0.6);
          triggerFx(course.corePoint, '#ffcf73', '#b9ff39', { shock: 0.95, impact: 0.07, mode: 0, wash: 0.35, chroma: 0.01, flash: 0.65 });
        }
        vfx.spawnBurst(event.position, '#ffcf73', 28);
        break;
    }
  };

  let hud: ReturnType<typeof renderHUD> | undefined;
  const game = new Game({
    onTrack(next) {
      track = next;
      course?.dispose();
      course = new CourseView(track);
      scene.add(course.group);
      resetCamera = true;
    },
    onEvent(event) {
      effects(event);
      if (event.type === 'gate-scan' || event.type === 'gate-resolved') hud?.update(game.hudState, game.showPortraitGate);
    },
    onFrame(rider, time, dt, state: Readonly<GameHudState>) {
      course?.update(rider, time, dt, state);
      hero.group.position.copy(rider.position);
      hero.group.rotation.y = Math.atan2(-rider.trackFrame.tangent.x, -rider.trackFrame.tangent.z) - rider.steer * 0.14;
      hero.update(time, {
        speed: state.screen === 'playing' ? rider.speed : 0, leanAngle: -rider.steer * 0.23 + rider.trackFrame.bankRad,
        squashY: rider.squashY, phase: rider.phase, grounded: rider.grounded, boosting: rider.boosting,
        nodes: Math.min(4, state.gatesCleared), nodeBits: state.busChargeBits,
      }, rider.groundY);
      if (rider.position.y < 0.85 && rider.speed > 4 && state.screen === 'playing') vfx.emitSpray(rider.position, rider.trackFrame.tangent, rider.speed, dt);
      vfx.update(dt);

      const portrait = state.portraitFallback || innerHeight > innerWidth;
      chaseCamera(rider, dt, state.portraitFallback);
      // Wall-clock swoop: identical on a 144 Hz GPU and a slow software rasteriser.
      if (state.screen === 'title') { titleMix = 1; swoopFrom = -1; }
      else if (titleMix > 0) {
        if (swoopFrom < 0) swoopFrom = time;
        titleMix = Math.max(0, 1 - (time - swoopFrom) / 2.1);
      }
      if (titleMix > 0) orbitCamera(time, portrait);
      const u = titleMix * titleMix * (3 - 2 * titleMix);
      finalPos.copy(cleanCam).lerp(orbitPos, u);
      finalPos.y += Math.sin(Math.PI * u) * 34;
      finalLook.copy(look).lerp(orbitLook, u);
      const shake = rider.trauma ** 2 * (1 - u);
      camera.position.copy(finalPos);
      camera.position.x += Math.sin(time * 44) * shake * 0.33;
      camera.position.y += Math.cos(time * 36) * shake * 0.21;
      camera.lookAt(finalLook);
      camera.rotateZ((rider.trackFrame.bankRad * 0.43 + Math.sin(time * 33) * shake * 0.065) * (1 - u));
      const fov = THREE.MathUtils.lerp(chaseFov, portrait ? 52 : 40, u);
      if (Math.abs(camera.fov - fov) > 0.015) { camera.fov = fov; camera.updateProjectionMatrix(); }
      if (sideCam && u === 0) {
        camera.position.copy(rider.position).addScaledVector(rider.trackFrame.right, 2.6).addScaledVector(rider.trackFrame.tangent, 1.6).add(WORLD_UP);
        camera.lookAt(rider.position.x, rider.position.y + 0.7, rider.position.z);
        camera.fov = 40; camera.updateProjectionMatrix();
      }
      sky.position.copy(camera.position);
      shadowCenter.copy(rider.position);
      if (course && u > 0.5) shadowCenter.copy(course.coreBase);
      followSun(shadowCenter);
    },
  });
  if (import.meta.env.DEV || navigator.webdriver || new URLSearchParams(location.search).get('qa') === '1') window.__GAME_QA__ = game.qa;
  hud = renderHUD(document.getElementById('hud')!, game);
  const resize = () => {
    game.resize();
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    // Bound physical pixels so post-processing stays silky on dense mobile screens.
    const ratio = Math.min(devicePixelRatio || 1, tier === 'low' ? 0.85 : 1.5, Math.sqrt((coarse ? 1_500_000 : 2_100_000) / (innerWidth * innerHeight)));
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight, false);
    composer.setPixelRatio(ratio);
    composer.setSize(innerWidth, innerHeight);
    impactPass.uniforms.uAspect.value = innerWidth / Math.max(1, innerHeight);
    hud?.update(game.hudState, game.showPortraitGate);
  };
  addEventListener('resize', resize);
  resize();
  const timer = new THREE.Timer();
  timer.connect(document);
  let nextHud = 0;
  renderer.setAnimationLoop(() => {
    timer.update();
    const dt = Math.max(0, Math.min(timer.getDelta(), 0.1)), time = Math.max(0, timer.getElapsed());
    game.update(dt, time);
    sea.uniforms.uTime.value = time;
    if (fx.shockS > 0 || fx.impactT > 0 || fx.washT > 0 || fx.chroma > 0 || fx.flash > 0) {
      const u = impactPass.uniforms;
      u.uTime.value = time;
      const visibleTarget = setImpactTargetWorldPos(impactPass, fxTarget, camera);
      if (fx.shockS > 0 && visibleTarget) {
        fx.shockP = Math.min(1, fx.shockP + dt * 2.2);
        u.uShockwaveProgress.value = fx.shockP;
        u.uShockwaveStrength.value = fx.shockS;
        if (fx.shockP >= 1) { fx.shockS = 0; fx.shockP = 0; u.uShockwaveStrength.value = 0; }
      } else {
        u.uShockwaveStrength.value = 0;
        if (!visibleTarget) { fx.shockS = 0; fx.shockP = 0; }
      }
      if (fx.impactT > 0) {
        fx.impactT = Math.max(0, fx.impactT - dt);
        u.uImpactFrame.value = (fx.impactT / fx.impactDur) * 0.65;
        u.uImpactMode.value = fx.impactMode;
      } else u.uImpactFrame.value = 0;
      if (fx.washT > 0) {
        fx.washT = Math.max(0, fx.washT - dt);
        u.uColorWash.value = (fx.washT / fx.washDur) * 0.34;
      } else u.uColorWash.value = 0;
      fx.chroma = Math.max(0, fx.chroma - dt * 0.055);
      fx.flash = Math.max(0, fx.flash - dt * 2.2);
      u.uChroma.value = fx.chroma;
      u.uFlash.value = fx.flash;
    } else resetImpactPostUniforms(impactPass);
    composer.render(dt);
    const now = performance.now();
    if (now >= nextHud) {
      hud?.update(game.hudState, game.showPortraitGate);
      nextHud = now + 60;
    }
    if (!window.__READY) { game.setReady(); window.__READY = true; document.body.dataset.ready = '1'; }
  });
}
void boot().catch(error => {
  console.error(error);
  const hud = document.getElementById('hud');
  if (hud) { hud.className = 'panel'; hud.textContent = 'ETCH could not start. Check that WebGL 2 is enabled and reload.'; }
});
