import { CatmullRomCurve3, CylinderGeometry, LatheGeometry, Mesh, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three';
import type { Group,Object3D } from 'three';
import { hide, omitParts, Parts } from './InteriorParts';
import type { Finish,Undo } from './InteriorParts';

export function porcelain(p:Parts,m:Finish,x:number,y:number,z:number,profile:number[][]) {
  p.add(m,new LatheGeometry(profile.map(([r,h])=>new Vector2(r,h)),56).translate(x,y,z));
}
export function rim(p:Parts,m:Finish,x:number,y:number,z:number,r:number,t=.0016) {
  p.add(m,new TorusGeometry(r,t,6,56).rotateX(Math.PI/2).translate(x,y,z));
}
export function fruit(p:Parts,m:Finish,x:number,y:number,z:number,size=.04) {
  p.add(m,new SphereGeometry(size,22,14).scale(1,.91,1).translate(x,y,z));
}

export function tableSetting(root:Object3D,parent:Group,undo:Undo,finish:(color:number,metal?:number,rough?:number)=>Finish) {
  const table=root.getObjectByName('Dining_Joinery');
  if(!table) return;
  // Keep the original woven runner, six mats, support frame and pendant.
  for(const group of [table,root.getObjectByName('Dining_Seating')]) {
    for(const node of group?.children??[]) if(node instanceof Mesh){
      if(['Mineral and woven finishes','Mist enamel','Warm Ceramic Tile'].includes(node.material.name)) hide(node,undo);
      if(node.material.name==='Champagne trim') omitParts(node,undo,b=>b.max.y<1.5);
    }
  }
  const p=new Parts('PlaceSettings',parent);
  p.group.userData.deviceKey='Dining_Table_Top';
  const ivory=finish(0xfff6df,0,.22), jade=finish(0x518881,0,.19), gold=finish(0xe7bc76,.65,.28);
  const wood=finish(0x4a2a1d),leaf=finish(0x50754c),bud=finish(0xec9f5a),petal=finish(0xffdfc0);
  const tea=finish(0x9e561e,0,.12);
  const plate=[[0,.004],[.071,.004],[.073,0],[.081,0],[.083,.005],[.101,.008],[.131,.022],
    [.136,.029],[.135,.031],[.129,.03],[.105,.018],[.089,.013],[0,.012]];
  const bowl=[[0,.003],[.033,0],[.041,0],[.043,.006],[.063,.022],[.076,.045],[.08,.065],
    [.079,.067],[.075,.066],[.071,.046],[.06,.028],[.038,.013],[0,.012]];
  for(const x of [-5.452,-4.752,-4.051]) for(const s of [-1,1]){
    const z=-1.391+s*.267, y=.869;
    porcelain(p,ivory,x,y,z,plate);
    rim(p,gold,x,y+.031,z,.134);
    rim(p,jade,x,y+.02,z,.108,.002);
    porcelain(p,jade,x,y+.013,z,bowl);
    rim(p,gold,x,y+.08,z,.078);
    const u=x+s*.195, v=z-s*.119;
    porcelain(p,ivory,u,y,v,[[0,0],[.029,0],[.032,.005],[.036,.078],[.035,.081],[.032,.081],[.029,.01],[0,.01]]);
    rim(p,jade,u,y+.079,v,.035,.002);
    p.add(tea,new CylinderGeometry(.031,.031,.002,32).translate(u,y+.061,v));
    p.box(jade,[x+s*.172,y+.004,z-s*.029],[.052,.008,.014],.004);
    for(const offset of [-.008,.008]) p.add(wood,new CylinderGeometry(.002,.004,.216,12)
      .rotateX(-s*1.542).translate(x+s*.172+offset,y+.011,z+s*.048));
  }

  const cx=-4.752, cz=-1.391;
  porcelain(p,ivory,cx,.873,cz,[[0,0],[.055,0],[.069,.009],[.079,.046],[.076,.094],[.064,.122],
    [.04,.146],[.03,.174],[.031,.216],[.033,.226],[.027,.226],[.024,.169],[0,.154]]);
  rim(p,gold,cx,1.098,cz,.032,.002);
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16;
    const path:[number,number][]=[[.067,.009],[.079,.046],[.076,.094],[.064,.122],[.04,.146],[.03,.174]];
    p.add(ivory,new TubeGeometry(new CatmullRomCurve3(path.map(([r,h])=>new Vector3(cx+r*Math.cos(a),.873+h,cz+r*Math.sin(a)))),14,.0021,5));
  }
  for(let i=0;i<9;i++){
    const a=i*2.4, radius=.08+.025*(i%4), x=cx+Math.cos(a)*radius,z=cz+Math.sin(a)*radius*.68,y=1.22+.036*(i%5);
    const curve=new CatmullRomCurve3([new Vector3(cx,1.035,cz),new Vector3(cx+.011*Math.cos(a),1.104,cz+.011*Math.sin(a)),new Vector3(x,y,z)]);
    p.add(leaf,new TubeGeometry(curve,16,.002,6));
    for(const sign of [-1,1]) {
      const at=curve.getPoint(.61+.12*sign);
      p.add(leaf,new SphereGeometry(1,12,8).scale(.036,.002,.012).translate(.031,0,0)
        .rotateZ(.62).rotateY(a+sign*1.5).translate(at.x,at.y,at.z));
    }
    for(let j=0;j<7;j++)p.add(i%3?petal:bud,new SphereGeometry(1,12,8).scale(.018,.005,.01)
      .translate(.012,0,0).rotateZ(.48).rotateY(j*.898).rotateX(Math.cos(a)*.57).translate(x,y,z));
    fruit(p,bud,x,y+.006,z,.009);
  }
  p.finish();
}
