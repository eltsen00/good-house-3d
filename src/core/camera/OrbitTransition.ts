import { Vector3 } from 'three';

interface Pose {
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
}

export interface OrbitLimits {
  readonly minDistance: number;
  readonly maxDistance: number;
  readonly minPolarAngle: number;
  readonly maxPolarAngle: number;
}

const EPSILON = 1e-6; // Same pole guard as THREE.Spherical.makeSafe().
const TAU = Math.PI * 2;
const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

/** Pure, allocation-free per-frame orbit interpolation; assumes the project's Y-up coordinates. */
export class OrbitTransition {
  private readonly fromPosition = new Vector3();
  private readonly fromTarget = new Vector3();
  private readonly toPosition = new Vector3();
  private readonly toTarget = new Vector3();
  private fromRadius = 0;
  private toRadius = 0;
  private fromPhi = 0;
  private toPhi = 0;
  private fromTheta = 0;
  private thetaDelta = 0;
  private elapsed = 0;
  private duration = 0;
  private active = false;
  private straight = false;

  get isTransitioning(): boolean { return this.active; }

  begin(position: Vector3, target: Vector3, pose: Pose, duration: number, limits: OrbitLimits, straight = false): void {
    this.straight = straight;
    this.fromPosition.copy(position);
    this.fromTarget.copy(target);
    this.toPosition.fromArray(pose.position);
    this.toTarget.fromArray(pose.target);
    this.elapsed = 0;
    this.duration = duration;

    const minRadius = Math.max(EPSILON, limits.minDistance);
    const maxRadius = Math.max(minRadius, limits.maxDistance);
    const minPhi = clamp(limits.minPolarAngle, EPSILON, Math.PI - EPSILON);
    const maxPhi = clamp(limits.maxPolarAngle, minPhi, Math.PI - EPSILON);
    const toX = this.toPosition.x - this.toTarget.x;
    const toY = this.toPosition.y - this.toTarget.y;
    const toZ = this.toPosition.z - this.toTarget.z;
    const toLength = Math.hypot(toX, toY, toZ);
    this.toRadius = clamp(toLength, minRadius, maxRadius);
    this.toPhi = clamp(toLength > EPSILON ? Math.acos(clamp(toY / toLength, -1, 1)) : Math.PI / 2, minPhi, maxPhi);
    const toTheta = Math.atan2(toX, toZ);
    // Keep valid endpoints bit-for-bit rather than reconstructing them through trig.
    if (toLength !== this.toRadius || toLength <= EPSILON || Math.acos(clamp(toY / toLength, -1, 1)) !== this.toPhi) {
      this.setOrbitPosition(this.toPosition, this.toTarget, this.toRadius, this.toPhi, toTheta);
    }

    // Instant initialization must not divide by the camera's initial zero radius.
    if (duration === 0) {
      position.copy(this.toPosition);
      target.copy(this.toTarget);
      this.active = false;
      return;
    }
    const fromX = position.x - target.x;
    const fromY = position.y - target.y;
    const fromZ = position.z - target.z;
    const fromLength = Math.hypot(fromX, fromY, fromZ);
    this.fromRadius = clamp(fromLength, minRadius, maxRadius);
    // A coincident camera has no meaningful angles; use the destination direction.
    this.fromPhi = fromLength > EPSILON ? clamp(Math.acos(clamp(fromY / fromLength, -1, 1)), minPhi, maxPhi) : this.toPhi;
    this.fromTheta = fromLength > EPSILON ? Math.atan2(fromX, fromZ) : toTheta;
    if (fromLength !== this.fromRadius || fromLength <= EPSILON || Math.acos(clamp(fromY / fromLength, -1, 1)) !== this.fromPhi) {
      this.setOrbitPosition(this.fromPosition, this.fromTarget, this.fromRadius, this.fromPhi, this.fromTheta);
    }
    const delta = ((toTheta - this.fromTheta) % TAU + TAU) % TAU;
    // Antipodal ties always go in the positive direction, independent of ±π representation.
    this.thetaDelta = Math.abs(delta - Math.PI) < 1e-12 ? Math.PI : delta > Math.PI ? delta - TAU : delta;
    this.active = true;
  }

  update(deltaSeconds: number, position: Vector3, target: Vector3): void {
    if (!this.active) return;
    if (Number.isFinite(deltaSeconds) && deltaSeconds > 0) this.elapsed += deltaSeconds;
    const t = Math.min(this.elapsed / this.duration, 1);
    const eased = t * t * (3 - 2 * t);
    if (t === 0) {
      position.copy(this.fromPosition);
      target.copy(this.fromTarget);
    } else if (t === 1) {
      position.copy(this.toPosition);
      target.copy(this.toTarget);
      this.active = false;
    } else if (this.straight) {
      target.lerpVectors(this.fromTarget, this.toTarget, eased);
      position.lerpVectors(this.fromPosition, this.toPosition, eased);
    } else {
      target.lerpVectors(this.fromTarget, this.toTarget, eased);
      this.setOrbitPosition(position, target,
        this.fromRadius + (this.toRadius - this.fromRadius) * eased,
        this.fromPhi + (this.toPhi - this.fromPhi) * eased,
        this.fromTheta + this.thetaDelta * eased);
    }
  }

  cancel(): void { this.active = false; }

  private setOrbitPosition(position: Vector3, target: Vector3, radius: number, phi: number, theta: number): void {
    const horizontal = radius * Math.sin(phi);
    position.set(target.x + horizontal * Math.sin(theta), target.y + radius * Math.cos(phi), target.z + horizontal * Math.cos(theta));
  }
}
