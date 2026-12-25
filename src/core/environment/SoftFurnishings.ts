import {
  CatmullRomCurve3, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, Mesh,
  MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping, TubeGeometry, Vector3,
} from 'three';
import type { Group,Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { hide, omitParts, Parts } from './InteriorParts';
import type { Finish,Point,Undo } from './InteriorParts';
import { randomSequence } from './TreeGrowth';

const {abs,sin,cos,exp,PI}=Math;

// A single linear luminance field for linen and upholstery. The weave
// repeats every 16 cm. Thread colours vary independently in warp and weft.
function weave() {
  const size=512, data=new Uint8Array(size*size*4),rand=randomSequence(739);
  const thread=Array.from({length:256},()=>rand());
  for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
    const x=i>>2,y=j>>2,k=4*(j*size+i);
    const warp=(x+y)%2===0;
    const relief=sin((.5+((warp?i:j)%4))*PI/4);
    const shade=134+48*relief+42*thread[warp?x:128+y]!+31*rand();
    data[k]=data[k+1]=data[k+2]=shade;
    data[k+3]=255;
  }
  const map=new DataTexture(data,size,size);
  map.wrapS=map.wrapT=RepeatWrapping;
  map.repeat.setScalar(6.25);
  map.magFilter=LinearFilter;
  map.minFilter=LinearMipmapLinearFilter;
  map.generateMipmaps=map.needsUpdate=true;
  return map;
}

function trim(parts:Parts,mat:Finish,points:Point[],radius=.003,loop=false) {
  const curve=new CatmullRomCurve3(points.map(p=>new Vector3(...p)),loop);
  parts.add(mat,new TubeGeometry(curve,points.length*2,radius,5,loop));
}

// Short creases radiate inwards from pressure points. Their centres drift
// along the fold, and the crest has a shallower trough on just one side.
// Sample only while building the mesh, never during a render.
function creases(seed:number,count:number) {
  const rand=randomSequence(Math.round(seed*10000));
  const folds=Array.from({length:count},()=>({
    origin:rand()*1.94-.97, slope:rand()*.94-.47, bend:rand()*.68-.34,
    width:.045+.067*rand(), length:.18+.45*rand(), strength:.42+.58*rand(),
    flank:rand()>.5?1:-1,
  }));
  return (along:number,inset:number)=>{
    const t=Math.max(0,inset);
    let height=0;
    for(const f of folds) {
      if(t>=f.length)continue;
      const a=t/f.length;
      const u=(along-f.origin-t*(f.slope+t*f.bend))/(f.width*(1-.43*a));
      if(abs(u)>4)continue;
      height+=f.strength*(1-a*a)**2*(exp(-u*u)-.48*exp(-((u-1.3*f.flank)**2)*.84));
    }
    return Math.tanh(height);
  };
}

// Two inflated fabric panels sewn together at the perimeter. Pressure
// folds taper towards the centre, with a soft indentation on the top edge.
export function cushion(parts:Parts,mat:Finish,welt:Finish,centre:Point,size:Point,
  lean:number,twist:number,seed:number) {
  const [width,height,depth]=size;
  const top=creases(seed,10),sideSeam=creases(seed+1,9);
  function shape(u:number,v:number,face:number):Point {
    const x=u*2-1, y=v*2-1;
    const rx=1-x*x, ry=1-y*y;
    const crown=Math.pow(Math.max(0,rx*ry),.38);
    const tuck=exp(-((x+.16*cos(seed))**2)*13)*v**6;
    const pleat=-.103*top(x*Math.sign(y),1-abs(y))-.085*sideSeam(y*Math.sign(x),1-abs(x));
    const px=x*width*.5*(1-.07*y**8+.016*cos(y*5+seed));
    const py=y*height*.5*(1-.095*x**8)-height*(.078*tuck+.018*sin(6*x+seed)*y**6);
    const pz=depth*(face*crown*(.55+pleat-.12*tuck)+.085*cos(4*x+seed)*y*y);
    const yy=py*cos(lean)-pz*sin(lean);
    return [centre[0]+px*cos(twist)-yy*sin(twist),centre[1]+yy*cos(twist)+px*sin(twist),
      centre[2]+py*sin(lean)+pz*cos(lean)];
  }
  for(const s of [-1,1]) parts.surface(mat,40,28,(u,v)=>shape(u,v,s),width,height,s<0);
  const edge:Point[]=[];
  for(let i=0;i<4;i++) for(let j=0;j<22;j++) {
    const t=j/22;
    edge.push(shape(i===0?t:i===1?1:i===2?1-t:0,i===0?0:i===1?t:i===2?1:1-t,0));
  }
  trim(parts,welt,edge,.0036,true);
}

