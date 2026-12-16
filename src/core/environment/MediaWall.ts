import { Box3, Mesh, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { WalkController } from '../navigation/WalkController';
import type { Parts, Finish, Undo } from './InteriorParts';

// The bedroom door parks at z=-.609. Reserve the depth of its track
// behind the right edge of the oak panel, not a passage behind the TV.
const face=-.451;
export const cabinetOffset=face+.044;
export const screenFront=face+.027+.100;

export function mountTV(root:Object3D, parts:Parts, oak:Finish, steel:Finish, undo:Undo) {
  const cabinet=root.getObjectByName('Family_Lounge_Console');
  const tv=root.getObjectByName('Family_Lounge_TV');
  const panel=root.getObjectByName('Family_Study')?.children.find(o=>o instanceof Mesh && o.material.name==='Smoked Oak');
  if(!cabinet || !tv || !(panel instanceof Mesh))return;

  // The study chair, coffee table and divider share a single mesh.
  const source=panel.geometry, geometry=source.clone(), pos=geometry.getAttribute('position');
  const inv=panel.matrixWorld.clone().invert(), point=new Vector3();
  for(let i=0;i<pos.count;i++){
    point.fromBufferAttribute(pos,i).applyMatrix4(panel.matrixWorld);
    if(point.z>.08 || point.x<2.58 || point.x>5.11)continue;
    point.z+=face-.0724;
    point.applyMatrix4(inv);
    pos.setXYZ(i,point.x,point.y,point.z);
  }
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  panel.geometry=geometry;
  undo.push(()=>{panel.geometry=source;geometry.dispose();});

  function move(o:Object3D,dz:number){
    const old=o.position.clone();
    o.getWorldPosition(point);
    point.z+=dz;
    o.position.copy(o.parent!.worldToLocal(point));
    o.updateMatrix();
    o.updateWorldMatrix(false,true);
    undo.push(()=>{o.position.copy(old);o.updateMatrix();});
  }
  move(cabinet,cabinetOffset);
  move(tv,screenFront-.486);
  parts.box(oak,[3.565,5.114,-.634],[1.95,2.92,.112],.002);
  parts.box(oak,[4.822,6.284,-.634],[.564,.58,.112],.002);
  for(const x of [3.51,4.19])parts.box(steel,[x,4.81,face+.0135],[.045,.607,.029],.003);
  return (walker:WalkController)=>{
    walker.replaceRoom(new Box3(new Vector3(2.58,3.649,-.06),new Vector3(5.11,6.58,.50)),[
      new Box3(new Vector3(2.589,3.654,-.69),new Vector3(5.103,6.574,face)),
      new Box3().setFromObject(cabinet,true),
      new Box3().setFromObject(tv,true),
    ]);
  };
}
