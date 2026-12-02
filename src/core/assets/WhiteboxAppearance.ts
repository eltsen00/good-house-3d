import { DoubleSide, Mesh, MeshStandardMaterial } from 'three';
import type { Material, Object3D } from 'three';

/** Debug-only reversible override. Retains originals so model disposal still releases every texture. */
export class WhiteboxAppearance {
  private readonly originals = new Map<Mesh, Material | Material[]>();
  private readonly white = new MeshStandardMaterial({ color: 0xe1e5e2, roughness: 0.9, metalness: 0, side: DoubleSide });
  private enabled = false;
  private disposed = false;

  constructor(root: Object3D) {
    root.traverse((object) => { if (object instanceof Mesh) this.originals.set(object, object.material); });
  }

  setEnabled(enabled: boolean): void {
    if (this.disposed || enabled === this.enabled) return;
    this.enabled = enabled;
    for (const [mesh, material] of this.originals) mesh.material = enabled ? this.white : material;
  }

  dispose(): void {
    if (this.disposed) return;
    this.setEnabled(false);
    this.disposed = true;
    this.originals.clear();
    this.white.dispose();
  }
}
