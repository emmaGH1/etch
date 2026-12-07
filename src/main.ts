import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import './style.css';
import * as THREE from 'three';
import { makeEnvironment, SUN_DIR } from './env';
import { Game, type GameQA, type WorldEvent, type WorldRendererHooks } from './game';
import { buildHero } from './hero';
import { renderHUD } from './hud';
import { boxBounds } from './levels';
import { FORMS, PHASES, type LevelDef } from './types';
import { VfxSystem } from './vfx';
import { WorldView } from './world-view';

declare global {
  interface Window {
    __READY?: boolean;
    __GAME_QA__?: GameQA;
    __STEP_FRAME__?: (dt?: number) => void;
  }
}

function installFavicon() {
  const c=document.createElement('canvas'); c.width=c.height=32;
  const ctx=c.getContext('2d'); if(!ctx)return;
  ctx.fillStyle='#141821'; ctx.fillRect(0,0,32,32);
  ctx.fillStyle='#b9ff39';
  for(const [x,y] of [[4,4],[20,4],[12,12],[4,20],[20,20]])ctx.fillRect(x,y,8,8);
  const link=document.createElement('link'); link.rel='icon'; link.href=c.toDataURL('image/png'); document.head.append(link);
}

function boot() {
  installFavicon();
  const canvas=document.getElementById('scene') as HTMLCanvasElement;
  const hudRoot=document.getElementById('hud')!;
  const renderer=new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const gl=renderer.getContext(), debug=gl.getExtension('WEBGL_debug_renderer_info');
  const gpu=debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : '';
  const coarse=matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints>0;
  const parameters=new URLSearchParams(location.search), force=parameters.get('gfx');
  const tier=force==='high'||force==='medium'||force==='low'?force:/swiftshader|llvmpipe|software|basic render/i.test(gpu)?'low':coarse?'medium':'high';
  const low=tier==='low';
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  document.documentElement.dataset.gfx=tier;
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.04;
  renderer.shadowMap.enabled=!low;
  renderer.shadowMap.type=THREE.PCFShadowMap;
  renderer.setClearColor('#bce9ea');
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(49,1,.105,950);
  const env=makeEnvironment(scene);
  const sun=new THREE.DirectionalLight('#fff2d4',2.69), bounce=new THREE.HemisphereLight('#c4e9ff','#b3a38a',.94);
  scene.add(sun,sun.target,bounce);
  const shadowSize=tier==='high'?2048:1024, extent=25;
  sun.castShadow=!low;
  sun.shadow.mapSize.set(shadowSize,shadowSize);
  Object.assign(sun.shadow.camera,{left:-extent,right:extent,bottom:-extent,top:extent,near:.5,far:130});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias=-.0002;
  sun.shadow.normalBias=.031;
  sun.shadow.radius=1;

  const hero=buildHero(), vfx=new VfxSystem(low);
  scene.add(hero.group,hero.shadowMesh,vfx.group);
  const target=new THREE.Vector3(), safe=new THREE.Vector3(), desired=new THREE.Vector3(), eye=new THREE.Vector3(), anchor=new THREE.Vector3();
  const trail=new THREE.Vector3(), orbit=new THREE.Vector3(), orbitLook=new THREE.Vector3(), aim=new THREE.Vector3(), look=new THREE.Vector3();
  const sunRight=new THREE.Vector3().crossVectors(camera.up,SUN_DIR).normalize();
  const sunUp=new THREE.Vector3().crossVectors(SUN_DIR,sunRight).normalize();
  const snapLength=2*extent/shadowSize;
  const ray=new THREE.Ray(), hit=new THREE.Vector3(), inflated=new THREE.Box3();
  let safeLength=0;
  let world: WorldView | undefined;
  let level: LevelDef | undefined;
  let resetCamera=true;
  let titleMix=1, fov=49;
  let drift=0, lastWake=0;
  const daySun=new THREE.Color('#fff2d4'), eveningSun=new THREE.Color('#ffd298'), coreSun=new THREE.Color('#ffb585');
  const daySky=new THREE.Color('#c4e9ff'), coreSky=new THREE.Color('#9aa5ff');
  const targetCol=new THREE.Color();
  const qa=import.meta.env.DEV||navigator.webdriver||parameters.get('qa')==='1';
  const side=qa&&parameters.get('cam')==='side';
  const manual=qa&&parameters.get('manual')==='1';
  let simElapsed=0;

  function spectacle(e: WorldEvent) {
    const p=e.position, accent=level?.accent??PHASES.SIGNAL.color;
    const lifted=(h: number)=>({x:p.x,y:p.y+h,z:p.z});
    switch(e.type){
      case 'reset': case 'recover': resetCamera=true; break;
      case 'form':
        vfx.ring(p,FORMS[e.form].color,1.15,.31);
        vfx.burst(lifted(.33),FORMS[e.form].color,9,.61); break;
      case 'orb': {
        const color=e.bitValue?'#c8ff5c':'#ffd080';
        vfx.ring(p,color,.66,.27,true);vfx.burst(p,color,8,.54);break;
      }
      case 'jump': vfx.ring(p,'#fff2d4',.79,.29); break;
      case 'doubleJump': vfx.ring(lifted(.12),'#c8ff5c',1.5,.36,true);vfx.burst(lifted(.2),'#eaff94',12,.7,true); break;
      case 'mantle': vfx.ring(p,'#fff2d4',.85,.24); break;
      case 'land': vfx.ring(p,'#ffedcb',.79,.25);vfx.burst(p,'#f1cfaa',5,.32);break;
      case 'slam':
        vfx.ring(p,'#ffcf73',2.65,.42);vfx.ring(p,'#fff4cd',1.61,.3);vfx.burst(p,'#ffc579',13,.79,true);break;
      case 'splash': {
        const color=e.hazard==='lava'?'#ff9b43':'#aaffed';
        const surface={x:p.x,y:(level?.hazardY??p.y)+.035,z:p.z};
        vfx.ring(surface,color,1.89,.69);vfx.burst(surface,color,16,.77);break;
      }
      case 'lever': case 'spring': case 'checkpoint':
        vfx.ring(p,e.type==='spring'?'#b9ff39':accent,1.47,.47);vfx.burst(p,accent,8,.69);break;
      case 'relay':
        vfx.ring(p,'#94fff2',2.65,.65);vfx.burst(p,'#a9ffab',19,.88);break;
      case 'gate-scan': vfx.ring(lifted(.51),accent,2.27,.51);break;
      case 'gate-resolved':
        vfx.ring(lifted(.51),e.proof.passed?'#c0ff6b':'#ff7665',e.proof.passed?3.9:2.2,.58);
        vfx.burst(lifted(.95),e.proof.passed?'#ffd889':'#ffa26b',e.proof.passed?29:8,.79,e.proof.passed);break;
      case 'core': vfx.ring(lifted(.49),'#fff5c2',5.8,.9);vfx.burst(lifted(1.4),'#fddd95',22,1.05,true);break;
      case 'blocked-unpuddle': vfx.ring(lifted(.15),'#ffd288',.65,.25);break;
    }
  }

  let updateHud: ReturnType<typeof renderHUD> | undefined;
  const hooks: WorldRendererHooks={
    onLevel(next,dyn){
      if(world && next.stageIndex===level?.stageIndex){resetCamera=true;return;}
      world?.dispose();vfx.clear();level=next;
      world=new WorldView(next,dyn,vfx,low);
      scene.add(world.group);env.setLevel(next);resetCamera=true;
    },
    onEvent:spectacle,
    onFrame(frame,t,dt,hud){
      const { dynamic: d, player: snap } = frame;
      const current=frame.level;
      world?.update(d,t,dt);
      const portrait=innerWidth/Math.max(innerHeight,1)<.9;
      const isTitle=hud.screen==='title';
      titleMix=isTitle?1:motion.matches?0:THREE.MathUtils.damp(titleMix,0,4.9,dt);
      const mix=titleMix*titleMix*(3-2*titleMix);
      const forwardX=-Math.sin(snap.camYaw),forwardZ=-Math.cos(snap.camYaw);
      const approach = THREE.MathUtils.smoothstep(20-snap.z,3,11) * (1-THREE.MathUtils.smoothstep(snap.y,2.5,8.3));
      const outlook = (current.theme==='foundry' ? 1 : current.theme==='windmill' ? .63 : 0) * approach;
      const dist = (portrait ? game.cameraDist + .6 : game.cameraDist) + Math.min(.75, snap.speed * .065) + outlook * 1.15;
      const above=Math.max(0,snap.y-snap.shadowY);
      const eyeHeight=snap.form==='FLOW'?.43:.74;
      const slamming=snap.slamming? .18:0;
      anchor.set(snap.x,snap.y+eyeHeight,snap.z);
      const nearBar = !isTitle && current.lowBars.some(b => Math.hypot(snap.x - b.x, snap.z - b.z) < 3.6);
      const pitch = THREE.MathUtils.clamp(game.cameraPitch + (nearBar ? .20 : 0) - slamming * .25, .14, .88);
      const horiz = Math.cos(pitch) * dist, vert = Math.sin(pitch) * dist;
      desired.set(snap.x - forwardX * horiz, anchor.y + vert, snap.z - forwardZ * horiz);
      desired.y=Math.max(desired.y,current.hazardY+1.05);
      const routeRise = current.theme==='core' ? .64 : .25;

      // Clip the chase arm against real geometry (particularly the Foundry chamber roof/walls).
      ray.origin.copy(anchor);
      ray.direction.subVectors(desired,anchor);
      const length=ray.direction.length();ray.direction.divideScalar(length);
      let max=length;
      if(!isTitle)for(const b of current.solids){
        const bounds=boxBounds(b,b.activeWhenLever?d.leverTilt[b.activeWhenLever]??0:0);
        inflated.min.set(bounds.minX-.13,bounds.minY-.12,bounds.minZ-.13);
        inflated.max.set(bounds.maxX+.13,bounds.maxY+.12,bounds.maxZ+.13);
        if(inflated.containsPoint(anchor))continue;
        if(ray.intersectBox(inflated,hit))max=Math.min(max,Math.max(.36,anchor.distanceTo(hit)-.075));
      }
      safeLength=resetCamera||max<safeLength?max:THREE.MathUtils.damp(safeLength,max,6.5,dt);
      safe.copy(anchor).addScaledVector(ray.direction,safeLength);
      const clipScale=Math.min(1,safeLength/Math.max(1,length));
      const clipWeight=clipScale*clipScale;
      const aimAhead=(1.6+snap.speed*.14)*clipScale;
      const aimYUnclipped=snap.y+eyeHeight+.11+Math.min(.20,above*.1)+routeRise*approach+outlook*.93;
      const aimY=THREE.MathUtils.lerp(snap.y+eyeHeight+.08,aimYUnclipped,clipWeight);
      aim.set(snap.x+forwardX*aimAhead,aimY,snap.z+forwardZ*aimAhead);
      trail.lerp(safe,resetCamera?1:1-Math.exp(-12*dt));
      look.lerp(aim,resetCamera?1:1-Math.exp(-14*dt));
      if (safeLength<length-.1) trail.copy(safe);

      const θ=.27+(motion.matches?0:Math.sin(t*.25)*.105);
      const ox=current.spawn[0],oy=snap.shadowY+.045,oz=current.spawn[2];
      const radius=portrait?8.4:10.3;
      orbit.set(ox+Math.sin(θ)*radius,oy+(portrait?3.99:3.35),oz+Math.cos(θ)*radius);
      orbitLook.set(ox-(portrait?1.3:3.45),oy+.6,oz-(portrait?3.5:4.4));
      eye.copy(trail).lerp(orbit,mix);
      target.copy(look).lerp(orbitLook,mix);
      const shake=motion.matches?0:(1-mix)*frame.trauma**2;
      camera.position.set(eye.x+Math.sin(t*46)*shake*.20,eye.y+Math.sin(t*37)*shake*.18,eye.z+Math.sin(t*52)*shake*.085);
      if(side&&!isTitle){camera.position.set(snap.x+2.65,snap.y+1.24,snap.z+1.65);target.copy(anchor);}
      camera.lookAt(target);
      const nextFov=THREE.MathUtils.lerp(portrait?58+outlook*4:49+snap.speed*.21+outlook*9,portrait?56:52,mix);
      fov=resetCamera?nextFov:THREE.MathUtils.damp(fov,nextFov,6,dt);
      if(Math.abs(camera.fov-fov)>.04){camera.fov=fov;camera.updateProjectionMatrix();}
      resetCamera=false;

      // Point PIP toward the camera during Title greeting; turn freely in 3D during gameplay.
      hero.update(t,dt,{...snap,y:isTitle?oy:snap.y,faceCamera:isTitle,camYaw:Math.atan2(camera.position.x-snap.x,camera.position.z-snap.z)},current.accent);
      if(!isTitle&&hud.screen==='playing'&&snap.grounded&&snap.speed>4.3){
        drift+=dt;
        if(drift> (snap.form==='FLOW'?.075:.14)){
          drift=0; lastWake++;
          const wake={x:snap.x-forwardX*.31,y:snap.y+.015,z:snap.z-forwardZ*.31};
          if(snap.form==='FLOW')vfx.ring(wake,'#aaffee',.42,.29);
          else if(lastWake%2===0)vfx.burst(wake,'#f8dfab',2,.21);
        }
      } else drift=0;
      vfx.update(dt);
      env.update(t,dt,camera);
      const twilight=current.theme==='core', sunset=current.theme==='foundry'||current.theme==='windmill';
      const l=1-Math.exp(-2.8*dt);
      targetCol.copy(twilight?coreSun:sunset?eveningSun:daySun);
      sun.color.lerp(targetCol,l);sun.intensity=THREE.MathUtils.damp(sun.intensity,twilight?2.12:2.69,3,dt);
      bounce.color.lerp(twilight?coreSky:daySky,l);
      const sr=Math.round(anchor.dot(sunRight)/snapLength)*snapLength;
      const su=Math.round(anchor.dot(sunUp)/snapLength)*snapLength;
      sun.target.position.copy(sunRight).multiplyScalar(sr).addScaledVector(sunUp,su).addScaledVector(SUN_DIR,anchor.dot(SUN_DIR));
      sun.position.copy(sun.target.position).addScaledVector(SUN_DIR,67);
      sun.target.updateMatrixWorld();
      updateHud?.(hud,t);
    },
  };
  const game=new Game(hooks);
  if(qa){
    window.__GAME_QA__=game.qa;
    window.__STEP_FRAME__=(dt=1/24)=>{simElapsed+=dt;game.update(dt,simElapsed);renderer.render(scene,camera);};
  }
  updateHud=renderHUD(hudRoot,game);

  let drag: {id:number;x:number;y:number} | undefined;
  canvas.addEventListener('contextmenu',e=>{if(game.hudState.screen==='playing')e.preventDefault();});
  canvas.addEventListener('pointerdown',e=>{
    if(drag||(e.button!==0&&e.button!==2)||game.hudState.screen!=='playing')return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId)return;
    game.adjustCamera(-(e.clientX-drag.x)*.008);
    game.adjustCameraPitch((e.clientY-drag.y)*.0055);
    drag.x=e.clientX;drag.y=e.clientY;
  });
  canvas.addEventListener('wheel',e=>{
    if(game.hudState.screen!=='playing')return;
    e.preventDefault();game.adjustCameraZoom(e.deltaY*.004);
  },{passive:false});
  function cancelDrag(e: PointerEvent){if(drag?.id===e.pointerId)drag=undefined;}
  canvas.addEventListener('lostpointercapture',cancelDrag);
  canvas.addEventListener('pointerup',cancelDrag);
  canvas.addEventListener('pointercancel',cancelDrag);
  const resize=()=>{
    game.resize();
    const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight);
    camera.aspect=w/h;camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,low?1:tier==='medium'?1.35:1.75,Math.sqrt((low?1_400_000:coarse?1_900_000:3_050_000)/(w*h))));
    renderer.setSize(w,h,false);
  };
  addEventListener('resize',resize);
  resize();
  const timer=new THREE.Timer();timer.connect(document);
  renderer.setAnimationLoop(()=>{
    if(manual&&window.__READY)return;
    timer.update();game.update(Math.min(.1,Math.max(0,timer.getDelta())),timer.getElapsed());
    renderer.render(scene,camera);
    if(!window.__READY){window.__READY=true;document.body.dataset.ready='1';game.setReady();}
  });
}

try {boot();} catch(error) {
  console.error(error);
  const hud=document.getElementById('hud');
  if(hud){hud.className='panel';hud.textContent='ETCH could not start. Check that WebGL 2 is enabled and reload.';}
}
