import { Box3, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Group,Object3D } from 'three';
import { hide, Parts } from './InteriorParts';
import type { Undo } from './InteriorParts';

// Build in the parked pose and then reparent to the animated leaf. Handles
// stay outside the static obstacle bounds and follow both slides and swings.
export function fitHardware(root:Object3D, group:Group, key:string, panel:Object3D, shift:number, undo:Undo){
  const balcony=key.startsWith('Door_Balcony_'), entry=key==='Entry_Door';
  const garage=key==='Door_Garage_Internal';
  const trim=entry?root.getObjectByName('Entry_Detail'):
    panel.children.find(o=>o instanceof Mesh && o.material.name==='Champagne trim');
  if(!(trim instanceof Mesh) && !garage)return;
  const wood=panel.children.find(o=>o instanceof Mesh && /Oak/.test(o.material.name));
  if(!entry && !balcony && !garage && !wood)return;
  const surface=new Box3().setFromObject(wood??panel);
  const centre=surface.getCenter(new Vector3());
  const grip=new Parts('Pull_'+key,group);
  const bronze=new MeshStandardMaterial({color:0xc09963,metalness:.68,roughness:.32});
  const graphite=new MeshStandardMaterial({color:0x373330,metalness:.42,roughness:.54});
  if(trim instanceof Mesh){
    hide(trim,undo);
    for(const mat of [bronze,graphite]){
      mat.onBeforeCompile=trim.material.onBeforeCompile;
      mat.customProgramCacheKey=trim.material.customProgramCacheKey;
    }
  }
  // Local +Z points away from the door. Both feet overlap the face by
  // one millimetre, with the rail meeting their ends.
  function pull(x:number,y:number,z:number,yaw:number,h:number,depth:number){
    const face=new Parts('MountedPull',grip.group);
    face.group.position.set(x,y,z);
    face.group.rotation.y=yaw;
    for(const sign of [-1,1]){
      const v=sign*(h/2-.033);
      face.box(bronze,[0,v,.003],[.034,.042,.008],.003);
      face.box(bronze,[0,v,depth/2],[.017,.021,depth],.003);
    }
    face.box(bronze,[0,0,depth],[.023,h,.022],.007);
    face.finish();
  }
  if(entry){
    // This is a solid oak slab. The decorative overlay shares the fixed
    // south-window reflection, which cannot follow the rotating door.
    const overlay=group.getObjectByName('Entry_Door_Glass');
    if(overlay) hide(overlay,undo);
    const face=surface.max.x;
    // Set the brass into the wood instead of leaving a gap behind the rails.
    for(const y of [.185,2.555])grip.box(bronze,[face+.003,y,5.233],[.008,.015,1.036],.002);
    for(let i=0;i<7;i++)grip.box(bronze,[face+.002,1.37,4.723+i*.17],[.006,2.36,.011],.002);
    pull(face,1.36,4.649,Math.PI/2,.64,.071);
    pull(surface.min.x,1.36,4.649,-Math.PI/2,.64,.071);
  }else if(balcony && trim){
    const pivot=new Box3().setFromObject(trim).getCenter(new Vector3());
    // Original pulls sat on air beside the stile. Centre on its 36 mm face.
    pull(pivot.x+Math.sign(shift)*.052,pivot.y,5.69,Math.PI,.294,.052);
  }else if(garage){
    pull(surface.max.x,surface.min.y+1.05,surface.max.z-.117,Math.PI/2,.232,.042);
  }else if(key.startsWith('Door_Bath_') && trim){
    const pivot=new Box3().setFromObject(trim).getCenter(new Vector3());
    const front=key==='Door_Bath_Senior';
    pull(pivot.x,pivot.y,front?surface.max.z:surface.min.z,front?0:Math.PI,.241,.048);
  }else{
    // A 960 mm exported panel was narrower than its 1030 mm jamb.
    // Finish the ends with stiles so light cannot leak at the closed stop.
    const edge=new MeshStandardMaterial({color:0x70503b,roughness:.56});
    edge.onBeforeCompile=bronze.onBeforeCompile;
    edge.customProgramCacheKey=bronze.customProgramCacheKey;
    undo.push(()=>edge.dispose());
    const h=surface.max.y-surface.min.y,w=surface.max.x-surface.min.x;
    for(const s of [-1,1])grip.box(edge,[centre.x+s*(w/2+.026),centre.y,centre.z],[.054,h,.046],.002);
    grip.box(edge,[centre.x,surface.max.y+.024,centre.z],[w+.106,.05,.046],.002);
    // Low profile finger plates clear the wall behind a parked slider.
    const x=centre.x+Math.sign(shift)*((surface.max.x-surface.min.x)/2-.098);
    for(const s of [-1,1]){
      const z=s>0?surface.max.z:surface.min.z;
      grip.box(bronze,[x,centre.y-.055,z+s*.003],[.049,.262,.008],.004);
      grip.box(graphite,[x,centre.y-.055,z+s*.007],[.034,.231,.002],.001);
      grip.box(bronze,[x+s*.015,centre.y-.055,z+s*.01],[.007,.232,.009],.002);
    }
  }
  grip.finish();
  const stiles=key.startsWith('Door_Bedroom_');
  grip.group.position.copy(group.position).negate();
  undo.push(()=>{
    grip.group.removeFromParent();
    grip.group.traverse(o=>{if(o instanceof Mesh)o.geometry.dispose();});
    bronze.dispose();graphite.dispose();
  });
  return stiles;
}
