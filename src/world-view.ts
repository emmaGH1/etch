import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { waterfallMaterial } from './env';
import { boxUV, glow, isSharedInk, mesh, toon } from './kit';
import { boxBounds, sampleMovingPlatform } from './levels';
import { drawFabF, drawXMark, islandBalloonTex, labelTex, PAL, rng, surfaceTex, toTex, waferTex } from './textures';
import type { BoxDef, BreakableDef, LevelDef, MovingPlatformDef, UpdraftDef, WorldDynamicState } from './types';
import type { VfxSystem } from './vfx';

type V = [number, number, number];
type Anim = (time: number, dyn: Readonly<WorldDynamicState>, dt: number) => void;
const Y = new THREE.Vector3(0, 1, 0), TAU = Math.PI * 2;
const trims: Record<NonNullable<BoxDef['trim']>, string> = { lime:'#b9ff39', gold:'#e9b967', teal:'#4ce1c1', copper:'#db8850', obsidian:'#4c425e' };
const toV = (a: THREE.Vector3): V => [a.x,a.y,a.z];
const mod = (x: number, m: number) => ((x % m) + m) % m;

function group(p: THREE.Object3D, x = 0, y = 0, z = 0) {
  const g = new THREE.Group(); g.position.set(x,y,z); p.add(g); return g;
}

/** Pack an authored static cluster by material, preserving local placement and shadows. */
function packStatic(root: THREE.Group) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert();
  const chunks = new Map<string, { sample: THREE.Mesh | THREE.LineSegments; geometries: THREE.BufferGeometry[] }>();
  const sourceGeometries = new Set<THREE.BufferGeometry>();
  root.traverse(obj => {
    if (!(obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) || Array.isArray(obj.material)) return;
    const src = obj.geometry as THREE.BufferGeometry;
    sourceGeometries.add(src);
    const stamp = obj instanceof THREE.LineSegments ? 'line' : 'mesh';
    const key = `${stamp}/${obj.material.id}/${+obj.castShadow}/${+obj.receiveShadow}/${obj.renderOrder}`;
    let chunk = chunks.get(key);
    if (!chunk) { chunk = { sample: obj, geometries: [] }; chunks.set(key, chunk); }
    const geo = src.index ? src.toNonIndexed() : src.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, obj.matrixWorld));
    chunk.geometries.push(geo);
  });
  root.clear();
  for (const { sample, geometries } of chunks.values()) {
    const packed = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries)!;
    if (geometries.length > 1) geometries.forEach(g => g.dispose());
    const item = sample instanceof THREE.LineSegments ? new THREE.LineSegments(packed, sample.material) : new THREE.Mesh(packed, sample.material);
    item.castShadow = sample.castShadow; item.receiveShadow = sample.receiveShadow; item.renderOrder = sample.renderOrder;
    root.add(item);
  }
  sourceGeometries.forEach(g => g.dispose());
}

export class WorldView {
  readonly group = new THREE.Group();
  private readonly animate: Anim[] = [];
  private readonly colors = new Map<string, THREE.MeshToonMaterial>();
  private readonly roles = new Map<BoxDef['role'], THREE.MeshToonMaterial>();
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly textures = new Set<THREE.Texture>();
  private readonly rand: () => number;
  private readonly static = new THREE.Group();
  private readonly dynamic = new THREE.Group();
  private readonly props = new THREE.Group();

  constructor(readonly level: LevelDef, state: Readonly<WorldDynamicState>, private readonly vfx: VfxSystem, private readonly low = false) {
    this.rand = rng(level.stageIndex * 901);
    this.group.name = level.title;
    this.group.add(this.static, this.dynamic, this.props);
    for (const b of level.solids) this.solid(b);
    level.movingPlatforms.forEach((b,i) => this.platform(b,i));
    for (const b of level.lowBars) this.lowBar(b);
    for (const b of level.breakables) this.breakable(b, state);
    for (const l of level.levers) this.lever(l);
    for (const u of level.updrafts) this.updraft(u);
    for (const s of level.springs) this.spring(s);
    for (const r of level.relayRings) this.relay(r);
    this.orbs();
    this.altar();
    this.landmark();
    this.landscape();
    this.captureResources();
    this.update(state, 0, 0);
  }

