import {
  Box3, BoxGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, Group, Mesh,
  MeshStandardMaterial, SphereGeometry, TubeGeometry, Vector3,
} from 'three';
import type { Object3D } from 'three';
import type { WalkController } from '../navigation/WalkController';
import { waterFinish } from './WaterFinish';
import { bathCeilings } from '../../modules/character/FixtureLayout';
import { hide, omitParts, Parts } from './InteriorParts';
import type { Finish, Point, Undo } from './InteriorParts';

const floor = 3.684, waterY = 4.048, cx = -5.69, cz = 2.93;
const box = (x:number,y:number,z:number,X:number,Y:number,Z:number) =>
  new Box3(new Vector3(x,y,z),new Vector3(X,Y,Z));

// Replace the two GLB navigation shells together, including the parked
// former west door. Retain the dynamic east door barrier and the hall floor.
export const bathZone = box(-7.032,3.649,.563,-2.349,6.58,3.73);
export function bathObstacles() {
  return [
    box(-7.028,3.654,.66,-4.601,6.57,.756), box(-3.595,3.654,.66,-2.36,6.57,.756),
    box(-7.028,3.654,.756,-6.92,6.57,3.71),box(-2.465,3.654,.756,-2.357,6.57,3.71),
    box(-6.934,3.654,3.61,-2.451,6.57,3.71),
    box(-6.934,3.65,.756,-2.451,floor,3.628),
    box(-3.082,3.91,.805,-2.47,4.515,1.765),box(-3.154,floor,1.998,-2.483,4.49,2.414),
    box(-3.485,3.69,2.63,-2.47,5.8,2.67),
    box(cx-.927,floor,cz-.434,cx+.927,4.286,cz+.434),
    box(-6.911,floor,1.011,-6.51,4.239,2.109),
    box(-5.265,floor,2.016,-4.836,3.895,2.347),
  ];
}

