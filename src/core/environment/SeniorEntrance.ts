import { Box3, Mesh, Vector3 } from 'three';
import type { BufferGeometry, Object3D } from 'three';
import type { WalkController } from '../navigation/WalkController';
import { hide, type Undo } from './InteriorParts';

const extra = .20;
export const seniorSlide = -1.028-extra;

// The old vestibule made the bedroom accessible only through two
// perpendicular sliders. Keep the bathroom independent of the bedroom.
export function seniorEntrance(root:Object3D, walker:WalkController, undo:Undo) {
  const suite = root.getObjectByName('Bedroom_1F_Senior_Suite');
  const door = root.getObjectByName('Door_Bedroom_1F_Senior');
  if (!suite || !door) return;
  for (const key of ['Door_Senior_Suite','Vestibule_Senior']) {
    const node = root.getObjectByName(key);
    if (node) hide(node,undo);
  }
  const p = new Vector3();
  function reshape(node:Object3D, move:(point:Vector3)=>number) {
    node.traverse(o=>{
      if (!(o instanceof Mesh)) return;
      const source:BufferGeometry=o.geometry, original=source.getAttribute('position');
      const local=o.matrixWorld.clone().invert();
      let copy:BufferGeometry|undefined;
      for(let i=0;i<original.count;i++){
        p.fromBufferAttribute(original,i).applyMatrix4(o.matrixWorld);
        const dx=move(p);
        if (!dx) continue;
        copy??=source.clone();
        p.x+=dx;
        p.applyMatrix4(local);
        copy.getAttribute('position').setXYZ(i,p.x,p.y,p.z);
      }
      if (!copy) return;
      copy.computeBoundingBox();
      copy.computeBoundingSphere();
      o.geometry=copy;
      undo.push(()=>{o.geometry=source;copy.dispose();});
    });
  }
  // Move only the right reveal and its trim in the combined bedroom mesh.
  reshape(suite,v=>v.x>1.40 && v.x<1.49 && v.z>-.94 && v.z<-.78 ? extra : 0);
  reshape(door,v=>v.x>2 ? extra*2 : extra);
  const back=root.getObjectByName('Living_Backdrop');
  if(back)reshape(back,v=>v.x<2.5 ? .46 : 0);

  const zone=(x:number,z:number,X:number,Z:number)=>
    new Box3(new Vector3(x,.04,z),new Vector3(X,3.26,Z));
  walker.replaceRoom(zone(2,-3.23,2.16,-.90),[]);
  // Remove the original parked leaf and the old jamb from the baked mesh.
  // Leave the ceiling, floor, slats and adjoining bath wall intact.
  walker.replaceRoom(zone(.374,-.94,7.04,-.71),[
    zone(.384,-.928,.446,-.792),zone(1.414+extra,-.928,1.476+extra,-.792),
    zone(1.445+extra,-.91,7.028,-.81),
    new Box3(new Vector3(.384,2.339,-.928),new Vector3(1.476+extra,3.254,-.792)),
  ]);
}
