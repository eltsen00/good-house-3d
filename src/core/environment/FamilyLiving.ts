import { forecourt } from './EntryGrade';
import { treadmill } from './Treadmill';
import { toilets } from './Toilets';
import { headwalls, printArt } from './BedroomDesign';
import type { bindings } from './Books';
import { Box3, LatheGeometry, Vector2, PlaneGeometry, CatmullRomCurve3, CylinderGeometry, Mesh, MeshStandardMaterial, SphereGeometry,
  TorusGeometry, TubeGeometry, Vector3 } from 'three';
import type { Group, Object3D } from 'three';
import type { VillaDevices } from '../../modules/interaction/VillaDevices';
import type { HouseState } from '../../types/houseState';
import { lightLevel } from '../../store/lightingPolicy';
import type { WalkController } from '../navigation/WalkController';
import { omitParts, type Undo } from './InteriorParts';
import { Trim, palette, type Palette } from './Trim';
import { diningControls, readingFittings, relocateLaundry } from './HouseFitout';
import { weatherAccess } from './WeatherAccess';

function children(p:Trim,m:Palette,glow:MeshStandardMaterial,blocks:Box3[]){
  const cx=-4.96, cz=-2.21;
  p.box(m.oak,[cx,3.884,cz],[1.298,.094,.705],.037);
  p.box(m.linen,[cx,3.978,cz],[1.206,.108,.629],.046);
  p.box(m.jade,[cx-.44,4.054,cz],[.267,.063,.41],.03);
  for(const s of [-1,1]){
    p.box(m.oak,[cx+s*.634,4.064,cz],[.048,.79,.708],.024);
    for(const t of [-1,1])p.disc(m.nut,cx+s*.565,3.75,cz+t*.269,.033,.192);
    p.box(m.oak,[cx,4.423,cz+s*.333],[1.26,.055,.051],.024);
    for(let j=-8;j<=8;j++)p.strip(m.enamel,cx+j*.071,4.15,cz+s*.333,.022,.5,.023);
  }
  blocks.push(new Box3(new Vector3(cx-.66,3.654,cz-.36),new Vector3(cx+.66,4.46,cz+.36)));
  // Diffuser follows the same dimmed bedroom circuit as the ceiling.
  p.disc(m.oak,cx+.637,4.471,cz,.065,.026);
  p.add(glow,new SphereGeometry(.071,22,14).translate(cx+.637,4.54,cz));
  for(const s of [-1,1])p.add(glow,new SphereGeometry(.026,14,9).scale(.7,1.65,.72)
    .translate(cx+.637+s*.03,4.614,cz));
  // Soft bins in the east bedroom, against the foot of the wardrobe.
  p.box(m.oak,[4.49,3.87,-1.662],[1.156,.436,.339],.034);
  for(let i=-1;i<=1;i++){
    const x=4.49+i*.36;
    p.box([m.rust,m.linen,m.jade][i+1]!,[x,3.87,-1.846],[.335,.34,.066],.025);
    p.box(m.nut,[x,3.972,-1.883],[.102,.025,.012],.005);
  }
  p.disc(m.jade,4.58,3.684,-2.454,.572,.028);
  p.add(m.linen,new TorusGeometry(.509,.006,6,48).rotateX(Math.PI/2).translate(4.58,3.698,-2.454));
  for(let i=0;i<5;i++)p.disc([m.jade,m.linen,m.rust,m.brass,m.nut][i]!,4.24,4.11+i*.044,-1.69,.114-.016*i,.044);
  for(let j=0;j<3;j++)p.box([m.rust,m.linen,m.jade][j]!,[4.71+j*.115,4.144,-1.691],[.108,.11,.104],.014);
  blocks.push(new Box3(new Vector3(3.91,3.654,-1.89),new Vector3(5.07,4.32,-1.49)));
}

