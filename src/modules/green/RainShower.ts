import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, LineBasicMaterial, LineSegments,
  Mesh, MeshBasicMaterial, Raycaster, RingGeometry,
} from 'three';
import type { Intersection, Object3D } from 'three';

const RAIN_TOP = 14;
const ROOF_STOP = 10.4;

// Sample the actual module faces once per streak. Gaps between modules
// remain open, and a roof without an array uses the original stopping height.
function roofHeightSampler(root: Object3D): (x: number, z: number) => number {
  const panels = root.getObjectByName('PV_Modules');
  if (!panels) return () => ROOF_STOP;
  panels.updateWorldMatrix(true, true);
  const ray = new Raycaster();
  ray.ray.direction.set(0, -1, 0).transformDirection(root.matrixWorld);
  const hits: Intersection[] = [];
  return (x, z) => {
    ray.ray.origin.set(x, RAIN_TOP, z).applyMatrix4(root.matrixWorld);
    hits.length = 0;
    ray.intersectObject(panels, true, hits);
    const hit = hits[0];
    // Leave a centimetre above the glass for the raised cell grid.
    return hit ? Math.max(ROOF_STOP, root.worldToLocal(hit.point).y + 0.01) : ROOF_STOP;
  };
}

/** Outdoor rain in villa coordinates. Each streak stops at the roof or garden below it. */
export class RainShower {
  private readonly geometry = new BufferGeometry();
  private readonly material = new LineBasicMaterial({
    color: 0xa4e0fb, transparent: true, opacity: 0.46, depthWrite: false, toneMapped: false,
  });
  private readonly lines = new LineSegments(this.geometry, this.material);
  private readonly positions: BufferAttribute;
  private readonly drops: number[] = [];
  private readonly ripple = new Mesh(
    new RingGeometry(0.95, 1, 48),
    new MeshBasicMaterial({ color: 0xa0edf2, transparent: true, depthWrite: false }),
  );

  constructor(root: Object3D) {
    const roofHeight = roofHeightSampler(root);
    // Keep the stair enclosure, pergola, balcony and interior free of streaks.
    for (let i = 0; i < 1900; i++) {
      const roof = i < 1240;
      const x = roof ? -7.1 + Math.random() * 10.4 : 7.9 + Math.random() * 3.5;
      const z = roof ? 0.4 + Math.random() * 5.73 : -1.6 + Math.random() * 7.25;
      const floor = roof ? roofHeight(x, z) : x < 9.34 && z < 0.72 ? 1.64
        : x < 8.78 && z > 4.1 ? 1.96 : 0.15;
      this.drops.push(x, z, floor, Math.random(), 5.2 + Math.random() * 3.1);
    }
    this.positions = new BufferAttribute(new Float32Array(this.drops.length / 5 * 6), 3)
      .setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('position', this.positions);
    this.lines.name = 'Rainwater_Shower';
    this.lines.visible = false;
    this.lines.frustumCulled = false;
    this.lines.userData.pickable = false;
    this.lines.userData.collidable = false;
    root.add(this.lines);
    this.ripple.name = 'Rainwater_Ripple';
    this.ripple.rotation.x = -Math.PI / 2;
    this.ripple.position.set(-0.16, 0.005, 0.12);
    this.ripple.userData.pickable = false;
    this.ripple.userData.collidable = false;
    this.ripple.visible = false;
    root.getObjectByName('RainGarden_Pool')?.add(this.ripple);
  }

  render(seconds: number, active: boolean, overflowing = false): void {
    this.ripple.visible = overflowing;
    if (overflowing) {
      const wave = seconds % 1;
      this.ripple.scale.setScalar(0.035 + wave * 0.31);
      this.ripple.material.opacity = (1 - wave) * 0.75;
    }
    this.lines.visible = active;
    if (!active) return;
    for (let i = 0, j = 0; i < this.drops.length; i += 5, j += 2) {
      const x = this.drops[i]!;
      const z = this.drops[i + 1]!;
      const floor = this.drops[i + 2]!;
      const speed = this.drops[i + 4]!;
      const height = RAIN_TOP - floor;
      const y = RAIN_TOP - (this.drops[i + 3]! * height + seconds * speed) % height;
      this.positions.setXYZ(j, x, y, z);
      // Keep both endpoints in the same vertical column at panel edges.
      this.positions.setXYZ(j + 1, floor >= ROOF_STOP ? x : x + 0.009, y + speed * 0.019, z);
    }
    this.positions.needsUpdate = true;
  }

  dispose(): void {
    this.ripple.removeFromParent();
    this.ripple.geometry.dispose();
    this.ripple.material.dispose();
    this.lines.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
