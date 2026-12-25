import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshLambertMaterial, Vector3 } from 'three';
import type { Object3D } from 'three';

// Each blade in these exported planters is a pair of triangles. Preserve
// its actual root, tip, colour and planting height; bend the midrib and
// taper both edges. Leave flowers and other triangle layouts intact.
export function curvedFoliage(source: BufferGeometry) {
  const position = source.getAttribute('position'), tint = source.getAttribute('color');
  const index = source.index;
  if (!index || !position || !tint) return;
  const points: number[] = [], colors: number[] = [], faces: number[] = [];
  const tip = new Vector3(), base = new Vector3(), left = new Vector3(), right = new Vector3();
  const check = new Vector3(), side = new Vector3(), centre = new Vector3(), vertex = new Vector3();
  const color = new Color(), green = new Color(0x6d954f);
  let curved = 0;
  for (let i=0;i<index.count;) {
    const k = index.getX(i);
    tip.fromBufferAttribute(position,k);
    left.fromBufferAttribute(position,index.getX(i+1));
    base.fromBufferAttribute(position,index.getX(i+2));
    const start = points.length/3;
    if (i+5>=index.count || tip.y-base.y<.08 ||
      !base.equals(check.fromBufferAttribute(position,index.getX(i+3))) ||
      !tip.equals(check.fromBufferAttribute(position,index.getX(i+5)))) {
      for (let j=0;j<3;j++) {
        const at = index.getX(i+j);
        points.push(position.getX(at),position.getY(at),position.getZ(at));
        colors.push(tint.getX(at),tint.getY(at),tint.getZ(at));
      }
      faces.push(start,start+1,start+2);
      i+=3;
      continue;
    }
    right.fromBufferAttribute(position,index.getX(i+4));
    side.subVectors(right,left).multiplyScalar(.37);
    const rise = tip.y-base.y;
    color.fromBufferAttribute(tint,k).lerp(green,.28);
    for (let row=0;row<=4;row++) {
      const t = row*.25, bend = Math.sin(t*Math.PI);
      centre.lerpVectors(base,tip,t*(.59+.41*t));
      centre.y = base.y+rise*(t+.21*bend);
      const width = .04+.88*Math.pow(bend,.68)+.24*(1-t);
      for (let s=-1;s<=1;s++) {
        vertex.copy(centre).addScaledVector(side,s*width);
        if (!s) vertex.y += rise*bend*.029;
        points.push(vertex.x,vertex.y,vertex.z);
        const shade = (.32+.64*t)*(s===0 ? 1.16 : s>0 ? 1 : .83);
        colors.push(color.r*shade,color.g*shade,color.b*shade);
        if (row && s>-1) {
          const end = points.length/3-1;
          faces.push(end-4,end-1,end-3,end-3,end-1,end);
        }
      }
    }
    curved++;
    i+=6;
  }
  if (!curved) return;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(points,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

export function refinePlanting(house: Object3D, group: Object3D, material: MeshLambertMaterial) {
  const undo: (()=>void)[] = [];
  const mat = material.clone();
  mat.vertexColors = true;
  mat.map = null;
  mat.side = DoubleSide;
  mat.onBeforeCompile = material.onBeforeCompile;
  mat.customProgramCacheKey = () => 'garden-planting';
  house.updateWorldMatrix(true,true);
  for (const name of ['Garden_Herbs','Planting_Site_Root','Planting_Floor_02','Planting_Floor_03','Planting_Roof_Terrace']) {
    const original = house.getObjectByName(name);
    if (!(original instanceof Mesh) || !original.visible) continue;
    const geometry = curvedFoliage(original.geometry);
    if (!geometry) continue;
    const mesh = new Mesh(geometry,mat);
    mesh.name = 'Core_'+name;
    mesh.applyMatrix4(original.matrixWorld);
    mesh.receiveShadow = mesh.castShadow = true;
    group.add(mesh);
    original.visible = false;
    undo.push(()=>{original.visible=true; mesh.removeFromParent(); geometry.dispose();});
  }
  return () => { for (const f of undo) f(); mat.dispose(); };
}