// Local Z runs from the headboard towards the foot. At a mattress edge
// the duvet turns through a quarter circle before falling under gravity.
export function duvet(parts:Parts,half:number,ivory:Finish,accent:Finish,hem:Finish,seed:number) {
  const left=creases(seed,10),right=creases(seed+3,9),foot=creases(seed+2,8);
  const neck=creases(seed+1,7),throwFold=creases(seed+5,6);
  const rand=randomSequence(Math.round(7391*seed));
  const loft=Array.from({length:7},()=>({
    x:(rand()*2-1)*half,z:rand()*1.4-.7,spread:9+rand()*16,height:rand()*.036-.015,
  }));
  function overhang(t:number) {
    const a=Math.min(PI/2,Math.max(0,t)/.072);
    return [Math.min(0,t)+.072*sin(a), .072*(1-cos(a))+Math.max(0,t-.072*PI/2)] as const;
  }
  function sheet(x:number,z:number,top:number):Point {
    const e=abs(x)/half;
    const [sx,dx]=overhang(abs(x)-half+.056);
    const [sz,dz]=overhang(z-.755);
    const inset=half-abs(x),along=x/half;
    const folds=(x<0?left:right)(z+.08*dx,inset);
    const ripple=foot(along-.14*dz,.77-z);
    let stress=.016*neck(along,abs(z+.45));
    for(const b of loft) stress+=b.height*exp(-b.spread*((x-b.x)**2+.67*(z-b.z)**2));
    const drop=dx+dz-.56*Math.min(dx,dz);
    const height=.666+stress+.024*folds+.019*ripple+.014*(1-Math.min(e,1)**2);
    const side=half-.056+sx+(dx*.156+.006)*folds;
    return [Math.sign(x)*(side+Math.min(dx*17,1)*top),
      height-drop+top*(1-Math.min(1,dx*8)),sz+.755+dz*.14*ripple];
  }
  const body=(u:number,v:number)=>sheet((u*2-1)*(half+.156),-.825+v*1.865,0);
  parts.surface(ivory,104,86,body,2*half+.34,1.87,true);
  trim(parts,ivory,Array.from({length:105},(_,i)=>body(i/104,1)),.008);
  // Turned-down sheet at the head, with a rolled selvage.
  parts.surface(ivory,88,16,(u,v)=>sheet((u*2-1)*(half+.105),-.787+v*.333+.018*sin(u*7),
    .017+.022*sin(v*PI)**2+.007*cos(16*u+4*v)),2*half+.21,.33,true);
  trim(parts,hem,Array.from({length:89},(_,i)=>sheet((i/44-1)*(half+.105),
    -.454+.018*sin(i/88*7),.018+.007*cos(16*i/88+4))),.004);
  const throwAt=(u:number,v:number)=>{
    const x=(u*2-1)*(half+.298);
    const z=.003+.658*v+.031*sin(x*3+seed)+.009*sin(x*10+v);
    const fold=throwFold(x/half,.66*v)+.65*throwFold(-x/half,.66*(1-v));
    return sheet(x,z,.019+.015*fold);
  };
  // Share exact boundary samples between narrow woven stripes and throw.
  const stops=[0,.044,.059,.088,.13,.87,.912,.941,.956,1];
  for(let j=1;j<stops.length;j++){
    const lo=stops[j-1]!,span=stops[j]!-lo;
    parts.surface(j%2===0?hem:accent,116,Math.ceil(48*span),
      (u,v)=>throwAt(u,lo+span*v),2*half+.596,span*.658,true);
  }
  for(const v of [0,1]) trim(parts,accent,Array.from({length:117},(_,i)=>throwAt(i/116,v)),.004);
}

