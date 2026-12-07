import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import './style.css';
import * as THREE from 'three';
import { CourseView } from './course-view';
import { makeSky, makeSea, makeHills, HAZE, SUN_DIR } from './env';
import { Game, type GameQA, type RiderFrame, type WorldEvent } from './game';
import { buildHero } from './hero';
import { renderHUD } from './hud';
import { TRACK_LENGTH, type SiliconTrack } from './track';
import { PHASES } from './types';
import { VfxSystem } from './vfx';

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

async function boot() {
  installFavicon();
  await Promise.all([document.fonts.load('700 30px "Space Grotesk"'), document.fonts.load('700 12px "JetBrains Mono"')]);
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#8fd1f2');
  scene.fog = new THREE.Fog(HAZE, 95, 310);
  const camera = new THREE.PerspectiveCamera(47, innerWidth / innerHeight, 0.25, 2500);
  const light = new THREE.DirectionalLight('#ffe1b9', 2.35);
  light.position.copy(SUN_DIR).multiplyScalar(120);
  scene.add(new THREE.HemisphereLight('#dbefff', '#766c73', 1.65), light);
  const sky = makeSky(), sea = makeSea();
  scene.add(sky, sea.mesh, makeHills());
  const hero = buildHero();
  const vfx = new VfxSystem();
  scene.add(hero.group, vfx.group);

  let course: CourseView | undefined;
  let track: SiliconTrack;
  let resetCamera = true;
  const cleanCam = new THREE.Vector3(), desired = new THREE.Vector3(), look = new THREE.Vector3(), aim = new THREE.Vector3();
  const updateCamera = (rider: Readonly<RiderFrame>, time: number, dt: number, portrait: boolean) => {
    const { tangent, right } = rider.trackFrame;
    const reach = 7.1 + Math.min(rider.speed / 44, 1) * 2.35;
    desired.copy(rider.position).addScaledVector(tangent, -reach).addScaledVector(right, -rider.steer * 0.22);
    desired.y = Math.max(rider.groundY + 3.4, rider.position.y + 2.85);
    const ahead = Math.min(TRACK_LENGTH, rider.s + 15.0);
    track.surfacePoint(ahead, rider.lateral * 0.49, 1.42, aim);
    aim.y += Math.min(1.6, Math.max(0, rider.position.y - rider.groundY) * 0.45);
    cleanCam.lerp(desired, resetCamera ? 1 : 1 - Math.exp(-13 * dt));
    look.lerp(aim, resetCamera ? 1 : 1 - Math.exp(-12 * dt));
    const shake = rider.trauma ** 2;
    camera.position.copy(cleanCam);
    camera.position.x += Math.sin(time * 44) * shake * 0.33;
    camera.position.y += Math.cos(time * 36) * shake * 0.21;
    camera.lookAt(look);
    camera.rotateZ(rider.trackFrame.bankRad * 0.43 + Math.sin(time * 33) * shake * 0.065);
    const nextFov = (portrait ? 59 : 46) + Math.max(0, rider.speed - 17) * 0.23;
    const fov = resetCamera ? nextFov : THREE.MathUtils.damp(camera.fov, nextFov, 6, dt);
    if (Math.abs(camera.fov - fov) > 0.015) { camera.fov = fov; camera.updateProjectionMatrix(); }
    sky.position.copy(camera.position);
    resetCamera = false;
  };

  const effects = (event: WorldEvent) => {
    course?.event(event);
    switch (event.type) {
      case 'reset': resetCamera = true; break;
      case 'orb': vfx.spawnBurst(event.position, '#b9ff39', 4); break;
      case 'phase': vfx.spawnRing(event.position, PHASES[event.phase].color, 1.6, 0.32); break;
      case 'slam': case 'jump': vfx.spawnRing(event.position, '#fff4da', 1.65, 0.34); break;
      case 'boost': case 'relay': vfx.spawnRing(event.position, '#66fbd8', 4.2, 0.63); break;
      case 'sweeper': vfx.spawnBurst(event.position, event.phased ? '#66fbd8' : '#ff6485', event.phased ? 9 : 13); break;
      case 'gate-resolved': {
        const p = track.surfacePoint(event.gate.s, 0, 1.8);
        const color = event.proof.passed ? '#b9ff39' : '#ff886a';
        vfx.spawnRing(p, color, event.proof.passed ? 5.3 : 2.8, 0.68);
        if (event.proof.passed) vfx.spawnBurst(p, color, 24);
        break;
      }
      case 'core': vfx.spawnBurst(event.position, '#ffcf73', 32); break;
    }
  };
  const game = new Game({
    onTrack(next) {
      track = next;
      course?.dispose();
      course = new CourseView(track);
      scene.add(course.group);
      resetCamera = true;
    },
    onEvent: effects,
    onFrame(rider, time, dt, state) {
      course?.update(rider, time, dt);
      hero.group.position.copy(rider.position);
      hero.group.rotation.y = Math.atan2(-rider.trackFrame.tangent.x, -rider.trackFrame.tangent.z) - rider.steer * 0.14;
      hero.update(time, { speed: state.screen === 'playing' ? rider.speed : 0, leanAngle: -rider.steer * 0.23 + rider.trackFrame.bankRad,
        squashY: rider.squashY, phase: rider.phase, grounded: rider.grounded, boosting: rider.boosting }, rider.groundY);
      vfx.update(dt);
      updateCamera(rider, time, dt, state.portraitFallback);
    },
  });
  if (import.meta.env.DEV || navigator.webdriver || new URLSearchParams(location.search).get('qa') === '1') window.__GAME_QA__ = game.qa;
  const hud = renderHUD(document.getElementById('hud')!, game);
  const resize = () => {
    game.resize();
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    // Bound physical pixels for consistent shader cost on dense mobile screens.
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2_100_000 / (innerWidth * innerHeight))));
    renderer.setSize(innerWidth, innerHeight, false);
    hud.update(game.hudState, game.showPortraitGate);
  };
  addEventListener('resize', resize);
  resize();
  const timer = new THREE.Timer();
  timer.connect(document);
  let nextHud = 0;
  renderer.setAnimationLoop(now => {
    timer.update(now);
    const dt = timer.getDelta(), time = timer.getElapsed();
    game.update(dt, time);
    sea.uniforms.uTime.value = time;
    renderer.render(scene, camera);
    if (now >= nextHud) {
      hud.update(game.hudState, game.showPortraitGate);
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