import {
  BoxGeometry, Group, Mesh, TorusGeometry,
} from 'three';
import type { Object3D } from 'three';
import { Trim, palette, type Palette } from './Trim';
import { type Undo } from './InteriorParts';
import { instruments, vanityHardware } from './Fixtures';
import { balconyFurniture } from './OutdoorSeats';

// Surveyed front faces of the fitted cabinets. The two narrower bedrooms
// have their headboards on the east wall, so their drawers face west.
const rooms=[
  ['1F_Senior',0,2.756,.837,3,-1.537,2.492,4.948,-4.796,false],
  ['2F_A',3.6,-6.963,.813,3,-1.198,-5.713,-3.387,-4.856,false],
  ['2F_B',3.6,1.755,.799,2,-1.417,-4.248,-2.072,2.676,true],
  ['2F_C',3.6,3.662,.774,2,-1.417,4.017,6.103,-4.856,false],
  ['3F_Master',6.9,-6.963,.813,3,-.627,-6.003,-3.237,-4.866,false],
  ['3F_Guest',6.9,1.516,.799,2,-1.307,-4.358,-2.062,2.436,true],
] as const;

function bedrooms(root:Object3D,parent:Group,m:Palette){
  for(const [key,y,left,pitch,count,z,a,b,face,side] of rooms){
    if(!root.getObjectByName('Bedroom_'+key+'_Suite'))continue;
    const p=new Trim('Wardrobe_'+key,parent);
    p.group.position.set(left,y,z);
    const w=pitch-.015;
    for(let i=0;i<count;i++){
      const x=i*pitch+w/2;
      for(const sign of [-1,1]){
        p.strip(m.linen,x+sign*(w/2-.029),1.095,-.004,.044,1.97,.014);
        p.strip(m.oak,x+sign*(w/2-.057),1.095,-.003,.004,1.869,.009);
        p.strip(m.linen,x,1.095+sign*.959,-.005,w-.096,.05,.014);
        p.strip(m.oak,x,1.095+sign*.934,-.004,w-.11,.004,.01);
        p.box(m.brass,[x+w/2-.111,1.054+sign*.249,-.013],[.041,.048,.026],.005);
      }
      p.strip(m.nut,x,2.121,-.004,w-.052,.008,.012);
      p.box(m.brass,[x,2.171,-.013],[.143,.013,.029],.004);
    }
    p.strip(m.nut,(count*pitch-.015)/2,2.504,.013,count*pitch+.008,.028,.074);
    p.finish();
    for(const u of [a,b]){
      const drawer=new Trim('Bedside_'+key,parent);
      drawer.group.position.set(side?face:u,y+.511,side?u:face);
      if(side)drawer.group.rotation.y=-Math.PI/2;
      for(const sign of [-1,1]){
        drawer.strip(m.oak,0,sign*.08,.001,.483,.007,.005);
        drawer.strip(m.oak,sign*.238,0,.001,.007,.158,.005);
        drawer.box(m.brass,[sign*.044,0,.008],[.016,.025,.019],.004);
      }
      for(let j=-7;j<=7;j++)drawer.strip(m.nut,j*.024,-.289,-.089,.009,.303,.02);
      // The clock stands next to the lamp, on the near corner of the top.
      if(u===a){
        const x=.173;
        drawer.dial(m.jade,x,.209,-.075,.069,.059);
        drawer.dial(m.linen,x,.209,-.044,.061,.005);
        drawer.add(m.brass,new TorusGeometry(.062,.003,6,48).translate(x,.209,-.041));
        for(let i=0;i<12;i++)drawer.add(m.nut,new BoxGeometry(.002,.009,.001)
          .translate(0,.05,0).rotateZ(i*Math.PI/6).translate(x,.209,-.04));
        for(const angle of [-1.04,.94])drawer.add(m.ink,new BoxGeometry(.003,.041,.002)
          .translate(0,.019,0).rotateZ(angle).translate(x,.209,-.038));
        drawer.box(m.brass,[x,.141,-.078],[.082,.014,.047]);
      }
      drawer.finish();
    }
  }
}

function television(parent:Group,m:Palette){
  const p=new Trim('Living_MediaConsole',parent);
  for(const i of [0,1,2,3]){
    const x=3.296+i*.7;
    if(i===0||i===3){
      for(let j=-13;j<=13;j++)p.strip(m.nut,x+j*.024,.393,-.016,.009,.331,.013);
    }else{
      p.strip(m.nut,x,.501,-.018,.304,.024,.011);
      p.box(m.brass,[x,.495,-.005],[.289,.009,.022],.003);
    }
  }
  p.strip(m.brass,4.346,.589,-.05,2.818,.006,.012);
  // Soundbar grille, receiver, and a recessed IR window.
  for(let j=-3;j<=3;j++)p.strip(m.steel,4.346,.905+j*.008,-.358,1.316,.001,.002);
  p.box(m.ink,[4.346,.905,-.355],[.124,.041,.009]);
  for(const sign of [-1,1])p.dial(m.brass,4.346+sign*.041,.906,-.349,.004,.003);
  p.box(m.ink,[5.22,.621,-.225],[.246,.05,.163],.018);
  p.strip(m.steel,5.22,.623,-.143,.202,.004,.004);
  p.dial(m.jade,5.30,.614,-.142,.003,.002);
  p.finish();
}

export function roomFinishes(root:Object3D,parent:Group,undo:Undo){
  const m=palette(undo);
  bedrooms(root,parent,m);
  if(root.getObjectByName('Living_MediaConsole'))television(parent,m);
  if(root.getObjectByName('Bedroom_2F_B_Suite'))instruments(parent,m,undo);
  vanityHardware(root,parent,m,undo);
  const connect=balconyFurniture(root,parent,m,undo);
  const desk=root.getObjectByName('Study_Desk_2F');
  if(desk instanceof Mesh)for(const mat of Object.values(m))mat.onBeforeCompile=desk.material.onBeforeCompile;
  return connect;
}
