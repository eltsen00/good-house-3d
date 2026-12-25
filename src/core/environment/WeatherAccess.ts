import { Box3, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Group, Object3D } from 'three';
import { forecourt } from './EntryGrade';
import { Trim, type Palette } from './Trim';
import type { Undo } from './InteriorParts';

// The three door tracks have separate solids and the collision export repeats
// their vertices. Apply the same vertical profile before building navigation.
const decks = [
  {left:-6.505,right:-.755,start:5.885,end:8.235,old:3.75,level:3.641},
  {left:.53,right:6.99,start:5.865,end:8.615,old:3.77,level:3.641},
  {left:-7.045,right:3.105,start:5.825,end:7.875,old:7.06,level:6.941}
];
const fall=.014;
export function gradeDecks(root:Object3D){
  const undo:Undo=[];
  if(!root.getObjectByName('Balcony_2F_East_Floor'))return;
  root.updateWorldMatrix(true,true);
  const v=new Vector3();
  root.traverse(o=>{
    if(!(o instanceof Mesh))return;
    const name=o.name+' '+o.parent?.name;
    const proxy=o.userData.walkSurface||/Walk/.test(name);
    if(!proxy&&!/Sill_Window|Balcony|FlowerBoxes_Floor|Planting_Floor|Rail_Floor/.test(name))return;
    const original=o.geometry,geo=original.clone(),pos=geo.getAttribute('position');
    const inv=o.matrixWorld.clone().invert();
    let changed=false;
    for(let i=0;i<pos.count;i++){
      v.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld);
      if(v.z<5.45)continue;
      const deck=decks.find(d=>v.x>d.left-.05&&v.x<d.right+.05&&v.z<d.end+.12&&
        v.y>d.old-.063&&v.y<d.old+1.72);
      if(!deck)continue;
      const inset=Math.max(0,deck.start-v.z);
      if(inset>.065&&!proxy&&!/Sill_Window|Door_Balcony/.test(name))continue;
      // No change to the soffit, lintel, or indoor oak. Limit track height.
      if(inset>.055)v.y=deck.level+.019+Math.max(0,v.y-deck.old);
      else v.y+=deck.level-deck.old-fall*Math.max(0,v.z-deck.start);
      v.applyMatrix4(inv);
      pos.setXYZ(i,v.x,v.y,v.z);
      changed=true;
    }
    if(!changed){geo.dispose();return;}
    geo.computeVertexNormals();geo.computeBoundingBox();geo.computeBoundingSphere();
    o.geometry=geo;
    undo.push(()=>{o.geometry=original;geo.dispose();});
  });
  return ()=>{for(const f of undo.reverse())f();};
}

export function weatherAccess(parent:Group,m:Palette,undo:Undo,blocks:Box3[]){
  const p=new Trim('GardenRoom',parent);
  const glass=new MeshStandardMaterial({name:'Sunroom glass',color:0x9fc7d2,transparent:true,
    opacity:.19,depthWrite:false,roughness:.24,metalness:.16});
  const water=new MeshStandardMaterial({color:0x85c7d4,roughness:.12,transparent:true,
    opacity:.72,depthWrite:false,emissive:0x29566a});
  undo.push(()=>{glass.dispose();water.dispose();});
  // Glazed reading room extends the existing roof as far as the sofa.
  // Leave the planting terrace accessible from the west aisle.
  p.strip(glass,5.39,9.736,2.1,3.94,.036,4.42);
  for(const x of [3.49,4.47,5.38,6.29,7.2]){
    p.strip(m.ink,x,9.676,2.07,.055,.083,4.34);
    p.strip(m.oak,x,9.626,2.07,.05,.018,4.34);
    p.strip(m.ink,x,8.295,4.15,.052,2.75,.064);
  }
  for(const z of [.06,1.42,2.78])p.strip(m.ink,7.2,8.295,z,.064,2.75,.055);
  p.strip(glass,7.2,8.295,2.1,.018,2.68,4.1);
  p.strip(glass,5.835,8.295,4.15,2.73,2.68,.018);
  for(const y of [7,8.03,8.12,9.655]){
    const rail=y<7.1||y>9;
    p.strip(rail?m.ink:m.linen,7.2,y,2.1,.057,rail?.083:.016,4.15);
    p.strip(rail?m.ink:m.linen,5.835,y,4.15,2.73,rail?.083:.016,.052);
  }
  p.strip(m.ink,3.98,9.655,4.15,.99,.083,.072);
  // The moving panel parks inside the fixed glazing. Keep its pull clear
  // of the chair backs and match the 980 mm travel in VillaDoors.
  const door=new Trim('Door_GardenRoom',parent);
  door.strip(glass,4.96,8.301,4.071,.93,2.572,.015);
  for(const side of [-1,1]){
    door.strip(m.ink,4.96+side*.472,8.301,4.071,.038,2.65,.044);
    door.strip(m.ink,4.96,8.301+side*1.31,4.071,.91,.035,.044);
    door.strip(m.linen,4.96,8.075+side*.045,4.071,.907,.016,.02);
    door.box(m.oak,[4.488,8.068,4.071+side*.047],[.034,.34,.056]);
  }
  door.finish();
  blocks.push(new Box3(new Vector3(7.17,6.94,.02),new Vector3(7.23,9.72,4.19)),
    new Box3(new Vector3(4.44,6.94,4.12),new Vector3(7.2,9.72,4.18)));
  // Anchor the house end above the glazing so the full opening stays clear.
  for(const x of [1.53,4.96]){
    const floor=forecourt-.01;
    p.strip(m.nut,x,(3.038+floor)/2,10.83,.074,3.038-floor,.074);
    blocks.push(new Box3(new Vector3(x-.04,floor,10.79),new Vector3(x+.04,3.04,10.87)));
    p.strip(m.ink,x,3.06,9.05,.09,.1,3.97);
    p.strip(m.ink,x,3.142,6.49,.09,.1,1.32);
  }
  for(let i=0;i<9;i++)p.strip(m.oak,3.245,3.145,7.16+i*.47,3.77,.065,.06);
  p.strip(glass,3.245,3.2,9.04,3.85,.042,4.05);
  function channel(x:number,y:number,z:number,w:number){
    p.strip(m.steel,x,y,z,w,.009,.111);
    for(let j=0;j<3;j++)p.strip(m.ink,x,y+.005,z+(j-1)*.03,w-.016,.003,.016);
    for(let i=.09;i<w;i+=.11)p.strip(m.steel,x-w/2+i,y+.007,z,.01,.003,.099);
  }
  channel(.036,.094,6.28,1.44);
  const flow=new Trim('BalconyRunoff',parent);
  flow.group.userData.pickable=false;
  for(const d of decks){
    const z=d.end-.32,y=d.level-(z-d.start)*fall;
    channel((d.left+d.right)/2,y+.004,z,d.right-d.left-.66);
    for(let i=0;i<23;i++){
      const dz=.76+(i*7%23)/23*(z-d.start-.98);
      flow.strip(water,d.left+.42+(d.right-d.left-.84)*i/22,y+dz*fall+.005,z-dz,.009,.003,.12+i%4*.024);
    }
  }
  p.finish();flow.finish();
  let offset=0;
  return (dt:number,rain:boolean)=>{
    flow.group.visible=rain;
    if(!rain)return;
    offset=(offset+dt*.42)%.68;
    flow.group.position.set(0,-offset*fall,offset);
  };
}
