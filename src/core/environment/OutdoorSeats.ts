import {
  Box3, CatmullRomCurve3, CylinderGeometry, LatheGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import type { Group, Object3D } from 'three';
import type { WalkController } from '../navigation/WalkController';
import type { Finish, Point } from './InteriorParts';
import { forecourt, patioSeatX, patioSeatZ } from './EntryGrade';
import { Trim, type Palette } from './Trim';

function cup(p:Trim,m:Palette,x:number,y:number,z:number){
  p.disc(m.jade,x,y+.004,z,.071,.008);
  const profile=[[0,0],[.028,0],[.041,.02],[.046,.063],[.042,.063],[.037,.023],[0,.01]];
  p.add(m.enamel,new LatheGeometry(profile.map(([r,h])=>new Vector2(r,h)),32).translate(x,y+.008,z));
  p.disc(m.nut,x,y+.06,z,.04,.001);
  p.add(m.enamel,new TorusGeometry(.019,.004,8,24).translate(x+.046,y+.044,z));
}

function pipe(p:Trim,m:Finish,points:Point[],radius:number,closed=false){
  const curve=new CatmullRomCurve3(points.map(a=>new Vector3(...a)),closed);
  p.add(m,new TubeGeometry(curve,closed?48:24,radius,7,closed));
}

// Water can drain through the slats and the woven backs. The three
// exported seating sets share the same layout and collision footprints.
function outdoorSet(parent:Group,m:Palette,name:string,x:number,y:number,z:number){
  const p=new Trim(name==='Courtyard_Lounge'?name:'Outdoor_'+name,parent);
  if(name!=='Courtyard_Lounge')p.group.userData.deviceKey=name;
  p.group.position.set(x,y,z);
  function bench(cx:number,cz:number,width:number,dir:number){
    const half=width/2;
    const back=(i:number,t:number):Point=>[cx+half*i,.38+.475*t,
      cz-dir*(.325-.108*i*i+.082*t)];
    for(const side of [-1,1]){
      const dx=cx+side*(half-.04);
      for(const end of [-1,1]){
        const at=cz+end*.267;
        p.add(m.ink,new CylinderGeometry(.023,.015,.393,12).rotateZ(side*.097)
          .rotateX(-end*.1).translate(dx,.195,at));
        p.disc(m.steel,dx+side*.019,.013,at+end*.019,.016,.018);
      }
      p.strip(m.ink,dx,.369,cz,.036,.047,.687);
      p.box(m.nut,[dx,.606,cz],[.067,.043,.681],.019);
      for(const end of [-1,1])p.disc(m.ink,dx,.492,cz+end*.262,.013,.228);
      for(let i=0;i<11;i++)p.disc(m.oak,dx,.493,cz+(i-5)*.046,.006,.208);
      const path=Array.from({length:13},(_,k)=>back(.955*side,k/12));
      pipe(p,m.nut,path,.021);
    }
    for(let j=0;j<10;j++)
      p.box(j%3===1?m.nut:m.oak,[cx,.409,cz+(j-4.5)*.066],[width-.065,.038,.057],.008);
    for(const t of [0,1])pipe(p,m.nut,Array.from({length:21},(_,i)=>back((i-10)*.096,t)),.023);
    // Over-under cane work follows the curve of the back rail.
    const count=Math.floor(width/.035);
    for(let i=1;i<count;i++){
      const u=(2*i/count-1)*.95;
      const line=Array.from({length:13},(_,j)=>{
        const a=back(u,j/12);
        a[2]+=((j+i)%2?1:-1)*.005;
        return a;
      });
      p.add(m.oak,new TubeGeometry(new CatmullRomCurve3(line.map(a=>new Vector3(...a))),18,.006,5));
    }
    for(let i=1;i<12;i++)pipe(p,i%4===0?m.jade:m.nut,
      Array.from({length:15},(_,j)=>back((j/7-1)*.956,i/12)),.006);
  }
  bench(0,-1.16,2.31,1);
  for(const d of [-1,1])bench(d*.81,1.174,.766,-1);
  for(const a of [-1,1])for(const b of [-1,1])p.disc(m.ink,a*.418,.198,b*.166,.02,.396);
  p.box(m.nut,[0,.39,0],[1.04,.065,.49],.024);
  p.box(m.linen,[0,.428,0],[1.112,.036,.552],.017);
  for(const s of [-1,1])cup(p,m,s*.262,.446,s*.075);
  p.finish();
}

export function balconyFurniture(root:Object3D,parent:Group,m:Palette,undo:(()=>void)[]=[]){
  for(const [name,x,y,z] of [['Courtyard_Lounge',patioSeatX,forecourt,patioSeatZ],
    ['Loggia_Lounge',5.43,6.95,2.23],['Roof_Terrace_Lounge',5.36,10.218,-2.76]] as const){
    const stock=root.getObjectByName(name);
    if(!stock)continue;
    const visible=stock.visible;
    stock.visible=false;
    undo.push(()=>{stock.visible=visible;});
    outdoorSet(parent,m,name,x,y,z);
  }
  if(!root.getObjectByName('Balcony_2F_East_Floor'))return;
  const floor=3.627, cx=5.08, cz=6.89;
  const pieces=new Trim('BalconyTea',parent);
  pieces.group.position.set(cx,floor,cz);
  pieces.disc(m.ink,0,.014,0,.204,.028);
  pieces.disc(m.ink,0,.294,0,.033,.564);
  pieces.disc(m.nut,0,.58,0,.307,.044);
  pieces.disc(m.linen,0,.604,0,.292,.009);
  for(const side of [-1,1]){
    cup(pieces,m,.123*side,.609,.065*side);
    const seat=new Trim('CaneChair',pieces.group);
    seat.group.position.set(side*.723,0,0);
    seat.group.rotation.y=-side*1.08;
    for(const s of [-1,1])for(const k of [-1,1]){
      seat.add(m.ink,new CylinderGeometry(.015,.011,.411,12).rotateZ(-s*.12)
        .rotateX(k*.12).translate(-s*.189,.202,-k*.189));
    }
    seat.disc(m.nut,0,.393,0,.305,.044);
    seat.add(m.jade,new TorusGeometry(.28,.014,8,48).rotateX(Math.PI/2).translate(0,.422,0));
    for(let i=-5;i<=5;i++){
      const span=2*Math.sqrt(.285**2-(i*.05)**2);
      seat.box(m.oak,[0,.424,i*.05],[span,.026,.041],.007);
    }
    const frame=(t:number,y:number):Point=>{
      const a=t*1.86, radius=.28+.044*y;
      return [radius*Math.sin(a),.402+y*(.272+.161*Math.cos(a)),-radius*Math.cos(a)];
    };
    for(let i=-16;i<=16;i++){
      const t=i/16;
      const from=new Vector3(...frame(t,0)),to=new Vector3(...frame(t,1));
      const rod=new CylinderGeometry(.007,.007,from.distanceTo(to),7);
      const axis=to.clone().sub(from).normalize();
      rod.rotateX(Math.acos(axis.y)).rotateY(Math.atan2(axis.x,axis.z));
      seat.add(m.oak,rod.translate(...from.lerp(to,.5).toArray()));
    }
    for(const y of [.32,.39,.46,.53,.6,.67,.74,.81,.88,1]){
      const line=Array.from({length:21},(_,i)=>frame(i/10-1,y));
      pipe(seat,y===1?m.nut:m.linen,line,y===1?.022:.005);
    }
    seat.finish();
  }
  pieces.finish();
  return (walker:WalkController)=>walker.replaceRoom(new Box3(),[-.723,0,.723].map(dx=>
    new Box3(new Vector3(cx+dx-.309,floor,cz-.309),new Vector3(cx+dx+.309,floor+(dx?.85:.61),cz+.309))));
}
