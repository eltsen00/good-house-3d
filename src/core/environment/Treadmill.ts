import { Box3, BoxGeometry, CanvasTexture, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three';
import type { Group } from 'three';
import { Trim, type Palette } from './Trim';
import type { Undo } from './InteriorParts';

export function treadmill(parent:Group,m:Palette,undo:Undo,blocks:Box3[]){
  const p=new Trim('Treadmill',parent);
  // The rear of the belt faces the entrance. Leave room for the curtains.
  p.group.position.set(-5.53,6.954,4.77);
  p.group.rotation.y=Math.PI/2;
  blocks.push(new Box3(new Vector3(-6.45,6.95,4.38),new Vector3(-4.61,8.32,5.16)));
  const rubber=new MeshStandardMaterial({color:0x34393d,roughness:.89});
  rubber.onBeforeCompile=m.ink.onBeforeCompile;
  const display=new MeshStandardMaterial({color:0xffffff,emissive:0xffffff,emissiveIntensity:.3});
  undo.push(()=>{rubber.dispose();display.dispose();});
  let updateScreen:(on:boolean)=>void=()=>{};
  if(typeof document!=='undefined'){
    const canvas=document.createElement('canvas');
    canvas.width=256;canvas.height=512;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#ededed';ctx.fillRect(0,0,256,512);
    ctx.fillStyle='#c9c9c9';
    for(let j=0;j<512;j+=4)ctx.fillRect(0,j,256,1);
    ctx.fillStyle='#8e989c';ctx.fillRect(0,28,256,4);
    for(const x of [5,244]){
      ctx.fillStyle='#f4e5be';
      for(let j=0;j<512;j+=128)ctx.fillRect(x,55+j,7,36);
    }
    const belt=rubber.map=new CanvasTexture(canvas);
    belt.wrapT=RepeatWrapping;belt.anisotropy=4;
    const panel=document.createElement('canvas');
    panel.width=512;panel.height=160;
    const g=panel.getContext('2d')!;
    const map=display.map=display.emissiveMap=new CanvasTexture(panel);
    map.colorSpace=SRGBColorSpace;
    undo.push(()=>{map.dispose();belt.dispose();});
    updateScreen=on=>{
      g.fillStyle='#0d1920';g.fillRect(0,0,512,160);
      g.fillStyle=on?'#82f4dc':'#85a6af';
      g.font='bold 78px monospace';g.fillText(on?'4.0':'0.0',24,102);
      g.font='25px sans-serif';g.fillText('km/h',179,102);
      g.font='bold 28px sans-serif';g.fillText(on?'WALK':'READY',341,58);
      for(let i=0;i<12;i++){
        g.fillStyle=on&&i<5?'#8ef3c8':'#314b53';
        g.fillRect(289+16*i,117-i*2,11,11+2*i);
      }
      map.needsUpdate=true;
    };
    updateScreen(false);
  }
  p.box(m.ink,[0,.09,0],[.71,.103,1.78],.038);
  p.add(rubber,new PlaneGeometry(.494,1.458).rotateX(-Math.PI/2).translate(0,.145,.132));
  p.box(m.jade,[0,.167,-.736],[.72,.149,.32],.048);
  for(let i=-6;i<=6;i++)p.strip(m.ink,.034*i,.242,-.743,.014,.002,.139);
  for(const side of [-1,1]){
    const x=side*.314;
    for(const z of [-.731,.755])p.box(m.ink,[x,.028,z],[.072,.056,.135],.017);
    p.box(m.steel,[x,.138,.128],[.131,.053,1.508],.019);
    p.strip(m.ink,x,.166,.113,.092,.008,1.392);
    for(let i=-2;i<=2;i++)p.strip(m.steel,x+i*.016,.171,.113,.003,.003,1.364);
    p.box(m.ink,[x,.117,.841],[.134,.109,.139],.026);
    p.dial(m.steel,x,.115,.912,.024,.005);
    p.dial(m.ink,x,.115,.916,.012,.004);
    p.add(m.ink,new BoxGeometry(.071,1.01,.098).rotateX(.15).translate(x,.596,-.617));
    p.add(m.steel,new BoxGeometry(.005,.904,.014).rotateX(.15).translate(x+side*.036,.598,-.618));
    p.box(m.ink,[x,1.053,-.342],[.083,.083,.54],.04);
    p.box(m.steel,[x,1.053,-.254],[.085,.085,.102],.039);
    p.box(m.jade,[x,1.053,-.082],[.078,.078,.035],.017);
  }
  p.box(m.ink,[0,1.064,-.55],[.68,.085,.137],.026);
  const panel=new Trim('RunConsole',p.group);
  panel.group.position.set(0,1.161,-.54);
  panel.group.rotation.x=-.59;
  panel.box(m.ink,[0,0,0],[.54,.255,.055],.023);
  panel.box(m.steel,[0,.028,.028],[.43,.148,.008],.004);
  panel.add(display,new PlaneGeometry(.414,.132).translate(0,.028,.033));
  panel.dial(m.rust,0,-.083,.035,.033,.024);
  panel.strip(m.enamel,0,-.083,.048,.021,.021,.002);
  for(const s of [-1,1]){
    panel.dial(m.jade,.12*s,-.083,.034,.024,.014);
    panel.strip(m.enamel,.12*s,-.083,.042,.025,.004,.002);
    if(s>0)panel.strip(m.enamel,.12,-.083,.042,.004,.025,.002);
  }
  panel.finish();p.finish();
  let active=false;
  return (dt:number,on:boolean)=>{
    if(on!==active){active=on;updateScreen(on);}
    // UV v decreases towards the rear. Scroll the existing rubber texture.
    if(active && rubber.map)rubber.map.offset.y=(rubber.map.offset.y+dt*4/3.6/1.458)%1;
  };
}
