import { BoxGeometry, CanvasTexture, MeshStandardMaterial, SRGBColorSpace } from 'three';
import type { Parts, Undo } from './InteriorParts';

const titles = [
  '庭园小记','构图与光','江南民居','山海手札','草木图谱','城南旧影','造物志','木作笔记',
  '结构素描','四季花事','海岸线','色彩研究','自然观察','西窗随笔','版式设计','林间步道',
  '空间叙事','陶与瓷','屋顶花园','现代建筑','光影录','材料图鉴','园林访记','家的尺度',
  '城市漫游','风景写生','南方植物','室内陈设','图形学','一方庭院','摄影札记','木构之美',
  '榫卯构造','乡居图录','明式家具','造园法','插画手册','器与物','林野手记','花木四时',
  '美学散步','现代住宅','小城漫记','山居岁月','光与空间','竹林深处','窗边四季','几何之美',
  '营造小史','艺术概论','旧城新生','竹与石','家用织物','人间风物','山水小品','建筑摄影',
  '匠作拾遗','细部设计','山林物候','游园笔记','江南村落','纸上建筑','林木图说','水彩风景',
  '东方庭院','博物小记','花间集','游艺录','低碳住宅','造型基础','庭院照明','自然笔记',
  '山水之间','植物染','光的语言','花器研究','住宅细部','春日札记','西南民居','庭前树',
  '色彩构成','石与木','灯具设计','村落手绘','江畔拾光','园艺手册','植物形态','鸟类图鉴',
  '古典园林','线与面','住宅史','视觉秩序','室内色彩','城市印象','素描基础','遥远山谷',
  '宋人山水','旧宅改造','四合院','陶器手册','木艺入门','园林小品','庭院花卉','建筑散记',
  '静物素描','窗与景','空间几何','林间笔记','地理图册','世界建筑','城与人','光的构成',
  '风土建筑','插花笔记','园中四季','建筑制图','版画艺术','设计史','绘画基础','海边手札',
  '家具设计','花园植物','建筑漫游','川西林盘','材质之美','立体构成','南窗随记','图像设计',
];
const palette = ['#304e55','#e2cfaa','#923e2f','#366963','#c99652','#3e516e','#eee5ce','#4c3536',
  '#bc6341','#34585c','#293c4b','#d8ad77','#496059','#813d34','#beaf92','#7d8e77'];

