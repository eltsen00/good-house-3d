import {
  Box3, CatmullRomCurve3, DoubleSide, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry,
  TubeGeometry, Vector2, Vector3,
} from 'three';
import type { Group,Object3D } from 'three';
import { Parts } from './InteriorParts';
import type { Finish,Point,Undo } from './InteriorParts';
import { randomSequence } from './TreeGrowth';

export function accents(root:Object3D,parent:Group,undo:Undo) {
  const rand=randomSequence(72);
  function finish(color:number,metalness=0,roughness=.72) {
    const material=new MeshStandardMaterial({color,metalness,roughness,side:DoubleSide});
    undo.push(()=>material.dispose());
    return material;
  }
  const leaf=finish(0x60805c),tip=finish(0x92a96e),stem=finish(0x645238);
  const walnut=finish(0x614434),bronze=finish(0xbd9662,.6,.33),cream=finish(0xffefd4);
  const celadon=finish(0x74938a,.04,.29),umber=finish(0x95442d),ink=finish(0x324554);

  // Eucalyptus stems emerge through the actual vase mouths. Opposed leaves
  // twist along a curved stem, getting smaller and paler near its tip.
  function sprigs(parts:Parts,at:Point,size:number) {
    const origin=new Vector3(...at);
    for(let i=0;i<5;i++) {
      const a=i*2.4, r=size*(.16+.48*rand()),h=size*(.62+.47*rand());
      const path=new CatmullRomCurve3([origin.clone().add(new Vector3(0,-.064,0)),origin,
        origin.clone().add(new Vector3(.2*r*Math.cos(a),.52*h,.2*r*Math.sin(a))),
        origin.clone().add(new Vector3(r*Math.cos(a),h,r*Math.sin(a)))]);
      parts.add(stem,new TubeGeometry(path,18,.0019,5));
      for(let j=0;j<6;j++) {
        const pos=path.getPoint(.468+.098*j);
        for(const sign of [-1,1]) {
          const angle=a+j*1.53+rand()*.45;
          const length=size*(.187-.013*j)*(.84+.29*rand());
          const lift=.17+.54*rand();
          parts.surface(j>3?tip:leaf,8,4,(u,v)=>{
            const reach=length*u*sign;
            const width=length*(v-.5)*Math.pow(Math.max(0,Math.sin(u*Math.PI)),.58)*.74;
            return [pos.x+reach*Math.cos(angle)+width*Math.sin(angle),
              pos.y+length*u*(lift+.25-.38*u)+.45*width+.12*Math.abs(width),
              pos.z+reach*Math.sin(angle)-width*Math.cos(angle)];
          });
        }
      }
    }
  }

  function books(parts:Parts,x:number,y:number,z:number) {
    for(const [i,cover] of [ink,umber].entries()){
      const h=y+.019+.039*i,w=.286-i*.045;
      parts.box(cream,[x,h,z],[w-.015,.03,.187],.002);
      for(const s of [-1,1]) parts.box(cover,[x,h+s*.017,z],[w,.004,.194],.001);
      parts.box(cover,[x,h,z+.094],[w,.038,.008],.002);
      for(const s of [-1,1]) parts.box(bronze,[x+s*.08,h,z+.099],[.006,.032,.0015],.0004);
    }
  }

  function fronts(parts:Parts,x:number,y:number,z:number,w:number,h:number,side:boolean) {
    const put=(m:Finish,u:number,v:number,d:number,a:number,b:number,c:number)=>{
      parts.box(m,side?[x-d,y+v,z+u]:[x+u,y+v,z+d],side?[c,b,a]:[a,b,c],.0015);
    };
    for(const s of [-1,1]) put(walnut,0,s*h/2,.004,w,.016,.014);
    for(const sign of [-1,1]) {
      put(walnut,sign*w*.241,0,.005,.012,h,.01);
      put(bronze,sign*w*.222,0,.019,.012,h*.37,.029);
    }
    const count=Math.floor(w*.44/.026);
    for(let j=0;j<count;j++) {
      put(walnut,(j-(count-1)/2)*.026,0,.009,.017,h-.02,.019);
    }
  }

  const living=new Parts('Core_Living_Decor',parent);
  if(root.getObjectByName('Living_Vase_Curated')) sprigs(living,[4.02,.905,1.58],.336);
  const sideboard=root.getObjectByName('Living_Joinery')?.children.find(n=>n instanceof Mesh && n.material.name==='Natural Oak');
  if(sideboard instanceof Mesh) {
    const box=new Box3(),p=new Vector3(),a=sideboard.geometry.getAttribute('position');
    for(let i=0;i<a.count;i++) {
      p.fromBufferAttribute(a,i).applyMatrix4(sideboard.matrixWorld);
      if(p.x>6.25 && p.z>1) box.expandByPoint(p);
    }
    const size=box.getSize(new Vector3()),c=box.getCenter(new Vector3());
    if(size.z>1 && size.y>.6) {
      fronts(living,box.min.x,c.y,c.z,size.z-.035,size.y-.084,true);
      sprigs(living,[6.675,1.198,1.694],.482);
    }
  }
  living.finish();

  if(root.getObjectByName('Family_Lounge_Console')) {
    const family=new Parts('Core_Lounge_Decor',parent);
    // The exported screen floats 31 cm in front of the divider.
    // Recessed mounting frame, steel rails and cable trunking.
    family.box(walnut,[3.85,4.81,.132],[1.675,1.008,.125],.018);
    family.box(ink,[3.85,4.81,.211],[1.195,.673,.034]);
    for (const x of [3.54,4.16]) {
      family.box(ink,[x,4.81,.365],[.064,.63,.047]);
      for(const y of [4.59,5.03]) family.box(bronze,[x,y,.285],[.056,.054,.135]);
    }
    family.box(ink,[3.85,4.537,.276],[.082,.525,.134]);
    for (let i=0;i<28;i++) {
      const x=2.647+i*.089;
      family.box(walnut,[x,5.115,-.068],[.037,2.858,.024],.004);
    }
    // A shallow framed triptych on the corridor face.
    for (let i=0;i<3;i++) {
      const x=3.85+(i-1)*.616;
      family.box(bronze,[x,5.19,-.094],[.543,.922,.034]);
      family.box(cream,[x,5.19,-.114],[.517,.895,.009]);
      const disk=(mat:Finish,u:number,y:number,w:number,h:number,z:number)=>{
        family.add(mat,new SphereGeometry(1,36,20).scale(w,h,.003).translate(x+u,y,z));
      };
      disk(i===1?umber:bronze,.074,5.39,.094,.094,-.12);
      disk(i===1?ink:celadon,-.052,5.06,.162,.227,-.123);
      disk(i===1?celadon:ink,.084,4.967,.129,.134,-.126);
    }
    fronts(family,3.85,3.964,.396,2.30,.54,false);
    books(family,4.813,4.274,.203);
    books(family,3.574,4.07,1.63);
    const vase=[[0,0],[.077,0],[.10,.063],[.096,.133],[.045,.202],
      [.038,.235],[.043,.242],[.037,.242],[.029,.223],[.034,.196]];
    family.add(celadon,new LatheGeometry(vase.map(([r,h])=>new Vector2(r,h)),48).translate(2.858,4.274,.223));
    sprigs(family,[2.858,4.512,.223],.332);
    family.finish();
  }
}
