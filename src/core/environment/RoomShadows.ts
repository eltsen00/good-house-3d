import { Box3, InstancedMesh, Mesh, PointLight, SkinnedMesh, SpotLight } from 'three';
import type { Object3D, Scene } from 'three';
import type { FeatureModule } from '../../types/houseState';

// Additive layer bits for indoor shadow cameras only. Layer 0 remains
// untouched for picking, daylight, mirrors and the main camera.
const floors = [1<<24,1<<25,1<<26] as const;
const allFloors = floors[0] | floors[1] | floors[2];

export class RoomShadows implements FeatureModule {
  readonly id = 'room-shadows';
  private readonly masks = new Map<Object3D,number>();
  private readonly sources: (PointLight | SpotLight)[] = [];

  init(scene:Scene, root:Object3D) {
    root.updateWorldMatrix(true,true);
    const outdoor=scene.getObjectByName('Core_Woodland');
    const resident=root.getObjectByName('Character_Resident');
    const bounds=new Box3();
    const visit=(node:Object3D, mobile=false)=>{
      // Garden geometry is batched across the entire site. Its bounds can
      // intersect every face of an indoor cube map even in a closed room.
      if (node===outdoor) return;
      mobile ||= node===resident;
      if (node instanceof Mesh && node.castShadow) {
        this.masks.set(node,node.layers.mask);
        if (mobile || node instanceof SkinnedMesh || node instanceof InstancedMesh) {
          node.layers.mask |= allFloors;
        } else {
          const g=node.geometry;
          if (!g.boundingBox) g.computeBoundingBox();
          bounds.copy(g.boundingBox).applyMatrix4(node.matrixWorld);
          // Include the slabs on both adjacent storeys, as well as any
          // spanning walls and the full stair enclosure.
          if (bounds.min.y<=3.61) node.layers.mask |= floors[0];
          if (bounds.max.y>=3.31 && bounds.min.y<=6.91) node.layers.mask |= floors[1];
          if (bounds.max.y>=6.61) node.layers.mask |= floors[2];
        }
      }
      for (const child of node.children) visit(child,mobile);
    };
    visit(scene);
    for (const node of scene.children) {
      if (!(node instanceof PointLight || node instanceof SpotLight) || !node.castShadow) continue;
      this.masks.set(node.shadow.camera,node.shadow.camera.layers.mask);
      this.sources.push(node);
    }
    this.update();
  }

  update() {
    for (const source of this.sources) {
      const y=source.position.y;
      // A window spotlight becomes a ceiling light only after dusk.
      source.shadow.camera.layers.mask = source instanceof SpotLight && source.decay===0
        ? this.masks.get(source.shadow.camera)!
        : y<3.6 ? floors[0] : y<6.9 ? floors[1] : floors[2];
    }
  }

  reset() { this.update(); }
  dispose() {
    for (const [node,mask] of this.masks) node.layers.mask=mask;
    this.masks.clear();
    this.sources.length=0;
  }
}
