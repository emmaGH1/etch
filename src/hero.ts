import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { glow, hull, mesh, toon } from './kit';
import { PAL } from './textures';
import { FORM_ORDER, FORMS, type PlayerForm, type PlayerFrameSnapshot } from './types';

type V = [number, number, number];
const { clamp, damp, lerp } = THREE.MathUtils;

function joint(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  parent.add(pivot);
  return pivot;
}
function part(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, p: V, outline = 0) {
  const o = mesh(g, m, { hull: outline, cast: !!outline, receive: false });
  o.position.set(...p);
  parent.add(o);
  return o;
}
const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, r);
const ellipsoid = (x: number, y: number, z: number) => new THREE.SphereGeometry(1, 16, 10).scale(x, y, z);
const signedPow = (v: number, pow: number) => Math.sign(v) * Math.abs(v) ** pow;

function stroke(points: V[], thickness: number) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), 10, thickness, 5, false);
}

function buildFace(pivot: THREE.Group) {
  const white = glow('#ffffe9', 1.08), black = new THREE.MeshBasicMaterial({ color: PAL.ink, toneMapped: false });
  const pupils: THREE.Mesh[] = [], eyes: THREE.Group[] = [], happy: THREE.Mesh[] = [], brows: THREE.Mesh[] = [];
  for (const sign of [-1, 1]) {
    const eye = joint(pivot, .139 * sign, 0, 0);
    eye.rotation.y = sign * .16;
    part(eye, ellipsoid(.117, .156, .048), black, [0, 0, 0]);
    part(eye, ellipsoid(.100, .138, .048), white, [0, .006, .016]);
    const pupil = part(eye, ellipsoid(.053, .075, .025), black, [.006, -.005, .059]);
    part(pupil, ellipsoid(.020, .020, .009), white, [-.015, .031, .019]);
    part(pupil, ellipsoid(.008, .010, .006), white, [.021, -.026, .022]);
    pupils.push(pupil); eyes.push(eye);
    happy.push(part(pivot, stroke([[-.07,0,0], [-.043,.057,.01], [0,.073,.015], [.043,.057,.01], [.07,0,0]], .017), black, [sign * .138, -.005, .052]));
    brows.push(part(pivot, rbox(.178, .036, .035, .015), black, [sign * .134, .107, .067]));
    part(pivot, ellipsoid(.033, .015, .012), new THREE.MeshBasicMaterial({ color: '#fbb476', toneMapped: false }), [sign * .26, -.106, -.025]);
  }
  const mouth = part(pivot, stroke([[-.045,.013,0], [0,-.008,.008], [.039,.015,0]], .012), black, [0,-.134,.067]);
  return (time: number, weights: number[], move: number, tilt: number) => {
    const f = time % 3.53;
    const blink = f > 3.32 ? Math.max(.067, 1 - Math.sin(Math.PI * (f - 3.32) / .21)) : 1;
    const [, die, flow, clock] = weights;
    for (let i = 0; i < 2; i++) {
      const sign = i === 0 ? -1 : 1;
      eyes[i].scale.set(1 - .1 * flow, blink * (1 - .44 * die) * (1 - .37 * flow), 1);
      eyes[i].scale.multiplyScalar(1 - .92 * clock);
      eyes[i].visible = clock < .94;
      happy[i].visible = clock > .1;
      happy[i].scale.setScalar(Math.max(.01, clock));
      happy[i].scale.y *= .47 + .53 * blink;
      brows[i].visible = die > .07;
      brows[i].scale.setScalar(Math.max(.01, die));
      brows[i].rotation.z = sign * .34;
      pupils[i].position.x = tilt * .028 + .009 * Math.sin(time * 1.42);
      pupils[i].position.y = -.006 - move * .011;
    }
    mouth.scale.set(1 + .25 * clock - .23 * die, 1 + clock * .26, 1);
  };
}

function shadowDisc() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { ink: { value: new THREE.Color(PAL.ink) }, alpha: { value: .48 } },
    vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 vUv; uniform vec3 ink; uniform float alpha; void main(){gl_FragColor=vec4(ink,alpha*(1.-smoothstep(.23,1.,length(vUv*2.-1.))));\n#include <colorspace_fragment>\n}`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 1.38).rotateX(-Math.PI / 2), mat);
  m.name = 'PIP contact shadow';
  m.renderOrder = 3;
  return m;
}

export interface Hero {
  group: THREE.Group;
  shadowMesh: THREE.Mesh;
  update(time: number, dt: number, snap: Readonly<PlayerFrameSnapshot>, accentColor?: string): void;
}