// One shared atlas. The left gutter of every cell supplies plain cover
// cloth, so jackets and their printed spines can be batched together.
function jackets() {
  const canvas=document.createElement('canvas');
  canvas.width=2048;canvas.height=2560;
  const g=canvas.getContext('2d')!;
  titles.forEach((title,i)=>{
    g.save();
    g.translate(i%16*128,Math.floor(i/16)*256);
    g.scale(1,.5);
    const light=[1,4,6,11,14].includes(i%16);
    const foil=light?'#332826':'#ffe6b1';
    g.fillStyle=palette[i%16]!;
    g.fillRect(0,0,128,512);
    g.fillStyle=foil;
    for(const y of i%3===0?[28,37,472,481]:[38,468])g.fillRect(19,y,90,3);
    if(i%4===1){
      g.fillRect(17,79,94,269);
      g.fillStyle=light?'#ffe6b1':'#392a26';
    }
    g.textAlign='center';g.textBaseline='middle';
    g.font='bold 51px "SimSun","Microsoft YaHei",serif';
    [...title].forEach((ch,j)=>g.fillText(ch,64,119+j*61));
    g.fillStyle=foil;
    g.font='bold 30px Georgia,serif';
    g.fillText(String(i+1).padStart(2,'0'),64,428);
    g.save();g.translate(64,378);g.rotate(Math.PI/4);
    g.fillRect(-10,-10,20,20);g.restore();
    g.fillStyle='rgba(255,255,255,.05)';
    for(let x=0;x<128;x+=3)g.fillRect(x,0,1,512);
    g.restore();
  });
  for(let i=0;i<8;i++){
    g.save();g.translate(i*256,2048);g.scale(1,.75);
    g.fillStyle=palette[i]!;g.fillRect(0,0,256,512);
    g.strokeStyle=g.fillStyle=[1,4,6].includes(i)?'#443628':'#f4d7a1';
    g.lineWidth=3;g.strokeRect(14,24,228,464);
    g.font='bold 34px "SimSun",serif';g.textAlign='center';
    g.fillText(titles[i]!,128,101);
    g.beginPath();g.arc(100+i*8,220,31,0,2*Math.PI);g.fill();
    for(let j=0;j<9;j++){
      g.beginPath();g.moveTo(25,326+j*9);g.lineTo(89,258+j*11);
      g.lineTo(137,304+j*10);g.lineTo(185,259+j*8);g.lineTo(231,319+j*8);g.stroke();
    }
    g.font='18px Georgia';g.fillText('FIELD NOTES   /   0'+(i+1),128,449);g.restore();
  }
  for(let i=0;i<8;i++){
    g.save();g.translate(i%4*512,2432+Math.floor(i/4)*64);
    g.fillStyle=palette[i]!;g.fillRect(0,0,512,64);
    g.fillStyle=[1,4,6].includes(i)?'#443628':'#ffe6b1';
    for(const x of [32,42,470,480])g.fillRect(x,7,3,50);
    g.font='bold 40px "SimSun",serif';g.textAlign='center';
    g.fillText(titles[i]!.split('').join('  '),256,46);
    g.restore();
  }
  const texture=new CanvasTexture(canvas);
  texture.colorSpace=SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

export function bindings(undo:Undo) {
  const atlas=jackets();
  const cloth=new MeshStandardMaterial({map:atlas,roughness:.79});
  const paper=new MeshStandardMaterial({color:0xf4e7cb,roughness:.93});
  const edge=new MeshStandardMaterial({color:0xcfc1a1,roughness:.87});
  undo.push(()=>{cloth.dispose();paper.dispose();edge.dispose();atlas.dispose();});

  // Pivot is the bottom left of an upright book, or the bottom right
  // of one lying on its cover. Local +Z is the spine.
  return (parts:Parts,index:number,x:number,y:number,z:number,w:number,h:number,d:number,angle=0)=>{
    const id=index%titles.length;
    const piece=(a:number,b:number,c:number,u:number,v:number,q:number,mat=cloth,spine=false)=>{
      const geo=new BoxGeometry(a,b,c);
      if(mat===cloth){
        const uv=geo.getAttribute('uv');
        for(let k=0;k<uv.count;k++){
          const front=spine && k>=16 && k<20;
          const s=front ? .07+.86*uv.getX(k):.045;
          const t=front ? .015+.97*uv.getY(k):.5;
          if(angle===Math.PI/2 && front){
            uv.setXY(k,(id%4+.99-.98*uv.getY(k))/4,(1-Math.floor(id/4)+.04+.92*uv.getX(k))/40);
          }else if(angle===Math.PI/2 && k<4 && a<.003){
            uv.setXY(k,(id%8+.982-.964*uv.getY(k))/8,.05+(.01+.98*uv.getX(k))*.15);
          }else{
            uv.setXY(k,(id%16+s)/16,1-(Math.floor(id/16)+1-t)/10);
          }
        }
      }
      parts.add(mat,geo.translate(u,v,q).rotateZ(angle).translate(x,y,z));
    };
    const mid=w/2;
    piece(w-.005,h-.007,d-.007,mid,h/2,-d/2,paper);
    for(const side of [.0011,w-.0011])
      piece(.0022,h,d,side,h/2,-d/2);
    piece(w,h,.006,mid,h/2,-.002,cloth,true);
    for(const fraction of [.23,.47,.72]){
      piece(.00042,.00045,d-.009,w*fraction,h-.0034,-d/2,edge);
    }
  };
}
