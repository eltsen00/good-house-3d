import {
  BufferGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, Float32BufferAttribute,
  Group, LatheGeometry, Mesh, MeshStandardMaterial, TubeGeometry, Vector2, Vector3,
} from 'three';
import type { Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { outdoorParking } from './EntryGrade';

// Coordinates relative to the driveway car. X is forward, Y above paving.
// Loft bodywork around the wheel openings and build the glazing on the
// same profiles so the beltline meets the door skins continuously.
type Point = [number,number,number];
const tau = Math.PI*2;
const length = 2.33;
const axle = 1.455;
const arch = .392;
const wheel = .349;
const lerp = (a:number,b:number,t:number)=>a+(b-a)*t;
const ease = (t:number)=>{
  const u=Math.min(1,Math.max(0,t));
  return u*u*(3-2*u);
};
const breadth = (x:number)=>.96-.034*Math.cos(2.32*x)-.145*ease((Math.abs(x)-1.77)/.62);
const belt = (x:number)=>.864-.031*x-.151*ease((x-1.55)/.83)-.09*ease((-x-1.9)/.46);
const archY = (x:number)=>{
  const dx = Math.abs(Math.abs(x)-axle);
  return dx<arch ? wheel+Math.sqrt(arch*arch-dx*dx) : .174+.018*(x/2.33)**4;
};
const nose = (x:number,z:number)=>x-.255*(x/length)**9*z**4;

function section(x:number,y:number,s:number):Point {
  const level = (y-.174)/(belt(x)-.174);
  const z = breadth(x)-.034*(1-level)**5+.021*Math.sin(level*Math.PI)-.009*Math.sin(level*tau);
  return [nose(x,z),y,z*s];
}

function skin(x:number,t:number,s:number) {
  return section(x,lerp(archY(x),belt(x),t),s);
}

function deck(x:number,u:number):Point {
  const v = Math.abs(u);
  const z = breadth(x)*u;
  const y = belt(x)+.062*(1-v**6)+.012*Math.exp(-((v-.77)**2)*175);
  return [nose(x,z),y,z];
}

export function drivewayCar(house:Object3D,parent:Group) {
  const source = house.getObjectByName('Driveway_Car_02');
  if (!source?.visible) return ()=>{};
  const car = new Group();
  car.name = 'Core_DrivewayCar';
  car.position.set(outdoorParking.x,.09+source.position.y,outdoorParking.z);
  car.rotation.y=outdoorParking.yaw;
  const batches = new Map<MeshStandardMaterial,BufferGeometry[]>();
  function finish(color:number,metalness:number,roughness:number) {
    const m=new MeshStandardMaterial({color,metalness,roughness,side:DoubleSide});
    batches.set(m,[]);
    return m;
  }
  const paint=finish(0xe1e5e3,.32,.224);
  const dark=finish(0x191f26,.47,.32);
  const rubber=finish(0x17181b,0,.85);
  const alloy=finish(0xb6bdc0,.81,.24);
  const glass=finish(0x283945,.64,.16);
  const lens=finish(0xe8f3ff,.36,.13);
  const red=finish(0xba0e17,.26,.19);
  const add=(mat:MeshStandardMaterial,g:BufferGeometry)=>{
    const part = g.index ? g.toNonIndexed() : g;
    if (part!==g) g.dispose();
    part.deleteAttribute('uv');
    batches.get(mat)!.push(part);
  };
  function box(mat:MeshStandardMaterial,p:Point,dim:Point,r=.01,angle=0) {
    add(mat,new RoundedBoxGeometry(...dim,2,r).rotateZ(angle).translate(...p));
  }
  function patch(mat:MeshStandardMaterial,n:number,m:number,fn:(u:number,v:number)=>Point) {
    const coords:number[]=[], indices:number[]=[];
    for (let i=0;i<=n;i++) for (let j=0;j<=m;j++) {
      const k=coords.length/3;
      coords.push(...fn(i/n,j/m));
      if(i && j) indices.push(k-m-2,k-1,k,k-m-2,k,k-m-1);
    }
    const g=new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute(coords,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    add(mat,g);
  }
  function strip(mat:MeshStandardMaterial,r:number,fn:(t:number)=>Point,segments=32) {
    const path=new CatmullRomCurve3(Array.from({length:segments+1},(_,i)=>new Vector3(...fn(i/segments))));
    add(mat,new TubeGeometry(path,segments,r,6,false));
  }

  patch(paint,110,38,(t,u)=>deck(lerp(-length,length,t),2*u-1));
  for(const s of [-1,1]) strip(dark,.0035,t=>deck(1.14+t*1.17,s*(.726+.111*t)));
  box(rubber,[0,.237,0],[4.28,.105,1.57],.032);
  for (const s of [-1,1]) {
    // Side panels stop at the tangent of each wheel arch.
    const cuts=[-length,-axle-arch,-axle+arch,axle-arch,axle+arch,length];
    for(let i=0;i<5;i++) {
      const start=cuts[i]!, end=cuts[i+1]!;
      const curve=i%2===1;
      patch(paint,48,12,(u,v)=>{
        const x=curve ? lerp(start,end,.5-.499999*Math.cos(u*Math.PI)) : lerp(start,end,.000001+u*.999998);
        return skin(x,v,s);
      });
    }
    box(dark,[0,.184,s*.883],[2.13,.078,.102],.022);
    box(alloy,[0,.19,s*.937],[1.99,.015,.011],.005);
    for (const x of [-.23,1.008]) {
      strip(dark,.004,t=>skin(x+.032*Math.sin(t*Math.PI),t,s));
    }
    strip(dark,.004,t=>skin(-.96-.38*t,.06+.94*t,s));
    for (const x of [-1.009,-.057]) {
      const p=skin(x,.793,s);
      box(dark,p,[.175,.036,.023],.011,-.023);
      box(alloy,[p[0],p[1]+.007,p[2]+s*.012],[.148,.012,.009],.004);
    }
    // Continuous curved roof, raked windscreens and wraparound side windows.
    const cabin=(u:number,v:number):Point=>{
      const x=lerp(-1.793,1.158,u);
      const h=.48*(1-(2*u-1)**4)*(.98-.23*(u-.42));
      const z=breadth(x)-.061-.353*h*v-.029*v*v;
      return [x,belt(x)+.015+h*v,s*z];
    };
    patch(paint,108,16,(u,t)=>cabin(u,t));
    const windowAt=(u:number,t:number):Point=>{
      const p=cabin(lerp(.065+.061*t,.951-.034*t,u),.071+.812*t);
      p[2]+=s*.006;
      return p;
    };
    patch(glass,80,12,windowAt);
    for (const t of [0,1]) strip(dark,.011,u=>windowAt(u,t),58);
    for (const u of [0,.183,.502,1]) strip(dark,u===.502?.035:.014,t=>windowAt(u,t));
    strip(alloy,.006,u=>windowAt(u,0),58);
    const top=(u:number,v:number):Point=>{
      const p=cabin(u,1);
      p[1]+=.043*(1-v**4);
      p[2]*=v;
      return p;
    };
    if (s===1) {
      patch(paint,96,32,(u,v)=>top(u,v*2-1));
      patch(glass,100,32,(t,v)=>{
        const u=lerp(.025,.984,t);
        const p=top(u,(v*2-1)*.934);
        p[1]+=.005;
        return p;
      });
    }
    for (const u of [.315,.616]) strip(dark,.019,v=>top(u,v*.94));
    box(dark,[.746,.913,s*.926],[.11,.045,.241],.017);
    box(paint,[.77,.963,s*1.029],[.177,.108,.235],.05);
    box(dark,[.698,.961,s*1.042],[.052,.093,.202],.024);
    box(lens,[.795,.954,s*1.143],[.073,.011,.008],.004);
    for(const x of [-axle,axle]) {
      const z=.852*s;
      const tyre = [[.241,-.106],[.303,-.121],[.331,-.11],[wheel,-.083],[wheel,-.041],
        [.343,-.038],[.343,-.033],[wheel,-.03],[wheel,.03],[.343,.033],[.343,.038],
        [wheel,.041],[wheel,.083],[.331,.11],[.303,.121],[.241,.106],[.241,-.106]];
      add(rubber,new LatheGeometry(tyre.map(([r,h])=>new Vector2(r,h)),72)
        .rotateX(Math.PI/2).translate(x,wheel,z));
      const disc=(mat:MeshStandardMaterial,r:number,d:number,depth:number)=>{
        add(mat,new CylinderGeometry(r,r,d,64).rotateX(Math.PI/2).translate(x,wheel,z+s*depth));
      };
      disc(dark,.251,.20,0);
      disc(alloy,.25,.012,.102);
      disc(dark,.233,.012,.11);
      disc(alloy,.056,.028,.127);
      disc(dark,.037,.01,.143);
      for(let j=0;j<10;j++) {
        const a=tau*j/10;
        box(alloy,[x+.145*Math.cos(a),wheel+.145*Math.sin(a),z+s*.121],[.202,.028,.026],.008,a+.11);
      }
      const archEdge=(t:number):Point=>{
        const a=t*Math.PI;
        const X=x+arch*Math.cos(a);
        const y=wheel+arch*Math.sin(a);
        return section(X,y,s);
      };
      strip(dark,.012,archEdge,48);
      patch(rubber,48,1,(u,t)=>{
        const p=archEdge(u);
        p[2]=lerp(p[2],s*.705,t);
        return p;
      });
      patch(rubber,48,1,(u,t)=>{
        const p=archEdge(u);
        return [p[0],lerp(.178,p[1],t),s*.705];
      });
    }

    // End caps follow the same shoulder and undercut as the body panels.
    const end=(u:number,t:number,offset=0):Point=>{
      const edge=skin(s*length,t,1);
      const z=u*edge[2];
      const crown=deck(s*length,u)[1]-belt(s*length);
      return [nose(s*length,z)+s*offset,edge[1]+crown*t**5,z];
    };
    patch(paint,52,22,(u,t)=>end(2*u-1,t));
    patch(dark,40,6,(u,t)=>end((2*u-1)*(.84-.06*t),.052+.31*t,.006));
    if (s===1) for(const t of [.12,.19,.26]) strip(alloy,.0045,u=>end(1.49*u-.745,t,.012));
    strip(dark,.021,u=>end(1.8*u-.9,.038,.014));
    box(dark,[s*2.339,.434,0],[.027,.142,.462],.011);
    box(alloy,[s*2.353,.434,0],[.009,.114,.412],.005);
    const line=s===1?.815:.745;
    strip(dark,.024,u=>end(1.84*u-.92,line,.011));
    if(s<0) strip(red,.012,u=>end(1.68*u-.84,line,.033));
    for (const side of [-1,1]) {
      const lightAt=(u:number,t:number,offset:number)=>end(side*(.389+.546*u),line+t+.039*u,offset);
      patch(dark,24,4,(u,t)=>lightAt(u,(t-.5)*(.164-.075*u),.017));
      for(const t of [-.019,.02]) strip(s>0?lens:red,.010,u=>lightAt(.03+.94*u,t,.026));
      for(let j=0;j<4;j++) strip(s>0?lens:red,.006,t=>lightAt(.59+.083*j+.035*t,.016-.045*t,.026),5);
      strip(dark,.024,t=>end(side*(.813+.06*t),.267+.277*t,.018));
    }
  }
  for(const [material,parts] of batches) {
    const geometry=mergeGeometries(parts);
    for(const part of parts) part.dispose();
    parts.length=0;
    const mesh=new Mesh(geometry,material);
    mesh.castShadow=mesh.receiveShadow=true;
    car.add(mesh);
  }
  // The garage export has transverse wheels and no wheel arches. Share
  // the driveway geometry, but keep its indoor shading and pick target.
  const body=house.getObjectByName('Garage_Car_Body');
  const parked=body?.visible && body.parent ? car.clone() : undefined;
  if(parked && body?.parent){
    parked.name='Garage_Car_Body_Curated';
    parked.position.set(-5.526,.087,3.286);
    parked.scale.set(.89,.94,.875);
    parked.rotation.y=-Math.PI/2;
    const panel=body.children.find(o=>o instanceof Mesh);
    for(const part of parked.children) if(part instanceof Mesh){
      const material=part.material.clone();
      if(part.material===paint) material.color.setHex(0x627889);
      if(panel instanceof Mesh){
        material.onBeforeCompile=panel.material.onBeforeCompile;
        material.customProgramCacheKey=panel.material.customProgramCacheKey;
      }
      part.material=material;
    }
    body.parent.updateWorldMatrix(true,false);
    parked.applyMatrix4(body.parent.matrixWorld.clone().invert());
    body.parent.add(parked);
    body.visible=false;
  }
  source.visible=false;
  parent.add(car);
  return ()=>{
    if(parked && body){
      parked.removeFromParent();
      for(const part of parked.children) if(part instanceof Mesh) part.material.dispose();
      body.visible=true;
    }
    source.visible=true;
    car.removeFromParent();
    for (const mesh of car.children) if (mesh instanceof Mesh) mesh.geometry.dispose();
    for (const material of batches.keys()) material.dispose();
  };
}
