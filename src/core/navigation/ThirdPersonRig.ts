import type { StairFlight } from './VillaStairs';
import { MathUtils, Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { WALK_DIMENSIONS, type WalkCollisionWorld } from './WalkCollisionWorld';

/** The walking capsule stays authoritative even when the lens has to retract. */
export class ThirdPersonRig {
  readonly feet = new Vector3();
  readonly eye = new Vector3();
  flight?: StairFlight;
  heading: number;
  speed = 0;
  jumpPhase: number | undefined;
  visible = true;
  private extension = 1;
  private readonly desired = new Vector3();
  private readonly shoulder = new Vector3();
  private readonly probe = new Capsule(new Vector3(), new Vector3(), .13);

  constructor(private readonly world: WalkCollisionWorld, body: Capsule, yaw: number) {
    this.feet.copy(body.start);
    this.feet.y -= body.radius;
    this.heading = yaw + Math.PI;
  }

  update(camera: PerspectiveCamera, body: Capsule, yaw: number, pitch: number, dt: number) {
    const dx = body.start.x - this.feet.x, dz = body.start.z - this.feet.z;
    this.speed = dt > 0 ? Math.min(2.7, Math.hypot(dx, dz) / dt) : 0;
    if (this.speed > (this.flight ? .13 : .05)) this.heading = Math.atan2(dx, dz);
    this.feet.copy(body.start);
    this.feet.y -= body.radius;
    this.eye.copy(this.feet);
    this.eye.y += WALK_DIMENSIONS.eyeHeight;
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    this.shoulder.set(this.flight ? .16 : .46, 0, 0).applyQuaternion(camera.quaternion);
    this.desired.set(0, 0, 2.65).applyQuaternion(camera.quaternion).add(this.feet);
    this.desired.y += 1.17;

    // Overlapping sphere samples include moving leaves and drawers. Retract
    // immediately, then ease out along the currently clear segment only.
    const steps = Math.ceil((this.eye.distanceTo(this.desired) + .46) / .065);
    let limit = 1;
    for (let i = 1; i <= steps; i++) {
      this.placeLens(this.probe.start, i / steps);
      this.probe.end.copy(this.probe.start);
      if (this.world.overlaps(this.probe)) {
        limit = (i - 1) / steps;
        break;
      }
    }
    this.extension = Math.min(limit, MathUtils.damp(this.extension, 1, 5, dt));
    this.placeLens(camera.position, this.extension);
    // Hysteresis prevents flicker near a door jamb. In very tight spaces
    // the view reaches eye level without rendering the inside of the head.
    const distance = camera.position.distanceTo(this.eye);
    this.visible = distance > (this.visible ? .76 : .94);
    camera.updateMatrixWorld();
  }

  private placeLens(out: Vector3, fraction: number) {
    // Reach the shoulder early so even a short boom clears the reticle.
    out.lerpVectors(this.eye, this.desired, fraction)
      .addScaledVector(this.shoulder, Math.min(1, fraction * 2.6));
  }
}
