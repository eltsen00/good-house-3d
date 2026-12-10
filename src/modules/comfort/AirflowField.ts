/**
 * Airflow particles for the "comfort" feature: when the store reports an open
 * window, a thin stream of air particles drifts from that window into the room.
 *
 * The field is purely decorative but state-driven: it owns no timers, spawns
 * nothing when the window is closed, and reuses one `Points` draw call with a
 * preallocated particle pool so the render loop stays allocation-free.
 */
import {
  AdditiveBlending, Box3, BufferAttribute, BufferGeometry, DynamicDrawUsage, Object3D, Points, PointsMaterial, Scene, Vector3,
} from 'three';

const CAPACITY = 180;
const PARTICLE_LIFE = 2.6;
const PARTICLE_SIZE = 0.07;

function findWindow(root: Object3D): Object3D | null {
  const preferred = root.getObjectByName('Window_LivingRoom');
  if (preferred) return preferred;
  let found: Object3D | null = null;
  root.traverse((object) => {
    if (!found && object.name.startsWith('Window_')) found = object;
  });
  return found;
}

export class AirflowField {
  private readonly anchor = new Vector3();
  private readonly direction = new Vector3(0, 0, -1);
  private readonly lateral = new Vector3(1, 0, 0);
  private readonly center = new Vector3();
  private readonly bounds = new Box3();

  private points: Points<BufferGeometry, PointsMaterial> | null = null;
  private positions = new Float32Array(0);
  private velocity = new Float32Array(0);
  private ages = new Float32Array(0);
  private phases = new Float32Array(0);

  private elapsed = 0;
  private intensity = 0;
  private target = 0;
  private anchored = false;
  private disposed = false;

  /** True when the loaded model exposes a window node to anchor the stream on. */
  get hasAnchor(): boolean {
    return this.anchored;
  }

  /** True while particles are actually drawn (window open and faded in). */
  get isEmitted(): boolean {
    return this.intensity > 0.02;
  }

  init(_scene: Scene, rootModel: Object3D): void {
    this.anchored = false;
    const windowNode = findWindow(rootModel);
    if (!windowNode) return;

    rootModel.updateWorldMatrix(true, true);
    rootModel.worldToLocal(windowNode.getWorldPosition(this.anchor));

    this.bounds.setFromObject(rootModel).getCenter(this.center);
    this.direction.set(this.center.x - this.anchor.x, 0, this.center.z - this.anchor.z);
    if (this.direction.lengthSq() < 0.04) this.direction.set(0, 0, -1);
    this.direction.normalize();
    this.lateral.set(-this.direction.z, 0, this.direction.x);

    this.positions = new Float32Array(CAPACITY * 3);
    this.velocity = new Float32Array(CAPACITY * 3);
    this.ages = new Float32Array(CAPACITY);
    this.phases = new Float32Array(CAPACITY);

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3).setUsage(DynamicDrawUsage));
    const material = new PointsMaterial({
      color: 0xdff1ff,
      size: PARTICLE_SIZE,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: AdditiveBlending,
      sizeAttenuation: true,
    });
    const points = new Points(geometry, material);
    points.name = 'Comfort_Airflow';
    points.frustumCulled = false;
    points.visible = false;
    rootModel.add(points);
    this.points = points;

    for (let index = 0; index < CAPACITY; index += 1) this.spawn(index, true);
    this.geometryNeedsUpdate(geometry);
    this.anchored = true;
  }

  setTarget(value: number): void {
    this.target = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  }

  update(deltaSeconds: number): void {
    if (this.disposed || !this.anchored || !this.points) return;
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;

    const blend = 1 - Math.exp(-6 * deltaSeconds);
    this.intensity += (this.target - this.intensity) * blend;
    if (this.intensity < 0.02) {
      this.points.visible = false;
      this.intensity = Math.max(0, this.intensity);
      return;
    }

    this.points.visible = true;
    this.points.material.opacity = 0.55 * this.intensity;
    this.elapsed += deltaSeconds;

    for (let index = 0; index < CAPACITY; index += 1) {
      const i3 = index * 3;
      const age = (this.ages[index] ?? 0) + deltaSeconds;
      if (age >= PARTICLE_LIFE) {
        this.spawn(index, false);
        continue;
      }
      this.ages[index] = age;

      const phase = this.phases[index] ?? 0;
      const sway = Math.sin(this.elapsed * 2.2 + phase) * 0.16;
      const lift = Math.cos(this.elapsed * 1.7 + phase * 1.3) * 0.05;
      const x = (this.positions[i3] ?? 0) + ((this.velocity[i3] ?? 0) + this.lateral.x * sway) * deltaSeconds;
      const y = (this.positions[i3 + 1] ?? 0) + ((this.velocity[i3 + 1] ?? 0) + lift) * deltaSeconds;
      const z = (this.positions[i3 + 2] ?? 0) + ((this.velocity[i3 + 2] ?? 0) + this.lateral.z * sway) * deltaSeconds;
      this.positions[i3] = x;
      this.positions[i3 + 1] = y;
      this.positions[i3 + 2] = z;
    }

    this.geometryNeedsUpdate(this.points.geometry);
  }

  reset(): void {
    this.target = 0;
    this.intensity = 0;
    this.elapsed = 0;
    if (this.points) {
      this.points.visible = false;
      this.points.material.opacity = 0;
    }
    for (let index = 0; index < CAPACITY; index += 1) {
      if (this.anchored) this.spawn(index, true);
    }
    if (this.points) this.geometryNeedsUpdate(this.points.geometry);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const points = this.points;
    this.points = null;
    this.anchored = false;
    if (!points) return;
    points.removeFromParent();
    points.geometry.dispose();
    points.material.dispose();
  }

  private spawn(index: number, staggered: boolean): void {
    const i3 = index * 3;
    const spread = (Math.random() - 0.5) * 1.1;
    const height = (Math.random() - 0.5) * 0.7;
    const depth = Math.random() * 0.25;
    const speed = 0.7 + Math.random() * 0.5;

    this.positions[i3] = this.anchor.x + this.lateral.x * spread + this.direction.x * (depth - 0.15);
    this.positions[i3 + 1] = this.anchor.y + height;
    this.positions[i3 + 2] = this.anchor.z + this.lateral.z * spread + this.direction.z * (depth - 0.15);

    this.velocity[i3] = this.direction.x * speed;
    this.velocity[i3 + 1] = 0.02 * (Math.random() - 0.5);
    this.velocity[i3 + 2] = this.direction.z * speed;

    this.ages[index] = staggered ? Math.random() * PARTICLE_LIFE : 0;
    this.phases[index] = Math.random() * Math.PI * 2;
  }

  private geometryNeedsUpdate(geometry: BufferGeometry): void {
    const attribute = geometry.getAttribute('position');
    if (attribute instanceof BufferAttribute) attribute.needsUpdate = true;
  }
}
