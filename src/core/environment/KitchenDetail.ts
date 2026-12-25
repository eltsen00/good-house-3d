import {
  Box3, CatmullRomCurve3, CylinderGeometry, DoubleSide, ExtrudeGeometry, LatheGeometry,
  Mesh, MeshStandardMaterial, Path, Shape, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import type { Group,Object3D } from 'three';
import { hide, omitParts, Parts } from './InteriorParts';
import type { Finish,Point,Undo } from './InteriorParts';

const cx=-5.119,cz=-5.196;
const tau=Math.PI*2;

// Same corner angles on all rings, including the recessed drainboard.
function outline(u:number,w:number,d:number,r:number) {
  if (u===1) u=0;
  const k=Math.min(3,Math.floor(u*4));
  const angle=(k+Math.min(1,(u*4-k)*1.125))*Math.PI/2;
  return new Vector2(cx+(k===0||k===3?1:-1)*(w-r)+r*Math.cos(angle),
    cz+(k<2?1:-1)*(d-r)+r*Math.sin(angle));
}

// Cut through the real countertop AND the cabinet carcass. The inner
// faces also participate in depth, contact and point-light shadow passes.
export function recess(mesh:Mesh, undo:Undo) {
  const bounds=new Box3().setFromObject(mesh);
  const {min,max}=bounds;
  if(min.x>cx-.49 || min.z>cz-.218 || max.x<cx+.49 || max.z<cz+.218) return false;
  const shape=new Shape([new Vector2(min.x,min.z),new Vector2(max.x,min.z),
    new Vector2(max.x,max.z),new Vector2(min.x,max.z)]);
  shape.closePath();
  const cut=new Path(Array.from({length:36},(_,i)=>outline(i/36,.482,.213,.059)));
  cut.closePath();
  shape.holes.push(cut);
  const edge=.003;
  const g=new ExtrudeGeometry(shape,{depth:max.y-min.y-2*edge,bevelThickness:edge,
    bevelEnabled:true,bevelSize:edge,bevelSegments:3});
  g.rotateX(Math.PI/2).translate(0,max.y-edge,0);
  g.applyMatrix4(mesh.matrixWorld.clone().invert());
  const original=mesh.geometry;
  mesh.geometry=g;
  undo.push(()=>{mesh.geometry=original;g.dispose();});
  return true;
}

export function kitchenDetail(root:Object3D, group:Group,undo:Undo) {
  const mill=root.getObjectByName('Kitchen_Millwork');
  const cabinet=root.getObjectByName('Kitchen_BackCabinets');
  const top=mill?.children.find(m=>m instanceof Mesh && m.material.name==='Limestone Paving');
  if(!mill || !(cabinet instanceof Mesh) || !(top instanceof Mesh)) return;
  const start=undo.length;
  if(!recess(top,undo) || !recess(cabinet,undo)) {
    while(undo.length>start) undo.pop()!();
    return;
  }
  const parts=new Parts('Core_KitchenDetail',group);
  const shading=cabinet.material.onBeforeCompile;
  function finish(color:number,metalness:number,roughness:number) {
    const material=new MeshStandardMaterial({color,metalness,roughness,side:DoubleSide});
    // Share the room distance field and work-light uniforms with the counter.
    material.onBeforeCompile=shading;
    undo.push(()=>material.dispose());
    return material;
  }
  const steel=finish(0xbac2c3,.71,.29),chrome=finish(0xdee1dd,.79,.186);
  const enamel=finish(0x436467,.19,.26),dark=finish(0x2a2e31,.27,.31);
  const brass=finish(0xd4a564,.7,.31);
  const pot=root.getObjectByName('Kitchen_Cookware');
  if(pot) hide(pot,undo);

  const stove=root.getObjectByName('Kitchen_Stove');
  const oldBurner=({min,max}:Box3)=>min.x> -3.72 && max.x< -3.0 &&
    min.y>.982 && max.y<1.016 && min.z> -5.46 && max.z< -4.91;
  if(stove instanceof Mesh)omitParts(stove,undo,oldBurner);
  for(const node of mill.children) {
    if(!(node instanceof Mesh)) continue;
    if(node.material.name==='Black Aluminum Frames')omitParts(node,undo,oldBurner);
    if(node.material.name==='Brushed Steel' || node.material.name==='Graphite Metal') {
      omitParts(node,undo,({min,max})=>{
        const basin=min.x>-5.67 && max.x< -4.57 && min.y>.92 && max.y<1.4;
        const lid=min.y>1.03 && max.y<1.25 && (min.x> -3.8 || min.z> -3.14);
        return basin || lid;
      });
    }
  }
  function disc(mat:Finish,x:number,y:number,z:number,r:number,h:number) {
    parts.add(mat,new CylinderGeometry(r,r,h,48).translate(x,y,z));
  }
  function ring(mat:Finish,x:number,y:number,z:number,r:number,width:number) {
    parts.add(mat,new TorusGeometry(r,width,8,64).rotateX(Math.PI/2).translate(x,y,z));
  }
  function pipe(mat:Finish,r:number,path:Point[]) {
    const curve=new CatmullRomCurve3(path.map(p=>new Vector3(...p)));
    parts.add(mat,new TubeGeometry(curve,42,r,14));
  }

  const profile=[
    [.507,.237,.077,.945],[.506,.236,.077,.95],[.5,.23,.071,.954],
    [.469,.203,.054,.954],[.463,.197,.048,.949],[.458,.192,.043,.941],
    [.439,.173,.038,.807],[.432,.166,.038,.792],[.421,.155,.038,.787],
  ] as const;
  parts.surface(steel,36,profile.length-1,(u,v)=>{
    const [w,d,r,y]=profile[Math.round(v*(profile.length-1))]!;
    const p=outline(u,w,d,r);
    return [p.x,y,p.y];
  });
  parts.surface(steel,36,5,(u,v)=>{
    const p=outline(u,.421,.155,.038);
    return [p.x+(cx-p.x)*v,.787-v*.014,p.y+(cz-p.y)*v];
  });
  disc(dark,cx,.777,cz,.058,.006);
  ring(chrome,cx,.78,cz,.058,.004);
  disc(steel,cx,.781,cz,.048,.003);
  for(let i=0;i<12;i++) disc(dark,cx+.034*Math.cos(i*tau/12),.783,cz+.034*Math.sin(i*tau/12),.005,.001);
  const tapZ=cz-.274;
  disc(chrome,cx,.955,tapZ,.04,.019);
  disc(steel,cx,1.025,tapZ,.027,.129);
  pipe(chrome,.016,[[cx,1.068,tapZ],[cx,1.256,tapZ],[cx,1.326,tapZ+.017],
    [cx,1.371,tapZ+.09],[cx,1.359,tapZ+.18],[cx,1.31,tapZ+.221],[cx,1.225,tapZ+.221]]);
  disc(steel,cx,1.242,tapZ+.221,.023,.065);
  ring(dark,cx,1.212,tapZ+.221,.022,.002);
  pipe(steel,.012,[[cx,1.045,tapZ],[cx+.051,1.045,tapZ],[cx+.08,1.118,tapZ+.014]]);

  // Replace the flat lids with rolled lips and arched handles.
  const axes=[-3.586,-3.142],z=-5.215,y=1.039;
  for(const [i,x] of axes.entries()) {
    const body=i===0?enamel:steel;
    const shell=[[0,0],[.101,0],[.115,.005],[.122,.017],[.124,.031],[.124,.128],[.128,.134]];
    parts.add(body,new LatheGeometry(shell.map(([r,h])=>new Vector2(r,h)),64).translate(x,y,z));
    ring(chrome,x,y+.135,z,.127,.005);
    const lid=[[.128,.136],[.125,.142],[.117,.148],[.102,.154],[.076,.16],[.039,.165],[0,.166]];
    parts.add(body,new LatheGeometry(lid.map(([r,h])=>new Vector2(r,h)),64).translate(x,y,z));
    pipe(brass,.009,[[x-.051,y+.162,z],[x-.045,y+.189,z],[x,y+.193,z],
      [x+.045,y+.189,z],[x+.051,y+.162,z]]);
    for(const s of [-1,1]) pipe(dark,.01,[[x+s*.112,y+.1,z-.052],[x+s*.159,y+.104,z-.045],
      [x+s*.162,y+.104,z+.045],[x+s*.112,y+.1,z+.052]]);
  }
  for(const x of axes) {
    disc(dark,x,.995,z,.141,.023);
    disc(steel,x,1.008,z,.132,.006);
    disc(dark,x,1.011,z,.102,.009);
    ring(dark,x,1.019,z,.115,.009);
    ring(brass,x,1.019,z,.063,.005);
    parts.add(dark,new CylinderGeometry(.053,.059,.019,32).translate(x,1.019,z));
    for(let i=0;i<4;i++){
      const angle=i*Math.PI/2;
      const edge=(r:number)=>[x+r*Math.cos(angle),1.032,z+r*Math.sin(angle)] as Point;
      parts.box(dark,edge(.098),i%2?[.018,.014,.072]:[.072,.014,.018],.003);
    }
  }
  for(const x of [-3.43,-3.298]){
    parts.add(steel,new CylinderGeometry(.031,.035,.032,32).translate(x,1.0,-4.954));
    parts.box(dark,[x,1.017,-4.97],[.004,.004,.018],.001);
  }
  parts.finish();
}
