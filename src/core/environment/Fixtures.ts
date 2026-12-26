import {
  CanvasTexture, CylinderGeometry, LatheGeometry, Mesh, MeshStandardMaterial,
  PlaneGeometry, SRGBColorSpace, TorusGeometry, Vector2,
} from 'three';
import type { Group, Object3D } from 'three';
import { omitParts, type Undo } from './InteriorParts';
import { Trim, type Palette } from './Trim';
import { vanityLayout } from './VanityLayout';

// A shared score texture keeps the notation on both pages in one draw.
function score(p:Trim,undo:Undo){
  const page=document.createElement('canvas');
  page.width=1536;page.height=864;
  const c=page.getContext('2d')!;
  c.fillStyle='#fff8e5';c.fillRect(0,0,1536,864);
  c.fillStyle='#282321';c.strokeStyle='#282321';
  for(let side=0;side<2;side++){
    const left=768*side+56;
    c.textAlign='center';
    c.font='bold 42px SimSun,serif';c.fillText(side?'湖 上 · 二':'湖 上 · 一',left+328,76);
    c.font='22px Georgia';c.fillText('Andante',left+48,125);
    for(let j=0;j<4;j++){
      const y=158+174*j;
      for(let k=0;k<5;k++)c.fillRect(left,y+k*15,656,2);
      for(let k=0;k<=4;k++)c.fillRect(left+k*164,y,3,61);
      for(let k=0;k<16;k++){
        const x=left+22+41*k;
        const note=y+48-7.5*Math.round(4*Math.sin(k*.88+j+side*4)+2);
        c.beginPath();c.ellipse(x,note,10,7,-.35,0,Math.PI*2);c.fill();
        if(note<y+28)c.fillRect(x-10,note,3,45);
        else c.fillRect(x+7,note-45,3,45);
      }
    }
  }
  const tex=new CanvasTexture(page);tex.colorSpace=SRGBColorSpace;
  const sheet=new MeshStandardMaterial({map:tex,roughness:.96});
  undo.push(()=>{tex.dispose();sheet.dispose();});
  for(let i=0;i<2;i++){
    const g=new PlaneGeometry(.211,.238);
    const uv=g.getAttribute('uv');
    for(let j=0;j<uv.count;j++)uv.setX(j,(i+uv.getX(j))/2);
    p.add(sheet,g.translate(2.026+i*.216,4.683,-4.989));
  }
}

export function instruments(parent:Group,m:Palette,undo:Undo){
  const p=new Trim('PianoDetails',parent);
  if(typeof document!=='undefined')score(p,undo);
  p.strip(m.rust,2.134,4.526,-4.91,1.177,.017,.014);
  p.strip(m.brass,2.134,4.45,-4.698,1.218,.004,.004);
  p.box(m.ink,[2.134,4.531,-4.963],[.548,.027,.064]);
  p.box(m.jade,[2.134,4.545,-4.963],[.108,.002,.043]);
  for(const s of [-1,1]){
    const x=2.134+s*.469;
    p.box(m.ink,[x,4.52,-5.02],[.136,.014,.135]);
    p.dial(m.ink,x,4.579,-4.938,.047,.007);
    p.add(m.steel,new TorusGeometry(.039,.004,8,40).translate(x,4.579,-4.933));
    p.add(m.brass,new CylinderGeometry(.014,.034,.006,36).rotateX(Math.PI/2).translate(x,4.579,-4.934));
    p.box(m.ink,[x,4.52,-5.02],[.136,.014,.135]);
    p.dial(m.ink,x,4.579,-4.929,.016,.005);
    for(const t of [-1,1])for(const u of [-1,1])p.dial(m.steel,x+t*.058,4.579+u*.04,-4.946,.003,.003);
    for(let i=0;i<6;i++){
      const a=2.134+s*(.088+i*.031);
      p.disc(i===1?m.rust:m.steel,a,4.547,-4.966,.009,.009);
    }
    p.disc(m.brass,2.134+s*.249,4.551,-4.966,.017,.019);
  }
  p.box(m.nut,[2.134,3.746,-5.03],[.854,.172,.093]);
  for(let i=-1;i<=1;i++)p.box(m.brass,[2.134+i*.068,3.698,-4.91],[.035,.029,.184],.012);
  p.finish();
}

export function vanityHardware(root:Object3D,parent:Group,m:Palette,undo:Undo){
  for(const {name,x,y,z,facing} of vanityLayout){
    const stock=root.getObjectByName('Bath_Vanity_'+name);
    if(!stock)continue;
    // Replace the closed solid which was covering the drain. Keep the
    // original counter, tile surfaces, mirror frame and WC in this mesh.
    for(const o of stock.children)if(o instanceof Mesh && o.material.name==='Mineral and woven finishes')
      omitParts(o,undo,b=>b.min.y>y-.74 && b.max.y<y-.57 &&
        Math.abs(b.min.z-z)<.31 && Math.abs(b.max.z-z)<.31 && b.max.z-b.min.z>.45);
    const p=new Trim('Basin_'+name,parent);
    p.group.userData.deviceKey='Bath_Vanity_'+name;
    p.group.position.set(x,y-.697,z);
    if(facing<0)p.group.rotation.y=Math.PI;
    const profile=[[0,0],[.116,0],[.139,.006],[.159,.017],[.18,.047],[.198,.096],
      [.199,.112],[.194,.118],[.184,.118],[.178,.112],[.172,.085],[.151,.055],
      [.121,.034],[.077,.025],[.031,.022],[0,.022]];
    p.add(m.enamel,new LatheGeometry(profile.map(([r,h])=>new Vector2(r,h)),64)
      .scale(1,1,1.45).translate(.275,0,0));
    p.disc(m.ink,.275,.023,0,.033,.003);
    p.disc(m.steel,.275,.026,0,.029,.006);
    p.disc(m.steel,.018,.005,0,.037,.01);
    p.disc(m.steel,.156,.197,0,.017,.014);
    p.disc(m.ink,.156,.19,0,.013,.004);
    p.disc(m.steel,.033,.242,0,.015,.02);
    p.box(m.ink,[.064,.256,0],[.098,.011,.029],.004);
    p.disc(m.rust,.02,.262,.007,.003,.001);
    p.disc(m.jade,.02,.262,-.007,.003,.001);
    // Soap pump on the dry side opposite the existing ceramic bud vase.
    p.disc(m.jade,.146,.066,-.37,.044,.132);
    p.disc(m.brass,.146,.144,-.37,.024,.024);
    p.disc(m.ink,.146,.166,-.37,.009,.026);
    p.box(m.ink,[.171,.181,-.37],[.076,.009,.017],.003);
    p.finish();
  }
}
