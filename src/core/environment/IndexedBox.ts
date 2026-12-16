import { BoxGeometry, BufferAttribute } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

function faceGrid(segments:number) {
  const side=2*segments+1;
  const grid=new BoxGeometry(1,1,1,side,side,side);
  const index=grid.index!;
  const source=new Uint32Array(6*(side+1)**2);
  for (let i=index.count-1;i>=0;i--) source[index.getX(i)]=i;
  return { index,source };
}
const grids=new Map<number,ReturnType<typeof faceGrid>>();

// RoundedBoxGeometry expands the six face grids into triangle soup. Restore
// each grid separately, preserving the UV seams and normals at face borders.
// These geometries are temporary inputs to mergeGeometries, never drawn alone.
export function indexedBox(w:number,h:number,d:number,segments:number,radius:number) {
  const box=new RoundedBoxGeometry(w,h,d,segments,radius);
  let grid=grids.get(segments);
  if (!grid) grids.set(segments,grid=faceGrid(segments));
  const {index,source}=grid;
  for (const name of ['position','normal','uv']) {
    const {array,itemSize}=box.getAttribute(name);
    const packed=new Float32Array(source.length*itemSize);
    for (let i=0;i<source.length;i++) {
      const start=source[i]!*itemSize;
      for (let j=0;j<itemSize;j++) packed[i*itemSize+j]=array[start+j]!;
    }
    box.setAttribute(name,new BufferAttribute(packed,itemSize));
  }
  return box.setIndex(index);
}
