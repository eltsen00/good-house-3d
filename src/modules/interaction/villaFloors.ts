import type { InjectionKey } from 'vue';
import type { HouseViewer } from '../../core/HouseViewer';
import type { PresetCameraId } from '../../types/houseState';

export const mapViewer: InjectionKey<() => HouseViewer | null> = Symbol('villa-map');
export type Position = { x:number; y:number; z:number; angle:number; mode:'walk'|'third'|'orbit' };
export type Box = [number,number,number,number]; // x-min, z-min, x-max, z-max, in metres
export interface Room {
  id:string; name:string; short:string; bounds:Box;
  point:[number,number]; kind:'room'|'hall'|'open'|'stairs'|'wet';
  preset?:PresetCameraId;
}
export interface Level {
  label:string; base:number; title:string; rooms:Room[];
  // Wall openings, stored separately from functional zones (e.g. dining and kitchen).
  openings:Box[];
  // Dashed boundaries divide open areas, not structural walls.
  zones:Box[];
}
function room(id:string,name:string,bounds:Box,kind:Room['kind']='room',short=name,
              point:[number,number]=[(bounds[0]+bounds[2])/2,(bounds[1]+bounds[3])/2],preset?:PresetCameraId):Room {
  return {id,name,bounds,kind,point,short,preset};
}
const stair=(n:number)=>room('stairs'+n,n===4?'楼梯间':'楼梯',[-2.4,-5.9,0,n===4?.05:-1.09],'stairs','梯');
export const levels:Level[]=[
  {label:'1F',base:0,title:'长辈起居与餐厨',rooms:[
    stair(1),room('kitchen','厨房',[-7.35,-5.9,-2.4,-2.47],'room','厨房',undefined,'kitchen'),
    room('dining','餐厅',[-7.35,-2.47,-2.4,0]),room('garage','车库',[-7.35,0,-1.36,5.9]),
    room('bath1','公卫',[0,-5.9,2.2,-2.48],'wet','卫'),
    room('lobby','前室',[0,-2.48,2.2,-.75],'hall','厅'),
    room('senior','老人房',[2.2,-5.9,7.35,-.75]),
    room('living','客厅',[1.65,-.75,7.35,5.9],'room','客厅',undefined,'living'),
    room('entry','玄关',[-1.36,0,1.65,5.9],'hall','玄关',[.1,3.66]),
    room('hall1','过厅',[-2.4,-1.09,1.65,0],'hall','',[-1.18,-.54]),
    room('yard','庭院',[-19,-16,19,16],'open','庭院',[0,10.5]),
  ],openings:[[-.81,5.9,.58,5.9],[-6.89,5.9,-1.21,5.9],[-1.36,1.11,-1.36,2.1],
    [.89,-2.48,1.94,-2.48],[.37,-.75,1.69,-.75],[-2.25,-1.09,-.14,-1.09]],
    zones:[[-7.35,-2.47,-2.4,-2.47],[-2.4,-1.09,-2.4,0],[2.2,-2.48,2.2,-.75],
      [-1.36,0,1.65,0],[1.65,0,1.65,5.9]]},
  {label:'2F',base:3.6,title:'卧室与家庭厅',rooms:[
    stair(2),room('west','西卧',[-7.35,-5.9,-2.4,-.41]),
    room('middle','中卧',[0,-5.9,3.48,-.63]),room('east','东卧',[3.48,-5.9,7.35,-.63]),
    room('bath2','家庭浴室',[-7.35,.57,-2.4,3.72],'wet','浴室'),
    room('study2','学习区',[-7.35,3.72,-2.4,5.9],'room','学习'),
    room('family','家庭厅',[-2.4,.57,7.35,5.9]),
    room('westDeck','西阳台',[-6.5,5.9,-.76,8.24],'open'),
    room('eastDeck','东阳台',[.53,5.9,6.99,8.62],'open'),
    room('hall2','走廊',[-7.35,-1.09,7.35,.57],'hall','',[-1.16,-.17]),
  ],openings:[[-3.71,-.41,-2.59,-.41],[.25,-.63,1.37,-.63],[5.56,-.63,6.68,-.63],
    [-4.61,.57,-3.59,.57],[-2.77,5.9,-1.65,5.9],[2.37,5.9,3.74,5.9],[-2.25,-1.09,-.14,-1.09]],
    zones:[[-2.4,3.72,-2.4,5.9],[-2.4,.57,7.35,.57]]},
  {label:'3F',base:6.9,title:'学生卧室与阳光书房',rooms:[
    stair(3),room('master','男孩房',[-7.35,-5.9,-2.4,.16],'room','男孩房',undefined,'bedroom'),
    room('guest','女孩房',[0,-5.9,3.24,-.52]),room('study3','阳光书房',[3.24,-5.9,7.35,4.15],'room','书房'),
    room('terrace','东露台',[3.24,4.15,7.35,5.9],'open','露台'),
    room('bath3','卫生间',[-7.35,1.16,-4.2,4.17],'wet','卫'),
    room('laundry','洗衣区',[-4.2,1.16,-2.89,4.17],'wet','洗'),
    room('fitness','健身区',[-7.35,4.17,-2.89,5.9],'room','健身',[-3.81,4.96]),
    room('lounge','休闲厅',[-2.89,.16,3.24,5.9],'room','休闲厅',[.77,3.1]),
    room('southDeck','南阳台',[-7.04,5.9,3.11,7.88],'open'),
    room('hall3','过厅',[-7.35,-1.09,3.24,5.9],'hall','',[-3,.68]),
  ],openings:[[-3.71,.16,-2.59,.16],[.25,-.52,1.37,-.52],[-6.84,1.16,-5.81,1.16],
    [3.24,1.58,3.24,2.84],[3.38,.08,4.41,.08],[6.43,.08,7.24,.08],[3.49,4.15,4.44,4.15],[-2.72,5.9,-1.35,5.9],[-2.25,-1.09,-.14,-1.09]],
    zones:[[-2.89,.16,3.24,.16],[-2.89,1.16,-2.89,4.17],[-4.2,1.16,-2.89,1.16],[-4.2,4.17,-2.89,4.17]]},
  {label:'RF',base:10.2,title:'光伏与屋顶花园',rooms:[
    stair(4),room('solar','光伏阵列',[-6.95,.48,-.71,4.13],'room','光伏',undefined,'roof'),
    room('roofDeck','休憩平台',[3.47,-5.9,7.35,.44],'open','平台'),
    room('roofWest','西侧屋面',[-7.35,-5.9,-2.4,.48],'open','西区'),
    room('roof','屋顶步道',[-7.35,-5.9,7.35,5.9],'hall','步道',[1.44,1.8]),
  ],openings:[[-1.16,.05,.02,.05]],zones:[[-2.4,-5.9,-2.4,.48],[-7.35,.48,-2.4,.48],[3.47,-5.9,3.47,.44],[3.47,.44,7.35,.44]]},
];

