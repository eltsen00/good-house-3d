import { Box3, BoxGeometry, Matrix4, Mesh, Ray, Triangle, Vector3 } from 'three';
import type { Object3D } from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import { Capsule } from 'three/addons/math/Capsule.js';
import type { DoorBarrier } from './DoorBarrier';

export interface WalkDimensions {
  radius: number;
  height: number;
  eyeHeight: number;
}
export const WALK_DIMENSIONS: Readonly<WalkDimensions> = { radius: 0.25, height: 1.7, eyeHeight: 1.6 };
const EPS = 1e-6;

/** Static world snapshot. Owns CPU triangle data only, never the source model/GPU resources.
 * Octree broad phase + allocation-free, two-sided capsule/triangle narrow phase.
 * Animated door leaves are resolved separately from the immutable octree.
 */
export class WalkCollisionWorld {
  readonly bounds = new Box3();
  doors: readonly DoorBarrier[] = [];
  private octree = new Octree();
  private readonly triangles: Triangle[] = [];
  private readonly candidates: Triangle[] = [];
  private readonly ab = new Vector3();
  private readonly cd = new Vector3();
  private readonly ac = new Vector3();
  private readonly p = new Vector3();
  private readonly q = new Vector3();
  private readonly bestP = new Vector3();
  private readonly bestQ = new Vector3();
  private readonly normal = new Vector3();
  private readonly offset = new Vector3();
  private readonly ray = new Ray(new Vector3(), new Vector3(0, -1, 0));
  private readonly rayHit = new Vector3();
  private bestDistanceSq = Infinity;

  get empty(): boolean { return this.triangles.length === 0; }

