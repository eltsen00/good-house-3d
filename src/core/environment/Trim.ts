import { BoxGeometry, CylinderGeometry, MeshStandardMaterial } from 'three';
import { Parts, type Finish, type Undo } from './InteriorParts';

export class Trim extends Parts {
  // Small rails, book pages and speaker perforations don't need bevels.
  strip(m:Finish,x:number,y:number,z:number,w:number,h:number,d:number){
    this.add(m,new BoxGeometry(w,h,d).translate(x,y,z));
  }
  dial(m:Finish,x:number,y:number,z:number,r:number,depth:number){
    this.add(m,new CylinderGeometry(r,r,depth,32).rotateX(Math.PI/2).translate(x,y,z));
  }
  disc(m:Finish,x:number,y:number,z:number,r:number,depth:number){
    this.add(m,new CylinderGeometry(r,r,depth,40).translate(x,y,z));
  }
}

export type Palette=ReturnType<typeof palette>;
export function palette(undo:Undo){
  function mat(color:number,metalness=0,roughness=.62){
    const m=new MeshStandardMaterial({color,metalness,roughness});
    undo.push(()=>m.dispose());
    return m;
  }
  return {brass:mat(0xc7a16b,.56,.31),ink:mat(0x222a30,.23,.48),oak:mat(0xab7047),
    nut:mat(0x67432f),enamel:mat(0xf4f2e9,.03,.22),linen:mat(0xe2d5bd),
    jade:mat(0x45766e,.13,.29),steel:mat(0x899394,.68,.25),rust:mat(0xad5939)};
}
