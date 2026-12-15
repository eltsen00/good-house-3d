import { Group, Mesh, PlaneGeometry } from 'three';
import type { Box3, Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { omitParts } from './InteriorParts';

// The villa exports a continuous basalt curb on the east side of the
// entrance path. Its baked walk proxy is in a separate, merged mesh.
function isPatioCurb({ min, max }: Box3): boolean {
  const tolerance = .006;
  return Math.abs(min.x - .815) < tolerance && Math.abs(max.x - 1.065) < tolerance
    && Math.abs(min.z - 5.99) < tolerance && Math.abs(max.z - 12.29) < tolerance
    && Math.abs(min.y + .03) < tolerance && Math.abs(max.y - .59) < tolerance;
}

/** Install before building the static collision snapshot. Leave other exports
 * unchanged unless both copies of the curb match this exact villa layout. */
export function installPatioAccess(root: Object3D): (() => void) | undefined {
  const walls = root.getObjectByName('Garden_Walls');
  const proxy = root.getObjectByName('WalkObstacles');
  const path = root.getObjectByName('Entry_Walk');
  if (!(walls instanceof Mesh && proxy instanceof Mesh && path instanceof Mesh)
      || !root.getObjectByName('Front_Patio')) return;
  root.updateWorldMatrix(true, true);
  const restore: (() => void)[] = [];
  const undo = () => { while (restore.length) restore.pop()!(); };
  if (omitParts(walls, restore, isPatioCurb) !== 1 || omitParts(proxy, restore, isPatioCurb) !== 1) {
    undo();
    return;
  }

  const access = new Group();
  access.name = 'Courtyard_Entry';
  const center = 9.05, width = 1.86;
  const low = center - width / 2, high = center + width / 2;
  for (const [start, end] of [[5.99, low], [high, 12.29]] as const) {
    const curb = new Mesh(new RoundedBoxGeometry(.25, .62, end - start, 2, .012), walls.material);
    curb.position.set(.94, .28, (start + end) / 2);
    access.add(curb);
  }
  // Two 11.5 cm rises connect the 9 cm entry path to the 32 cm deck.
  for (const [start, end, top] of [[.61, 1.012, .205], [1.012, 1.325, .322]] as const) {
    const step = new Mesh(new RoundedBoxGeometry(end - start, top - .075, width, 2, .007), path.material);
    step.position.set((start + end) / 2, (top + .075) / 2, center);
    step.userData.collidable = false;
    access.add(step);
  }

  // Like the indoor stairs, use a smooth walking surface under the treads.
  // The end meets the lawn's collider without leaving a vertical lip.
  const run = .68, rise = .22;
  const surface = new PlaneGeometry(Math.hypot(run, rise), width);
  surface.rotateX(-Math.PI / 2).rotateZ(Math.atan2(rise, run));
  const ramp = new Mesh(surface, proxy.material);
  ramp.position.set(1.05 - run / 2, .09 + rise / 2, center);
  ramp.userData = { walkSurface: true, pickable: false };
  ramp.visible = false;
  access.add(ramp);
  root.add(access);
  restore.push(() => {
    access.removeFromParent();
    for (const node of access.children) if (node instanceof Mesh) node.geometry.dispose();
  });
  return undo;
}
