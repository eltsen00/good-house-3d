import {
  Box3, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3,
} from 'three';
import type { Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Point = [number,number,number];
export type Finish = MeshStandardMaterial;
export type Undo = (()=>void)[];

// Several GLB meshes combine unrelated objects by material. Identify whole
// connected parts across UV seams, leaving all other triangles untouched.
export function omitParts(mesh: Mesh, undo: Undo, match: (box:Box3)=>boolean) {
  const source:BufferGeometry=mesh.geometry;
  const index=source.index, pos=source.getAttribute('position');
  if (!index || !pos || source.groups.length) return 0;
  const links=new Uint32Array(pos.count), keys=new Map<string,number>();
  const point=new Vector3();
  for(let i=0;i<pos.count;i++) {
    point.fromBufferAttribute(pos,i);
    const key=point.x+','+point.y+','+point.z;
    links[i]=keys.get(key)??i;
    keys.set(key,i);
  }
  function root(i:number) {
    while(links[i]!==i) {
      links[i]=links[links[i]!]!;
      i=links[i]!;
    }
    return i;
  }
  for(let k=0;k<index.count;k+=3) {
    const first=root(index.getX(k));
    links[root(index.getX(k+1))]=first;
    links[root(index.getX(k+2))]=first;
  }
  const boxes=new Map<number,Box3>();
  for(let i=0;i<pos.count;i++){
    const id=root(i);
    let box=boxes.get(id);
    if(!box) boxes.set(id,box=new Box3());
    box.expandByPoint(point.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld));
  }
  const omit=new Set<number>();
  for(const [id,box] of boxes) if(match(box)) omit.add(id);
  if(!omit.size) return 0;
  if(omit.size===boxes.size) {
    hide(mesh,undo);
  } else {
    const keep:number[]=[];
    // A previous replacement may already have hidden a tail of this batch.
    const {start,count}=source.drawRange;
    const end=Math.min(index.count,start+count);
    for(let k=start;k+2<end;k+=3) {
      if(!omit.has(root(index.getX(k)))) keep.push(index.getX(k),index.getX(k+1),index.getX(k+2));
    }
    const copy=source.clone();
    copy.setIndex(keep);
    copy.setDrawRange(0,Infinity);
    mesh.geometry=copy;
    undo.push(()=>{mesh.geometry=source;copy.dispose();});
  }
  return omit.size;
}

export function hide(node:Object3D,undo:Undo) {
  const visible=node.visible;
  node.visible=false;
  undo.push(()=>{node.visible=visible;});
}

// One batch per finish per room keeps off-camera rooms frustum-cullable.
export class Parts {
  readonly group=new Group();
  private readonly batches=new Map<Finish,BufferGeometry[]>();
  constructor(name:string,parent:Group) {
    this.group.name=name;
    parent.add(this.group);
  }

  add(mat:Finish,g:BufferGeometry) {
    let batch=this.batches.get(mat);
    if(!batch) this.batches.set(mat,batch=[]);
    if(!g.index) g.setIndex(Array.from({length:g.getAttribute('position').count},(_,i)=>i));
    batch.push(g);
  }

  box(mat:Finish,at:Point,dimensions:Point,radius=.006) {
    const g=new RoundedBoxGeometry(...dimensions,2,radius).translate(...at);
    this.add(mat,g);
  }

  surface(mat:Finish, nx:number, ny:number, sample:(u:number,v:number)=>Point, w=1,h=1,reverse=false) {
    const data:number[]=[], uv:number[]=[], indices:number[]=[];
    for(let j=0;j<=ny;j++) for(let i=0;i<=nx;i++) {
      const u=i/nx,v=j/ny,k=data.length/3;
      data.push(...sample(u,v));
      uv.push(w*u,h*v);
      if(i && j) indices.push(k-nx-2,k-nx-1,k,k-nx-2,k,k-1);
    }
    if(reverse) indices.reverse();
    const g=new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute(data,3));
    g.setAttribute('uv',new Float32BufferAttribute(uv,2));
    g.setIndex(indices);
    g.computeVertexNormals();
    this.add(mat,g);
  }

  finish() {
    for(const [mat,pieces] of this.batches) {
      const geometry=mergeGeometries(pieces);
      for(const g of pieces) g.dispose();
      this.group.add(new Mesh(geometry,mat));
    }
    this.batches.clear();
  }
}