export function familyBath(root:Object3D,parent:Group,undo:Undo) {
  const west=root.getObjectByName('Room_Bath_West'), east=root.getObjectByName('Bath_Finish_East');
  const vanity=root.getObjectByName('Bath_Vanity_East');
  if(!west || !east || !vanity) return;
  hide(west,undo);
  const door=root.getObjectByName('Door_Bath_West');
  if(door) hide(door,undo);
  // Keep the east jamb, shower, toilet, mirror and basin. Drop the inner
  // wall and its attached seat, grab bars and towel without cutting triangles.
  for(const o of [...east.children,...vanity.children]) {
    if(!(o instanceof Mesh)) continue;
    omitParts(o,undo,b=> (b.max.x<=-4.6649 && b.min.x< -4.7) ||
      (b.max.x< -4.18 && b.min.z>.755 && b.max.y<6 && b.max.x-b.min.x<.56));
    if(o.material.name!=='Bedroom opal') continue;
    const lamp=bathCeilings.find(l=>l.name==='East')!;
    const old=o.geometry, geo=old.clone(), pos=geo.getAttribute('position');
    const inverse=o.matrixWorld.clone().invert(), point=new Vector3();
    for(let i=0;i<pos.count;i++){
      point.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld);
      if(point.y<6) continue;
      const back=point.z>2.3;
      point.x+=(back?lamp.secondX:lamp.x)-lamp.x;
      point.z+=back?lamp.z[1]-3.056:lamp.z[0]-1.499;
      point.applyMatrix4(inverse);
      pos.setXYZ(i,point.x,point.y,point.z);
    }
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    o.geometry=geo;
    undo.push(()=>{o.geometry=old;geo.dispose();});
  }

  const source=east.children.find(o=>o instanceof Mesh && o.material.name==='Warm Ceramic Tile');
  const finish=(color:number,roughness=.55,metalness=0)=>{
    const m=new MeshStandardMaterial({color,roughness,metalness,side:DoubleSide});
    if(source instanceof Mesh) m.onBeforeCompile=source.material.onBeforeCompile;
    undo.push(()=>m.dispose());
    return m;
  };
  const ivory=finish(0xfff9ee,.22), grout=finish(0xb9b5a7), tile=finish(0xede9dc);
  const mist=finish(0x82ada9,.32), jade=finish(0x598982,.32), oak=finish(0xc3925f);
  const dark=finish(0x26383c,.32,.46), steel=finish(0xb7c0bb,.26,.78);
  const linen=finish(0xf5e6c9), amber=finish(0xe0a460);
  const room=new Parts('Core_FamilyBath',parent);
  // The exported finish uses vertex colours. Plain new box geometry
  // needs its own plaster finish instead of the unpainted GLB shader.
  const shell=finish(0xe8e2d9);
  const slab=(m:Finish,at:Point,size:Point)=>room.add(m,new BoxGeometry(...size).translate(...at));
  slab(shell,[-5.8465,5.113,.708],[2.363,2.918,.096]);
  slab(shell,[-6.981,5.113,2.239],[.094,2.918,2.966]);
  slab(shell,[-5.7995,5.113,3.669],[2.269,2.918,.082]);
  slab(shell,[-5.7995,6.518,2.192],[2.269,.104,2.872]);
  slab(grout,[-5.7995,3.665,2.192],[2.269,.03,2.872]);
  for(let i=0;i<4;i++) for(let j=0;j<5;j++){
    room.box(tile,[-6.934+(i+.5)*2.269/4,3.68,.756+(j+.5)*2.872/5],[.564,.008,.571],.002);
    room.box(tile,[-6.925,3.684+(i+.5)*.56,.756+(j+.5)*2.872/5],[.018,.557,.571],.002);
  }
  // The tub sits against a vertical ceramic accent wall.
  for(let i=0;i<22;i++) for(let j=0;j<6;j++)
    room.box(i%5===2?jade:mist,[-6.934+(i+.5)*2.269/22,3.684+(j+.5)*.373,3.617],
      [.1005,.370,.021],.002);
  room.box(oak,[-5.802,5.946,3.586],[2.258,.05,.08]);
  // Rounded towel bench and low step with anti-slip strips.
  for(const z of [1.08,2.04])room.box(oak,[-6.711,3.939,z],[.34,.51,.059]);
  for(let i=0;i<6;i++)room.box(oak,[-6.874+i*.065,4.215,1.56],[.056,.049,1.098]);
  for(let i=0;i<3;i++)room.box(i===1?mist:linen,[-6.718,4.276+i*.072,1.39],[.322,.072,.491],.032);
  room.box(mist,[-5.051,3.785,2.181],[.429,.202,.331],.045);
  room.box(ivory,[-5.051,3.884,2.181],[.424,.022,.326],.01);
  for(let i=0;i<5;i++)room.box(jade,[-5.051,3.896,2.08+i*.05],[.358,.005,.015],.002);
  // Wall mixer, spout and shower products.
  room.box(steel,[-5.9,4.469,3.574],[.388,.095,.071],.028);
  room.add(steel,new TubeGeometry(new CatmullRomCurve3([
    new Vector3(-5.9,4.47,3.558),new Vector3(-5.9,4.49,3.26),
    new Vector3(-5.9,4.463,3.198),new Vector3(-5.9,4.402,3.19)]),32,.021,16));
  for(const x of [-6.028,-5.772])room.add(dark,new CylinderGeometry(.034,.034,.068,28).rotateX(Math.PI/2).translate(x,4.47,3.514));
  room.box(oak,[-5.04,4.694,3.505],[.592,.039,.20]);
  for(let i=0;i<3;i++){
    const x=-5.218+i*.155, h=.167+.053*(i%2);
    room.box([ivory,amber,jade][i]!,[x,4.714+h/2,3.5],[.105,h,.087],.028);
    room.box(dark,[x,4.733+h,3.5],[.042,.042,.04]);
    room.box(dark,[x+.016,4.758+h,3.5],[.074,.012,.021]);
  }
  room.finish();

  const tub=new Parts('Family_Bathtub',parent);
  // Superelliptic rings form a continuous foot, outer shell, rounded
  // rim and recessed basin. The water follows the actual inside contour.
  const signed=(n:number)=>Math.sign(n)*Math.pow(Math.abs(n),.67);
  const ring=(u:number,w:number,d:number,y:number):Point=>
    [cx+w*signed(Math.cos(u*2*Math.PI)),y,cz+d*signed(Math.sin(u*2*Math.PI))];
  const profile=[[.71,.302,floor],[.764,.337,3.708],[.803,.355,3.766],[.918,.43,4.222],
    [.924,.432,4.251],[.918,.428,4.269],[.903,.416,4.279],[.864,.381,4.279],
    [.843,.364,4.268],[.837,.358,4.246],[.782,.328,waterY],[.712,.28,3.887],
    [.664,.239,3.843],[.595,.19,3.832],[0,0,3.832]] as const;
  tub.surface(ivory,112,profile.length-1,(u,v)=>{
    const [w,d,y]=profile[Math.round(v*(profile.length-1))]!;
    return ring(u,w,d,y);
  },1,1,true);
  const water=finish(0x329ea7,.18);
  const clock=waterFinish(water);
  tub.surface(water,112,30,(u,v)=>ring(u,v*.784,v*.33,waterY+
    .004*Math.sin(23*v+Math.cos(u*Math.PI*6))*Math.sin(v*Math.PI)),1,1);
  tub.finish();
  const yellow=finish(0xffc31f,.32), orange=finish(0xec7621,.3), black=finish(0x202126,.19);
  function duck(x:number,z:number,size:number,angle:number){
    const toy=new Parts('Bath_Duck',tub.group);
    const oval=(m:Finish,c:Point,s:Point)=>toy.add(m,new SphereGeometry(1,28,18).scale(...s).translate(...c));
    oval(yellow,[0,.033,0],[.084,.068,.112]);
    oval(yellow,[0,.117,-.06],[.068,.068,.066]);
    oval(orange,[0,.107,-.129],[.048,.017,.039]);
    for(const side of [-1,1]){
      oval(black,[side*.042,.133,-.11],[.008,.009,.008]);
      oval(yellow,[side*.069,.045,.006],[.023,.035,.059]);
    }
    oval(yellow,[0,.07,.087],[.043,.032,.042]);
    toy.group.scale.setScalar(size);
    toy.group.position.set(x,waterY,z);
    toy.group.rotation.y=angle;
    toy.finish();
    return toy.group;
  }
  const toys=[duck(cx-.22,cz-.06,1.07,-.62),duck(cx+.21,cz+.056,.78,.71)];
  let t=0;
  return {
    connect(walker:WalkController){walker.replaceRoom(bathZone,bathObstacles());},
    update(dt:number){
      t+=dt;clock.value=t;
      toys.forEach((toy,i)=>{
        toy.position.y=waterY+.005*Math.sin(t*1.8+i*2);
        toy.rotation.z=.038*Math.sin(t*1.6+i*2);
      });
    }
  };
}
