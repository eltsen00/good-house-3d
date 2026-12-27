import { BoxGeometry, CylinderGeometry, Mesh, MeshStandardMaterial } from 'three';
import type { Group, Object3D } from 'three';
import { bathCeilings, fixedEmitters, prepStrip } from '../../modules/character/FixtureLayout';
import { hide, omitParts, Parts } from './InteriorParts';
import type { Finish, Point, Undo } from './InteriorParts';

// World-space dimensions measured against the shipped villa's slab undersides.
// Keep the original device nodes and materials for picking and scene presets.
export function installFixtures(root: Object3D, parent: Group, undo: Undo) {
  const bronze = new MeshStandardMaterial({ color:0x50443c, metalness:.49, roughness:.36 });
  const brass = new MeshStandardMaterial({ color:0xc29a63, metalness:.65, roughness:.32 });
  undo.push(()=>{bronze.dispose(); brass.dispose();});
  function mount(name:string, key?:string) {
    const p = new Parts('Mount_'+name,parent);
    p.group.userData.fixtureHardware = true;
    if (key) p.group.userData.deviceKey = key;
    return p;
  }
  function disc(p:Parts, mat:Finish, x:number, z:number, bottom:number, top:number, rx:number, rz=rx) {
    p.add(mat,new CylinderGeometry(1,1,top-bottom,rx>.4?80:40)
      .scale(rx,1,rz).translate(x,(top+bottom)/2,z));
  }
  function relocate(key:string, centre:Point, size:Point) {
    const mesh = root.getObjectByName(key);
    if (!(mesh instanceof Mesh)) return;
    const previous = mesh.geometry;
    const shape = new BoxGeometry(...size).translate(...centre).applyMatrix4(mesh.matrixWorld.clone().invert());
    mesh.geometry = shape;
    undo.push(()=>{mesh.geometry=previous; shape.dispose();});
  }

  // Move the strips off the moving garage shutter and out of the timber screen.
  const porch = mount('Porch');
  for (const [side,x,face] of [['L',-1.07,5.95],['R',1.90,6.155]] as const) {
    const depth = side==='L' ? .015 : .016;
    porch.box(bronze,[x,1.63,face+depth/2],[.10,2.58,depth],.004);
    for (const sign of [-1,1]) {
      porch.box(brass,[x,1.63+sign*1.27,face+depth+.025],[.087,.020,.052],.003);
    }
    relocate('Light_Entry_Vertical_'+side,[x,1.63,face+depth+.025],[.075,2.52,.05]);
  }
  porch.box(bronze,[.06,3.204,6.45],[.67,.03,.246]);
  relocate('Light_Porch',[.06,3.169,6.45],[.60,.04,.18]);
  porch.finish();

  function linear(key:string,x:number,z:number,top:number,ceiling:number,length:number) {
    const p = mount(key,key);
    p.box(bronze,[x,top+.017,z],[length+.04,.034,.077]);
    for (const sign of [-1,1]) {
      p.box(brass,[x+sign*(length/2+.009),top-.016,z],[.018,.045,.062],.003);
      const u=x+sign*length*.38;
      disc(p,brass,u,z,top+.034,ceiling-.022,.013);
      disc(p,bronze,u,z,ceiling-.022,ceiling,.057);
    }
    return p;
  }
  const [kx,,kz]=fixedEmitters.kitchen;
  const kitchen=linear('Light_Kitchen',kx,kz,3.218,3.32,2.55);
  const strip=root.getObjectByName('Light_Kitchen');
  if (strip instanceof Mesh && strip.material instanceof MeshStandardMaterial) {
    const [x,y,z] = prepStrip.centre;
    kitchen.box(bronze,[x,y+.014,z],[.062,.012,prepStrip.length+.03],.003);
    kitchen.box(strip.material,[x,y,z],[.04,.016,prepStrip.length],.003);
  }
  kitchen.finish();
  linear('Light_MultiFunction',.6,1.68,9.68,9.92,2.30).finish();

  const living=mount('Living','Light_LivingRoom');
  const [x,,z]=fixedEmitters.living;
  disc(living,bronze,x,z,3.298,3.32,.867,.65);
  disc(living,brass,x,z,3.224,3.298,.592,.358);
  // The two cove diffusers used to extend through the transverse end boards.
  root.getObjectByName('Living_Joinery')?.traverse(node=>{
    if (!(node instanceof Mesh) || node.material.name!=='Bedroom opal') return;
    if (omitParts(node,undo,b=>b.min.y>3.16 && b.max.z-b.min.z>6)) {
      for (const u of [2.51,6.458]) {
        living.box(node.material,[u,3.181,2.5455],[.034,.027,5.705],.003);
      }
    }
  });
  living.finish();
  const dining=mount('Dining','Light_Dining');
  for (const u of [-5.557,-3.947]) {
    disc(dining,bronze,u,-1.391,3.29,3.32,.071);
    disc(dining,brass,u,-1.391,3.26,3.29,.024);
  }
  dining.finish();

  const service=mount('Ground');
  for (const u of [-5.54,-2.896]) service.box(bronze,[u,3.2995,3.057],[.267,.041,2.87]);
  for (const depth of [1.699,3.31,4.93]) {
    disc(service,brass,-.026,depth,3.167,3.18,.109);
    disc(service,bronze,-.026,depth,3.304,3.32,.083);
  }
  service.finish();

  for (const floor of [2,3]) {
    const offset=(floor-2)*3.3;
    const group=mount('Gallery_'+floor);
    // The second-floor study partitions start at z=.66. The old row at
    // .624 cut through three wall heads. Centre the whole row in the clear aisle.
    const depth=floor===2 ? .23 : .624;
    root.getObjectByName('Gallery_'+floor)?.traverse(node=>{
      if (!(node instanceof Mesh) || node.material.name!=='Bedroom opal') return;
      if(floor===2) {
        hide(node,undo);
        for(const x of [-6.2,-4.5,-2.85,.74,2.327])
          disc(group,node.material,x,depth,6.5045,6.5935,.111);
      } else if(!omitParts(node,undo,b=>b.min.x > -1.3 && b.max.x < -.98))return;
      // Only the centre light sits beneath the lowered beam.
      disc(group,node.material,-1.15,depth,6.5045+offset,6.542+offset,.111);
    });
    for (const u of [-6.2,-4.5,-2.85,.74,2.327]) {
      disc(group,brass,u,depth,6.5934+offset,6.62+offset,.118);
    }
    group.finish();
  }
  const baths=mount('Bathrooms');
  for (const lamp of bathCeilings) {
    const slab=lamp.y<4 ? 3.254 : lamp.y<7 ? 6.62 : 9.92;
    lamp.z.forEach((depth,i) => disc(baths,bronze,
      i && 'secondX' in lamp ? lamp.secondX : lamp.x,depth,lamp.y+.1425,slab,.084));
  }
  baths.finish();
}
