import { Box3, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Group, Object3D } from 'three';
import type { WalkController } from '../navigation/WalkController';
import { hide, Parts, type Undo } from './InteriorParts';

export function readingEntrance(root:Object3D,parent:Group,undo:Undo){
  const stock=root.getObjectByName('Window_SkyLounge');
  if(!stock)return;
  hide(stock,undo);
  // The sofa backs onto the glazing. Keep a fixed pane directly behind
  // it, with open passages on both sides aligned to the outside aisles.
  const frame=new Parts('Reading_Glazing',parent);
  frame.group.userData.deviceKey=stock.name;
  const bronze=new MeshStandardMaterial({color:0x966540,metalness:.42,roughness:.43});
  const pane=new MeshStandardMaterial({name:'Reading glass',color:0x70a9b3,transparent:true,
    opacity:.21,metalness:.22,roughness:.16,depthWrite:false});
  const frost=new MeshStandardMaterial({color:0xe0efeb,transparent:true,opacity:.73,depthWrite:false});
  undo.push(()=>{bronze.dispose();pane.dispose();frost.dispose();});
  for(const x of [4.441,6.395])frame.box(bronze,[x,8.373,-.023],[.062,2.90,.086]);
  for(const y of [6.966,9.779])frame.box(bronze,[5.418,y,-.023],[1.90,.076,.079]);
  frame.box(pane,[5.418,8.372,-.023],[1.892,2.737,.017]);
  for(const side of [-1,1]){
    const z=-.023+side*.010;
    for(let j=0;j<2;j++)frame.box(frost,[5.418,8.143+j*.114,z],[1.88,.013,.002],.0006);
    for(let j=-9;j<=9;j++)frame.box(frost,[5.418+j*.095,8.2,z],[.053,.043,.002],.0007);
  }
  frame.finish();
  // A long planter pinched the east aisle against the end of the sofa.
  // Rotate that box, soil and the original leaf clusters together before
  // VillaLandscape builds its denser foliage from those vertices.
  const v=new Vector3();
  for(const group of ['FlowerBoxes_Floor_03','Planting_Floor_03']){
    root.getObjectByName(group)?.traverse(o=>{
      if(!(o instanceof Mesh))return;
      const old=o.geometry,geo=old.clone(),pos=geo.getAttribute('position');
      const inv=o.matrixWorld.clone().invert();
      for(let i=0;i<pos.count;i++){
        v.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld);
        if(v.x<5.9 || v.z<.94 || v.z>3.48)continue;
        v.set(5.19+v.z-2.18,v.y,5.43-(v.x-6.79)).applyMatrix4(inv);
        pos.setXYZ(i,v.x,v.y,v.z);
      }
      geo.computeVertexNormals();geo.computeBoundingBox();geo.computeBoundingSphere();
      o.geometry=geo;
      undo.push(()=>{o.geometry=old;geo.dispose();});
    });
  }
  return (walker:WalkController)=>{
    walker.replaceRoom(
      new Box3(new Vector3(6.54,6.94,1.51),new Vector3(7.04,7.46,2.85)),
      [new Box3(new Vector3(4.525,6.95,5.19),new Vector3(5.855,7.454,5.67))]);
    walker.replaceRoom(
      new Box3(new Vector3(3.44,6.91,-.065),new Vector3(7.378,9.83,.017)),
      [new Box3(new Vector3(4.41,6.918,-.066),new Vector3(6.426,9.823,.02))]);
  };
}
