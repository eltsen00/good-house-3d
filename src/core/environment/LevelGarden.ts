import { BoxGeometry, Mesh, PlaneGeometry, Vector3 } from 'three';
import type { Box3, Object3D } from 'three';
import { hide, omitParts, type Finish, type Undo } from './InteriorParts';
import type { Trim } from './Trim';
import { apron, forecourt, patioEnd, patioHeight, patioSeatX, patioSeatZ, patioStart, sill } from './EntryGrade';

// The exporter batches the site by material. Regrade in world space so the
// visible solids and the merged navigation copy receive the same profile.
function reshape(mesh:Mesh,undo:Undo,change:(p:Vector3)=>void){
  const old=mesh.geometry,g=old.clone(),a=g.getAttribute('position');
  const inv=mesh.matrixWorld.clone().invert(),point=new Vector3();
  for(let i=0;i<a.count;i++){
    point.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld);
    change(point);
    point.applyMatrix4(inv);
    a.setXYZ(i,point.x,point.y,point.z);
  }
  g.computeBoundingBox();g.computeBoundingSphere();
  mesh.geometry=g;
  undo.push(()=>{mesh.geometry=old;g.dispose();});
}

const entryPot=({min:a,max:b}:Box3)=>a.x>-2.84&&b.x<-.60&&a.z>12.62&&b.z<13.32;
const mullion=({min:a,max:b}:Box3)=>a.x>4.62&&b.x<4.68&&a.z>5.86&&b.z<5.99&&b.y>3;
const gardenStone=(x:number,z:number)=>x>4.54&&x<11.22&&z>4.92&&z<10.81&&Math.abs(z+.982*x-15.598)<.84;