// Use foot height, not eye height. Keep the intermediate landing on the
// current level until the visitor commits to the second flight.
export function levelAt(y:number,previous?:number) {
  let index=0;
  for(let i=1;i<levels.length;i++){
    const mid=(levels[i-1]!.base+levels[i]!.base)/2;
    const margin=previous===undefined?0:previous>=i?-.23:.23;
    if(y>=mid+margin) index=i;
  }
  return index;
}
export function roomAt(index:number,x:number,z:number) {
  return levels[index]?.rooms.find(({bounds:[x1,z1,x2,z2]})=>x>=x1&&x<=x2&&z>=z1&&z<=z2);
}
// Door thresholds are wider than the localisation error. After entering a
// bath, retain its sensor until both feet are clear of the doorway.
export function sensorZone(p:Position,previous?:string){
  if(p.mode==='orbit')return;
  const floor=levelAt(p.y);
  const room=roomAt(floor,p.x,p.z);
  if(previous==='bath'+(floor+1) && room?.kind==='hall'){
    const [x,z,right,end]=levels[floor]!.rooms.find(r=>r.id===previous)!.bounds;
    if(p.x>=x && p.x<=right && p.z>=z-.2 && p.z<=end+.2)return previous;
  }
  return room?.id;
}
export function track(p:Position,previous?:number) {
  const outdoor=p.mode==='orbit' && (Math.abs(p.x)>7.55||p.z< -6.1||p.z>8.7);
  const index=outdoor?(p.y>14?3:0):levelAt(p.y,previous);
  const room=outdoor?undefined:roomAt(index,p.x,p.z);
  const name=room?.name??(outdoor?(index===3?'屋顶全景':'室外视角'):index===0?'庭院':'室外');
  return {index,room,name};
}
