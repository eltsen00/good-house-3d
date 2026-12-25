import { Box3, BoxGeometry, Matrix4, Mesh, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three';
import type { Group, Object3D } from 'three';
import type { WalkController } from '../navigation/WalkController';
import { hide, type Undo } from './InteriorParts';
import { Trim, type Palette } from './Trim';

// The GLB exports the machines and cabinet under unrelated parents. Rotate
// both, including the tiled back, onto the bathroom's east wall.
export function relocateLaundry(root:Object3D,undo:Undo){
  const bank=root.getObjectByName('Laundry_Bank'), pair=root.getObjectByName('Washer_Bath');
  if(!bank||!pair)return;
  // This ramp is a separate solid above the continuous oak. The graded
  // track and the walk proxy still carry the player across the threshold.
  const sill=root.getObjectByName('Sill_Window_MasterSuite');
  if(sill)hide(sill,undo);
  const west=root.getObjectByName('Hall_West_3'), landing=root.getObjectByName('Hall_Landing_3');
  if(west instanceof Mesh && landing instanceof Mesh){
    const edge=new Box3().setFromObject(west,true).max.x;
    const gap=new Box3().setFromObject(landing,true).min.x-edge;
    if(gap>0 && gap<.025){
      const geo=west.geometry,copy=geo.clone(),pos=copy.getAttribute('position');
      const point=new Vector3(),inv=west.matrixWorld.clone().invert();
      for(let i=0;i<pos.count;i++){
        point.fromBufferAttribute(pos,i).applyMatrix4(west.matrixWorld);
        if(point.x<edge-.03)continue;
        point.x+=gap;point.applyMatrix4(inv);
        pos.setXYZ(i,point.x,point.y,point.z);
      }
      copy.computeBoundingBox();copy.computeBoundingSphere();
      west.geometry=copy;
      undo.push(()=>{west.geometry=geo;copy.dispose();});
    }
  }
  const move=new Matrix4().makeTranslation(-4.12,0,2.73)
    .multiply(new Matrix4().makeRotationY(-Math.PI/2))
    .multiply(new Matrix4().makeTranslation(3.09,0,-4.015));
  for(const item of [bank,pair])item.traverse(o=>{
    if(!(o instanceof Mesh))return;
    const geo=o.geometry;
    const local=o.matrixWorld.clone().invert().multiply(move).multiply(o.matrixWorld);
    const copy=geo.clone().applyMatrix4(local);
    o.geometry=copy;
    undo.push(()=>{o.geometry=geo;copy.dispose();});
  });
  const old=new Box3(new Vector3(-4.19,6.94,3.18),new Vector3(-1.985,9.84,4.025));
  return (walker:WalkController)=>walker.replaceRoom(old,[old.clone().applyMatrix4(move)]);
}

export function diningControls(parent:Group,m:Palette,signal:MeshStandardMaterial,undo:Undo){
  // Place two independent hit targets on the dining side of the partition.
  const lit=m.linen.clone();
  lit.emissive.setHex(0xffbd65);
  undo.push(()=>lit.dispose());
  const rocker=new Trim('DiningRocker',parent);
  rocker.group.userData.deviceKey='Light_Dining';
  rocker.box(m.nut,[-2.62,1.29,-.022],[.165,.178,.031],.012);
  rocker.box(m.enamel,[-2.62,1.29,-.047],[.14,.151,.022],.011);
  rocker.strip(lit,-2.62,1.327,-.06,.062,.008,.006);
  rocker.finish();
  const call=new Trim('DinnerBell',parent);
  call.box(m.nut,[-2.9,1.29,-.022],[.165,.178,.031],.012);
  call.dial(m.brass,-2.9,1.29,-.046,.067,.022);
  call.dial(m.ink,-2.9,1.29,-.058,.054,.005);
  call.dial(signal,-2.9,1.29,-.064,.046,.01);
  // Engraved cloche icon. The surrounding brass rim stands proud.
  call.add(m.nut,new TorusGeometry(.023,.0028,6,24,Math.PI).translate(-2.9,1.284,-.071));
  call.strip(m.nut,-2.9,1.28,-.071,.057,.004,.004);
  call.dial(m.nut,-2.9,1.31,-.071,.004,.005);
  call.finish();
  return lit;
}

export function readingFittings(parent:Group,m:Palette,undo:Undo){
  const opal=new MeshStandardMaterial({name:'Reading opal',color:0xf5e9d4,emissive:0xffdeb3,roughness:.64});
  undo.push(()=>opal.dispose());
  // Both emitters have matching positions in VillaLighting's room shader.
  const ceiling=new Trim('Light_Reading',parent);
  ceiling.disc(m.ink,5.37,9.878,-2.45,.42,.09);
  ceiling.disc(m.brass,5.37,9.818,-2.45,.447,.042);
  ceiling.disc(opal,5.37,9.768,-2.45,.427,.065);
  ceiling.disc(m.brass,5.37,9.735,-2.45,.103,.012);
  ceiling.finish();
  const bar=new Trim('SunroomBar',parent);
  bar.group.userData.deviceKey='Light_Reading';
  bar.box(m.ink,[5.38,9.587,2.22],[.102,.084,1.67]);
  bar.box(opal,[5.38,9.535,2.22],[.079,.024,1.64]);
  bar.finish();
  // The west wall has an unfilled 1.34 m doorway backed by the next
  // bedroom. Seal the opening flush with the rest of the plaster.
  const niche=new Trim('ReadingWall',parent);
  niche.strip(m.linen,3.335,8.108,-3.94,.27,2.343,1.35);
  niche.strip(m.nut,3.491,7.01,-3.94,.044,.114,1.43);
  for(let i=0;i<17;i++)niche.strip(m.oak,3.487,8.385,-4.62+i*.085,.035,2.64,.069);
  for(const z of [-4.68,-3.20])niche.strip(m.nut,3.487,8.385,z,.039,2.64,.055);
  // A shallow clock on the closed recess leaves the passage clear.
  const face=new Trim('ReadingClock',niche.group);
  face.group.position.set(3.527,8.68,-3.94);
  face.group.rotation.y=Math.PI/2;
  face.dial(m.nut,0,0,0,.299,.055);
  face.dial(m.brass,0,0,.03,.29,.012);
  face.dial(m.linen,0,0,.039,.277,.008);
  for(let i=0;i<60;i++){
    const t=i*Math.PI/30;
    const len=i%5===0?.039:.014;
    face.add(m.nut,new BoxGeometry(i%5===0?.011:.004,len,.004).translate(0,.262-len/2,.045).rotateZ(t));
  }
  face.dial(m.brass,0,0,.061,.018,.014);
  face.finish();
  const hands=[.148,.217].map((len,i)=>{
    const hand=new Trim('ReadingHand'+i,face.group);
    hand.strip(m.ink,0,len*.43,.05+i*.005,i?.009:.016,len,.004);
    hand.finish();
    return hand.group;
  });
  niche.finish();
  return (level:number,hour:number)=>{
    opal.emissiveIntensity=level*2.75;
    hands[0]!.rotation.z=-hour*Math.PI/6;
    hands[1]!.rotation.z=-hour*Math.PI*2;
  };
}