export function levelGarden(root:Object3D,proxy:Mesh,p:Trim,stone:Finish,trim:Finish,undo:Undo){
  const ground=root.getObjectByName('Raised_Garden_Lawn'),wood=root.getObjectByName('Front_Patio');
  if(!(ground instanceof Mesh && wood instanceof Mesh))return;
  hide(ground,undo);
  omitParts(proxy,undo,b=>{
    const {min:a,max:c}=b;
    if(entryPot(b)||mullion(b))return true;
    if(Math.abs(a.x-1.05)<.005&&Math.abs(c.x-9.25)<.005&&Math.abs(a.z-5.6)<.005)return true;
    if(a.x>1.32&&c.x<5.12&&a.z>7.04&&c.z<10.91&&a.y>.30&&c.y<.33)return true;
    if(a.x>2.01&&c.x<4.49&&a.z>7.59&&c.z<10.86&&c.y<1.19)return true;
    return a.x>2.03&&c.x<7.27&&a.z>5.86&&c.z<5.99&&c.y<.19;
  });
  root.getObjectByName('FlowerBoxes_Site_Root')?.traverse(o=>{
    if(o instanceof Mesh)omitParts(o,undo,entryPot);
  });
  const plants=root.getObjectByName('Planting_Site_Root');
  if(plants instanceof Mesh){
    omitParts(plants,undo,b=>b.min.z>12&&b.min.x>-3.5&&b.max.x<.2);
    reshape(plants,undo,v=>{
      if(v.x>0)v.y-=(v.z<8?.31-sill:.31-forecourt);
    });
  }
  const herbs=root.getObjectByName('Garden_Herbs');
  if(herbs instanceof Mesh){
    // Trim whole tufts, including the tips overhanging the stepping stones.
    omitParts(herbs,undo,({min:a,max:b})=>
      b.z>5.96&&a.z<13.5&&b.x>-9.48&&a.x<5.27 ||
      b.z>4.77&&a.x<11.37&&a.z<11.1&&b.x>4.38&&
        a.z+.982*a.x<16.59&&b.z+.982*b.x>14.6 ||
      a.y>.29&&b.x>7.99&&b.z>8.45&&a.z<10.75 ||
      b.x>6.11&&a.x<7.96&&b.z>10.23&&a.z<11.28);
    reshape(herbs,undo,v=>{
      if(v.x>0&&v.x<9.75&&v.z>5.75&&v.z<11.6)v.y+=patioHeight(v.z)-.37;
    });
  }

  // Drop the track to floor level. Only the moving leaves meet in the middle.
  const frame=root.getObjectByName('Window_LivingRoom_Frame');
  if(frame instanceof Mesh){
    omitParts(frame,undo,mullion);
    reshape(frame,undo,v=>{if(v.y<.2)v.y-=.12;});
  }
  const pane=root.getObjectByName('Window_LivingRoom_Glass');
  if(pane instanceof Mesh){
    const y=pane.position.y,sy=pane.scale.y;
    pane.position.y-=.06;pane.scale.y*=3.04/2.92;pane.updateMatrix();
    undo.push(()=>{pane.position.y=y;pane.scale.y=sy;pane.updateMatrix();});
  }

  function grade(v:Vector3,name:string){
    const {x,y,z}=v;
    if(name==='Garden_Path'||(name==='WalkObstacles'&&gardenStone(x,z)&&
        (Math.abs(y-.273)<.002||Math.abs(y-.366)<.002||Math.abs(y+.021)<.002||Math.abs(y-.072)<.002))){
      v.y=patioHeight(z)-.018+(y-(z>6.5?.366:.072));
    }else if(x>5.80&&x<6.68&&z>6.06&&z<6.74&&y>=.309&&y<.82){
      v.y=y<.32?forecourt:y-(.31-sill);
    }else if(x>8.15&&x<9.09&&z>8.62&&z<10.58&&y>=.309&&y<.82){
      v.y-=.31-forecourt+(y<.32?.1:0);
    }else if(x>.82&&x<9.39&&z>11.16&&z<11.61&&y<2.01){
      v.y-=.354;
    }else if(x>6.79&&x<6.97&&z>6.02&&z<8&&Math.abs(y)<.002){
      v.y=patioHeight(z)-.10;
    }
  }
  for(const name of ['Garden_Path','FlowerBoxes_Site_Root','Garden_Walls','Porch_Screen','WalkObstacles']){
    root.getObjectByName(name)?.traverse(o=>{
      if(o instanceof Mesh)reshape(o,undo,v=>grade(v,name));
    });
  }

  const access=p.group.parent!;
  function collision(g:BoxGeometry|PlaneGeometry,x:number,y:number,z:number){
    const mesh=new Mesh(g,proxy.material);
    mesh.position.set(x,y,z);mesh.visible=false;
    mesh.userData={walkSurface:true,pickable:false};
    access.add(mesh);
  }
  function paving(x:number,u:number,z:number,w:number,h:number,k=h,floorOffset=0){
    const g=new BoxGeometry(u-x,1,w-z),a=g.attributes.position!;
    const center=(x+u)/2,mid=(z+w)/2;
    for(let i=0;i<a.count;i++){
      a.setXYZ(i,center+a.getX(i),a.getY(i)<0?forecourt-.15:a.getZ(i)<0?h:k,mid+a.getZ(i));
    }
    g.computeVertexNormals();p.add(stone,g);
    collision(new PlaneGeometry(u-x,Math.hypot(w-z,h-k)).rotateX(-Math.PI/2+Math.atan2(h-k,w-z)),
      center,(h+k)/2+floorOffset,mid);
  }
  paving(.815,6.805,5.76,apron,sill);
  paving(.815,6.805,apron,patioStart,sill,forecourt);
  paving(.815,5.115,patioStart,patioEnd,forecourt-.016,forecourt-.016,.016);
  paving(6.2,7.86,10.32,11.2,forecourt);
  // Flush stone border, oak boards and continuous crosswalk at the stair foot.
  p.strip(stone,1.07,forecourt-.008,(patioStart+patioEnd)/2,.51,.016,patioEnd-patioStart);
  reshape(wood,undo,v=>{
    v.y+=forecourt-.326;
    v.z=patioStart+(v.z-7.043)*(patioEnd-patioStart)/(10.9-7.043);
  });
  p.strip(trim,4.65,sill+.004,5.843,5.18,.008,.034);
  for(let i=1;i<5;i++){
    const z=apron+i*(patioStart-apron)/5;
    p.strip(trim,3.81,patioHeight(z)+.0005,z,5.99,.001,.005);
  }
  // A low return closes off only the exposed side of the entrance stair.
  p.box(trim,[.866,-.139,7.098],[.102,.592,2.212],.008);
  collision(new BoxGeometry(.102,.592,2.212),.866,-.139,7.098);
  for(const [dx,dz,w,d] of [[0,-1.16,2.31,.76],[-.81,1.174,.766,.76],[.81,1.174,.766,.76],[0,0,1.11,.55]] as const)
    collision(new BoxGeometry(w,.64,d),patioSeatX+dx,forecourt+.32,patioSeatZ+dz);
}