function study(parent:Group,m:Palette,science:boolean,undo:Undo,book?:ReturnType<typeof bindings>){
  // Reuse the furnished desks. Local +Z faces the chair.
  const p=new Trim(science?'AstronomyDesk':'ArtDesk',parent);
  if(science){p.group.position.set(-6.377,7.735,-3.514);p.group.rotation.y=Math.PI/2;}
  else p.group.position.set(1.894,7.735,-4.937);
  const x=science?.14:-.10;
  const lamp=m.enamel.clone();
  lamp.onBeforeCompile=m.enamel.onBeforeCompile;
  lamp.emissive.set(0xffd393);
  undo.push(()=>lamp.dispose());
  const lx=science?-.41:.21;
  p.disc(m.jade,lx,.015,-.073,.063,.03);
  p.disc(m.brass,lx,.205,-.073,.009,.37);
  p.strip(m.brass,lx,.386,.001,.018,.018,.16);
  p.add(m.jade,new CylinderGeometry(.044,.09,.091,24).translate(lx,.337,.08));
  p.disc(lamp,lx,.289,.08,.079,.009);
  p.strip(m.nut,x,.014,-.233,.724,.028,.077);
  let edge=x-.314;
  if(book)for(let j=0;j<13;j++){
    const h=.161+(j*17%59)*.001,w=.028+(j*11%16)*.001;
    book(p,j+(science?16:33),edge,.028,-.117+j%4*.003,w,h,.137,j===12?.09:0);
    edge+=w+.002;
  }
  p.strip(m.brass,edge+.008,.091,-.198,.007,.128,.103);
  p.strip(m.brass,edge-.019,.031,-.198,.059,.005,.103);
  for(const s of [-1,1])p.strip(m.nut,x+s*.345,.16,-.239,.023,.32,.055);
  p.strip(m.oak,x,.324,-.212,.726,.032,.157);
  if(science){
    p.disc(m.brass,x+.157,.354,-.211,.072,.028);
    p.disc(m.brass,x+.157,.397,-.211,.009,.072);
    p.add(m.jade,new SphereGeometry(.095,24,14).translate(x+.157,.512,-.211));
    // Tabletop telescope with a three leg stand, objective and eyepiece.
    const axis=new Vector3(.76,.52,-.37).normalize(),pivot=new Vector3(.077,.205,.124);
    const rod=(a:Vector3,b:Vector3,r:number,mat:MeshStandardMaterial)=>{
      const dir=b.clone().sub(a);
      const tube=new CylinderGeometry(r,r,dir.length(),16);
      tube.rotateZ(-Math.acos(dir.y/dir.length())).rotateY(-Math.atan2(dir.z,dir.x));
      p.add(mat,tube.translate(...a.clone().lerp(b,.5).toArray()));
    };
    for(let i=0;i<3;i++){
      const t=i*Math.PI*2/3;
      rod(new Vector3(.077+.096*Math.sin(t),.004,.124+.096*Math.cos(t)),pivot,.006,m.brass);
    }
    const at=(s:number)=>pivot.clone().addScaledVector(axis,s);
    rod(at(-.11),at(.17),.036,m.enamel);rod(at(-.17),at(-.11),.014,m.ink);
    rod(at(-.074),at(-.052),.038,m.brass);rod(at(.142),at(.193),.041,m.ink);
    rod(at(.193),at(.196),.034,m.jade);
    p.add(m.brass,new TorusGeometry(.111,.006,7,40).rotateX(1.13).rotateZ(.35).translate(x+.157,.512,-.211));
    for(let i=0;i<3;i++)p.add([m.rust,m.brass,m.linen][i]!,new SphereGeometry(.029+i*.01,16,10).translate(x-.255+i*.104,.369+i*.01,-.212));
  }else{
    p.box(m.nut,[x,.47,-.216],[.329,.26,.024]);
    if(typeof document!=='undefined')
      p.add(printArt('bouquet',undo,m.oak),new PlaneGeometry(.299,.23).translate(x,.47,-.203));
    // Paint wells and a botanical study on the existing open sketchbook.
    p.box(m.enamel,[.34,.012,.106],[.165,.022,.168],.011);
    for(let i=0;i<6;i++){
      const colour=[m.jade,m.brass,m.rust,m.ink,m.nut,m.oak][i]!;
      p.disc(colour,.304+i%2*.069,.024,.052+Math.floor(i/2)*.055,.021,.004);
    }
    if(typeof document!=='undefined')p.add(printArt('bouquet',undo,m.oak),
      new PlaneGeometry(.285,.202).rotateX(-Math.PI/2).translate(0,.043,.082));
    for(let i=0;i<12;i++)p.add(m.brass,new TorusGeometry(.013,.002,6,16)
      .rotateY(Math.PI/2).translate(-.198,.042,-.053+i*.023));
    pencilCup(p,m,x-.256,.341,-.21);

  }
  p.finish();
  return lamp;
}