  private color(hex: string) {
    let mat = this.colors.get(hex);
    if (!mat) { mat = toon({ color: hex }); this.colors.set(hex, mat); }
    return mat;
  }
  private role(role: BoxDef['role']) {
    let mat = this.roles.get(role);
    if (!mat) { mat = toon({ map: surfaceTex(role) }); this.roles.set(role, mat); }
    return mat;
  }
  private mat(mat: string | THREE.Material) { return typeof mat === 'string' ? this.color(mat) : mat; }
  private part(p: THREE.Object3D, geo: THREE.BufferGeometry, mat: string | THREE.Material, at: V = [0,0,0], ink = 0, crease = false, casts = true) {
    const m = mesh(geo, this.mat(mat), { hull: ink, edges: crease ? 35 : false, softEdges: true, cast: casts, receive: casts });
    m.position.set(...at); p.add(m); return m;
  }
  private block(p: THREE.Object3D, w: number, h: number, d: number, mat: string | THREE.Material, at: V, ink = .044, crease = false) {
    return this.part(p, boxUV(w,h,d), mat, at, ink, crease);
  }
  private cylinder(p: THREE.Object3D, rt: number, rb: number, h: number, mat: string | THREE.Material, at: V, ink = .038, segments = 12) {
    return this.part(p, new THREE.CylinderGeometry(rt,rb,h,segments), mat, at, ink);
  }
  private sphere(p: THREE.Object3D, x: number, y: number, z: number, mat: string | THREE.Material, at: V, ink = .029) {
    return this.part(p, new THREE.SphereGeometry(1,14,10).scale(x,y,z),mat,at,ink);
  }
  private beam(p: THREE.Object3D, from: V, to: V, w: number, mat: string | THREE.Material, ink = .026, depth = w) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const m = this.block(p,w,a.distanceTo(b),depth,mat,toV(a.clone().lerp(b,.5)),ink);
    m.quaternion.setFromUnitVectors(Y,b.sub(a).normalize());
    return m;
  }
  private torus(p: THREE.Object3D, r: number, t: number, mat: string | THREE.Material, at: V, ink = .024, arc = TAU) {
    return this.part(p,new THREE.TorusGeometry(r,t,6,48,arc),mat,at,ink);
  }
  private sign(p: THREE.Object3D, title: string, sub: string, w: number, h: number, at: V, accent = this.level.accent) {
    const map = labelTex(title,sub,accent,{w:512,h:128});
    const m = new THREE.MeshBasicMaterial({ map, toneMapped: false, side: THREE.DoubleSide });
    return this.part(p,new THREE.PlaneGeometry(w,h),m,at,0,false,false);
  }

  private solid(b: BoxDef) {
    const root = group(b.activeWhenLever ? this.dynamic : this.static);
    const mat = this.role(b.role);
    const turf = b.role === 'grass' && b.h > .4;
    const totalH = turf ? Math.min(.24,b.h*.27) : 0;
    const stone = this.role(this.level.theme === 'foundry' ? 'brick' : 'stone');
    this.block(root,b.w,b.h-totalH,b.d,turf?stone:mat,[0,-totalH*.5,0],.054,true);
    if(turf) this.block(root,b.w+.045,totalH,b.d+.045,mat,[0,b.h*.5-totalH*.5,0],.039,false);
    if(b.trim) {
      const t = trims[b.trim], ht = b.h*.5-.096-totalH;
      // Thin color-coded fascia just below the landing surface, not a collision lip.
      this.block(root,b.w+.055,.11,b.d+.055,t,[0,ht,0],.014);
    }
    const apply = (_: number, dyn: Readonly<WorldDynamicState>) => {
      const next = boxBounds(b, b.activeWhenLever ? (dyn.leverTilt[b.activeWhenLever] ?? 0) : 0);
      root.position.set(next.x,next.y,next.z);
    };
    this.animate.push(apply);
    if (b.activeWhenLever || b.w < 2.1 || b.d < 2.1 || b.h < .9) return;
    const top = b.y - b.h*.5+.05, sea = this.level.hazardY;
    // Visually ground shore platforms; do not extend near a playable edge or add false bridge floors.
    if (top < sea + 1.9 && top > sea - 1.5) {
      const h = Math.max(.9,top-sea+1.4);
      const foundation = this.part(this.props,new THREE.CylinderGeometry(1,.9,h,7).rotateY(.24).scale(b.w*.46,1,b.d*.50),this.level.hazardType==='lava'?'#463553':'#ba9570',[b.x,top-h*.5,b.z],.056);
      foundation.rotation.y = .035;
      if (this.level.hazardType === 'water' && !b.id.includes('wall')) this.foam(b.x,b.z,b.w*.53,b.d*.55,.36);
    } else if (b.h < 2 && b.w > 4 && b.d > 4 && /landing|ridge|summit|millstone/.test(b.id)) {
      // Chunky authored cliff footing gives suspended high platforms a readable profile.
      const support = group(this.props,b.x,top,b.z);
      for (const [x,z,w,h,d] of [[-.26,0,.37,2.2,.44],[.2,-.14,.31,1.48,.35]]) {
        const rock = new THREE.DodecahedronGeometry(1).scale(b.w*w,h,b.d*d).rotateY(.34);
        this.part(support,rock,this.level.theme==='core'?'#524568':'#bc8b65',[b.w*x,-h*.76,b.d*z],.055,true);
      }
    }
  }

  private foam(x: number,z: number,w: number,d: number,amount: number) {
    const mat = new THREE.ShaderMaterial({
      transparent:true, depthWrite:false, toneMapped:false,
      uniforms:{uTime:{value:0},uAmount:{value:amount}},
      vertexShader:`varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 vP;uniform float uTime,uAmount;void main(){
        float a=atan(vP.y,vP.x), r=length(vP); float wave=sin(a*17.+uTime*.9)*.017+sin(a*6.-uTime*.8)*.031;
        float n=(1.-smoothstep(.013,.034,abs(r-.87-wave))) * (.58+.42*sin(a*23.+uTime*2.));
        n+= (1.-smoothstep(.009,.016,abs(r-.965-wave*.6))) * (.5+.5*sin(a*37.-uTime*2.1))*.74;
        gl_FragColor=vec4(.76,.99,.96,n*uAmount);\n#include <colorspace_fragment>\n}`,
    });
    const m = this.part(this.props,new THREE.PlaneGeometry(2,2),mat,[x,this.level.hazardY+.025,z],0,false,false);
    m.rotation.x=-Math.PI/2; m.scale.set(w*1.22,d*1.26,1); m.renderOrder=2;
    this.animate.push(time => { mat.uniforms.uTime.value=time; });
  }

  private platform(b: MovingPlatformDef, index: number) {
    const root = group(this.dynamic);
    const staticParts = group(root);
    const mat = this.role('wood');
    this.block(staticParts,b.w,b.h,b.d,mat,[0,0,0],.054,true);
    this.block(staticParts,b.w+.08,.095,b.d+.08,b.kind==='balloon'?'#d58a4c':'#ffb866',[0,-b.h*.5+.083,0],.025);
    for (const side of [-1,1]) for (const end of [-1,1]) {
      this.block(staticParts,.16,.23,.16,'#bf6937',[side*(b.w*.5-.18),b.h*.5-.02,end*(b.d*.5-.18)],.021);
    }
    if(b.kind === 'windmill') {
      // Deck is kept upright by the hub's carriage bearing while the sail turns behind it.
      for(const side of [-1,1]) this.beam(staticParts,[side*b.w*.44,-.12,-b.d*.42],[side*b.w*.33,-.48,-b.d*.5-.32],.123,'#e1a360');
      const axle = this.cylinder(staticParts,.31,.31,.48,'#bd7448',[0,-.28,-b.d*.5-.16],.042,12);
      axle.rotation.x = Math.PI/2;
    }
    packStatic(staticParts);
    if(b.kind==='balloon') this.balloon(root,b,index);
    if(b.kind==='ferry') {
      const float = group(root);
      for(const side of [-1,1]) {
        const hullGeo = new THREE.CylinderGeometry(.31,.36,b.d*.96,7).rotateX(Math.PI*.5);
        this.part(float,hullGeo,'#e67753',[side*b.w*.34,-.43,0],.035);
      }
      this.block(float,.08,.72,.08,'#a86a46',[b.w*.38,.48,-b.d*.33],.018);
      this.block(float,.6,.27,.04,this.level.accent,[b.w*.38-.26,.8,-b.d*.33],.014);
      packStatic(float);
    }
    this.animate.push((_t,dyn) => sampleMovingPlatform(b,dyn.simTime,root.position));
  }

  private balloon(root: THREE.Group, b: MovingPlatformDef, index: number) {
    const rig = group(root,0,0,-.36);
    const radius = Math.min(2.25,b.w*.375), y = 4.45;
    const profile = [[0,-1],[.235,-.975],[.32,-.83],[.52,-.59],[.72,-.32],[.89,-.035],[.97,.235],[.88,.48],[.73,.68],[.48,.83],[.225,.91],[0,.925]];
    const shape = new THREE.LatheGeometry(profile.map(([r,v])=>new THREE.Vector2(r*radius,v*radius*1.2)),32);
    const envelope = this.part(rig,shape,toon({map:islandBalloonTex(index)}),[0,y,0],.061);
    envelope.rotation.y = .28 + index*.85;
    this.cylinder(rig,.47,.41,.16,'#c17545',[0,y-radius*1.08,0],.034);
    const mountY = y-radius*1.08;
    for (const s of [-1,1]) for (const f of [-1,1]) {
      this.beam(rig,[s*b.w*.44,.16,f*b.d*.39+.36],[s*.31,mountY,f*.26],.055,'#774b38',.012);
    }
    const burner = this.part(rig,new THREE.ConeGeometry(.15,.42,9),glow('#ffb344',1.45),[0,mountY-.24,0],.019,false,false);
    this.animate.push(t => { burner.scale.y = .67 + .26*Math.sin(t*18.2+index); });
  }

  private lowBar(b: LevelDef['lowBars'][number]) {
    const g=group(this.props,b.x,b.y,b.z), under=b.clearance, y=under+b.barHeight*.5;
    const color=b.kind==='vault-beam'?'#c975a2':b.kind==='sluice-grate'?'#5bcec2':'#ffb56a';
    const rim=b.kind==='vault-beam'?'#593e5c':'#a76143';
    this.block(g,b.w,b.barHeight,b.d,this.role(b.kind==='vault-beam'?'obsidian':'copper'),[0,y,0],.045,true);
    for (const front of [-1,1]) {
      const z=b.d*.5*front;
      this.block(g,b.w-.07,.085,.12,rim,[0,under+.049,z+.041*front],.025);
      this.block(g,b.w-.10,.061,.08,color,[0,under+b.barHeight-.085,z+.045*front],.014);
      for(let j=-3;j<=3;j++) {
        if (j===0) continue;
        const slash=this.block(g,.19,.17,.058,color,[j*b.w*.126,y,z+front*.054],.014);
        slash.rotation.z=.47;
      }
    }
    // Supports sit outside the signposted slip aperture.
    for(const s of [-1,1]) {
      this.block(g,.25,under+b.barHeight+.12,.29,rim,[s*(b.w*.5+.13),(under+b.barHeight)*.5,.03],.035,true);
      this.block(g,.38,.11,.42,color,[s*(b.w*.5+.13),.055,.03],.021);
    }
    this.sign(g,'FLOW  »','LOW CLEARANCE',1.56,.43,[0,y,b.d*.5+.074],color);
    packStatic(g);
  }

  private breakable(b: BreakableDef,state: Readonly<WorldDynamicState>) {
    const g=group(this.dynamic,b.x,b.y,b.z), amber=b.kind==='amber-glass';
    const color=amber?'#ffc775':b.kind==='skylight'?'#75f2f2':'#af81ee';
    const glass=toon({color,emissive:color,emissiveIntensity:.20,opacity:.43,transparent:true,depthWrite:false});
    const body=this.block(g,b.w,b.h,b.d,glass,[0,0,0],.035,true);
    body.castShadow = false; body.receiveShadow = false;
    const isFloor=b.h<.64, u=b.w, v=isFloor?b.d:b.h;
    const front=group(g,0,isFloor ? b.h*.5+.021 : 0,isFloor?0:b.d*.5+.021);
    if(isFloor) front.rotation.x=-Math.PI/2;
    const frameInk=amber?'#79513e':'#474465';
    for(const s of [-1,1]) {
      this.block(front,u,.072,.07,frameInk,[0,v*.5*s,0],.016);
      this.block(front,.071,v,.07,frameInk,[u*.5*s,0,0],.016);
    }
    const crackPoints: V[][] = [
      [[-.478,.32,0],[-.17,.18,0],[-.02,.034,0],[.15,-.065,0],[.478,-.23,0]],
      [[-.01,.037,0],[-.01,.23,0],[.18,.475,0]], [[-.15,.165,0],[-.25,.31,0],[-.31,.475,0]],
      [[.136,-.050,0],[.175,-.23,0],[.28,-.478,0]], [[-.014,.028,0],[-.17,-.18,0],[-.18,-.475,0]],
    ];
    const crack = glow(color,1.18);
    for(const points of crackPoints) for(let i=1;i<points.length;i++) {
      const transform = (p: V): V => [p[0]*u,p[1]*v,.016];
      this.beam(front,transform(points[i-1]),transform(points[i]),.023,crack,.009,.019);
    }
    const stamp = this.sign(front,'DIE  ↓','FRACTURE',Math.min(.91,u*.32),.295,[-u*.27,-v*.30,.047],color);
    stamp.renderOrder=1;
    packStatic(front);
    let was=!!state.breakablesBroken[b.id];
    this.animate.push((_t,dyn) => {
      const broken=!!dyn.breakablesBroken[b.id];
      g.visible=!broken;
      if(broken&&!was) this.vfx.burst(g.position,color,this.low?14:23,b.kind==='amber-glass'?.9:1.22,true);
      was=broken;
    });
  }

  private lever(l: LevelDef['levers'][number]) {
    const g=group(this.props,l.x,l.y,l.z), p=group(g,0,.27,0);
    const stake=this.cylinder(g,.49,.56,.11,'#b57a53',[0,.058,0],.033,8); stake.rotation.y=Math.PI/8;
    const chassis=group(g);
    this.block(chassis,.64,.18,.47,'#d79e5f',[0,.16,0],.037,true);
    const pin=this.cylinder(chassis,.115,.115,.61,'#6a5145',[0,.269,0],.024); pin.rotation.z=Math.PI/2;
    const lamp=this.sphere(chassis,.092,.067,.055,glow('#b9ff39',1.1),[0,.173,.251],.018);
    this.sign(chassis,'0  »','',.24,.124,[-.2,.16,.247],'#ffca82');
    packStatic(chassis);
    this.beam(p,[0,0,0],[0,.59,0],.105,'#e59a56',.026);
    const handle=this.cylinder(p,.109,.109,.42,'#cb603e',[0,.58,0],.035,10); handle.rotation.z=Math.PI/2;
    this.sphere(p,.073,.091,.091,'#ffb966',[.216,.58,0],.021);
    this.sphere(p,.073,.091,.091,'#ffb966',[-.216,.58,0],.021);
    this.animate.push((_t,dyn) => {
      p.rotation.z=THREE.MathUtils.degToRad(-38+76*(dyn.leverTilt[l.id]??0));
      // The entire shared housing is packed; the lamp's material is still live.
      (lamp.material as THREE.MeshBasicMaterial).color.set(dyn.leversFlipped[l.id]?'#b9ff39':'#ff9159');
    });
  }

  private updraft(d: UpdraftDef) {
    const root=group(this.dynamic,d.x,d.minY,d.z), h=d.maxY-d.minY, color=d.kind==='steam'?'#d9fff1':'#ffc778';
    const rail=glow(color,1.08,false,.65);
    const count=this.low?18:25;
    const puffs=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),toon({color,transparent:true,opacity:.63,depthWrite:false,emissive:color,emissiveIntensity:.16}),count);
    puffs.instanceMatrix.setUsage(THREE.DynamicDrawUsage); puffs.frustumCulled=false;
    root.add(puffs);
    const ringGroups=Array.from({length:3},(_,i)=>{
      const g=group(root), r=d.radius*(i===1?.88:.79);
      const band=this.torus(g,r,.034,rail,[0,0,0],0,Math.PI*1.69);
      band.rotation.x=Math.PI/2;
      for(let s=0;s<5;s++) {
        const a=s/5*TAU, x=Math.cos(a)*r,z=Math.sin(a)*r;
        const chevron=group(g,x,.075,z); chevron.rotation.y=-a;
        this.beam(chevron,[0,0,-.13],[0,.16,0],.035,rail,0);
        this.beam(chevron,[0,.16,0],[0,0,.13],.035,rail,0);
      }
      packStatic(g);
      return g;
    });
    const dummy=new THREE.Object3D();
    const vent=group(this.props,d.x,d.minY-.03,d.z);
    const ring=this.torus(vent,d.radius*.83,.073,'#dba474',[0,0,0],.031); ring.rotation.x=Math.PI/2;
    this.animate.push((t,dyn)=>{
      const active=(!d.requiresBreakableId || dyn.breakablesBroken[d.requiresBreakableId]) && (!d.requiresLeverId || dyn.leversFlipped[d.requiresLeverId]);
      root.visible=!!active; if(!active)return;
      for(let i=0;i<count;i++) {
        const f=mod(i/count*2+t*(d.kind==='thermal'?.65:.48),1), a=f*TAU*1.5+t*1.18+Math.PI*(i%2);
        const r=d.radius*(.35+.32*f+.16*Math.sin(i*42));
        dummy.position.set(Math.cos(a)*r,f*h,Math.sin(a)*r);
        const sz=Math.sin(f*Math.PI)**.72*(.09+.19*(i%4)/3);
        dummy.scale.set(sz*.88,sz*(1.22+.55*f),sz);
        dummy.rotation.set(f*3,i*.75,a);
        dummy.updateMatrix(); puffs.setMatrixAt(i,dummy.matrix);
      }
      puffs.instanceMatrix.needsUpdate=true;
      ringGroups.forEach((g,i)=>{
        const f=mod(i/3+t*.49,1); g.position.y=f*h;
        g.scale.setScalar(.65+Math.sin(f*Math.PI)*.39); g.rotation.y=t*.8+i*1.1;
      });
    });
  }

  private spring(s: LevelDef['springs'][number]) {
    const g=group(this.props,s.x,s.y,s.z), r=s.radius;
    this.cylinder(g,r*.86,r,.14,'#7c5144',[0,.07,0],.045,12);
    this.cylinder(g,r*.82,r*.90,.075,'#e7a25e',[0,.155,0],.028,12);
    const coilPts=Array.from({length:66},(_,i)=>{
      const f=i/65,a=f*TAU*2.6; return new THREE.Vector3(Math.cos(a)*r*.58,.15+f*.28,Math.sin(a)*r*.58); });
    const coil=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts),60,.048,6,false);
    const spring=this.part(g,coil,'#ffce6a',[0,0,0],.019);
    const cap=group(g,0,.407,0);
    this.cylinder(cap,r*.77,r*.73,.13,'#425640',[0,0,0],.045,12);
    this.cylinder(cap,r*.75,r*.77,.047,'#b9ff39',[0,.084,0],.024,12);
    this.xPlate(cap,r*.83,[0,.126,0],true);
    packStatic(cap);
    this.animate.push(t=>{const lift=.013*Math.sin(t*5.2); spring.scale.y=1+lift*3; cap.position.y=.407+lift;});
  }

  private xPlate(p: THREE.Object3D,w: number,at: V,floor: boolean,pigment = PAL.ink) {
    const c=document.createElement('canvas'); c.width=c.height=128;
    drawXMark(c.getContext('2d')!,17,28,24,pigment,{bars:true,barAlpha:[1,.69]});
    const mat=new THREE.MeshBasicMaterial({map:toTex(c,{repeat:false}),transparent:true,alphaTest:.36,toneMapped:false,depthWrite:false,side:THREE.DoubleSide});
    const m=this.part(p,new THREE.PlaneGeometry(w,w),mat,at,0,false,false);
    if(floor)m.rotation.x=-Math.PI/2;
    m.renderOrder=2;
    return m;
  }

  private relay(r: LevelDef['relayRings'][number]) {
    const g=group(this.props,r.x,r.y,r.z), mat=glow('#66fbd8',1.32);
    const rim=this.torus(g,r.radius,.139,'#d99552',[0,0,0],.049); rim.rotation.x=Math.PI/2;
    const led=this.torus(g,r.radius*.91,.052,mat,[0,.06,0],.014); led.rotation.x=Math.PI/2;
    const outer=this.torus(g,r.radius*1.095,.055,'#48515c',[0,0,0],.025); outer.rotation.x=Math.PI/2;
    for(let i=0;i<8;i++){
      const a=i*TAU/8,x=Math.cos(a)*r.radius,z=Math.sin(a)*r.radius;
      this.block(g,.21,.18,.23,'#ffd184',[x,0,z],.026).rotation.y=-a;
    }
    this.sign(g,'TAPERELAY  <| |>','CLOCK / LIVE',2.3,.49,[0,.38,r.radius*.965],'#66fbd8');
    packStatic(g);
    this.animate.push((t,dyn)=>{mat.color.set(dyn.relayCharged?'#b9ff39':'#66fbd8').multiplyScalar(dyn.relayCharged?1.6:1.14+.29*Math.sin(t*3.8));});
  }

  private orbs() {
    const lime=toon({color:'#caff59',emissive:'#b9ff39',emissiveIntensity:.29});
    const gold=toon({color:'#ffd087',emissive:'#ffaf48',emissiveIntensity:.32});
    const glaze=glow('#fffcea',1.12);
    const profile=[[0,-.225],[.104,-.198],[.179,-.106],[.18,.01],[.125,.119],[.063,.208],[0,.285]];
    for(const orb of this.level.orbs){
      const g=group(this.dynamic,orb.x,orb.y,orb.z);
      const shell=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),10);
      this.part(g,shell,orb.bitValue?lime:gold,[0,0,0],.031,true,false);
      this.sphere(g,.048,.07,.019,glaze,[-.055,.05,.159],0);
      const tiny=this.part(g,new THREE.OctahedronGeometry(.051),glaze,[.29,.16,0],0,false,false);
      const sub=this.torus(g,.258,.018,orb.bitValue?'#b4ed63':'#ffcf73',[0,-.283,0],0,Math.PI*1.55);
      sub.rotation.x=Math.PI/2;
      this.animate.push((t,dyn)=>{
        g.visible=!dyn.orbsCollected[orb.id];
        g.position.y=orb.y+.09*Math.sin(t*3.4+orb.id*1.18);
        g.rotation.y=t*1.24+orb.id*.67;
        tiny.rotation.set(t*1.8,0,t*1.74); tiny.scale.setScalar(.77+.23*Math.sin(t*6.1+orb.id));
      });
    }
  }

  private altar() {
    const [x,y,z]=this.level.altar;
    const g=group(this.props,x,y,z), frame=group(g);
    const accent=this.level.accent, signal=glow(accent,1.1), ready=new THREE.Color('#c2ff61');
    const light=this.torus(frame,1.27,.053,signal,[0,1.25,-.39],.021,Math.PI);
    light.scale.y=1.12;
    const arch=this.torus(frame,1.39,.175,'#f0bd74',[0,1.25,-.4],.058,Math.PI);
    arch.scale.y=1.08;
    const lip=this.torus(frame,1.57,.059,'#633d49',[0,1.25,-.44],.025,Math.PI); lip.scale.y=1.05;
    for (const s of [-1,1]) {
      this.block(frame,.33,1.14,.48,'#bc8354',[s*1.39,.73,-.4],.039,true);
      this.block(frame,.057,.85,.053,signal,[s*1.33,.7,-.13],.012);
      this.block(frame,.54,.15,.63,'#ffe4a7',[s*1.39,1.23,-.39],.031);
      this.block(frame,.51,.16,.69,'#573a41',[s*1.39,.28,-.36],.032);
    }
    for(const [top,base,h,yy,mat] of [[1.86,1.99,.18,.09,'#343449'],[1.68,1.79,.16,.26,'#d2975d'],[1.46,1.57,.081,.374,'#e8c78b']] as [number,number,number,number,string][]) {
      this.cylinder(frame,top,base,h,mat,[0,yy,.14],.045,8).rotation.y=Math.PI/8;
    }
    this.xPlate(frame,1.65,[0,.427,.39],true);
    const labels=['NOT / INVERTER','NAND / SLUICE','TAPEOUT / LIVE','ADDER / FOUNDRY','FAB X / ALU'];
    this.sign(frame,labels[this.level.stageIndex-1]??'X LAYER','THE LOGIC ALTAR',2.23,.47,[0,2.6,-.14]);
    packStatic(frame);
    const aperture=new THREE.Shape();
    aperture.moveTo(-1.15,.41); aperture.lineTo(1.15,.41); aperture.lineTo(1.15,1.25);
    aperture.absellipse(0,1.25,1.15,1.27,0,Math.PI,false,0);
    aperture.lineTo(-1.15,.41);
    const portalMat=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false,
      uniforms:{uTime:{value:0},uPower:{value:0},uColor:{value:new THREE.Color(accent)}},
      vertexShader:`varying vec2 vA;void main(){vA=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 vA;uniform float uTime,uPower;uniform vec3 uColor;void main(){
        vec2 q=vec2(vA.x,max(0.,vA.y-1.25)*.9);float rim=smoothstep(.71,1.16,length(q));
        float stripe=pow(.5+.5*sin(vA.y*15.-uTime*5.2+sin(vA.x*3.)*.7),8.);
        gl_FragColor=vec4(mix(uColor,vec3(.96,1.,.88),stripe*.53),.092+rim*.13+stripe*(.075+uPower*.29));\n#include <colorspace_fragment>\n}`,
    });
    const portal=this.part(g,new THREE.ShapeGeometry(aperture,26),portalMat,[0,0,-.408],0,false,false);
    portal.renderOrder=1;
    const core=this.part(g,new THREE.OctahedronGeometry(.23).scale(1,1.52,1),signal,[0,1.29,-.29],.031);
    const beamMat=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false,
      uniforms:{uTint:{value:new THREE.Color(accent)},uTime:{value:0},uStrength:{value:0}},
      vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 vUv;uniform vec3 uTint;uniform float uTime,uStrength;void main(){
        float rays=.72+.28*sin(vUv.x*75.-uTime*2.5);float tip=1.-smoothstep(.59,1.,vUv.y);
        float dash=pow(.5+.5*cos(vUv.y*33.-uTime*5.6),6.);
        gl_FragColor=vec4(mix(uTint,vec3(.99,1.,.9),.48+dash*.25),tip*(rays*.28+dash*.19)*uStrength);\n#include <colorspace_fragment>\n}`,
    });
    const beacon=this.part(g,new THREE.CylinderGeometry(.23,.75,34,12,1,true),beamMat,[0,17.9,-.27],0,false,false);
    beacon.renderOrder=2;
    const sweep=this.torus(g,1,.028,signal,[0,.51,.14],0); sweep.rotation.x=Math.PI/2;
    let beam=0;
    this.animate.push((t,dyn,dt)=>{
      const on=dyn.altarPassed;
      beam=dt>0?THREE.MathUtils.damp(beam,on?1:0,5.4,dt):+on;
      beacon.visible=beam>.01; beamMat.uniforms.uStrength.value=beam; beamMat.uniforms.uTime.value=t;
      signal.color.set(accent).lerp(ready,beam).multiplyScalar(dyn.evaluating?1.12+.38*Math.sin(t*14):1.05+.38*beam);
      portalMat.uniforms.uPower.value=dyn.evaluating?.98:beam;
      portalMat.uniforms.uTime.value=t; portalMat.uniforms.uColor.value.copy(signal.color);
      core.rotation.set(t*.71,t*1.72,t*.49); core.position.y=1.31+.155*Math.sin(t*2.9);
      const p=1.12+(on?.31:.12)*Math.sin(t*(on?6:3));
      sweep.scale.setScalar(p); sweep.visible=dyn.evaluating||on;
    });
  }

  private landmark() {
    const [x,y,z]=this.level.landmarkCenter;
    const g=group(this.props,x,y,z);
    switch(this.level.theme){
      case 'reef': this.lighthouse(g); break;
      case 'sluice': this.aqueduct(g); break;
      case 'windmill': this.windmill(g); break;
      case 'foundry': this.foundry(g); break;
      case 'core': this.sanctum(g); break;
    }
  }

  private lighthouse(origin: THREE.Group) {
    const base=group(origin,2.12,-.25,-.31), building=group(base);
    const cream='#fff0d4', red='#e8594c', bronze='#ca925d', dark='#644c52';
    this.cylinder(building,1.42,1.65,.38,this.role('stone'),[0,.19,0],.063,12);
    this.cylinder(building,1.23,1.40,.34,bronze,[0,.53,0],.052,12);
    const stripeMap = surfaceTex('stone');
    const painted=[toon({color:cream,map:stripeMap}),toon({color:red,map:stripeMap})];
    const N=8,h=.92;
    for(let i=0;i<N;i++){
      const rb=1.24-i*.035,rt=rb-.035;
      const geo=new THREE.CylinderGeometry(rt,rb,h,24);
      const uv=geo.getAttribute('uv') as THREE.BufferAttribute;
      for(let j=0;j<uv.count;j++)uv.setXY(j,uv.getX(j)*2.05,uv.getY(j)*.45);
      this.part(building,geo,painted[(i===0||i===3||i===5||i===7)?1:0],[0,.7+(i+.5)*h,0],.035);
    }
    for(let i=0;i<4;i++){
      const ay=.22+i*.74, row=.93+i*1.63;
      const window=group(building,Math.sin(ay)*(1.225-.063*i),row,Math.cos(ay)*(1.225-.063*i)); window.rotation.y=ay;
      this.block(window,.34,.64,.093,bronze,[0,0,.018],.033,true);
      this.block(window,.215,.46,.051,'#405975',[0,.026,.085],.017);
      this.block(window,.36,.089,.22,cream,[0,-.27,.101],.02);
      this.block(window,.026,.41,.031,'#f6b970',[0,.025,.12],0);
    }
    const deckY=.75+N*h;
    this.cylinder(building,1.20,.95,.18,bronze,[0,deckY,0],.036,20);
    this.cylinder(building,1.41,1.15,.2,dark,[0,deckY+.2,0],.041,20);
    this.cylinder(building,1.4,1.4,.092,cream,[0,deckY+.32,0],.04,20);
    const rail=this.torus(building,1.30,.044,bronze,[0,deckY+.69,0],.025); rail.rotation.x=Math.PI/2;
    for(let j=0;j<12;j++){
      const a=j*TAU/12; this.cylinder(building,.035,.042,.42,dark,[Math.cos(a)*1.3,deckY+.514,Math.sin(a)*1.3],.013,7);
    }
    for(let j=0;j<8;j++) {
      const a=j*TAU/8; this.cylinder(building,.057,.057,1.27,bronze,[Math.cos(a)*.79,deckY+.99,Math.sin(a)*.79],.019,7);
    }
    const glass=toon({color:'#ffdd7a',emissive:'#ffe288',emissiveIntensity:.25,transparent:true,opacity:.3,depthWrite:false,side:THREE.DoubleSide});
    const lantern=this.part(base,new THREE.CylinderGeometry(.79,.79,1.18,8,1,true),glass,[0,deckY+.96,0],0,false,false);
    lantern.renderOrder=2;
    this.cylinder(building,1.08,.94,.19,bronze,[0,deckY+1.6,0],.041,12);
    this.cylinder(building,.21,1.04,.84,red,[0,deckY+2.12,0],.048,12);
    this.cylinder(building,.036,.068,.39,bronze,[0,deckY+2.66,0],.023,8);
    this.sphere(building,.125,.129,.125,'#ffc363',[0,deckY+2.88,0],.026);
    packStatic(building);
    const spin=group(base,0,deckY+.95,0), rayMat=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false,
      vertexShader:`varying float vT;void main(){vT=position.z;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying float vT;void main(){gl_FragColor=vec4(1.,.88,.37,.29*(1.-smoothstep(.45,12.,vT)));\n#include <colorspace_fragment>\n}`,
    });
    const ray=new THREE.CylinderGeometry(1.79,.19,12,14,1,true).translate(0,6,0).rotateX(Math.PI/2);
    this.part(spin,ray,rayMat,[0,0,.44],0,false,false).renderOrder=3;
    this.sphere(spin,.26,.35,.27,glow('#ffe36a',1.51),[0,0,0],.026);
    this.cylinder(spin,.31,.31,.14,glow('#fff59c',1.44),[0,0,.43],.025,14).rotation.x=Math.PI/2;
    this.animate.push(t=>{spin.rotation.y=t*.59+.55;});
    this.palm(origin,-3.19,-.07,.52,.84,.55);
    this.palm(origin,3.57,-.07,1.24,.72,-.7);
    this.palm(origin,-2.63,-.07,-1.97,.61,1.48);
  }

  private aqueduct(origin: THREE.Group) {
    const stone=this.role('stone'), stair=group(origin,1.2,-.35,-1.61);
    const staticPart=group(stair);
    for(let layer=0;layer<4;layer++){
      const w=6.75-layer*.91, h=.59, d=3.69-layer*.38;
      const x=layer*.22,y=layer*.64-.45,z=-layer*.27;
      this.block(staticPart,w,h,d,stone,[x,y,z],.059,true);
      this.block(staticPart,w+.067,.13,d+.04,'#f7d19b',[x,y+.31,z],.037);
    }
    const beamY=4.85;
    this.block(staticPart,7.3,.57,1.9,stone,[0,beamY+.35,-.74],.064,true);
    this.block(staticPart,7.58,.15,2.08,'#f5cc91',[0,beamY+.73,-.74],.039);
    this.block(staticPart,6.94,.081,1.31,'#39b8af',[0,beamY+.822,-.66],.016);
    for(const x of [-3.16,0,3.16]) {
      this.block(staticPart,.68,3.26,1.58,stone,[x,3.18,-.74],.052,true);
      this.block(staticPart,1.01,.27,1.82,'#e1b27e',[x,4.43,-.74],.045);
    }
    for(const x of [-1.58,1.58]) {
      const arch=this.torus(staticPart,1.18,.25,'#f0cc99',[x,4.17,-.12],.045,Math.PI);
      arch.scale.z=1.47; arch.scale.y=.73;
      for(let j=1;j<8;j++) {
        const a=j*Math.PI/8;
        const tile=this.block(staticPart,.038,.27,.19,'#b58e61',[x+1.17*Math.cos(a),4.16+.85*Math.sin(a),.132],.014);
        tile.rotation.z=a-Math.PI/2;
      }
    }
    for(const x of [-2.62,2.59]){
      this.block(staticPart,.2,1.53,.25,'#7c685a',[x,5,.44],.035);
      this.block(staticPart,.24,.18,.35,'#d78c62',[x,5.75,.44],.028);
    }
    this.sign(staticPart,'TERRACED SLUICE','NAND / WATERWORKS',2.55,.53,[0,5.04,.37],'#66fbd8');
    packStatic(staticPart);
    const fallMat=waterfallMaterial();
    const fallH=beamY+origin.position.y-this.level.hazardY+.03;
    const water=this.part(stair,new THREE.PlaneGeometry(1.70,fallH),fallMat,[-1.79,beamY+.72-fallH*.5,1.51],0,false,false);
    water.rotation.y=.13; water.renderOrder=2;
    this.foam(origin.position.x+stair.position.x-1.79,origin.position.z+stair.position.z+1.51,1.53,1.55,.72);
    const wheel=group(stair,.33,2.29,1.38), radius=1.48;
    const wood=this.role('wood');
    for(const depth of [-.38,.38]){
      this.torus(wheel,radius,.116,wood,[0,0,depth],.042);
      this.torus(wheel,radius*.86,.054,'#da9357',[0,0,depth+.04],.022);
    }
    for(let i=0;i<12;i++){
      const a=i*TAU/12,x=Math.sin(a),y=Math.cos(a);
      this.beam(wheel,[x*.22,y*.22,0],[x*1.49,y*1.49,0],.118,wood,.025,.24);
      this.block(wheel,.37,.115,1.02,'#ca925d',[x*1.5,y*1.5,0],.034).rotation.z=-a;
    }
    this.cylinder(wheel,.31,.36,1.04,'#b87549',[0,0,0],.039,12).rotation.x=Math.PI/2;
    packStatic(wheel);
    this.animate.push(t=>{fallMat.uniforms.uTime.value=t;wheel.rotation.z=-t*.81;});
  }

  private windmill(origin: THREE.Group) {
    const orbits=this.level.movingPlatforms.filter(p=>p.kind==='windmill');
    const first=orbits[0];
    const anchor=first ? [first.x,first.y,first.z-first.d*.5-.27] as V : toV(origin.position);
    const tower=group(this.props,anchor[0],anchor[1],anchor[2]-2.16), still=group(tower);
    this.cylinder(still,1.35,2.0,6.8,this.role('brick'),[0,-2.57,0],.074,14);
    this.cylinder(still,2.07,2.17,.32,'#e2b18b',[0,-5.41,0],.054,14);
    this.cylinder(still,1.52,1.55,.24,'#f1c48e',[0,.40,0],.047,14);
    this.cylinder(still,1.61,1.51,.35,'#b96f4c',[0,.77,0],.051,14);
    const roof=this.part(still,new THREE.ConeGeometry(1.79,1.79,12),'#aa5a49',[0,1.86,0],.068,true);
    roof.rotation.y=.15;
    this.cylinder(still,.06,.08,.72,'#db9a56',[0,2.97,0],.029);
    this.sphere(still,.14,.14,.14,'#ffc96a',[0,3.37,0],.028);
    this.sign(still,'CLOCKWORK','TAPEOUT · WIND LAB',1.72,.55,[0,-2.1,1.67],'#66fbd8');
    for(const s of [-1,1]){
      this.block(still,.39,.94,.12,'#774a49',[s*.92,-1.05,1.37],.032);
      this.block(still,.22,.73,.09,'#ffcf83',[s*.92,-1.05,1.462],.018);
    }
    const collar=this.cylinder(still,.47,.49,1.13,'#784f3e',[0,0,1.80],.051,14); collar.rotation.x=Math.PI*.5;
    packStatic(still);
    const hub=group(this.props,...anchor), cap=group(hub);
    this.cylinder(cap,.63,.63,.33,'#6a4943',[0,0,.052],.048,12).rotation.x=Math.PI/2;
    this.cylinder(cap,.49,.52,.14,'#f0af62',[0,0,.272],.045,12).rotation.x=Math.PI/2;
    this.cylinder(cap,.31,.31,.15,'#b96d46',[0,0,.368],.028,8).rotation.x=Math.PI/2;
    for(let i=0;i<8;i++) this.sphere(cap,.055,.055,.035,'#ffe4a6',[Math.cos(i*TAU/8)*.42,Math.sin(i*TAU/8)*.42,.364],.014);
    packStatic(cap);
    for(const [i,b] of orbits.entries()) {
      const arm=group(hub,0,0,-.08), art=group(arm), r=b.radius??4.35;
      // Local +X points from hub to carriage. Sail/struts pass behind the upright riding deck.
      this.beam(art,[.2,0,0],[r,.0,0],.203,'#b7774d',.041,.33);
      this.beam(art,[r*.26,-.21,.04],[r*.93,-.28,.04],.122,'#793f39',.034,.19);
      const sailColor=i%2?'#ffddb0':'#ec8060';
      const panel=this.block(art,r*.72,.97,.153,sailColor,[r*.565,.49,-.052],.058,true);
      panel.rotation.z=.055;
      this.beam(art,[r*.18,.010,.052],[r*.94,.052,.057],.107,'#9b6347',.027,.14);
      this.beam(art,[r*.18,.98,.057],[r*.94,1.077,.057],.096,'#9b6347',.028,.14);
      for(let j=0;j<8;j++) {
        const x=r*(.196+j*.108);
        this.beam(art,[x,.057,.065],[x-.038,.97+.021*j,.065],.043,'#bf8055',.012,.07);
      }
      const finish=this.cylinder(art,.23,.23,.46,'#edb35d',[r,0,.07],.031,10); finish.rotation.x=Math.PI/2;
      packStatic(art);
      const sample=new THREE.Vector3();
      this.animate.push((_t,dyn)=>{sampleMovingPlatform(b,dyn.simTime,sample); arm.rotation.z=Math.atan2(sample.y-b.y,sample.x-b.x);});
    }
    this.animate.push((_t,dyn)=>{cap.rotation.z=dyn.simTime*(first?.angularSpeed??.55);});
  }

  private foundry(origin: THREE.Group) {
    const brick=this.role('brick'), stone=this.role('stone'), rust='#be744f';
    const staticPart=group(origin), smokeMat=toon({color:'#fff0db',transparent:true,depthWrite:false,opacity:.74,emissive:'#f4cdb9',emissiveIntensity:.16});
    const chimneyTops: V[]=[];
    for(const [x,z,h,r] of [[-4.6,-3.3,9.2,1.02],[4.65,-4.65,11.4,1.14],[4.88,3.57,7.25,.83]]){
      this.cylinder(staticPart,r*1.16,r*1.23,.39,stone,[x,.18,z],.053,10);
      this.cylinder(staticPart,r*.65,r*.96,h,brick,[x,h*.5+.26,z],.062,12);
      for(const p of [.19,.59,.85]) this.cylinder(staticPart,r*(.99-.28*p),r*(1.01-.28*p),.19,p>.7?'#7f5147':rust,[x,h*p,z],.042,12);
      this.cylinder(staticPart,r*.85,r*.66,.38,rust,[x,h+.22,z],.043,12);
      this.cylinder(staticPart,r*.88,r*.85,.141,'#824f48',[x,h+.45,z],.038,12);
      this.cylinder(staticPart,r*.67,r*.67,.075,'#523a43',[x,h+.529,z],.023,12);
      chimneyTops.push([x,h+.58,z]);
    }
    // Roof ribs and ceramic facade windows; the breakable opening stays unobstructed.
    for(const x of [-4.16,4.16]){
      this.block(staticPart,.18,.295,12.57,'#ef9a64',[x,5.05,-.72],.046);
      for(const z of [-5.57,-3.31,-1.06,1.16,3.41]){
        this.block(staticPart,.049,.87,.888,'#663e42',[x*1.124,2.0,z],.039);
        this.block(staticPart,.051,.66,.676,'#ffbf68',[x*1.134,2.02,z],.019);
      }
    }
    this.sign(staticPart,'BALLOON FOUNDRY','X LAYER · HARBOR NO. 04',4.45,.82,[0,4.05,5.84],'#ffd285');
    packStatic(staticPart);
    const plumeCount=this.low?18:27;
    const clouds=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),smokeMat,plumeCount);
    clouds.instanceMatrix.setUsage(THREE.DynamicDrawUsage); clouds.frustumCulled=false;
    origin.add(clouds);
    const dummy=new THREE.Object3D();
    this.animate.push(t=>{
      for(let i=0;i<plumeCount;i++) {
        const top=chimneyTops[i%chimneyTops.length], f=mod(Math.floor(i/3)/(plumeCount/3)+t*.24+i%3*.23,1);
        const s=Math.min(1,f*9)*Math.min(1,(1-f)*5)*(.25+f*.74);
        dummy.position.set(top[0]+f*f*2.73+.145*Math.sin(i*17+t),top[1]+f*5,top[2]+f*.75+.18*Math.cos(i*16+t));
        dummy.scale.set(s*1.14,s*.74,s);dummy.rotation.set(i,t*.63+i*.3,i*9);dummy.updateMatrix();clouds.setMatrixAt(i,dummy.matrix);
      }
      clouds.instanceMatrix.needsUpdate=true;
    });
    const craneBase=group(origin,-7.98,-1.6,2.9), crane=group(craneBase,0,6.5,0), still=group(craneBase);
    this.block(still,3.22,.51,2.93,stone,[0,-.12,0],.062,true);
    for(const x of [-.49,.49])for(const z of [-.39,.39])this.beam(still,[x,0,z],[x*.63,6.64,z*.62],.15,'#b66549',.033);
    for(let i=0;i<6;i++)for(const z of [-.42,.42]){
      const y=.28+i;
      this.beam(still,[-.44,y,z],[.44,y+.96,z],.101,'#f1a35b',.025);
      this.beam(still,[.44,y,z],[-.44,y+.96,z],.101,'#f1a35b',.025);
    }
    packStatic(still);
    const arm=group(crane), armMat='#e6a252';
    this.beam(arm,[-1.35,.03,0],[4,.04,0],.175,armMat,.041,.31);
    this.beam(arm,[-1.3,.23,0],[3.64,.85,0],.123,armMat,.038,.26);
    for(let i=0;i<7;i++){
      const x=-1.18+i*.71; this.beam(arm,[x,.06,0],[x+.51,.24+i*.092,0],.091,'#a95f4b',.022);
    }
    this.block(arm,.79,.46,.81,'#9f5e4b',[-1.2,-.2,0],.053,true);
    this.block(arm,.64,.56,.57,'#ffc05f',[.53,.27,.27],.049,true);
    this.block(arm,.45,.27,.023,'#47656d',[.53,.32,.576],.023);
    packStatic(arm);
    const cable=group(crane,3.85,0,0);
    this.cylinder(cable,.029,.029,2.03,'#623f43',[0,-1.044,0],.009,7);
    this.torus(cable,.123,.04,'#b97650',[0,-2.105,0],.018,Math.PI*1.61).rotation.z=Math.PI*.81;
    this.block(cable,.58,.48,.51,this.role('wood'),[0,-2.46,0],.035,true);
    this.animate.push(t=>{crane.rotation.y=.52+.3*Math.sin(t*.32);cable.rotation.z=.058*Math.sin(t*1.84);});
  }

  private sanctum(origin: THREE.Group) {
    const pillar=group(origin,2.37,-.41,-1.77), still=group(pillar), deep='#246157', pale='#72b591', gold='#deab60';
    const metal=this.role('copper');
    this.cylinder(still,1.71,1.96,.32,'#363347',[0,.26,0],.063,8).rotation.y=Math.PI/8;
    this.cylinder(still,1.54,1.65,.22,gold,[0,.53,0],.044,8).rotation.y=Math.PI/8;
    this.cylinder(still,1.06,1.39,4.56,deep,[0,2.89,0],.067,8).rotation.y=Math.PI/8;
    this.cylinder(still,1.53,1.05,.45,metal,[0,5.24,0],.052,8).rotation.y=Math.PI/8;
    this.cylinder(still,1.34,1.52,.19,gold,[0,5.55,0],.043,8).rotation.y=Math.PI/8;
    this.cylinder(still,.83,1.30,.39,deep,[0,5.83,0],.044,8).rotation.y=Math.PI/8;
    for(let i=0;i<8;i++){
      const a=i*TAU/8,x=Math.sin(a),z=Math.cos(a);
      this.beam(still,[x*1.36,.72,z*1.36],[x*1.08,5.18,z*1.08],.157,i%2?gold:pale,.034,.16);
    }
    const signMat=glow('#ffcd81',1.1);
    const emblem=document.createElement('canvas'); emblem.width=emblem.height=256;
    drawFabF(emblem.getContext('2d')!,256,'#ffe0a5');
    const signFace=new THREE.MeshBasicMaterial({map:toTex(emblem,{repeat:false}),transparent:true,alphaTest:.28,toneMapped:false,depthWrite:false});
    this.block(still,1.36,1.56,.23,'#314b49',[0,3.21,1.145],.045,true);
    this.block(still,1.25,1.43,.063,gold,[0,3.21,1.29],.022);
    this.block(still,1.12,1.30,.055,'#295952',[0,3.21,1.34],.021);
    this.part(still,new THREE.PlaneGeometry(1.04,1.04),signFace,[0,3.19,1.38],0,false,false);
    this.sign(still,'FAB X','SANCTUM / 62 GATES',1.72,.46,[0,1.86,1.32],'#ffc678');
    packStatic(still);
    const globe=group(pillar,0,7.27,0);
    const wafer=toon({map:waferTex(),color:'#fce4ad',emissive:'#cba371',emissiveIntensity:.23});
    this.part(globe,new THREE.SphereGeometry(1.03,32,18),wafer,[0,0,0],.053);
    const rings=[1.46,1.71,1.98].map((size,i)=>{
      const orbit=group(pillar,0,7.27,0), cage=group(orbit);
      this.torus(cage,size,.058+i*.011,i%2?metal:gold,[0,0,0],.035);
      for(let j=0;j<6;j++){
        const a=j*TAU/6;
        this.sphere(cage,.077,.077,.077,j%2?signMat:'#e4a660',[Math.cos(a)*size,Math.sin(a)*size,0],.022);
      }
      packStatic(cage); return orbit;
    });
    this.animate.push(t=>{
      globe.rotation.set(.25+t*.21,t*.91,.22);
      globe.position.y=7.27+.08*Math.sin(t*2);
      rings.forEach((r,i)=>r.rotation.set(.57+i*.47+t*(i%2?.42:-.39),t*(i===1?.73:-.52)+i*.8,i*.748+t*.16));
    });
  }

  private palm(p: THREE.Object3D,x: number,y: number,z: number,size: number,phase: number) {
    const root=group(p,x,y,z), trunk=group(root), fronds=group(root,0,2.66*size,0);
    const bend=[0,.1,.12,.085,-.012,-.174,-.315];
    for(let i=0;i<6;i++){
      const a: V=[bend[i]*size,i*.44*size,0],b: V=[bend[i+1]*size,(i+1)*.44*size,(i+1)*.029*size];
      const stem=this.beam(trunk,a,b,(.27-i*.02)*size,i%2?'#bb8b57':'#d8a566',.029*size);
      stem.rotateY(i*Math.PI*.058);
    }
    this.sphere(trunk,.235*size,.18*size,.235*size,'#bd925e',[0,.103*size,0],.028);
    packStatic(trunk);
    for(let i=0;i<7;i++){
      const a=i*TAU/7+phase, r=(1.04+.34*Math.sin(1.7*i))*size;
      const width=(.24+.075*Math.cos(i*1.4))*size;
      const verts: number[]=[], idx: number[]=[];
      for(let j=0;j<=7;j++){
        const f=j/7, dist=r*f, lift=(.47*Math.sin(f*Math.PI*.87)-.63*f*f)*size;
        const w=width*Math.sin(Math.PI*f)**.79;
        for(let v=-1;v<=1;v++)verts.push(-.31*size+Math.cos(a)*dist+Math.sin(a)*w*v,lift-.125*Math.abs(v)*size,.14*size+Math.sin(a)*dist-Math.cos(a)*w*v);
        if(j<7){const k=j*3;idx.push(k,k+1,k+3,k+1,k+4,k+3,k+1,k+2,k+4,k+2,k+5,k+4);}
      }
      const geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3)); geo.setIndex(idx); geo.computeVertexNormals();
      const leafColor=i%2?'#45bd79':'#62d481';
      const leaf=toon({color:leafColor,side:THREE.DoubleSide});
      this.part(fronds,geo,leaf,[0,0,0],0,true).receiveShadow=false;
      const spinePoints=Array.from({length:7},(_,j)=>new THREE.Vector3(...verts.slice((j*3+1)*3,(j*3+1)*3+3) as V));
      this.part(fronds,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spinePoints),11,.014*size,5,false),'#2c7b58',[0,.009,0],.008);
    }
    for(let i=0;i<3;i++)this.sphere(fronds,.109*size,.143*size,.11*size,'#a57152',[-.35*size+Math.cos(i*TAU/3)*.16*size,-.071*size,.14*size+Math.sin(i*TAU/3)*.17*size],.018);
    // Frond meshes use crease ink along the actual polygon blades.
    if(!this.low)this.animate.push(t=>{fronds.rotation.z=.028*Math.sin(t*1.8+phase);fronds.rotation.x=.023*Math.cos(t*1.4+phase);});
  }

  private tree(p: THREE.Object3D,x: number,y: number,z: number,s: number, seed: number) {
    const g=group(p,x,y,z), coloring=['#d95449','#f3834c','#fba34f','#ffc75f'];
    this.cylinder(g,.074*s,.161*s,1.41*s,'#9a6450',[0,.71*s,0],.035*s,7);
    for(const dir of [-1,1])this.beam(g,[0,.73*s,0],[dir*.44*s,1.65*s,.12*dir],.096*s,'#a96f52',.025);
    for(let i=0;i<5;i++) {
      const a=i*TAU/5;
      this.part(g,new THREE.DodecahedronGeometry((i===0?.72:.51)*s).scale(1.04,1.02,.91),coloring[(seed+i)%coloring.length],
        [Math.cos(a)*.42*s,(1.67+.35*Math.sin(i*2.7))*s,Math.sin(a)*.37*s],.047*s,true);
    }
    packStatic(g);
  }

  private coral(p: THREE.Object3D,x: number,y: number,z: number,s: number,index: number) {
    const g=group(p,x,y,z), tones=['#e87471','#ba80cd','#ffc06a','#66bdad','#fa9387'];
    const color=tones[index%tones.length];
    for(let i=0;i<4;i++){
      const a=i*TAU/4+index*1.4, from: V=[Math.cos(a)*.055*s,0,Math.sin(a)*.055*s];
      const tip: V=[Math.cos(a)*(.20+i*.027)*s,(.41+i*.14)*s,Math.sin(a)*(.20+i*.027)*s];
      const branch=this.beam(g,from,tip,(.092+i*.008)*s,color,.023*s);
      const leaf=this.sphere(g,.081*s,.12*s,.08*s,color,tip,.023*s);
      leaf.quaternion.copy(branch.quaternion);
      if(i%2===0){
        const elbow: V=[tip[0]*.64,tip[1]*.48,tip[2]*.64];
        const out: V=[tip[0]*1.35,tip[1]*.71,tip[2]*1.26+.09*s];
        this.beam(g,elbow,out,.076*s,color,.019*s);
        this.sphere(g,.063*s,.081*s,.068*s,color,out,.021*s);
      }
    }
    packStatic(g);
  }

  /** A small off-route work ferry; playable ferries, when level-authored, use platform(). */
  private harborFerry(parent: THREE.Object3D,x: number,z: number) {
    const g=group(parent,x,this.level.hazardY+.13,z), scale=.92;
    const hullShape=new THREE.Shape();
    hullShape.moveTo(-.57,-1.3); hullShape.lineTo(.57,-1.3); hullShape.quadraticCurveTo(.86,-.8,.77,.73);
    hullShape.quadraticCurveTo(.54,1.34,0,1.71); hullShape.quadraticCurveTo(-.54,1.34,-.77,.73);
    hullShape.quadraticCurveTo(-.86,-.8,-.57,-1.3);
    const hullGeo=new THREE.ExtrudeGeometry(hullShape,{depth:.37,bevelEnabled:true,bevelSegments:1,bevelSize:.075,bevelThickness:.055,curveSegments:6}).rotateX(-Math.PI/2);
    this.part(g,hullGeo,this.level.theme==='reef'?'#e66f56':'#52a89d',[0,-.2,0],.052);
    this.part(g,new THREE.ShapeGeometry(hullShape,8).rotateX(-Math.PI/2).scale(.89,1,.91),this.role('wood'),[0,.236,0],0);
    this.block(g,1.34,.07,.137,'#efce94',[0,.287,-.39],.025);
    this.block(g,1.21,.07,.137,'#efce94',[0,.287,.45],.025);
    this.beam(g,[0,.25,-.03],[0,1.59,-.03],.059,'#9c6751',.016);
    const pennant=new THREE.Shape();pennant.moveTo(0,0);pennant.lineTo(.69,.075);pennant.lineTo(0,.30);pennant.closePath();
    const flag=this.part(g,new THREE.ExtrudeGeometry(pennant,{depth:.019,bevelEnabled:false}),'#ffdf8b',[0,1.32,-.025],.016);
    flag.rotation.y=.32;
    g.scale.setScalar(scale);
    packStatic(g);
    this.foam(x,z,1.16,1.86,.26);
    this.animate.push(t=>{g.position.y=this.level.hazardY+.09+.06*Math.sin(t*1.8);g.rotation.set(.041*Math.sin(t*1.9),-.43+.084*Math.sin(t*.44),.047*Math.sin(t*1.43));});
  }

  private landscape() {
    const { theme,spawn,hazardY,solids }=this.level, root=group(this.props), r=this.rand;
    const spawnFloor=solids[0].y+solids[0].h*.5;
    if(theme==='reef'||theme==='sluice'){
      this.palm(root,spawn[0]-4.35,spawnFloor,spawn[2]+2.35,.96,.31);
      this.palm(root,spawn[0]+4.03,spawnFloor,spawn[2]-2.9,.86,.73);
      if(theme==='reef') this.palm(root,4.01,1.55,-3.04,.83,-.3);
      else this.palm(root,3.63,1.75,12.02,.74,-.7);
      this.harborFerry(root,theme==='reef'?8.7:-9.9,theme==='reef'?7.75:4.65);
      for(let i=0;i<(this.low?9:15);i++){
        const z=22-i*3.06+(r()-.5)*2.2, x=(i%2?1:-1)*(4.6+r()*5.8), s=.54+r()*.81;
        const baseY=hazardY+.04;
        const knoll=group(root,x,baseY,z);
        const sand=this.part(knoll,new THREE.CylinderGeometry(.72*s,1.02*s,.61*s,7),i%2?'#c8ba8e':'#cfad8c',[0,-.15*s,0],.037);
        sand.scale.z=.72; sand.rotation.y=i*.8;
        this.coral(knoll,0,.14*s,0,s,i);
      }
      if(theme==='reef') {
        this.coral(root,-3.93,spawnFloor,spawn[2]-2.28,.7,3);
        this.coral(root,4.14,spawnFloor,spawn[2]-.68,.9,4);
      }
    } else if(theme==='windmill') {
      for(const [x,y,z,s,i] of [[-3.88,spawnFloor,21.4,.95,0],[3.72,spawnFloor,17.4,.84,2],[-3.47,1.1,13.48,.74,1],[4.45,7.05,-2.39,1.01,3],[-4.35,7.05,-5.22,.94,1],[3.17,11.55,-21.19,.68,1]])this.tree(root,x,y,z,s,i);
      for(const [x,z,y,k] of [[-9,17,-.39,0],[9,11,-.24,1],[-8,-4,-.26,2],[10,-13,-.28,3]]){
        const isl=this.part(root,new THREE.CylinderGeometry(1.6,2.52,1.64,7),this.role('grass'),[x,y-.82,z],.051);
        isl.scale.z=.77;
        this.tree(root,x,y,z,.79,k);
      }
    } else if(theme==='foundry') {
      for(const [x,y,z] of [[-3.62,.85,20.76],[3.67,.85,18.66],[3.53,1.2,12.71],[-2.87,1.65,7.4]]){
        const crate=group(root,x,y,z); crate.rotation.y=(r()-.5)*.49;
        this.block(crate,.67,.6,.64,this.role('wood'),[0,.30,0],.055,true);
        for(const s of [-1,1])this.block(crate,.78,.084,.73,'#dca169',[0,.30+s*.226,0],.025);
        this.xPlate(crate,.32,[0,.32,.369],false,'#fff2b8');
      }
    } else {
      for(let i=0;i<11;i++){
        const z=22-i*3.74, x=(i%2?1:-1)*(4.8+r()*3.8), s=.45+r()*.79;
        const rock=group(root,x,hazardY,z);
        this.part(rock,new THREE.DodecahedronGeometry(s).scale(1.4,.62,1.12),'#544562',[0,.14,0],.058,true);
        for(let j=0;j<3;j++){
          const spike=this.part(rock,new THREE.OctahedronGeometry(.22*s).scale(1,2.3,1),j%2?'#ffbb6b':'#bd86d7',[Math.cos(j*2.5)*s*.36,.49*s,Math.sin(j*2.5)*s*.4],.025,true);
          spike.rotation.set(j*.44,0,-j*.24);
        }
      }
    }
    // Checkpoint posts are deliberately offset so the actual landing footprint remains clear.
    this.level.checkpoints.forEach(([x,y,z],i)=>{
      const offset= x < -1.3 ? -1.16 : (i%2?-1:1)*2.1;
      const p=group(root,x+offset,y,z+.12);
      this.cylinder(p,.052,.077,.91,'#87624b',[0,.45,0],.021,8);
      this.part(p,new THREE.OctahedronGeometry(.16),glow(this.level.accent,1.05),[0,.97,0],.026);
      this.cylinder(p,.13,.21,.105,'#d5a976',[0,.057,0],.026,8);
    });
  }

  update(dyn: Readonly<WorldDynamicState>,time: number,dt: number) {
    for(const tick of this.animate)tick(time,dyn,dt);
  }
  private captureResources() {
    this.group.traverse(obj=>{
      if(!(obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments))return;
      this.geometries.add(obj.geometry);
      for(const m of Array.isArray(obj.material)?obj.material:[obj.material]){
        if(isSharedInk(m))continue;
        this.materials.add(m);
        const map=(m as THREE.MeshBasicMaterial).map;
        if(map)this.textures.add(map);
      }
    });
  }
  dispose() {
    this.group.traverse(obj=>{if(obj instanceof THREE.InstancedMesh)obj.dispose();});
    this.group.removeFromParent();
    this.geometries.forEach(g=>g.dispose());
    this.materials.forEach(m=>m.dispose());
    this.textures.forEach(t=>t.dispose());
    this.group.clear();
  }
}
