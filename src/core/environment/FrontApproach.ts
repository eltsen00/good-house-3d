import { Box3, BoxGeometry, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import type { Group, Object3D } from 'three';
import { hide, omitParts, type Undo } from './InteriorParts';
import { levelGarden } from './LevelGarden';
import { Trim } from './Trim';
import { driveFoot, driveHead, forecourt, gradeSite, landing, rampFoot, rampHead, rampLeft, rampRight, rise } from './EntryGrade';

export function frontApproach(root:Object3D,proxy:Mesh,path:Mesh,access:Group,undo:Undo){
  const court=root.getObjectByName('Front_Forecourt'),drive=root.getObjectByName('Driveway_Main');
  if(!(court instanceof Mesh && drive instanceof Mesh))return false;
  const old=[path,court,drive].map(o=>new Box3().setFromObject(o,true));
  const cleanup:Undo=[];
  const removed=omitParts(proxy,cleanup,b=>old.some(box=>
    box.min.distanceTo(b.min)<.006 && box.max.distanceTo(b.max)<.006));
  if(removed!==3){for(const restore of cleanup.reverse())restore();return false;}
  undo.push(...cleanup);
  for(const item of [path,court])hide(item,undo);
  gradeSite(root,proxy,undo);

  const p=new Trim('Front_Approach',access);
  p.group.userData.collidable=false;
  const stone=path.material as MeshStandardMaterial;
  const graphite=new MeshStandardMaterial({color:0x3c4142,roughness:.75});
  const oak=new MeshStandardMaterial({color:0x985c33,roughness:.49});
  const edge=new MeshStandardMaterial({color:0x887359,emissive:0xffbc72,emissiveIntensity:0});
  edge.name='Entrance stair strip';
  undo.push(()=>{graphite.dispose();oak.dispose();edge.dispose();});
  const left=rampRight,right=.815,head=7.45,run=.385,foot=head+2*run;
  const base=forecourt-.15;
  function box(m:MeshStandardMaterial,x:number,u:number,z:number,w:number,b:number,h:number,r=.005){
    p.box(m,[(x+u)/2,(h+b)/2,(z+w)/2],[u-x,h-b,w-z],r);
  }
  function line(m:MeshStandardMaterial,x:number,width:number,z:number,w:number,h:number,k:number,thick:number){
    p.add(m,new BoxGeometry(width,thick,Math.hypot(w-z,h-k))
      .rotateX(Math.atan2(h-k,w-z)).translate(x,(h+k)/2,(z+w)/2));
  }
  // Upper landing wraps around the top of the ramp. Keep the door swing clear.
  box(stone,rampLeft,right,5.95,rampHead,base,landing-.002);

  box(stone,rampLeft,right,rampFoot,13.46,base,forecourt);
  box(stone,rampRight,right,foot,rampFoot,base,forecourt);
  // Recessed graphite risers, a full depth stone cap and a concealed warm strip.
  for(let j=0;j<3;j++){
    const z=head+j*run, h=landing-j*rise, back=j?z-run:rampHead;
    box(graphite,left+.033,right-.033,j?back-.046:back,z-.045,base,h-.051);
    box(stone,left,right,back,z,h-.052,h,.008);
    box(edge,left+.095,right-.095,z-.046,z-.005,h-.069,h-.051,.002);
  }
  // Constant-slope slab with a dressed side face and closely spaced joints.
  const ramp=new BoxGeometry(rampRight-rampLeft,1,rampFoot-rampHead);
  const pos=ramp.getAttribute('position');
  for(let i=0;i<pos.count;i++){
    const z=pos.getZ(i)+(rampHead+rampFoot)/2;
    const t=(z-rampHead)/(rampFoot-rampHead);
    pos.setXYZ(i,pos.getX(i)+(rampLeft+rampRight)/2,pos.getY(i)>0?landing-3*rise*t:base,z);
  }
  ramp.computeVertexNormals();
  p.add(stone,ramp);
  for(let i=1;i<9;i++){
    const z=rampHead+(rampFoot-rampHead)*i/9,h=landing-3*rise*i/9;
    p.strip(graphite,(rampLeft+rampRight)/2,h+.0003,z,1.17,.001,.006);
  }
  for(const x of [rampLeft+.046,rampRight-.046]){
    line(graphite,x,.088,rampHead,rampFoot,landing+.033,forecourt+.033,.075);
    // Low curb on the stair side keeps the view of the steps unobstructed.
    if(x>rampRight-.1)continue;
    for(let j=0;j<=4;j++){
      const z=rampHead+(rampFoot-rampHead)*j/4;
      p.box(graphite,[x,landing-3*rise*j/4+.458,z],[.04,.892,.041]);
    }
    line(graphite,x,.046,rampHead,rampFoot,landing+.89,forecourt+.89,.038);
    line(oak,x,.069,rampHead-.024,rampFoot+.024,landing+.924,forecourt+.924,.042);
  }
  // Protect the edge of the drive without narrowing the ramp entrance.
  box(graphite,-9.413,-9.332,6.24,13.42,base,.002);
  levelGarden(root,proxy,p,stone,graphite,undo);
  p.finish();

  function walk(x:number,u:number,z:number,w:number,h:number,k=h){
    const geom=new PlaneGeometry(u-x,Math.hypot(w-z,h-k));
    geom.rotateX(-Math.PI/2+Math.atan2(h-k,w-z));
    const plane=new Mesh(geom,proxy.material);
    plane.position.set((x+u)/2,(h+k)/2,(z+w)/2);
    plane.userData={walkSurface:true,pickable:false};
    plane.visible=false;access.add(plane);
  }
  // Keep the original driveway material and UVs. Flatten the parking bay
  // below the garage apron so that all four wheels meet the concrete.
  const source=drive.geometry,geo=new PlaneGeometry(1,1,1,3);
  const rows=[6.162,driveHead,driveFoot,13.46],points=geo.getAttribute('position');
  for(const [i,z] of rows.entries()){
    const y=i<2?landing:forecourt;
    points.setXYZ(2*i,-9.4,y,z);points.setXYZ(2*i+1,rampLeft,y,z);
    geo.getAttribute('uv').setY(2*i,1-(z-6.162)/7.298);
    geo.getAttribute('uv').setY(2*i+1,1-(z-6.162)/7.298);
    if(i)walk(-9.4,rampLeft,rows[i-1]!,z,i<=2?landing:forecourt,y);
  }
  geo.computeVertexNormals();geo.applyMatrix4(drive.matrixWorld.clone().invert());
  drive.geometry=geo;
  undo.push(()=>{drive.geometry=source;geo.dispose();});
  walk(rampLeft,right,5.95,rampHead,landing);
  walk(rampLeft,rampRight,rampHead,rampFoot,landing,forecourt);
  walk(rampRight,right,rampHead,head-.06,landing);
  walk(rampRight,right,head-.06,foot+.11,landing,forecourt);
  walk(rampRight,right,foot+.11,rampFoot,forecourt);
  walk(rampLeft,right,rampFoot,13.46,forecourt);
  // The raised spine keeps a shortcut across the side of the staircase
  // from dropping the player onto the lower approach.
  const spine=new Mesh(new BoxGeometry(.078,.445,rampFoot-rampHead-.22),proxy.material);
  spine.position.set(rampRight-.046,-.078,(rampHead+rampFoot)/2);
  spine.visible=false;spine.userData={walkSurface:true,pickable:false};
  access.add(spine);
  // Vertical collision on the handrail, separate from the sloped floor.
  const rail=new Mesh(new BoxGeometry(.075,1.31,rampFoot-rampHead),proxy.material);
  rail.position.set(rampLeft+.046,.35,(rampFoot+rampHead)/2);
  rail.visible=false;rail.userData={walkSurface:true,pickable:false};
  access.add(rail);
  return true;
}