function pencilCup(p:Trim,m:Palette,x:number,y:number,z:number){
  p.add(m.jade,new LatheGeometry([[0,0],[.039,0],[.046,.008],[.048,.096],
    [.046,.104],[.041,.104],[.039,.011],[0,.011]].map(([r,h])=>new Vector2(r,h)),40)
    .translate(x,y,z));
  for(const [r,h] of [[.045,.104],[.046,.013]] as const)
    p.add(m.brass,new TorusGeometry(r,.0016,6,40).rotateX(Math.PI/2).translate(x,y+h,z));
  p.disc(m.ink,x,y+.012,z,.038,.002);
  for(let j=0;j<7;j++){
    const a=j*2*Math.PI/7,h=.147+(j*17%43)*.001,tilt=.104+.024*(j%4);
    const mat=[m.jade,m.rust,m.brass,m.enamel,m.nut,m.oak,m.ink][j]!;
    function shaft(material:MeshStandardMaterial,lo:number,hi:number,mid:number,len:number){
      p.add(material,new CylinderGeometry(hi,lo,len,8).translate(0,mid,0)
        .rotateZ(-tilt).translate(.017,0,0).rotateY(a).translate(x,y+.013,z));
    }
    shaft(mat,.005,.005,h/2,h);
    shaft(m.oak,.005,.0015,h+.007,.014);
    shaft(mat,.0015,.0003,h+.016,.004);
  }
}

function westDesk(root:Object3D,parent:Group,m:Palette,undo:Undo){
  const desk=root.getObjectByName('Bedroom_2F_A_Suite');
  if(!desk)return;
  desk.traverse(o=>{
    if(o instanceof Mesh)omitParts(o,undo,b=>b.min.x> -6.49&&b.max.x< -6.33&&
      b.min.y>4.43&&b.max.y<4.81&&b.min.z> -3.09&&b.max.z< -2.93);
  });
  const cup=new Trim('WestDeskPencils',parent);
  pencilCup(cup,m,-6.408,4.435,-3.01);
  cup.finish();
}

function plumbing(p:Trim,m:Palette){
  // A low hand shower uses the existing tub mixer, leaving the care aisle free.
  p.disc(m.steel,-6.31,4.965,3.54,.017,.932);
  for(const y of [4.522,5.413])p.dial(m.steel,-6.31,y,3.566,.032,.099);
  p.disc(m.ink,-6.31,5.257,3.469,.022,.228);
  p.dial(m.steel,-6.31,5.21,3.507,.031,.098);
  p.dial(m.steel,-6.31,5.419,3.467,.081,.039);
  p.dial(m.ink,-6.31,5.419,3.443,.071,.01);
  for(let j=0;j<14;j++)p.dial(m.enamel,-6.31+Math.cos(j*.449)*.055,5.419+Math.sin(j*.449)*.055,3.436,.004,.006);
  p.add(m.steel,new TubeGeometry(new CatmullRomCurve3([
    new Vector3(-6.31,5.16,3.469),new Vector3(-6.416,4.599,3.386),
    new Vector3(-6.248,4.29,3.317),new Vector3(-6.056,4.432,3.56)]),32,.012,8));

}

function rack(parent:Group,m:Palette,blocks:Box3[],key:string,x:number,y:number,z:number){
  const p=new Trim(key,parent);
  p.group.position.set(x,y,z);
  for(const side of [-1,1]){
    p.strip(m.ink,side*.63,.57,0,.033,1.14,.033);
    p.box(m.ink,[side*.63,.019,.13],[.065,.038,.424]);
    p.dial(m.brass,side*.63,1.131,0,.038,.048);
  }
  p.strip(m.oak,0,1.13,0,1.22,.035,.035);
  const wing=new Trim('Rails',p.group);
  wing.group.position.set(0,1.124,.035);
  for(const s of [-1,1])wing.strip(m.steel,.59*s,0,.248,.026,.026,.5);
  for(let i=1;i<=5;i++)wing.strip(i===5?m.oak:m.steel,0,0,i*.097,1.2,.019,.018);
  p.finish();wing.finish();
  blocks.push(new Box3(new Vector3(x-.665,y,z-.08),new Vector3(x+.665,y+1.16,z+.55)));
  let amount=0;
  wing.group.rotation.x=Math.PI/2;
  return (dt:number,d?:VillaDevices)=>{
    const goal=d?.open[key]?1:0;
    if(amount===goal)return;
    amount+=Math.sign(goal-amount)*Math.min(dt*2.6,Math.abs(goal-amount));
    wing.group.rotation.x=(1-amount*amount*(3-2*amount))*Math.PI/2;
  };
}

