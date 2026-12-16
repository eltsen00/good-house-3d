import {
  Box3, CatmullRomCurve3, CylinderGeometry, LatheGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import type { Group, Object3D } from 'three';
import type { WalkController } from '../navigation/WalkController';
import type { Finish, Point } from './InteriorParts';
import { Trim, type Palette } from './Trim';

function cup(p:Trim,m:Palette,x:number,y:number,z:number){
  p.disc(m.jade,x,y+.004,z,.071,.008);
  const profile=[[0,0],[.028,0],[.041,.02],[.046,.063],[.042,.063],[.037,.023],[0,.01]];
  p.add(m.enamel,new LatheGeometry(profile.map(([r,h])=>new Vector2(r,h)),32).translate(x,y+.008,z));
  p.disc(m.nut,x,y+.06,z,.04,.001);
  p.add(m.enamel,new TorusGeometry(.019,.004,8,24).translate(x+.046,y+.044,z));
}

function pipe(p:Trim,m:Finish,points:Point[],radius:number,closed=false){
  const curve=new CatmullRomCurve3(points.map(a=>new Vector3(...a)),closed);
  p.add(m,new TubeGeometry(curve,closed?48:24,radius,7,closed));
}

function terrace(p:Trim,m:Palette){
  for(const x of [4.62,6.24]){
    for(const s of [-1,1]){
      p.box(m.nut,[x+s*.35,7.545,3.421],[.096,.013,.794]);
      for(let i=0;i<9;i++)
        p.strip(m.oak,x+s*.401,7.357,3.073+i*.085,.01,.34,.034);
    }
  }
  // Continuous piping over rounded cushion edges.
  for(const x of [4.62,6.24,4.714,5.43,6.146]){
    const chair=x===4.62 || x===6.24;
    const z=chair?3.4:1.02;
    const points:Point[]=[];
    for(let i=0;i<48;i++){
      const t=Math.PI*i/24;
      const edge=(a:number)=>Math.sign(a)*Math.pow(Math.abs(a),.18);
      points.push([x+edge(Math.sin(t))*(chair?.29:.353),7.37,z+edge(Math.cos(t))*.346]);
    }
    pipe(p,m.linen,points,.004,true);
  }
  p.box(m.nut,[5.134,7.387,2.23],[.461,.02,.332],.01);
  for(const s of [-1,1]){
    p.strip(m.oak,5.134,7.403,2.23+s*.16,.459,.02,.011);
    p.strip(m.oak,5.134+s*.224,7.403,2.23,.011,.02,.31);
    cup(p,m,5.134+s*.102,7.397,2.23+s*.038);
  }
  p.finish();
}

export function balconyFurniture(root:Object3D,parent:Group,m:Palette){
  if(root.getObjectByName('Loggia_Lounge'))terrace(new Trim('TerraceTea',parent),m);
  if(!root.getObjectByName('Balcony_2F_East_Floor'))return;
  const floor=3.77, cx=5.08, cz=6.89;
  const pieces=new Trim('BalconyTea',parent);
  pieces.group.position.set(cx,floor,cz);
  pieces.disc(m.ink,0,.014,0,.204,.028);
  pieces.disc(m.ink,0,.294,0,.033,.564);
  pieces.disc(m.nut,0,.58,0,.307,.044);
  pieces.disc(m.linen,0,.604,0,.292,.009);
  for(const side of [-1,1]){
    cup(pieces,m,.123*side,.609,.065*side);
    const seat=new Trim('CaneChair',pieces.group);
    seat.group.position.set(side*.723,0,0);
    seat.group.rotation.y=-side*1.08;
    for(const s of [-1,1])for(const k of [-1,1]){
      seat.add(m.ink,new CylinderGeometry(.015,.011,.411,12).rotateZ(-s*.12)
        .rotateX(k*.12).translate(-s*.189,.202,-k*.189));
    }
    seat.disc(m.nut,0,.393,0,.305,.044);
    seat.add(m.jade,new LatheGeometry([[0,0],[.258,0],[.28,.014],[.281,.062],
      [.268,.084],[.194,.091],[0,.093]].map(([r,h])=>new Vector2(r,h)),48).translate(0,.414,0));
    const frame=(t:number,y:number):Point=>{
      const a=t*1.86, radius=.28+.044*y;
      return [radius*Math.sin(a),.402+y*(.272+.161*Math.cos(a)),-radius*Math.cos(a)];
    };
    for(let i=-16;i<=16;i++){
      const t=i/16;
      const from=new Vector3(...frame(t,0)),to=new Vector3(...frame(t,1));
      const rod=new CylinderGeometry(.007,.007,from.distanceTo(to),7);
      const axis=to.clone().sub(from).normalize();
      rod.rotateX(Math.acos(axis.y)).rotateY(Math.atan2(axis.x,axis.z));
      seat.add(m.oak,rod.translate(...from.lerp(to,.5).toArray()));
    }
    for(const y of [.32,.39,.46,.53,.6,.67,.74,.81,.88,1]){
      const line=Array.from({length:21},(_,i)=>frame(i/10-1,y));
      pipe(seat,y===1?m.nut:m.linen,line,y===1?.022:.005);
    }
    seat.finish();
  }
  pieces.finish();
  return (walker:WalkController)=>walker.replaceRoom(new Box3(),[-.723,0,.723].map(dx=>
    new Box3(new Vector3(cx+dx-.309,floor,cz-.309),new Vector3(cx+dx+.309,floor+(dx?.85:.61),cz+.309))));
}
