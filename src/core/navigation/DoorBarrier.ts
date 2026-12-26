import type { Vector3 } from 'three';
import type { Capsule } from 'three/addons/math/Capsule.js';

// A vertical leaf is a segment with thickness in plan. Updating the two
// endpoints is enough for a swing, a sliding panel or a lifting shutter.
export class DoorBarrier {
  ax = 0; az = 0; bx = 0; bz = 0;
  bottom = 0; top = 0; half = .025;

  // With no velocity this is a read-only clearance query.
  contact(body: Capsule, velocity?: Vector3, extra = 0): boolean {
    if (body.end.y + body.radius <= this.bottom || body.start.y - body.radius >= this.top) return false;
    const x = body.start.x - this.ax, z = body.start.z - this.az;
    const dx = this.bx - this.ax, dz = this.bz - this.az;
    const t = Math.max(0, Math.min(1, (x*dx + z*dz) / Math.max(1e-9, dx*dx + dz*dz)));
    let nx = x - t*dx, nz = z - t*dz;
    const radius = body.radius + this.half + extra;
    const d2 = nx*nx + nz*nz;
    if (d2 >= radius*radius) return false;
    if (velocity) {
      const d = Math.sqrt(d2);
      if (d < 1e-8) {
        const length = Math.hypot(dx,dz) || 1;
        nx = -dz/length; nz = dx/length;
      } else { nx /= d; nz /= d; }
      const push = radius - d + 1e-6;
      body.start.x += push*nx; body.end.x += push*nx;
      body.start.z += push*nz; body.end.z += push*nz;
      const into = Math.min(0, velocity.x*nx + velocity.z*nz);
      velocity.x -= into*nx; velocity.z -= into*nz;
    }
    return true;
  }
}