  setModel(root: Object3D, filter?: (mesh: Mesh) => boolean): void {
    this.clear();
    root.updateWorldMatrix(true, true);
    const instanceMatrix = new Matrix4();
    const matrix = new Matrix4();
    const addMesh = (mesh: Mesh): void => {
      const geometry = mesh.geometry;
      const position = geometry.getAttribute('position');
      if (!position || position.itemSize < 3) return;
      const index = geometry.index;
      const count = index?.count ?? position.count;
      // InstancedMesh is supported without cloning shared geometry or detaching objects.
      const instanced = mesh as Mesh & { isInstancedMesh?: boolean; count?: number; getMatrixAt?: (i: number, m: Matrix4) => void };
      const instances = instanced.isInstancedMesh ? instanced.count ?? 0 : 1;
      for (let instance = 0; instance < instances; instance += 1) {
        matrix.copy(mesh.matrixWorld);
        if (instanced.isInstancedMesh && instanced.getMatrixAt) {
          instanced.getMatrixAt(instance, instanceMatrix);
          matrix.multiply(instanceMatrix);
        }
        for (let i = 0; i + 2 < count; i += 3) {
          const a = index ? index.getX(i) : i;
          const b = index ? index.getX(i + 1) : i + 1;
          const c = index ? index.getX(i + 2) : i + 2;
          const triangle = new Triangle(
            new Vector3().fromBufferAttribute(position, a).applyMatrix4(matrix),
            new Vector3().fromBufferAttribute(position, b).applyMatrix4(matrix),
            new Vector3().fromBufferAttribute(position, c).applyMatrix4(matrix),
          );
          if (![triangle.a, triangle.b, triangle.c].every(v => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z))) continue;
          if (triangle.getArea() < 1e-10) continue;
          this.triangles.push(triangle);
          this.octree.addTriangle(triangle);
          this.bounds.expandByPoint(triangle.a).expandByPoint(triangle.b).expandByPoint(triangle.c);
        }
      }
    };
    const visit = (object: Object3D): void => {
      // A non-collidable parent excludes its complete subtree (e.g. characters/helpers).
      if (object.userData.collidable === false) return;
      if (object instanceof Mesh && (!filter || filter(object))) addMesh(object);
      for (const child of object.children) visit(child);
    };
    visit(root);
    if (!this.empty) this.octree.build();
  }

  /** Swap static obstacles after furniture streaming. Only wholly enclosed
   * faces belong to the old proxy. Floors extending beyond it stay intact. */
  replaceObstacles(changes: readonly { original: Box3; replacement?: Box3 }[]): void {
    if (!changes.length || this.empty) return;
    const retained = this.triangles.filter(({ a, b, c }) => !changes.some(({ original }) =>
      original.containsPoint(a) && original.containsPoint(b) && original.containsPoint(c)));
    for (const { replacement } of changes) {
      if (!replacement) continue;
      const size = replacement.getSize(new Vector3());
      const center = replacement.getCenter(new Vector3());
      const box = new BoxGeometry(size.x, size.y, size.z).translate(center.x, center.y, center.z);
      const vertices = box.getAttribute('position');
      const index = box.getIndex()!;
      const point = (i: number) => new Vector3().fromBufferAttribute(vertices, index.getX(i));
      for (let i = 0; i < index.count; i += 3) retained.push(new Triangle(point(i), point(i+1), point(i+2)));
      box.dispose();
    }
    this.clear();
    for (const triangle of retained) {
      this.triangles.push(triangle);
      this.octree.addTriangle(triangle);
      this.bounds.expandByPoint(triangle.a).expandByPoint(triangle.b).expandByPoint(triangle.c);
    }
    this.octree.build();
  }

  clear(): void {
    this.doors = [];
    this.octree = new Octree();
    this.triangles.length = 0;
    this.candidates.length = 0;
    this.bounds.makeEmpty();
  }

  /** Returns the highest walkable surface in [minY,maxY] under x/z, or null.
   * Two-sided floor queries do not depend on material.side or imported winding.
   */
  floorAt(x: number, z: number, minY: number, maxY: number): number | null {
    this.ray.origin.set(x, maxY + EPS, z);
    this.candidates.length = 0;
    this.octree.getRayTriangles(this.ray, this.candidates);
    let highest = -Infinity;
    for (const triangle of this.candidates) {
      triangle.getNormal(this.normal);
      if (Math.abs(this.normal.y) < 0.7) continue;
      const hit = this.ray.intersectTriangle(triangle.a, triangle.b, triangle.c, false, this.rayHit);
      if (hit && hit.y >= minY - EPS && hit.y <= maxY + EPS) highest = Math.max(highest, hit.y);
    }
    return Number.isFinite(highest) ? highest : null;
  }

  /** Positive penetration only; tangent contact is valid standing clearance. */
  overlaps(capsule: Capsule, tolerance = 1e-4): boolean {
    for (const door of this.doors) if (door.contact(capsule, undefined, -tolerance)) return true;
    this.candidates.length = 0;
    this.octree.getCapsuleTriangles(capsule, this.candidates);
    const radiusSq = Math.max(0, capsule.radius - tolerance) ** 2;
    for (const triangle of this.candidates) {
      this.closest(capsule, triangle);
      if (this.bestDistanceSq < radiusSq) return true;
    }
    return false;
  }

  /** Resolve contacts independently (not one averaged normal), preserving wall sliding.
   * Returns whether a walkable upward contact was found. No heap allocations here.
   */
  resolve(capsule: Capsule, velocity: Vector3): boolean {
    let grounded = false;
    for (let iteration = 0; iteration < 6; iteration += 1) {
      this.candidates.length = 0;
      this.octree.getCapsuleTriangles(capsule, this.candidates);
      let moved = false;
      for (const triangle of this.candidates) {
        this.closest(capsule, triangle);
        if (this.bestDistanceSq >= capsule.radius * capsule.radius) continue;
        const distance = Math.sqrt(this.bestDistanceSq);
        if (distance > EPS) this.normal.subVectors(this.bestP, this.bestQ).multiplyScalar(1 / distance);
        else {
          triangle.getNormal(this.normal);
          // Degenerate exact contact: choose the side opposing incoming motion.
          if (this.normal.dot(velocity) > 0) this.normal.negate();
        }
        if (this.normal.y > 0.7) grounded = true;
        const into = velocity.dot(this.normal);
        if (into < 0) velocity.addScaledVector(this.normal, -into);
        this.offset.copy(this.normal).multiplyScalar(capsule.radius - distance + EPS);
        capsule.translate(this.offset);
        moved = true;
      }
      for (const door of this.doors) if (door.contact(capsule, velocity)) moved = true;
      if (!moved) break;
    }
    return grounded;
  }

  private consider(): void {
    const distanceSq = this.p.distanceToSquared(this.q);
    if (distanceSq < this.bestDistanceSq) {
      this.bestDistanceSq = distanceSq;
      this.bestP.copy(this.p);
      this.bestQ.copy(this.q);
    }
  }

  private closest(capsule: Capsule, triangle: Triangle): void {
    this.bestDistanceSq = Infinity;
    this.p.copy(capsule.start);
    triangle.closestPointToPoint(this.p, this.q);
    this.consider();
    this.p.copy(capsule.end);
    triangle.closestPointToPoint(this.p, this.q);
    this.consider();
    // A segment can cross the triangle interior even when both endpoints are outside.
    triangle.getNormal(this.normal);
    const d0 = this.normal.dot(this.ac.subVectors(capsule.start, triangle.a));
    const d1 = this.normal.dot(this.ac.subVectors(capsule.end, triangle.a));
    if (d0 * d1 <= 0 && Math.abs(d0 - d1) > EPS) {
      this.p.copy(capsule.start).lerp(capsule.end, d0 / (d0 - d1));
      triangle.closestPointToPoint(this.p, this.q);
      this.consider();
    }
    this.closestSegments(capsule.start, capsule.end, triangle.a, triangle.b);
    this.closestSegments(capsule.start, capsule.end, triangle.b, triangle.c);
    this.closestSegments(capsule.start, capsule.end, triangle.c, triangle.a);
  }

  private closestSegments(a: Vector3, b: Vector3, c: Vector3, d: Vector3): void {
    this.ab.subVectors(b, a);
    this.cd.subVectors(d, c);
    this.ac.subVectors(a, c);
    const aa = this.ab.lengthSq(), ee = this.cd.lengthSq();
    const ff = this.cd.dot(this.ac), cc = this.ab.dot(this.ac), bb = this.ab.dot(this.cd);
    const denominator = aa * ee - bb * bb;
    let s = denominator > EPS * EPS ? Math.max(0, Math.min(1, (bb * ff - cc * ee) / denominator)) : 0;
    let t = ee > EPS * EPS ? (bb * s + ff) / ee : 0;
    if (t < 0) { t = 0; s = aa > EPS * EPS ? Math.max(0, Math.min(1, -cc / aa)) : 0; }
    else if (t > 1) { t = 1; s = aa > EPS * EPS ? Math.max(0, Math.min(1, (bb - cc) / aa)) : 0; }
    this.p.copy(a).addScaledVector(this.ab, s);
    this.q.copy(c).addScaledVector(this.cd, t);
    this.consider();
  }
}
