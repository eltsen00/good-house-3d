import { Box3, Matrix4, Mesh, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { WalkController } from '../navigation/WalkController';
import { omitParts } from './InteriorParts';
import type { Parts, Finish, Undo } from './InteriorParts';

// Both bedroom doors slide along the plaster face. Their open ends
// reach x=2.371 and x=4.561 including trim.
const face=-.69;
export const tvX=3.466;
export const cabinetOffset=face+.044;
export const screenFront=face+.027+.100;

export function mountTV(root:Object3D, parts:Parts, steel:Finish, undo:Undo) {
  const cabinet=root.getObjectByName('Family_Lounge_Console');
  const tv=root.getObjectByName('Family_Lounge_TV');
  const panel=root.getObjectByName('Family_Study')?.children.find(o=>o instanceof Mesh && o.material.name==='Smoked Oak');
  if(!cabinet || !tv || !(panel instanceof Mesh))return;
  // Keep the chair and coffee table batched in the same GLB mesh.
  omitParts(panel,undo,b=>b.max.z<.08 && b.min.x>2.58 && b.max.x<5.11);

  // The export ends the plaster at either side of the bedroom partition.
  // Extend its outer face over the 12 cm reveal, retaining the existing UVs.
  const wall=root.getObjectByName('Bedroom_2F_B_Suite')?.children.find(o=>
    o instanceof Mesh && o.material.name==='Mineral and woven finishes');
  if(wall instanceof Mesh){
    const original=wall.geometry,geo=original.clone(),pos=geo.getAttribute('position');
    const inverse=wall.matrixWorld.clone().invert(),v=new Vector3();
    for(let i=0;i<pos.count;i++){
      v.fromBufferAttribute(pos,i).applyMatrix4(wall.matrixWorld);
      if(Math.abs(v.x-3.44)>.006 || v.z<-.795 || v.z>-.685)continue;
      v.x+=.125;
      v.applyMatrix4(inverse);
      pos.setXYZ(i,v.x,v.y,v.z);
    }
    geo.computeBoundingBox();geo.computeBoundingSphere();
    wall.geometry=geo;
    undo.push(()=>{wall.geometry=original;geo.dispose();});
  }

  function move(o:Object3D,dz:number,sx=1){
    const before=o.matrix.clone(), parent=o.parent!.matrixWorld;
    const world=new Matrix4().makeTranslation(tvX,0,dz)
      .multiply(new Matrix4().makeScale(sx,1,1)).multiply(new Matrix4().makeTranslation(-3.85,0,0));
    o.applyMatrix4(parent.clone().invert().multiply(world).multiply(parent));
    o.updateWorldMatrix(false,true);
    undo.push(()=>{o.matrix.copy(before).decompose(o.position,o.quaternion,o.scale);});
  }
  move(cabinet,cabinetOffset,2.02/2.35);
  move(tv,screenFront-.486);
  for(const x of [tvX-.34,tvX+.34])parts.box(steel,[x,4.81,face+.0135],[.045,.607,.029],.003);
  return (walker:WalkController)=>{
    walker.replaceRoom(new Box3(new Vector3(2.58,3.649,-.06),new Vector3(5.11,6.58,.50)),[
      new Box3().setFromObject(cabinet,true),new Box3().setFromObject(tv,true),
    ]);
  };
}
