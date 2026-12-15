import { BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { BufferGeometry, Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Exported chamfers split vertices at every face and UV island. Blend only
// coincident normals within a bevel, weighting large flat faces more strongly.
// The UVs, colours, sharp right angles and original geometry are retained.
export function finishBevels(geometry: BufferGeometry) {
  const {position,normal} = geometry.attributes;
  const index = geometry.index;
  if (!position || !normal || !index) return;
  const weights = new Float32Array(position.count);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let k=0;k<index.count;k+=3) {
    const i=index.getX(k), j=index.getX(k+1), l=index.getX(k+2);
    a.fromBufferAttribute(position,i);
    b.fromBufferAttribute(position,j).sub(a);
    c.fromBufferAttribute(position,l).sub(a);
    const area = b.cross(c).length();
    for (const id of [i,j,l]) weights[id]=weights[id]!+area;
  }
  const groups = new Map<string,number[]>();
  for (let i=0;i<position.count;i++) {
    const key = position.getX(i)+','+position.getY(i)+','+position.getZ(i);
    let ids = groups.get(key);
    if (!ids) groups.set(key,ids=[]);
    ids.push(i);
  }
  const result = new BufferAttribute(new Float32Array(position.count*3),3);
  for (const ids of groups.values()) for (const i of ids) {
    a.fromBufferAttribute(normal,i);
    c.set(0,0,0);
    for (const j of ids) {
      b.fromBufferAttribute(normal,j);
      if (a.dot(b)>.51) c.addScaledVector(b,Math.sqrt(weights[j]!));
    }
    if (c.lengthSq()<1e-14) c.copy(a);
    c.normalize();
    result.setXYZ(i,c.x,c.y,c.z);
  }
  return result;
}

export function joinery(house: Object3D, parent: Group) {
  const undo: (()=>void)[] = [];
  const group = new Group();
  group.name = 'Core_ArchitecturalTrim';
  parent.add(group);
  const graphite = new MeshStandardMaterial({color:0x393d40,metalness:.55,roughness:.3});
  const brass = new MeshStandardMaterial({color:0xc19866,metalness:.68,roughness:.31});
  const timber = new MeshStandardMaterial({color:0x83583c,metalness:.03,roughness:.64});
  const batches = new Map<MeshStandardMaterial,BufferGeometry[]>();
  function beam(mat: MeshStandardMaterial,x:number,y:number,z:number,w:number,h:number,d:number) {
    let parts = batches.get(mat);
    if (!parts) batches.set(mat,parts=[]);
    const g = new RoundedBoxGeometry(w,h,d,1,Math.min(.005,w*.19,h*.19,d*.19));
    parts.push(g.translate(x,y,z));
  }
  // Dimensions in the same world coordinates as the villa's floor plates.
  // Folded drip edges turn back to the wall at both ends of each balcony.
  if (house.getObjectByName('Balcony_Returns')) {
    for (const [x,y,z,w] of [[-3.63,3.46,8.273,5.75],[3.76,3.46,8.662,6.46],[-1.97,6.77,7.922,10.15]] as const) {
      beam(graphite,x,y+.013,z,w+.025,.043,.045);
      beam(brass,x,y+.045,z+.016,w,.013,.015);
      for (const sign of [-1,1]) {
        beam(graphite,x+sign*(w/2-.009),y+.067,(z+5.91)/2,.042,.123,z-5.91);
        beam(graphite,x+sign*w/2,y+.013,(z+5.91)/2,.031,.043,z-5.91);
      }
      if (y<4) {
        const boards=Math.round(w/.18), pitch=(w-.066)/boards;
        for (let i=0;i<boards;i++) {
          beam(timber,x+pitch*(i+.5-boards/2),3.538,(z+5.79)/2,pitch-.005,.081,z-6.03);
        }
      }
    }
    // The second storey shell starts at 3.68 m over a 3.60 m slab.
    // Close this open seam behind the cladding on both sides and the rear.
    for (const sign of [-1,1]) {
      beam(graphite,sign*7.237,3.639,0,.19,.108,11.78);
      for (const y of [3.32,6.62]) {
        beam(graphite,sign*7.352,y+.026,0,.036,.058,11.8);
        beam(brass,sign*7.366,y+.069,0,.012,.013,11.8);
      }
    }
    beam(graphite,0,3.639,-5.777,14.62,.108,.194);
    // Recessed aluminium heads over the three window openings.
    for (const [x,y,width] of [[-3.72,6.50,5.77],[3.86,6.62,6.56],[-1.96,9.82,9.68],[4.65,3.11,5.25]] as const) {
      beam(graphite,x,y,5.944,width,.050,.143);
      beam(brass,x,y-.014,6.014,width-.035,.012,.01);
    }
    for (const [x,y] of [[-6.88,5.61],[-.36,5.61],[6.72,5.61],[-6.88,8.91],[-.36,8.91]] as const) {
      for (const sign of [-1,1]) beam(brass,x,y+sign*.225,6.051,.14,.024,.066);
    }
  }
  if (house.getObjectByName('Entry_Canopy')) {
    beam(graphite,.57,3.283,7.202,3.47,.114,.062);
    beam(brass,.57,3.262,7.234,3.42,.016,.009);
    for (let i=0;i<22;i++) beam(timber,-1.054+i*.154,3.232,6.58,.145,.026,1.17);
    for (const x of [-1.5,2.05]) {
      beam(graphite,x,1.63,6.129,.126,2.57,.058);
      for (const sign of [-1,1]) beam(brass,x,1.63+sign*1.27,6.15,.107,.026,.063);
    }
    for (const sign of [-1,1]) beam(graphite,-1.45,2.58+sign*.29,6.23,.103,.036,.335);
    for (const x of [-6.86,-1.24]) beam(graphite,x,1.48,5.976,.093,2.88,.09);
    beam(graphite,-4.05,2.928,5.986,5.72,.098,.127);
    beam(brass,-4.05,2.918,6.053,5.52,.012,.013);
    beam(graphite,-4.05,.137,5.949,5.54,.061,.026);
    beam(graphite,-.127,2.626,5.955,1.434,.068,.09);
    for (const x of [-.807,.553]) beam(graphite,x,1.34,5.953,.06,2.52,.09);
    beam(brass,-.127,.099,5.963,1.36,.014,.105);
  }
  for (const [mat,parts] of batches) {
    const geometry=mergeGeometries(parts);
    for (const part of parts) part.dispose();
    const mesh=new Mesh(geometry,mat);
    mesh.receiveShadow=mesh.castShadow=true;
    group.add(mesh);
    undo.push(()=>geometry.dispose());
  }
  batches.clear();
  const seen = new Set<BufferGeometry>();
  for (const name of ['Courtyard_Lounge','Loggia_Lounge','Roof_Terrace_Lounge','Kitchen_Millwork',
    'Living_MediaConsole','Living_Joinery','Living_CoffeeTable','Living_Sofa_Main_1','Family_Lounge_Sofa',
    'Dining_Table_Top','Dining_Seating','Entry_Joinery','Family_Lounge_Console','MultiFunction_Lounge_Sofa',
    'Balcony_Returns','Terrace_03_Rail','Window_LivingRoom_Frame','Window_FamilyRoom_Frame','Window_MasterSuite_Frame']) {
    house.getObjectByName(name)?.traverseVisible(node=>{
      if (!(node instanceof Mesh) || node.material.transparent || seen.has(node.geometry)) return;
      const geometry = node.geometry as BufferGeometry;
      seen.add(geometry);
      const normal = geometry.getAttribute('normal');
      const bevel = finishBevels(geometry);
      if (!bevel) return;
      geometry.setAttribute('normal',bevel);
      undo.push(()=>geometry.setAttribute('normal',normal));
    });
  }
  return ()=>{
    for (const f of undo) f();
    graphite.dispose(); brass.dispose(); timber.dispose();
    group.removeFromParent();
  };
}
