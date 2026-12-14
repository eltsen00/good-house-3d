import { BufferAttribute, BufferGeometry, Mesh, Vector3 } from 'three';

// _CROWN is packed before Draco reorders the vertices. Each tree has three
// branch sizes (0–2) and three interleaved leaf samples (3–5).
const levels = [
  { mask: 0b111111, leafScale: 1 },
  { mask: 0b011011, leafScale: Math.sqrt(15 / 9) },
  { mask: 0b001001, leafScale: Math.sqrt(15 / 5) },
];

function makeCrown() {
  const ranges = levels.map(() => ({ start: 0, count: 0 }));
  const geometry = new BufferGeometry();
  function allocate() {
    let size = 0;
    for (const range of ranges) {
      range.start = size;
      size += range.count;
      range.count = 0;
    }
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(size * 3), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Int8Array(size * 3), 3, true));
    geometry.setAttribute('color', new BufferAttribute(new Uint8Array(size * 3), 3, true));
  }
  function select(level: number) {
    const { start, count } = ranges[level]!;
    geometry.setDrawRange(start, count);
  }
  return { ranges, geometry, allocate, select };
}

// Bake contiguous, static draw ranges once. A camera crossing a threshold
// changes just the range; it never uploads geometry or recreates materials.
export function partitionTrees(mesh: Mesh): () => void {
  const source = mesh.geometry;
  const index = source.index;
  const tags = source.getAttribute('_crown');
  const position = source.getAttribute('position');
  const normal = source.getAttribute('normal');
  const color = source.getAttribute('color');
  const count = Number(mesh.userData.crownCount);
  if (!index || !tags || !normal || !color || !Number.isInteger(count) || count < 1) return () => {};
  const crowns = Array.from({ length: count }, makeCrown);
  for (let i = 0; i < index.count; i += 3) {
    const tag = Math.round(tags.getX(index.getX(i)));
    const tree = crowns[tag >> 3];
    if (!tree || (tag & 7) > 5) return () => {};
    for (let l = 0; l < levels.length; l++) {
      if (levels[l]!.mask & (1 << (tag & 7))) tree.ranges[l]!.count += 3;
    }
  }
  for (const tree of crowns) tree.allocate();
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), centre = new Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const tag = Math.round(tags.getX(index.getX(i)));
    const kind = tag & 7;
    const tree = crowns[tag >> 3]!;
    const attributes = tree.geometry.attributes;
    a.fromBufferAttribute(position, index.getX(i));
    b.fromBufferAttribute(position, index.getX(i + 1));
    c.fromBufferAttribute(position, index.getX(i + 2));
    centre.addVectors(a, b).add(c).multiplyScalar(1 / 3);
    for (let l = 0; l < levels.length; l++) {
      const level = levels[l]!;
      if (!(level.mask & (1 << kind))) continue;
      // Compensate for fewer leaves without thickening the trunks.
      const scale = kind >= 3 ? level.leafScale : 1;
      const range = tree.ranges[l]!;
      for (let j = 0; j < 3; j++) {
        const from = index.getX(i + j);
        const to = range.start + range.count++;
        const p = j === 0 ? a : j === 1 ? b : c;
        attributes.position!.setXYZ(to,
          centre.x + (p.x - centre.x) * scale,
          centre.y + (p.y - centre.y) * scale,
          centre.z + (p.z - centre.z) * scale);
        attributes.normal!.setXYZ(to, normal.getX(from), normal.getY(from), normal.getZ(from));
        attributes.color!.setXYZ(to, color.getX(from), color.getY(from), color.getZ(from));
      }
    }
  }

  const before = mesh.onBeforeRender, shadow = mesh.onBeforeShadow, after = mesh.onAfterShadow;
  const parts = crowns.map((tree, i) => {
    const part = i === 0 ? mesh : new Mesh(tree.geometry, mesh.material);
    if (i === 0) mesh.geometry = tree.geometry;
    else {
      part.name = mesh.name + '_Crown_' + (i + 1);
      part.userData = { collidable: false, pickable: false };
      part.castShadow = mesh.castShadow;
      part.receiveShadow = mesh.receiveShadow;
      mesh.add(part);
    }
    tree.geometry.computeBoundingSphere();
    const centre = tree.geometry.boundingSphere!.center;
    const eye = new Vector3();
    let tier = 0;
    tree.select(tier);
    part.onBeforeRender = (renderer, scene, camera, geo, mat, group) => {
      before.call(part, renderer, scene, camera, geo, mat, group);
      eye.setFromMatrixPosition(camera.matrixWorld);
      const distance = part.worldToLocal(eye).distanceTo(centre);
      // Two metres of hysteresis avoid flicker while walking near a boundary.
      tier = distance < (tier === 0 ? 11 : 9) ? 0 : distance < (tier === 2 ? 27 : 29) ? 1 : 2;
      tree.select(tier);
    };
    part.onBeforeShadow = (...args) => {
      shadow.apply(part, args);
      tree.select(2);
    };
    part.onAfterShadow = (...args) => {
      tree.select(tier);
      after.apply(part, args);
    };
    return part;
  });
  return () => {
    for (const part of parts) {
      if (part !== mesh) part.removeFromParent();
      part.geometry.dispose();
    }
    mesh.geometry = source;
    mesh.onBeforeRender = before;
    mesh.onBeforeShadow = shadow;
    mesh.onAfterShadow = after;
  };
}
