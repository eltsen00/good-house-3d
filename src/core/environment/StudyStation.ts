import {
  CanvasTexture, CylinderGeometry, DoubleSide, LatheGeometry, MeshStandardMaterial,
  Quaternion, SRGBColorSpace, Vector2, Vector3,
} from 'three';
import type { Group, Object3D } from 'three';
import { Parts } from './InteriorParts';
import type { Finish, Point, Undo } from './InteriorParts';

function sketch(){
  const canvas=document.createElement('canvas');
  canvas.width=1536;canvas.height=1024;
  const g=canvas.getContext('2d')!;
  g.fillStyle='#fff9e7';g.fillRect(0,0,1536,1024);
  g.fillStyle='#d6ded3';
  for(let x=25;x<1536;x+=23)for(let y=25;y<1024;y+=23)g.fillRect(x,y,3,3);
  g.fillStyle='#324d50';g.font='bold 41px "Microsoft YaHei",sans-serif';
  g.fillText('庭院住宅   /   平面研究',73,105);g.fillText('南立面   /   材料',853,105);
  g.strokeStyle='#3a5257';g.lineWidth=5;
  const line=(x:number,y:number,X:number,Y:number)=>{
    g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke();
  };
  g.fillStyle='#dee5d0';g.fillRect(99,619,541,163);
  g.fillStyle='#dfc6a6';g.fillRect(99,188,236,236);
  g.strokeRect(99,188,541,431);
  line(335,188,335,359);line(99,424,281,424);line(420,188,420,366);line(467,366,640,366);
  g.lineWidth=3;
  g.strokeRect(458,214,129,107);g.strokeRect(411,469,165,64);g.strokeRect(131,514,120,73);
  for(let j=0;j<9;j++)line(117,211+j*21,230,211+j*21);
  for(const x of [150,252,560]){
    g.beginPath();g.arc(x,702,41,0,2*Math.PI);g.stroke();
  }
  for(let i=0;i<3;i++){
    const y=186+i*141;
    g.fillStyle=i===1?'#d6b58f':'#d5e0dc';
    g.fillRect(924,y+17,408,117);
    g.strokeRect(881,y,516,138);g.strokeRect(919,y+17,415,117);
    for(let j=1;j<6;j++)line(919+69*j,y+17,919+69*j,y+134);
    line(859,y,1418,y);
  }
  g.font='28px Georgia,serif';g.fillStyle='#455552';
  g.fillText('01     COURTYARD     /     1 : 100',96,896);g.fillText('02     FACADE     /     OAK + STONE',884,896);
  ['#456158','#c78d60','#ddd3bd','#414950'].forEach((c,i)=>{g.fillStyle=c;g.fillRect(884+i*134,695,109,95);});
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;map.anisotropy=4;
  return map;
}

export function studyStation(root:Object3D,parent:Group,undo:Undo){
  if(!root.getObjectByName('Study_Desk_2F') || typeof document==='undefined')return;
  const parts=new Parts('Core_StudyStation',parent);
  parts.group.userData.deviceKey='Study_Desk_2F';
  parts.group.position.set(-4.346,4.455,4.605);
  parts.group.rotation.y=Math.PI;
  function finish(color:number,metalness=0,roughness=.56){
    const mat=new MeshStandardMaterial({color,metalness,roughness,side:DoubleSide});
    undo.push(()=>mat.dispose());return mat;
  }
  const sage=finish(0x345951,.28,.38),brass=finish(0xb89154,.68,.29);
  const ink=finish(0x283136),clay=finish(0xb65933),paper=finish(0xfff3d7),wood=finish(0xc58a52);
  const page=finish(0xffffff);
  const map=page.map=sketch();
  undo.push(()=>map.dispose());
  const lamp=new Parts('Light_StudyDesk',parts.group);
  const diffuser=finish(0xfff1d8);
  diffuser.emissive.setHex(0xffdeaa);
  diffuser.emissiveIntensity=0;
  let batch=lamp;
  function rod(m:Finish,a:Point,b:Point,r:number,r2=r){
    const axis=new Vector3(...b).sub(new Vector3(...a));
    const geo=new CylinderGeometry(r2,r,axis.length(),16);
    geo.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0,1,0),axis.normalize()));
    batch.add(m,geo.translate((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2));
  }
  // Two pinned arms, tension links and a turned enamel shade.
  const base=-.425;
  rod(ink,[base,0,-.163],[base,.006,-.163],.098);
  rod(sage,[base,.006,-.163],[base,.022,-.163],.099,.091);
  rod(brass,[base,.022,-.163],[base,.077,-.163],.02);
  for(const side of [-1,1]){
    const z=-.163+side*.014;
    rod(sage,[base,.07,z],[-.566,.351,z],.009);
    rod(sage,[-.566,.351,z],[-.293,.49,z],.009);
  }
  rod(brass,[base,.07,-.163],[-.491,.389,-.163],.004);
  rod(brass,[-.491,.389,-.183],[-.491,.389,-.143],.009);
  for(const [x,y] of [[base,.07],[-.566,.351],[-.293,.49]] as const)
    rod(brass,[x,y,-.19],[x,y,-.136],.018);
  rod(sage,[-.293,.49,-.163],[-.293,.455,-.163],.023);
  const profile=[[.002,.016],[.041,.016],[.048,.008],[.051,-.026],[.068,-.062],[.101,-.105],
    [.102,-.112],[.097,-.113],[.063,-.063],[.045,-.026],[.041,.008],[.002,.009]] as const;
  lamp.add(sage,new LatheGeometry(profile.map(([r,y])=>new Vector2(r,y)),48)
    .rotateZ(.36).rotateX(-.32).translate(-.293,.454,-.163));
  lamp.add(diffuser,new CylinderGeometry(.088,.088,.006,40)
    .translate(0,-.105,0).rotateZ(.36).rotateX(-.32).translate(-.293,.454,-.163));
  lamp.finish();
  batch=parts;

  parts.box(sage,[0,.005,0],[.465,.01,.315],.005);
  for(const s of [-1,1])parts.box(paper,[s*.113,.016,0],[.22,.015,.303],.003);
  parts.surface(page,72,2,(u,v)=>{
    const x=(u-.5)*.447;
    return [x,.024+.009*Math.sin(Math.PI*Math.pow(Math.abs(x)/.224,.57)),(.5-v)*.305];
  });
  parts.box(clay,[.013,.013,.174],[.009,.001,.047],.0004);
  parts.box(wood,[.325,.01,.022],[.123,.02,.272],.01);
  parts.box(ink,[.325,.02,.022],[.109,.002,.256],.001);
  for(const x of [.304,.339]){
    rod(x>.32?clay:sage,[x,.027,-.073],[x,.027,.09],.006);
    rod(brass,[x,.027,.09],[x,.027,.11],.006,.0008);
    rod(brass,[x,.027,-.059],[x,.027,-.051],.0065);
  }
  const cup=[[0,0],[.041,0],[.046,.01],[.048,.11],[.043,.11],[.041,.012],[0,.012]] as const;
  parts.add(sage,new LatheGeometry(cup.map(([r,h])=>new Vector2(r,h)),36).translate(.353,0,-.218));
  for(let i=0;i<6;i++){
    const x=.353+.047*Math.cos(i*2.4),z=-.218+.045*Math.sin(i*2.4),h=.159+.009*i;
    rod([wood,ink,clay][i%3]!,[.353+(x-.353)*.34,.015,-.218+(z+.218)*.34],[x,h,z],.005);
    rod(wood,[x,h,z],[x,h+.015,z],.005,.0006);
  }
  parts.finish();
  return diffuser;
}
