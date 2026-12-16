import { CircleGeometry, Vector3 } from 'three';
import type { Camera, PerspectiveCamera, Object3D, Scene } from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { FeatureModule } from '../../types/houseState';

import { vanityLayout } from './VanityLayout';

const inserts = vanityLayout.map(({name,x,y,z,facing}) => ({ name, centre: new Vector3(x,y,z), facing }));

/** The bathrooms have separate walls. A single planar pass can serve all
 * three, without back-to-back mirrors triggering recursive scene renders. */
export class BathroomMirrors implements FeatureModule {
  readonly id = 'bathroom-mirrors';
  private readonly mirror = new Reflector(new CircleGeometry(.368, 96), {
    color: 0xb6babb, textureWidth: 1280, textureHeight: 960, multisample: 2, clipBias: .001,
  });
  private readonly available: (typeof inserts)[number][] = [];

  constructor(private readonly camera: Camera) {}

  init(scene: Scene, root: Object3D): void {
    for (const insert of inserts) {
      if (root.getObjectByName('Bath_Vanity_' + insert.name)) this.available.push(insert);
    }
    this.mirror.name = 'Core_VanityMirror';
    this.mirror.visible = false;
    scene.add(this.mirror);
  }

  setSmooth(enabled:boolean) {
    const target = this.mirror.getRenderTarget();
    target.samples = enabled ? 0 : 2;
    target.setSize(enabled ? 768 : 1280,enabled ? 576 : 960);
  }

  update(): void {
    this.place(this.camera.position);
  }

  // All bathrooms share one reflector and render target.
  warmup(camera: PerspectiveCamera, draw: () => void): void {
    const first = this.available[0];
    if (!first) return;
    camera.position.copy(first.centre);
    camera.position.x += first.facing * 1.4;
    camera.lookAt(first.centre);
    try {
      this.place(camera.position);
      draw();
    } finally {
      this.update();
    }
  }

  private place(eye: Vector3): void {
    this.mirror.visible = false;
    for (const { name, centre, facing } of this.available) {
      const forward = (eye.x-centre.x)*facing;
      // Only draw from inside this bathroom, never from behind the wall
      // or from the neighbouring vanity on the same floor.
      if (forward < .025 || forward > (name === 'East' ? 4.42 : 2.38) || Math.abs(eye.y-centre.y) > 1.56) continue;
      const along = (centre.z-eye.z)*facing;
      if (along < (name === 'East' ? -.53 : -.75) || along > 2.46) continue;
      this.mirror.position.copy(centre);
      this.mirror.userData.vanity = name;
      this.mirror.rotation.y = facing * Math.PI/2;
      this.mirror.visible = true;
      return;
    }
  }

  reset(): void { this.mirror.visible = false; }

  dispose(): void {
    this.mirror.removeFromParent();
    this.mirror.geometry.dispose();
    this.mirror.dispose();
    this.available.length = 0;
  }
}