/** One continuous skin cross-morphs between four meshes of identical topology. */
export function buildHero(): Hero {
  const group = new THREE.Group(); group.name = 'PIP';
  const pose = joint(group), skin = joint(pose);
  const geo = new THREE.SphereGeometry(1, 32, 22);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const base = new Float32Array(pos.array);
  const bodyMat = toon({ color: FORMS.SPARK.color, emissive: '#253806', emissiveIntensity: .15 });
  const body = part(skin, geo, bodyMat, [0, 0, 0]); body.castShadow = true;
  const outline = hull(body, .036);
  const spark = joint(skin), die = joint(skin), flow = joint(skin), clock = joint(skin);
  const extras = [spark, die, flow, clock];
  const bright = toon({ color: '#eaff94', emissive: '#c4f75a', emissiveIntensity: .15 });
  const green = toon({ color: '#a2eb23' }), darkGreen = toon({ color: '#547d21' });
  const cream = toon({ color: '#fffee0' }), copper = toon({ color: '#e7a14d' }), gold = toon({ color: '#ffcf73' });
  const aqua = toon({ color: '#92f9e9' }), cotton = toon({ color: '#faffdb', emissive: '#94efdf', emissiveIntensity: .2 });
  const ink = new THREE.MeshBasicMaterial({ color: PAL.ink, toneMapped: false });
  const flare = glow('#ffffec', 1.12);
  const accent = glow('#b9ff39', .95);

  // Lime cream X-crest, angled arms, backpack with glowing 1-core, and expressive high-tops.
  const crest = joint(spark, .023, .963, -.044);
  for (const sign of [-1, 1]) {
    const strip = part(crest, rbox(.081, .31, .112, .035), bright, [0, .066, 0], .017);
    strip.rotation.z = sign * .61;
  }
  const pack = joint(spark, 0, .54, -.295);
  part(pack, rbox(.41, .44, .18, .055), darkGreen, [0, 0, 0], .024);
  part(pack, rbox(.31, .34, .05, .025), gold, [0, 0, -.08]);
  part(pack, rbox(.075, .22, .045, .016), accent, [0, 0, -.102]);
  const feet: THREE.Group[] = [], nubs: THREE.Mesh[] = [];
  for (const sign of [-1, 1]) {
    const foot = joint(spark, sign * .216, .071, .095);
    part(foot, rbox(.22, .113, .315, .053), darkGreen, [0, 0, 0], .022);
    part(foot, rbox(.19, .063, .289, .026), cream, [0, -.027, .024]);
    part(foot, rbox(.14, .025, .059, .009), bright, [0, .059, .065]);
    feet.push(foot);
    const nub = part(spark, ellipsoid(.101, .16, .088), green, [sign * .404, .46, -.02], .025);
    nub.rotation.z = -sign * .4;
    nubs.push(nub);
  }
  const shine = part(spark, ellipsoid(.085, .042, .016), flare, [-.175,.865,.186]);
  shine.rotation.z = .36; shine.rotation.x = -.6;

  // Raised brass stamp, animated copper gull-wing pins, rear circuit plate, and panel traces.
  part(die, rbox(.55, .037, .53, .039), gold, [0,.92,0], .014);
  part(die, rbox(.365, .038, .355, .029), ink, [0,.943,0]);
  for (const sign of [-1, 1]) {
    const stripe = part(die, rbox(.06, .024, .281, .016), accent, [0,.962,0]);
    stripe.rotation.y = sign * Math.PI * .25;
  }
  part(die, rbox(.48, .44, .045, .024), ink, [0, .51, -.405]);
  part(die, rbox(.32, .28, .035, .02), copper, [0, .51, -.418]);
  part(die, rbox(.16, .18, .035, .04), accent, [0, .51, -.428]);
  const diePins: THREE.Group[] = [];
  for (const sign of [-1, 1]) for (const z of [-.245,.195]) {
    const pin = joint(die, sign*.348, .235, z);
    part(pin, rbox(.2,.075,.112,.019), gold, [sign*.074, .027, 0], .014);
    const knee = part(pin, rbox(.085,.191,.102,.018), copper, [sign*.169,-.049,0], .017);
    knee.rotation.z = sign*.25;
    part(pin, rbox(.165,.059,.124,.017), gold, [sign*.19,-.146,.011], .016);
    diePins.push(pin);
  }
  for (const sign of [-1, 1]) {
    part(die, rbox(.062,.057,.04,.013), copper, [.268*sign,.344,.392]);
    const line = part(die, rbox(.086,.021,.037,.006), accent, [.188*sign,.359,.404]);
    line.rotation.z = sign * .23;
  }

  const ripple = part(flow, new THREE.TorusGeometry(1,.032,6,44).rotateX(-Math.PI / 2).scale(.52,.25,.355), aqua, [0,.097,0]);
  const flowShine = part(flow, ellipsoid(.155,.013,.061), flare, [-.268,.189,.107]);
  flowShine.rotation.y = -.24;
  const flowPods = [-1,1].map(s => part(flow, ellipsoid(.139,.125,.113), aqua, [s*.143,.188,.251], .015));

  const puffs: THREE.Mesh[] = [];
  for (const [x,y,z,size] of [[-.29,.48,.018,.23],[.29,.45,-.02,.23],[-.13,.76,-.06,.26],[.17,.79,-.065,.20],[0,.32,.008,.21],[.26,.63,-.14,.21],[-.16,.56,-.24,.23],[.11,.41,-.24,.21]]) {
    puffs.push(part(clock, ellipsoid(size,size*.84,size*.83), cotton, [x,y,z], .022));
  }
  const orbit = joint(clock, 0,.68,0);
  const badge = joint(orbit, .64, .08, 0);
  part(badge, rbox(.24,.26,.12,.05), aqua, [0,0,0], .02);
  for (const x of [-.039,.039]) part(badge, rbox(.036,.138,.028,.012), ink, [x,0,.067]);
  const vapor = part(clock, ellipsoid(.07,.05,.07), aqua, [-.38,.23,.1], .014);

  const face = joint(skin, 0,.67,.297);
  const updateFace = buildFace(face);
  const shadowMesh = shadowDisc();
  const weights = [1,0,0,0], lastSkin = [-1,-1,-1,-1];
  const colors = FORM_ORDER.map(id => new THREE.Color(id === 'DIE' ? '#343344' : FORMS[id].color));
  const em = new THREE.Color();
  const faceY = [.618,.62,.218,.61], faceZ = [.308,.419,.33,.315];
  let yaw = 0, initial = true, stride = 0, squash = 1;

  return {
    group, shadowMesh,
    update(time, dt, snap, accentColor) {
      group.position.set(snap.x, snap.y, snap.z);
      shadowMesh.position.set(snap.x, snap.shadowY + .03, snap.z);
      shadowMesh.scale.setScalar(snap.shadowScale);
      shadowMesh.material.uniforms.alpha.value = .52 / Math.max(1, snap.shadowScale * .86);
      const id = FORM_ORDER.indexOf(snap.form as PlayerForm);
      let total = 0;
      for (let i=0;i<4;i++) {
        const next = +(id===i);
        weights[i] = initial ? next : damp(weights[i], next, 16, dt);
        if (Math.abs(weights[i] - next) < .0009) weights[i] = next;
        total += weights[i];
      }
      for (let i=0;i<4;i++) weights[i] /= total || 1;
      const [wS,wD,wF,wC] = weights;
      const move = clamp(snap.speed / 9.0, 0, 1.2);
      // Greet the player on Title; turn freely with 3D velocity during gameplay.
      const target = snap.faceCamera ? snap.camYaw + .18 : snap.yaw;
      yaw = initial ? target : yaw + Math.atan2(Math.sin(target - yaw), Math.cos(target - yaw)) * (1 - Math.exp(-15 * dt));
      group.rotation.y = yaw;
      stride += dt * (3 + 14.5 * move);
      const jump = snap.grounded ? 0 : clamp(snap.vy / 21, -.06, .2);
      const stretch = clamp(snap.squashY, .54, 1.45) + jump * (wS + .38 * wC) - (snap.slamming ? .13 * wD : 0);
      squash = initial ? stretch : damp(squash, stretch, 22, dt);
      const wide = 1 / Math.sqrt(Math.max(.55, squash));
      pose.scale.set(lerp(wide, 1 - .08 * move, wF * .72), lerp(squash, 1, wF * .67), lerp(wide, 1 + .18 * move, wF));
      const flipAngle = snap.flipProgress > 0 ? snap.flipProgress * Math.PI * 2 : 0;
      pose.rotation.x = .18 * move * (wS + .5 * wD) + (snap.slamming ? .14 * wD : 0) + flipAngle;
      pose.rotation.z = clamp(-snap.turnRate * .045, -.24, .24) + Math.sin(stride) * move * (.06 * wS + .025 * wD) + Math.sin(time * 2.8) * .075 * wC;
      pose.position.y = Math.sin(time * 3.3) * (.017 * wS + .043 * wC) + (snap.grounded ? Math.abs(Math.sin(stride)) * .075 * move * wS : 0) + .055 * wC;
      initial = false;

      // Vector-interpolate the actual silhouettes (drop → silicon cube → liquid → cloud seed).
      // Once a solid form settles its skin is static until the next morph; only FLOW deforms every frame.
      if (wF > 0 || weights.some((w,i) => Math.abs(w - lastSkin[i]) > .0005)) {
        for (let i=0;i<pos.count;i++) {
          const x=base[i*3], y=base[i*3+1], z=base[i*3+2];
          const a = Math.atan2(z,x);
          const drop = .44 - .093*y - .041*y*y;
          const liquid = 1 + .065 * Math.sin(a*5 + time*6) + .042 * Math.sin(a*8 - time*4);
          const cloud = 1 + .095 * Math.sin(a*5 + y*3)*Math.sqrt(Math.max(0,1-y*y));
          pos.setXYZ(i,
            wS*x*drop + wD*signedPow(x,.22)*.433 + wF*x*.54*liquid + wC*x*.398*cloud,
            wS*(y*.465+.57) + wD*(signedPow(y,.22)*.385+.52) + wF*(signedPow(y,.95)*.095+.135) + wC*(y*.299+.526),
            wS*(z*drop*.82 + .047*y*y*y) + wD*signedPow(z,.22)*.394 + wF*z*.386*liquid + wC*z*.323*cloud,
          );
        }
        for (let i=0;i<4;i++) lastSkin[i] = weights[i];
        pos.needsUpdate = true;
        geo.computeVertexNormals();
      }
      outline.scale.set(1.064, 1 + .05*(1-wF) + .195*wF, 1.08);
      outline.position.y = -(outline.scale.y-1)*(.54-.407*wF);
      bodyMat.color.setRGB(0,0,0);
      for (let i=0;i<4;i++) { bodyMat.color.r+=colors[i].r*weights[i]; bodyMat.color.g+=colors[i].g*weights[i]; bodyMat.color.b+=colors[i].b*weights[i]; }
      em.copy(bodyMat.color).multiplyScalar(.38 + .3*wC);
      bodyMat.emissive.copy(em);
      bodyMat.emissiveIntensity = .24 + .65*clamp(snap.respawnFlash, 0, 1) + (snap.inUpdraft ? .16 : 0);
      accent.color.set(accentColor ?? FORMS[snap.form].color);

      for (let i=0;i<4;i++) {
        extras[i].visible = weights[i] > .035;
        extras[i].scale.setScalar(Math.max(.025, Math.sqrt(weights[i])));
        extras[i].position.y = (1 - extras[i].scale.y) * (i===2 ? .15 : .57);
      }
      for (let i=0;i<2;i++) {
        const pedal = Math.sin(stride + Math.PI*i) * move;
        feet[i].position.z = .10+pedal*.21;
        feet[i].position.y = .075+Math.max(0,-pedal)*.105 + (snap.grounded ? 0 : .06);
        feet[i].rotation.x = pedal*.45;
        nubs[i].rotation.x = -pedal*.95;
        nubs[i].position.z = -.02 - pedal*.10;
        flowPods[i].position.y = .177 + .033*Math.sin(time*6.1+i*.8);
      }
      for (let i=0;i<diePins.length;i++) {
        diePins[i].rotation.x = Math.sin(stride + (i % 2 ? Math.PI : 0) + (i >= 2 ? Math.PI * .5 : 0)) * move * .44;
      }
      ripple.scale.set(1+.055*Math.sin(time*5.6),1,1+.048*Math.cos(time*6.2));
      ripple.rotation.y = time*.72;
      flowShine.position.x = -.275 + .039*Math.sin(time*4.1);
      orbit.rotation.y = time*2.58;
      badge.rotation.y = -orbit.rotation.y;
      badge.rotation.z = Math.sin(time*2.58)*.22;
      badge.position.y = .01 + .22*Math.cos(orbit.rotation.y);
      vapor.position.y = .23 + .075*Math.sin(time*5.7);
      for (let i=0;i<puffs.length;i++) puffs[i].scale.setScalar(1+.075*Math.sin(time*3.7+i*1.25));
      let fy = 0, fz = 0;
      for (let i=0;i<4;i++) { fy += faceY[i]*weights[i]; fz += faceZ[i]*weights[i]; }
      face.position.set(0,fy + Math.sin(time*6.1)*wF*.018,fz);
      face.scale.set(1 -.13*wF,1-.26*wF,1);
      updateFace(time,weights,move,clamp(-snap.turnRate*.25,-.7,.7));
    },
  };
}
