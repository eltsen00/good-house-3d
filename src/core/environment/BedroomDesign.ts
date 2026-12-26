import { CanvasTexture, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import type {Group,Object3D} from 'three';
import type {Undo} from './InteriorParts';
import { Trim, type Palette } from './Trim';
import { randomSequence } from './TreeGrowth';

type Motif='orbit'|'meadow'|'flight'|'ink'|'hills'|'bouquet';

// Draw once during furnishing. Canvas space is 1000 × 600 design units.
// Use a plane for the printed face so side returns never stretch its UVs.
export function printArt(kind:Motif,undo:Undo,reference:MeshStandardMaterial){
  const c=document.createElement('canvas');
  c.width=kind==='bouquet'?512:1024;c.height=kind==='bouquet'?384:608;
  const a=c.getContext('2d')!,rand=randomSequence(904);
  a.scale(c.width/1000,c.height/600);
  const oval=(x:number,y:number,w:number,h:number,colour:string,r=0)=>{
    a.beginPath();a.ellipse(x,y,w,h,r,0,Math.PI*2);a.fillStyle=colour;a.fill();
  };
  const ink=(colour:string,width:number)=>{a.strokeStyle=colour;a.lineWidth=width;a.stroke();};
  const grad=a.createLinearGradient(0,0,200,600);
  const colours={orbit:['#0a1b37','#32657d'],meadow:['#f6dcc6','#fff1de'],flight:['#a4d9da','#ffe9bc'],
    ink:['#e0e2d6','#f6eddc'],hills:['#ffe1bc','#f8e8d2'],bouquet:['#fff3cf','#f2cea7']}[kind];
  grad.addColorStop(0,colours[0]!);grad.addColorStop(1,colours[1]!);
  a.fillStyle=grad;a.fillRect(0,0,1000,600);
  if(kind==='orbit'){
    for(let i=0;i<1600;i++){
      const r=.38+rand()**6*2.2;
      oval(rand()*1000,rand()*600,r,r,'#edfbffb3');
    }
    for(const k of [0,1,2,3,4]){
      a.beginPath();a.ellipse(502,296,200+k*96,78+k*63,-.32,0,Math.PI*2);ink('#a7dbe07a',1.6);
    }
    for(const [x,y,r,col] of [[97,246,29,'#60a7bb'],[718,419,42,'#b66444'],[274,483,17,'#e7ba79'],[521,276,112,'#f3bc74'],[851,106,22,'#ddd4c3']] as const){
      const g=a.createRadialGradient(x-r*.43,y-r*.41,1,x,y,r);
      g.addColorStop(0,'#fff5c8');g.addColorStop(.55,col);g.addColorStop(1,'#3b3645');
      a.fillStyle=g;a.beginPath();a.arc(x,y,r,0,Math.PI*2);a.fill();
    }
    a.beginPath();a.ellipse(521,276,175,37,-.32,-.84,Math.PI+.84);ink('#f5d5a0',12);ink('#c49157',3);
    a.beginPath();a.moveTo(83,128);
    for(const [x,y] of [[145,92],[205,122],[236,85],[296,92],[321,48],[369,72]] as const){a.lineTo(x,y);}
    ink('#97b8cc',2);
    for(const [x,y] of [[83,128],[145,92],[205,122],[236,85],[296,92],[321,48],[369,72]] as const)oval(x,y,5,5,'#fff3d7');
    a.fillStyle='#efdfbf';a.font='22px Georgia';a.fillText('O R B I T A L    /    0 6',715,555);
  }else if(kind==='meadow'||kind==='bouquet'){
    const study=kind==='bouquet';
    if(!study){
      a.beginPath();a.arc(500,394,316,Math.PI,Math.PI*2);a.lineTo(816,600);a.lineTo(184,600);
      a.fillStyle='#fff3e0';a.fill();
    }
    for(let j=0;j<(study?13:24);j++){
      const x=study?180+rand()*650:(j%2?36+rand()*304:658+rand()*304);
      const y=study?85+rand()*208:138+rand()*420,root=study?500:x+rand()*140-70;
      a.beginPath();a.moveTo(root,620);a.quadraticCurveTo(x,415,x,y);ink('#517667',4);
      for(let i=0;i<4;i++){
        const t=.28+.12*i,side=i%2?1:-1;
        oval(x+(root-x)*t*t+side*24,y+(620-y)*t,39,13,j%3?'#729983':'#477369',side*.63);
      }
      const size=11+rand()*21;
      for(let i=0;i<7;i++){
        const t=i*Math.PI*2/7;
        oval(x+size*Math.cos(t),y+size*Math.sin(t),size,size*.59,
          ['#f3aa80','#c66057','#fffbeb','#dda0b3','#db8751'][j%5]!,t);
      }
      oval(x,y,size*.6,size*.6,'#b27937');
    }
    if(study){
      a.fillStyle='#286365';a.beginPath();a.moveTo(401,353);a.bezierCurveTo(418,440,287,476,408,568);
      a.lineTo(582,568);a.bezierCurveTo(698,475,577,436,593,353);a.fill();
      a.fillStyle='#f6d9a3';a.fillRect(397,345,202,13);
    }else{
      a.fillStyle='#88564c';a.textAlign='center';a.font='48px KaiTi,serif';a.fillText('春 日 花 园',500,252);
      a.font='17px Georgia';a.fillText('W I L D F L O W E R S',500,299);
    }
  }else{
    const flight=kind==='flight';
    const tones=flight?['#8db996','#519b91','#387871']:kind==='ink'?['#afc1b4','#799988','#315e59']:['#d39e75','#b57b60','#3e6566'];
    for(let j=0;j<3;j++){
      a.beginPath();a.moveTo(0,600);
      for(let i=0;i<=500;i++){
        const x=i*2;
        a.lineTo(x,(flight?400:260)+j*116+Math.sin(x*.011+j*3)*42+Math.sin(x*.018+j)*27+
          (flight?0:Math.sin(8*x*.016)*7+rand()*7));
      }
      a.lineTo(1000,600);a.fillStyle=tones[j]!;a.fill();
    }
    if(flight){
      for(const x of [165,518,847]){
        const y=x===518?170:275;
        a.save();a.translate(x,y);if(x!==518)a.scale(.62,.62);
        oval(0,0,97,113,'#c76846');oval(0,0,68,113,'#fff0cf');oval(0,0,32,113,'#e69641');
        a.fillStyle='#805946';a.fillRect(-27,137,54,34);
        for(const s of [-1,1]){a.beginPath();a.moveTo(s*46,95);a.lineTo(s*22,143);ink('#805946',4);}
        a.restore();
      }
      for(const x of [130,714,910])for(let i=-1;i<=1;i++)oval(x+i*35,106+Math.abs(i)*9,46,22,'#fff8ec');
    }else{
      for(let i=0;i<11;i++){
        const x=134+rand()*674,y=62+rand()*118;
        a.beginPath();a.moveTo(x-21,y-8);a.quadraticCurveTo(x-4,y-8,x,y+2);a.quadraticCurveTo(x+9,y-11,x+22,y-7);ink('#424e48',2.8);
      }
    }
  }
  for(let i=0;i<18000;i++){
    a.fillStyle=i%2?'#ffffff14':'#4f2b2312';
    a.fillRect(rand()*1000,rand()*600,1.4,1.2);
  }
  const map=new CanvasTexture(c);map.colorSpace=SRGBColorSpace;map.anisotropy=4;
  const mat=new MeshStandardMaterial({map,roughness:.87});
  mat.onBeforeCompile=reference.onBeforeCompile;
  undo.push(()=>{map.dispose();mat.dispose();});
  return mat;
}

export function headwalls(root:Object3D,parent:Group,m:Palette,undo:Undo){
  if(typeof document==='undefined')return;
  // Coordinates are relative to each bed axis. Preserve door returns, wall
  // lamps and the original baseboards; no panel occupies the circulation zone.
  for(const [id,x,y,z,width,wall,design,span,height] of [
    ['1F_Senior',3.72,.054,-5.441,3.12,0x45645c,'ink',1.91,.96],
    ['2F_A',-4.55,3.654,-5.503,4.36,0xdbc6ab,'hills',1.69,1.04],
    ['2F_B',3.32,3.654,-3.16,4.59,0x774d40,'records',1.75,.85],
    ['2F_C',5.06,3.654,-5.501,2.98,0xf0c986,'flight',2.38,1.46],
    ['3F_Master',-4.62,6.954,-5.511,4.36,0x203952,'orbit',2.32,1.324],
    ['3F_Guest',3.08,6.954,-3.21,4.77,0xdca6a1,'meadow',2.25,1.326]
  ] as const){
    if(!root.getObjectByName('Bedroom_'+id+'_Suite'))continue;
    const p=new Trim('Headwall_'+id,parent);
    p.group.position.set(x,y,z);
    if(id==='3F_Guest'||id==='2F_B')p.group.rotation.y=-Math.PI/2;
    const paint=m.linen.clone();paint.color.setHex(wall);paint.onBeforeCompile=m.linen.onBeforeCompile;
    undo.push(()=>paint.dispose());
    const top=id==='1F_Senior'?3.2:2.927;
    const full:Record<string,[number,number]>={
      '2F_A':[-.2,4.64],'2F_C':[.255,3.51],'3F_Master':[-.13,4.64],
      '3F_Guest':[.055,4.95],'2F_B':[-.045,4.83]
    };
    const [centre,extent]=full[id]??[0,width];
    p.strip(paint,centre,top/2,0,extent,top,.011);
    if(design==='ink')for(const side of [-1,1])for(let k=0;k<6;k++)
      p.strip(m.nut,side*(1.42+.054*k),2.245,.017,.032,1.9,.026);
    if(design==='flight')for(const side of [-1,1])for(let k=0;k<3;k++)
      p.dial(k===1?m.jade:m.linen,side*(1.32+k*.045),1.76+k*.36,.013,.057+.016*k,.018);
    if(design==='records'){
      // Retain the existing framed vinyl triptych.
      for(const sign of [-1,1])p.strip(m.brass,sign*.968,1.52,.016,.018,2.73,.012);
    }else{
      const middle=design==='flight'?2.091:2.045;
      const depth=design==='flight'?.139:.115;
      p.strip(m.nut,0,middle,depth/2,span-.04,height-.04,depth);
      const frame=design==='meadow'?m.linen:design==='orbit'?m.brass:m.nut;
      p.box(frame,[0,middle,depth],[span+.066,height+.066,.042],.013);
      p.add(printArt(design,undo,m.oak),new PlaneGeometry(span,height).translate(0,middle,depth+.022));
      if(design==='ink'||design==='hills'){
        for(const side of [-1,1])p.strip(m.brass,side*(span*.5+.082),middle,.02,.015,height+.28,.024);
      }
      if(design==='meadow'){
        for(const side of [-1,1]){
          p.strip(m.linen,side*1.31,1.47,.029,.036,2.87,.04);
          p.strip(m.linen,side*1.92,1.47,.029,.036,2.87,.04);
        }
      }
    }
    p.finish();
  }
}