export function familyLiving(root:Object3D,parent:Group,undo:Undo,devices?:VillaDevices,book?:ReturnType<typeof bindings>){
  if(!root.getObjectByName('Bedroom_1F_Senior_Suite'))return;
  const m=palette(undo),blocks:Box3[]=[];
  const glow=new MeshStandardMaterial({color:0xffe6bb,emissive:0xffad55});
  const locator=new MeshStandardMaterial({color:0x67bfad,emissive:0xffbf79});
  undo.push(()=>locator.dispose());
  const signal=new MeshStandardMaterial({color:0xe9a560,emissive:0xff9b30,emissiveIntensity:0});
  undo.push(()=>{glow.dispose();signal.dispose();});
  const desk=root.getObjectByName('Study_Desk_2F');
  if(desk instanceof Mesh)for(const mat of [...Object.values(m),glow,signal])mat.onBeforeCompile=desk.material.onBeforeCompile;
  headwalls(root,parent,m,undo);
  const rain=weatherAccess(parent,m,undo,blocks);
  const p=new Trim('FamilyFixtures',parent);
  children(p,m,glow,blocks);
  root.getObjectByName('Bedroom_3F_Master_Suite')?.traverse(o=>{
    if(o instanceof Mesh)omitParts(o,undo,b=>b.min.x> -6.55&&b.max.x< -6.45&&
      b.min.y>7.72&&b.max.y<8.49&&b.min.z> -3.89&&b.max.z< -3.15);
  });
  const stars=study(parent,m,true,undo,book),art=study(parent,m,false,undo,book);
  westDesk(root,parent,m,undo);
  plumbing(p,m);
  toilets(root,parent,m,undo);
  const run=treadmill(parent,m,undo,blocks);
  const bedside=new Trim('BedsideSwitch',parent);
  bedside.group.userData.deviceKey='Light_Bedroom_1F_Senior';
  bedside.box(m.nut,[2.38,.681,-4.92],[.188,.07,.145],.023);
  bedside.box(m.enamel,[2.38,.719,-4.92],[.151,.024,.111],.01);
  bedside.strip(locator,2.38,.733,-4.891,.065,.004,.009);
  bedside.finish();
  const dining=diningControls(parent,m,signal,undo);
  const studyLamp=readingFittings(parent,m,undo);
  const laundry=relocateLaundry(root,undo);
  blocks.push(new Box3(new Vector3(3.21,6.94,-4.695),new Vector3(3.505,9.72,-3.18)));
  // Receiver at each landing, under the lintel. Shared emissive material.
  for(const [x,y,z] of [[-.25,3.285,-.16],[-.25,6.605,-.16],[-.25,9.905,-.16],[-1.75,12.398,.032]] as const){
    p.disc(m.nut,x,y-.03,z,.114,.07);
    p.disc(m.brass,x,y-.098,z,.012,.106);
    p.add(m.brass,new CylinderGeometry(.037,.094,.103,24).translate(x,y-.184,z));
    p.disc(signal,x,y-.244,z,.084,.021);
  }
  p.finish();
  const racks=[rack(parent,m,blocks,'Drying_1',7.03,forecourt,10.55),
    rack(parent,m,blocks,'Drying_2',-4.59,3.627,6.37),
    rack(parent,m,blocks,'Drying_3',1.56,6.929,6.53),
    rack(parent,m,blocks,'Drying_4',1.34,10.2,-5.3)];
  return {
    connect(walker:WalkController){laundry?.(walker);walker.replaceRoom(new Box3(),blocks);},
    update(dt:number,state:HouseState){
      glow.emissiveIntensity=devices?Math.min(.88,lightLevel('Light_Bedroom_2F_A',devices,state)*2.6):0;
      locator.emissiveIntensity=state.smart.period==='day'||state.smart.sceneMode==='away'?0:.68;
      stars.emissiveIntensity=devices?lightLevel('Light_Master_Suite',devices,state):0;
      art.emissiveIntensity=devices?lightLevel('Light_Bedroom_3F_Guest',devices,state):0;
      studyLamp(devices?lightLevel('Light_Reading',devices,state):0,state.comfort.sunHour);
      dining.emissiveIntensity=devices?1.5*lightLevel('Light_Dining',devices,state):0;
      signal.emissiveIntensity=devices?.meal?2.8:0;
      rain(dt,state.green.raining);
      run(dt,!!devices?.running.Treadmill);
      for(const update of racks)update(dt,devices);
    }
  };
}
