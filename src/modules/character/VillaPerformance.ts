import { Box3, BufferAttribute, Frustum, Matrix4, Mesh, Vector3 } from 'three';
import type { Object3D, Scene, WebGLRenderer } from 'three';
import type { FeatureModule } from '../../types/houseState';

// The two foliage meshes wrap around the site. Their global bounds intersect
// even a narrow interior view. Keep one draw per mesh and the full shadow pass.
function partitionTrees(mesh: Mesh): () => void {
  const geometry = mesh.geometry;
  const index = geometry.index;
  if (!index) return () => {};
  const position = geometry.getAttribute('position');
  const sectors = Array.from({ length: 48 }, () => ({ bounds: new Box3(), start: 0, count: 0 }));
  const vertex = new Vector3();
  const assignments = new Uint8Array(index.count / 3);
  for (let i = 0; i < index.count; i += 3) {
    vertex.fromBufferAttribute(position, index.getX(i));
    const angle = Math.atan2(vertex.z, vertex.x) / (2 * Math.PI) + .5;
    const id = Math.floor(angle * sectors.length) % sectors.length;
    const sector = sectors[id]!;
    assignments[i / 3] = id;
    sector.count += 3;
    for (let j = i; j < i + 3; j++) {
      sector.bounds.expandByPoint(vertex.fromBufferAttribute(position, index.getX(j)));
    }
  }

  // Duplicate the ring of indices (not vertices) so a view across the angle
  // seam can use a contiguous range too. Never draw more than one revolution.
  const packed = new Uint32Array(index.count * 2);
  let offset = 0;
  for (const sector of sectors) {
    sector.start = offset;
    offset += sector.count;
    sector.count = 0;
  }
  for (let i = 0; i < index.count; i += 3) {
    const sector = sectors[assignments[i / 3]!]!;
    for (let j = i; j < i + 3; j++) packed[sector.start + sector.count++] = index.getX(j);
  }
  packed.copyWithin(index.count, 0, index.count);
  const originalRange = { ...geometry.drawRange };
  geometry.setIndex(new BufferAttribute(packed, 1));
  geometry.setDrawRange(0, index.count);
  const clip = new Matrix4();
  const frustum = new Frustum();
  const before = mesh.onBeforeRender;
  const after = mesh.onAfterRender;
  mesh.onBeforeRender = (renderer, scene, camera, geo, mat, group) => {
    before.call(mesh, renderer, scene, camera, geo, mat, group);
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    frustum.setFromProjectionMatrix(clip, camera.coordinateSystem, camera.reversedDepth);
    let first = -1, end = 0, gap = 0, start = 0;
    for (const sector of sectors) {
      if (!sector.count || !frustum.intersectsBox(sector.bounds)) continue;
      if (first < 0) first = sector.start;
      if (sector.start - end > gap) {
        gap = sector.start - end;
        start = sector.start;
      }
      end = sector.start + sector.count;
    }
    if (first < 0) geometry.setDrawRange(0, 0);
    else if (index.count - end + first >= gap) geometry.setDrawRange(first, end - first);
    else geometry.setDrawRange(start, index.count - gap);
  };
  mesh.onAfterRender = (renderer, scene, camera, geo, mat, group) => {
    geometry.setDrawRange(0, index.count);
    after.call(mesh, renderer, scene, camera, geo, mat, group);
  };
  return () => {
    mesh.onBeforeRender = before;
    mesh.onAfterRender = after;
    geometry.dispose();
    geometry.setIndex(index);
    geometry.setDrawRange(originalRange.start, originalRange.count);
  };
}

export class VillaPerformance implements FeatureModule {
  readonly id = 'villa-performance';
  private renderer?: WebGLRenderer;
  private readonly restore: (() => void)[] = [];
  private elapsed = 0;
  private frames = 0;
  private headroom = 0;
  private nativeRatio = 1;
  private ratio = 1;

  init(scene: Scene, root: Object3D): void {
    const previous = scene.onBeforeRender;
    // Use the public Three.js callback to observe the actual drawing buffer.
    scene.onBeforeRender = (...args) => {
      previous.apply(scene, args);
      const renderer = args[0];
      if (this.renderer !== renderer || renderer.getPixelRatio() !== this.ratio) {
        this.renderer = renderer;
        this.nativeRatio = this.ratio = renderer.getPixelRatio();
        this.reset();
      }
    };
    this.restore.push(() => { scene.onBeforeRender = previous; });
    const bounds = new Box3();
    root.traverse(mesh => {
      if (!(mesh instanceof Mesh) || mesh.userData.walkSurface) return;
      const geometry = mesh.geometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const original = mesh.intersectsFrustum;
      mesh.intersectsFrustum = frustum => original.call(mesh, frustum)
        && frustum.intersectsBox(bounds.copy(geometry.boundingBox!).applyMatrix4(mesh.matrixWorld));
      this.restore.push(() => { mesh.intersectsFrustum = original; });
      if (mesh.name === 'Garden_Screen_Trees' || mesh.name === 'Site_Tree_Canopies') {
        this.restore.push(partitionTrees(mesh));
      }
    });
  }

  update(delta: number): void {
    const renderer = this.renderer;
    if (!renderer || !(delta > 0) || !Number.isFinite(delta)) return;
    this.frames++;
    this.elapsed += delta;
    if (this.elapsed < 1.2) return;
    const fps = this.frames / this.elapsed;
    this.frames = this.elapsed = 0;
    // Adjust only the WebGL buffer, leaving HUD, camera, textures and lighting intact.
    // A sustained surplus is required to scale back up after an expensive view.
    this.headroom = fps > 52 ? this.headroom + 1 : 0;
    if (fps >= 30 && this.headroom < 3) return;
    const pixels = renderer.domElement.width * renderer.domElement.height;
    if (!pixels) return;
    const floor = Math.min(this.nativeRatio, Math.max(.55, this.ratio * Math.sqrt(921600 / pixels)));
    const scale = fps < 30 ? Math.max(.68, Math.sqrt(fps / 37)) : 1.12;
    const next = Math.min(this.nativeRatio, Math.max(floor, this.ratio * scale));
    this.headroom = 0;
    if (Math.abs(next - this.ratio) < .005) return;
    this.ratio = next;
    renderer.setPixelRatio(next);
  }

  reset(): void {
    this.frames = this.elapsed = this.headroom = 0;
  }

  dispose(): void {
    for (const restore of this.restore) restore();
    this.restore.length = 0;
    if (this.renderer && this.ratio !== this.nativeRatio) this.renderer.setPixelRatio(this.nativeRatio);
    this.renderer = undefined;
    this.reset();
  }
}
