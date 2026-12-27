import { Mesh, PlaneGeometry, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Undo } from './InteriorParts';

// Keep the indoor coordinate system and change only the south grade.
// Three 130 mm rises connect the street approach to the original threshold.
export const rise=.13, drop=3*rise, landing=.09, forecourt=landing-drop;
export const rampLeft=-2.66, rampRight=-1.34, rampHead=7.18, rampFoot=11.86;
export const patioStart=7.94, patioEnd=11.295, sill=.054, apron=6.04;
export const patioSeatX=2.88, patioSeatZ=9.62;
export function patioHeight(z:number){
  const t=Math.min(1,Math.max(0,(z-apron)/(patioStart-apron)));
  return sill+(forecourt-sill)*t;
}
export const driveHead=6.24, driveFoot=8.7;
// Park on the west side of the flat apron, nose towards the street (+Z).
export const outdoorParking={x:-6.95,z:10.86,yaw:-Math.PI/2};

// The lawn continues behind the house at the original level. Lower the
// driveway strip first, then meet the street on either side of the garden.
export function gradedLawn(outer=false){
  const size=outer?180:19,depth=outer?180:16;
  const xs=[-size,-9.43,-9.34,.74,.815,9.58,11.01,size];
  const zs=[-depth,apron,driveHead,patioStart,8.19,11.54,13.45,...(outer?[18.02,19.7]:[]),depth];
  const geo=new PlaneGeometry(1,1,xs.length-1,zs.length-1);
  const pos=geo.getAttribute('position'),uv=geo.getAttribute('uv');
  for(let k=0;k<pos.count;k++){
    const x=xs[k%xs.length]!,z=zs[Math.floor(k/xs.length)]!;
    let cut=0;
    if(z>=13.45 && z<19.7)cut=drop;
    else if(z<13.45 && x>=-9.34 && x<=9.58){
      if(x>=.815)cut=sill-patioHeight(z);
      else if(z>driveHead)cut=drop*Math.min(1,(z-driveHead)/(8.19-driveHead));
    }
    pos.setXYZ(k,x,(outer?-.045:-.03)-cut,z);
    uv.setXY(k,.5+x/(2*size),.5-z/(2*depth));
  }
  geo.computeVertexNormals();
  return geo;
}

export function gradeSite(root:Object3D,proxy:Mesh,undo:Undo){
  const turf=root.getObjectByName('Site_Ground');
  if(!(turf instanceof Mesh))return;
  const old=turf.geometry;
  const geo=gradedLawn().applyMatrix4(turf.matrixWorld.clone().invert());
  turf.geometry=geo;
  undo.push(()=>{turf.geometry=old;geo.dispose();});
  for(const name of ['Street_Asphalt','Street_Edge_North','Driveway_Car_02']){
    const item=root.getObjectByName(name);
    if(!item)continue;
    const y=item.position.y;
    item.position.y-=drop;
    item.updateMatrix();
    undo.push(()=>{item.position.y=y;item.updateMatrix();});
  }
  // The car, road and kerb are merged into the same exported walk mesh.
  const original=proxy.geometry,copy=original.clone(),v=new Vector3();
  const inv=proxy.matrixWorld.clone().invert(),pos=copy.getAttribute('position');
  for(let i=0;i<pos.count;i++){
    v.fromBufferAttribute(pos,i).applyMatrix4(proxy.matrixWorld);
    if(v.z<13.43){
      if(!(v.x< -3.5 && v.x> -8.5 && v.z>8.7 && v.z<11.2))continue;
      // The original car faces +X and its centre is baked into the walk mesh.
      const x=v.x+5.97,z=v.z-9.92;
      v.x=outdoorParking.x-z;
      v.z=outdoorParking.z+x;
    }
    v.y-=drop;v.applyMatrix4(inv);
    pos.setXYZ(i,v.x,v.y,v.z);
  }
  copy.computeBoundingBox();copy.computeBoundingSphere();
  proxy.geometry=copy;
  undo.push(()=>{proxy.geometry=original;copy.dispose();});
}
