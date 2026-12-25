import { BoxGeometry, CylinderGeometry, LatheGeometry, Mesh, MeshStandardMaterial, Vector2 } from 'three';
import type { Group, Object3D } from 'three';
import { bindings } from './Books';
import { omitParts, Parts } from './InteriorParts';
import type { Finish, Point, Undo } from './InteriorParts';
import { randomSequence } from './TreeGrowth';
import { cabinetOffset,tvX } from './MediaWall';

const levels=[.132,.521,.91,1.299,1.688];

export function library(root:Object3D,parent:Group,undo:Undo,shared?:ReturnType<typeof bindings>){
  if(!root.getObjectByName('Bedroom_2F_C_Suite') || typeof document==='undefined')return;
  const book=shared??bindings(undo),rand=randomSequence(2106);
  const finish=(color:number,metalness=0,roughness=.65)=>{
    const mat=new MeshStandardMaterial({color,metalness,roughness});
    undo.push(()=>mat.dispose());
    return mat;
  };
  const brass=finish(0xc19962,.64,.35),oak=finish(0xad794a),shadow=finish(0x513830);
  const moss=finish(0x405956),ivory=finish(0xf0e2cb,.02,.26),clay=finish(0xa55135,.04,.34);
  const wood=root.getObjectByName('Study_Desk_2F');
  if(wood instanceof Mesh && wood.material.map)oak.map=wood.material.map;
  const books=new Parts('Core_Library',parent);
  books.group.position.set(3.64,3.654,-2.894);
  books.group.rotation.y=Math.PI/2;
  const remove=(group:string,low:Point,high:Point)=>{
    for(const part of root.getObjectByName(group)?.children??[]){
      if(!(part instanceof Mesh))continue;
      omitParts(part,undo,b=>b.min.x>=low[0] && b.min.y>=low[1] && b.min.z>=low[2]
        && b.max.x<=high[0] && b.max.y<=high[1] && b.max.z<=high[2]);
    }
  };
  remove('Bedroom_2F_C_Suite',[3.57,3.65,-3.8],[4.03,5.755,-1.99]);

  // Oak carcass with a recessed plinth, real shelf depth, brass supports
  // and shadow gaps. The original plant sits on the 2.10 m top.
  function board(at:Point,size:Point){
    const geo=new BoxGeometry(...size).translate(...at);
    const uv=geo.getAttribute('uv');
    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*(size[0]>1?1.8:.29),uv.getY(i)*(size[1]>1?2.1:.32));
    books.add(oak,geo);
  }
  board([0,2.081,.173],[1.799,.038,.346]);
  books.box(shadow,[0,.049,.144],[1.723,.098,.272]);
  books.box(moss,[0,1.074,.009],[1.735,1.98,.018]);
  for(const side of [-1,1]){
    board([side*.8765,1.075,.168],[.039,1.974,.336]);
    books.box(oak,[side*.8765,1.075,.338],[.039,1.974,.009],.003);
    for(let j=0;j<4;j++)for(const z of [.07,.273]){
      books.add(brass,new CylinderGeometry(.0065,.0065,.019,10).rotateZ(Math.PI/2)
        .translate(side*.848,levels[j+1]!-.037,z));
    }
  }
  for(const y of levels){
    board([0,y-.015,.175],[1.714,.03,.314]);
    books.box(oak,[0,y-.015,.334],[1.713,.03,.009],.003);
    books.box(shadow,[0,y-.024,.339],[1.704,.002,.0015],.0006);
  }
  let seq=0;
  function row(i:number,x:number,count:number,lean=false){
    const y=levels[i]!;
    for(let j=0;j<count;j++){
      const w=.025+.023*rand(),h=.192+.104*rand(),z=.254+.047*rand();
      book(books,seq++,x,y,z,w,h,.151+.065*rand());
      x+=w+.0018;
    }
    if(lean){
      const a=.23;
      book(books,seq++,x+.26*Math.sin(a),y,.283,.039,.26,.186,a);
    }else{
      books.box(brass,[x+.005,y+.073,.195],[.006,.146,.151],.002);
      books.box(brass,[x+.039,y+.003,.195],[.069,.006,.151],.002);
    }
  }
  function stack(i:number,x:number,n:number){
    for(let j=0;j<n;j++)book(books,(seq++)%8,x+.143-j*.007,levels[i]!+j*.043,.287-j*.003,
      .043,.286-j*.014,.19,Math.PI/2);
  }
  row(0,-.825,11,true);stack(0,-.052,4);row(0,.286,12);
  row(1,-.823,8);row(1,-.355,9,true);stack(1,.587,3);
  stack(2,-.612,3);row(2,-.32,12,true);row(2,.471,7);
  row(3,-.82,12,true);row(3,.139,8);stack(3,.659,4);
  row(4,-.82,8);stack(4,-.219,5);row(4,.056,8,true);row(4,.527,6);
  function pot(mat:Finish,x:number,y:number,r:number,h:number){
    const outline=[[0,0],[.62,0],[.71,.026],[.94,.18],[1,.34],[.976,.44],[.88,.55],[.61,.68],[.39,.765],
      [.33,.83],[.35,.955],[.402,.979],[.398,1],[.287,1],[.264,.951],[.263,.75],[0,.71]] as const;
    books.add(mat,new LatheGeometry(outline.map(([u,v])=>new Vector2(u*r,v*h)),36).translate(x,y,.177));
  }
  pot(ivory,.244,levels[1]!,.093,.252);
  pot(clay,-.071,levels[3]!,.092,.193);
  pot(ivory,.052,levels[3]!,.044,.121);
  books.finish();

  if(root.getObjectByName('Reading_Library')){
    remove('Reading_Library',[3.75,6.88,-5.68],[7.10,9.48,-4.91]);
    const wall=new Parts('Terrace_Library',parent);
    wall.group.userData.deviceKey='Reading_Library';
    wall.group.position.set(5.43,6.90,-5.566);
    wall.box(shadow,[0,1.24,.026],[3.19,2.48,.052]);
    wall.box(oak,[0,.112,.222],[3.16,.224,.343]);
    for(const x of [-1.57,-.532,.532,1.57])
      wall.box(oak,[x,1.348,.234],[.048,2.248,.428]);
    for(let tier=0;tier<=5;tier++){
      const y=.28+tier*.442;
      wall.box(oak,[0,y-.026,.244],[3.204,.052,.451]);
      if(tier===5)break;
      for(let bay=0;bay<3;bay++){
        const mid=(bay-1)*1.048;
        const mode=(bay+2*tier)%5;
        let x=mid-.465;
        const count=mode===2?17:mode===1?8:11;
        for(let j=0;j<count;j++){
          const w=.028+.023*rand();
          book(wall,seq++,x,y,.377+.04*rand(),w,.222+.116*rand(),.17+.06*rand());
          x+=w+.002;
        }
        if(mode===2){
          book(wall,seq++,x+.078,y,.396,.039,.315,.201,.24);
        }else if(mode===1){
          const profile=[[0,0],[.068,0],[.097,.04],[.103,.106],[.084,.172],[.04,.204],
            [.037,.247],[.044,.253],[.034,.258],[.028,.239],[0,.215]] as const;
          wall.add(tier%2?clay:ivory,new LatheGeometry(profile.map(v=>new Vector2(...v)),40).translate(mid+.234,y,.28));
        }else{
          for(let j=0;j<3+mode;j++)book(wall,(j+tier+bay)%8,mid+.438-j*.007,y+.041*j,.41-j*.006,
            .041,.30-.01*j,.212,Math.PI/2);
        }
      }
    }
    wall.finish();
  }

  // Turn each set of book spines toward the reader, not the window.
  function desktop(group:string,low:Point,high:Point,origin:Point,angle:number,n:number,device?:string){
    remove(group,low,high);
    const set=new Parts('Books_'+group,parent);
    set.group.position.set(...origin);
    set.group.rotation.y=angle;
    if(device)set.group.userData.deviceKey=device;
    for(const side of [-1,1]){
      set.box(brass,[side*(n*.021+.006),.083,-.083],[.007,.166,.148],.002);
      set.box(brass,[side*(n*.021+.027),.003,-.083],[.046,.006,.148],.002);
    }
    for(let i=0;i<n;i++)book(set,seq++,(i-n/2)*.042,0,rand()*.014,.04,.182+.085*rand(),.158+.018*rand());
    set.finish();
  }
  desktop('Family_Study',[-5.24,4.454,4.60],[-4.84,4.75,4.78],[-5.04,4.455,4.61],Math.PI,9,'Study_Desk_2F');
  desktop('Living_Joinery',[6.59,.857,2.14],[6.76,1.17,2.58],[6.595,.858,2.36],-Math.PI/2,10);
  desktop('Bedroom_2F_A_Suite',[-6.53,4.434,-4.14],[-6.36,4.74,-3.83],[-6.368,4.435,-3.985],Math.PI/2,7);
  const flat=new Parts('Core_Lounge_Decor',parent);
  for(const [x,y,z] of [[tvX+.82,4.274,.302+cabinetOffset],[3.574,4.07,1.73]] as const){
    book(flat,5,x+.143,y,z,.038,.286,.194,Math.PI/2);
    book(flat,3,x+.126,y+.038,z-.007,.034,.244,.185,Math.PI/2);
  }
  flat.finish();
  if(root.getObjectByName('Loggia_Lounge')){
    remove('Loggia_Lounge',[5.44,7.376,2.06],[5.86,7.5,2.40]);
    const stack=new Parts('TerraceBooks',parent);
    stack.group.position.set(5.665,7.377,2.23);
    stack.group.rotation.y=.154;
    book(stack,2,.167,0,.123,.039,.334,.246,Math.PI/2);
    book(stack,6,.145,.039,.109,.031,.292,.212,Math.PI/2);
    stack.finish();
  }
}
