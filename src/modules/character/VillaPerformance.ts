import { Box3, DirectionalLight, Mesh } from 'three';
import type { Object3D, Scene, WebGLRenderer } from 'three';
import type { FeatureModule } from '../../types/houseState';
import { partitionTrees } from './TreeLod';

export class VillaPerformance implements FeatureModule {
  readonly id = 'villa-performance';
  private renderer?: WebGLRenderer;
  private readonly restore: (() => void)[] = [];
  private elapsed = 0;
  private frames = 0;
  private headroom = 0;
  private slowWindows = 0;
  private smooth = false;

  setSmooth(enabled:boolean) {
    this.smooth=enabled;
    this.reset();
  }
  private nativeRatio = 1;
  private ratio = 1;

  init(scene: Scene, root: Object3D): void {
    const previous = scene.onBeforeRender;
    const after = scene.onAfterRender;
    const sun = scene.getObjectByName('Core_Sun');
    let usingCachedShadow = false;
    const restoreSun = () => {
      if (!usingCachedShadow || !(sun instanceof DirectionalLight)) return;
      sun.castShadow = false;
      usingCachedShadow = false;
    };
    // Use the public Three.js callback to observe the actual drawing buffer.
    scene.onBeforeRender = (...args) => {
      previous.apply(scene, args);
      const renderer = args[0];
      if (this.renderer !== renderer || renderer.getPixelRatio() !== this.ratio) {
        this.renderer = renderer;
        this.nativeRatio = this.ratio = renderer.getPixelRatio();
        this.reset();
      }
      // Three.js keys every lit program on the number of shadow lights.
      // Keep the daytime sampler bound while the sun contributes zero light.
      // VillaDaylight owns the cached map, so no depth pass is needed at night.
      if (sun instanceof DirectionalLight && !sun.castShadow && sun.intensity === 0
        && !sun.shadow.autoUpdate && sun.shadow.map) {
        usingCachedShadow = true;
        sun.castShadow = true;
        sun.shadow.needsUpdate = false;
      }
    };
    scene.onAfterRender = (...args) => {
      restoreSun();
      after.apply(scene, args);
    };
    this.restore.push(() => {
      restoreSun();
      scene.onBeforeRender = previous;
      scene.onAfterRender = after;
    });
    const bounds = new Box3();
    root.traverse(mesh => {
      if (!(mesh instanceof Mesh) || mesh.userData.walkSurface) return;
      if (mesh.name === 'Garden_Screen_Trees' || mesh.name === 'Site_Tree_Canopies') {
        this.restore.push(partitionTrees(mesh));
      }
      const geometry = mesh.geometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const original = mesh.intersectsFrustum;
      // Fit-out modules can replace a GLB mesh after performance.init().
      // Test the same buffer Three uses for its sphere, including shadow views.
      mesh.intersectsFrustum = frustum => {
        if (!original.call(mesh, frustum)) return false;
        const current = mesh.geometry;
        if (!current.boundingBox) current.computeBoundingBox();
        return frustum.intersectsBox(bounds.copy(current.boundingBox!).applyMatrix4(mesh.matrixWorld));
      };
      this.restore.push(() => { mesh.intersectsFrustum = original; });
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
    this.headroom = fps > (this.smooth ? 46 : 52) ? this.headroom + 1 : 0;
    this.slowWindows = fps < 30 ? this.slowWindows + 1 : 0;
    // One slow room entry must not trigger an HDR framebuffer reallocation.
    // Wait longer to recover than to shed load. A tab left under GPU
    // pressure can return to the original resolution without reloading.
    if (this.smooth ? this.slowWindows < 3 && this.headroom < 5 : fps >= 30 && this.headroom < 3) return;
    this.slowWindows=0;
    const pixels = renderer.domElement.width * renderer.domElement.height;
    if (!pixels) return;
    const floor = Math.min(this.nativeRatio, Math.max(.55, this.ratio * Math.sqrt(921600 / pixels)));
    const scale = fps < 30 ? Math.max(.68, Math.sqrt(fps / 37)) : this.smooth ? 1.23 : 1.12;
    const next = Math.min(this.nativeRatio, Math.max(floor, this.ratio * scale));
    this.headroom = 0;
    if (Math.abs(next - this.ratio) < .005) return;
    this.ratio = next;
    renderer.setPixelRatio(next);
  }

  reset(): void {
    this.frames = this.elapsed = this.headroom = this.slowWindows = 0;
  }

  dispose(): void {
    for (const restore of this.restore) restore();
    this.restore.length = 0;
    if (this.renderer && this.ratio !== this.nativeRatio) this.renderer.setPixelRatio(this.nativeRatio);
    this.renderer = undefined;
    this.reset();
  }
}
