import {
  Color, DoubleSide, Group, InstancedMesh, Mesh, MeshLambertMaterial, Object3D, ShaderChunk,
} from 'three';
import { randomSequence, treeGeometry } from './TreeGrowth';
import { barkTexture, sprayTexture } from './TreeSurfaces';
import { refinePlanting } from './Planting';

// Place roots at the bases measured in the villa, preserving sightlines,
// footprint and the flowering specimen at the west end of the driveway.
const garden = [
  [-15,-4,10.2,.36,0x789750], [-12,-10,11.4,.39,0x568359],
  [-6,-11.8,10.8,.35,0x92ad53], [1,-12,11.7,.38,0x527f61],
  [8,-11,11.4,.35,0x789542], [14,-7,10.4,.40,0x629357],
  [15,-.9,7.3,.40,0x87a747], [-12.2,7.7,5.5,.45,0xffb3c4],
  [14.6,10,4.9,.42,0x8bab54], [-14,1,8.8,.4,0x517b44],
  [-10.2,2.6,5.1,.36,0x99b95c],
] as const;
const backdrop = [
  [-17,15.2],[-11.1,14.3],[-5.2,12.5],[.7,12],[6.6,14.6],[12.5,13.1],
] as const;

export function woodland() {
  const root = new Group();
  root.name = 'Core_Woodland';
  const rand = randomSequence(132);
  const restore: (()=>void)[] = [];
  const bark = new MeshLambertMaterial({map:barkTexture(),vertexColors:true});
  const leaves = new MeshLambertMaterial({
    // Single-sample canvas. Keep surviving leaf pixels opaque against the fog.
    map:sprayTexture(),vertexColors:true,alphaTest:.33,side:DoubleSide,
  });
  // Outdoors only the sun and hemisphere contribute. Keep the sun's real
  // shadow and use the same canopy normals on both sides of a spray.
  const outdoor = ShaderChunk.lights_fragment_begin
    .replaceAll('NUM_POINT_LIGHTS','0').replaceAll('NUM_SPOT_LIGHTS','0');
  for (const material of [leaves,bark]) {
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>',outdoor);
      if (material===leaves) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
          '#include <normal_fragment_begin>\n normal *= faceDirection;');
      }
    };
    material.customProgramCacheKey = () => material===bark ? 'woodland-bark' : 'woodland-leaves';
  }

  const shadows: Object3D[] = [];
  const tint = new Color();
  function specimen(x: number, z: number, height: number, spread: number, hue: number, index: number) {
    const g = treeGeometry(451+index*83,spread,hue,false,index===7);
    const tree = new Group();
    tree.name = 'Core_Tree_'+index;
    tree.position.set(x,-.045,z);
    tree.scale.setScalar(height);
    tree.rotation.y = rand()*Math.PI*2;
    for (const part of [new Mesh(g.branches,bark),new Mesh(g.leaves,leaves)]) {
      part.castShadow = part.receiveShadow = true;
      tree.add(part);
      restore.push(()=>part.geometry.dispose());
    }
    root.add(tree);
    const patch = new Object3D();
    patch.position.set(x,-.021,z);
    patch.scale.setScalar(height*spread*.28);
    shadows.push(patch);
  }

  function mount(house: Object3D) {
    restore.push(refinePlanting(house,root,bark));
    for (const name of ['Site_Tree_Canopies','Garden_Screen_Trees']) {
      const source = house.getObjectByName(name);
      if (!source) continue;
      const visible = source.visible;
      source.visible = false;
      restore.push(()=>{source.visible = visible;});
      if (name==='Site_Tree_Canopies') {
        garden.forEach(([x,z,h,r,c],i)=>specimen(x,z,h,r,c,i));
      } else {
        backdrop.forEach(([x,h],i)=>specimen(x,-14.4,h,.30+rand()*.07,i%2?0x658946:0x507951,i+11));
      }
    }
    // Vary silhouette as well as hue and size. Each distant species shares
    // a reduced branch network and two instanced draws across the valley.
    const species = [0x638354,0x8fa250,0x518157,0x729351,0x64806a];
    const groups = species.map(()=>[] as Object3D[]);
    for (let ring=0;ring<5;ring++) {
      const count = 32+ring*12;
      for (let j=0;j<count;j++) {
        const angle = (j+rand()*.84)*2*Math.PI/count;
        const radius = 25+ring*10+8*rand();
        const x = Math.sin(angle)*radius, z = Math.cos(angle)*radius;
        if (Math.abs(z-15.8)<5.9 || (z>8 && x>0 && radius<34)) continue;
        const pose = new Object3D();
        const h = (6.7+rand()*6.7)*(z>8 && ring===0 ? .67 : 1);
        pose.position.set(x,-.052,z);
        pose.scale.set(h*(.8+.38*rand()),h,h*(.8+.38*rand()));
        pose.rotation.y = rand()*Math.PI*2;
        groups[Math.floor(rand()*groups.length)]!.push(pose);
        const patch = new Object3D();
        patch.position.set(x,-.036,z);
        patch.scale.copy(pose.scale).multiplyScalar(.097);
        shadows.push(patch);
      }
    }
    groups.forEach((poses,i)=>{
      const g = treeGeometry(127+i*59,.26+i*.043,species[i]!,true);
      for (const batch of [new InstancedMesh(g.branches,bark,poses.length),new InstancedMesh(g.leaves,leaves,poses.length)]) {
        poses.forEach((pose,k)=>{
          pose.updateMatrix();
          batch.setMatrixAt(k,pose.matrix);
          batch.setColorAt(k,tint.setScalar(.78+.36*rand()));
        });
        root.add(batch);
        restore.push(()=>{batch.dispose();batch.geometry.dispose();});
      }
    });
  }
  return {root,mount,shadows,dispose(){
    for (const undo of restore) undo();
    for (const mat of [leaves,bark]) {mat.map?.dispose();mat.dispose();}
    root.clear();
    shadows.length = restore.length = 0;
  }};
}