const beds=[
  ['3F_Master',-4.62,6.9,-3.995,1.019,false,0x284771],
  ['1F_Senior',3.72,0,-3.925,.863,false,0x789384],
  ['2F_A',-4.55,3.6,-3.985,.798,false,0x7a8a73],
  ['2F_B',1.805,3.6,-3.16,.723,true,0xb46843],
  ['2F_C',5.06,3.6,-3.985,.678,false,0x509f9a],
  ['3F_Guest',1.565,6.9,-3.21,.783,true,0xc37882],
] as const;

export function softFurnishings(house:Object3D,group:Group,undo:Undo) {
  const map=weave();
  undo.push(()=>map.dispose());
  function fabric(color:number) {
    const material=new MeshStandardMaterial({color,map,roughness:.85,side:DoubleSide});
    undo.push(()=>material.dispose());
    return material;
  }
  const ivory=fabric(0xfff3dc), hem=fabric(0xe6d3b1), gold=fabric(0xd39b54), clay=fabric(0xb95e3d);
  const wood=new MeshStandardMaterial({color:0x634433,roughness:.6});
  undo.push(()=>wood.dispose());
  for(const [id,cx,floor,cz,half,turned,tint] of beds) {
    const suite=house.getObjectByName('Bedroom_'+id+'_Suite');
    if(!suite) continue;
    const parts=new Parts('Core_Bedding_'+id,group);
    parts.group.position.set(cx,floor,cz);
    if(turned) parts.group.rotation.y=-PI/2;
    parts.group.updateMatrix();
    const inverse=parts.group.matrix.clone().invert();
    const accent=fabric(tint);
    suite.traverseVisible(node=>{
      if(!(node instanceof Mesh) || !/Linen|Upholstery|woven/.test(node.material.name)) return;
      omitParts(node,undo,box=>{
        box.applyMatrix4(inverse);
        const {min,max}=box;
        if(min.x< -half-.14 || max.x>half+.14 || min.z< -1.18 || max.z>.86) return false;
        if(min.y<.39 || max.y>1.16) return false;
        return (max.x-min.x>half*1.85 && max.y>.60) ||
          (min.y>.59 && max.z<-.35 && max.y>.89);
      });
    });
    const seed=4*cx;
    const boy=id==='3F_Master',girl=id==='3F_Guest';
    const sheet=boy?fabric(0xb9cede):girl?fabric(0xffe6db):ivory;
    const detail=girl?fabric(0x7a9c80):boy?fabric(0xea8d40):id==='2F_A'?clay:gold;
    duvet(parts,half,sheet,accent,boy?detail:hem,seed);
    for(const s of [-1,1]){
      cushion(parts,sheet,hem,[s*half*.465,.89,-.924],[half*.974,.59,.287],-.235,.035*s,seed+s);
      cushion(parts,accent,accent,[s*half*.396,.87,-.687],[half*.797,.451,.244],-.225,-.055*s,seed+3*s);
    }
    cushion(parts,detail,hem,[.017,.819,-.479],[half*.86,.262,.185],-.18,.014,seed);
    parts.finish();
  }
  // Separate the upholstered base, seats and back within the exported footprint.
  for(const [id,room,cx,floor,z,w,tint] of [
    ['Family','Family_Study',3.85,3.6,2.92,3.05,0x316b70],
    ['MultiFunction','Third_Lounge',.979,6.9,2.934,2.45,0x789183],
  ] as const) {
    const source=house.getObjectByName(id+'_Lounge_Sofa');
    if(!source?.visible) continue;
    hide(source,undo);
    house.getObjectByName(room)?.traverseVisible(node=>{
      if(!(node instanceof Mesh) || !/Upholstery|woven/.test(node.material.name)) return;
      omitParts(node,undo,({min,max})=>min.z>z-.09 && max.z<z+.55 && min.x>cx-w/2-.04 && max.x<cx+w/2+.04);
    });
    const parts=new Parts('Core_'+id+'_Seating',group);
    parts.group.position.set(cx,floor,z);
    const accent=fabric(tint);
    for(const s of [-1,1]) for(const t of [-1,1]) parts.box(wood,[s*(w/2-.133),.134,t*.309],[.084,.16,.089],.014);
    parts.box(wood,[0,.196,0],[w-.104,.067,.812],.018);
    parts.box(accent,[0,.299,0],[w,.158,.87],.048);
    parts.box(accent,[0,.607,.366],[w,.677,.17],.058);
    const count=w>3?3:2, width=(w-.29)/count;
    for(let i=0;i<count;i++) {
      const x=width*(i-(count-1)/2);
      parts.box(accent,[x,.446,-.088],[width-.008,.198,.76],.083);
      const back=new RoundedBoxGeometry(width-.008,.564,.204,5,.089);
      parts.add(accent,back.rotateX(.147).translate(x,.75,.177));
      for (const sign of [-1,1]) {
        trim(parts,accent,[[x-width*.5+.045,.446+sign*.033,-.45],
          [x-width*.5+.08,.446+sign*.035,-.47],[x,.446+sign*.035,-.47],
          [x+width*.5-.08,.446+sign*.035,-.47],[x+width*.5-.045,.446+sign*.033,-.45]],.004);
      }
    }
    for(const s of [-1,1]) {
      parts.box(accent,[s*(w/2-.067),.525,-.05],[.148,.441,.799],.058);
      cushion(parts,s<0?ivory:gold,hem,[s*(w/2-.455),.758,-.085],[.47,.474,.201],.31,-s*.18,8+s);
    }
    if(w>3) cushion(parts,clay,clay,[-.7,.674,-.175],[.48,.273,.18],.23,-.08,5);
    parts.finish();
  }

  const sofa=house.getObjectByName('Living_Sofa_Main_1_Curated');
  if(sofa) {
    // The two original cushions were baked into the joinery, outside the old sofa.
    for(const mesh of house.getObjectByName('Living_Joinery')?.children??[]) {
      if(mesh instanceof Mesh && mesh.name==='Cube4226_9')
        omitParts(mesh,undo,({min,max})=>min.z>3.32 && max.z<3.66 && min.x>3 && max.x<5.65 &&
          min.y>.51 && max.y<.97 && max.x-min.x>.49);
    }
    sofa.traverseVisible(node=>{
      if (!(node instanceof Mesh) || !(node.material instanceof MeshPhysicalMaterial) ||
          !/fabric/i.test(node.material.name)) return;
      const mat=node.material;
      const normal=mat.normalScale.clone(), color=mat.color.clone(), sheen=mat.sheen;
      mat.normalScale.multiplyScalar(.22);
      mat.color.setRGB(.52,.415,.303);
      mat.sheen=.19;
      undo.push(()=>{mat.normalScale.copy(normal);mat.color.copy(color);mat.sheen=sheen;});
    });
    const parts=new Parts('Core_Living_Cushions',group);
    const teal=fabric(0x316665);
    cushion(parts,teal,teal,[3.827,.726,3.36],[.423,.424,.177],.346,.14,13);
    cushion(parts,ivory,hem,[5.072,.729,3.43],[.428,.435,.19],.35,-.18,9);
    cushion(parts,clay,clay,[4.868,.652,3.26],[.43,.274,.171],.26,-.074,2);
    parts.finish();
  }
}
