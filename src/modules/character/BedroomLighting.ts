import { Box3, Color, MathUtils, Mesh, MeshStandardMaterial, PointLight, Vector3 } from 'three';
import type { Camera, Object3D, Scene } from 'three';
import type { FeatureModule, HouseState } from '../../types/houseState';
import { daylightAt } from './VillaDaylight';

interface Room {
  bounds: Box3;
  positions: Vector3[];
  bath?: boolean;
}

function bath(x: number, floor: number, z: number, mirrorX: number, mirrorZ: number): Room {
  return {
    bounds: new Box3().setFromCenterAndSize(new Vector3(x, floor + 1.5, z), new Vector3(2.18, 3, 2.92)),
    positions: [new Vector3(x, floor + 2.56, z), new Vector3(mirrorX, floor + 1.68, mirrorZ)],
    bath: true,
  };
}

/** Fixed lights in the open plan. Reuse a second set for the occupied private room. */
export class BedroomLighting implements FeatureModule {
  readonly id = 'bedroom-lighting';
  private readonly rooms: Room[] = [];
  private readonly living = new PointLight(0xffffff, 0, 5.8);
  private readonly entry = new PointLight(0xffe8c9, 0, 4.5);
  private readonly dining = new PointLight(0xffd9a4, 0, 3.1);
  private readonly kitchen = new PointLight(0xfff1d6, 0, 4.6);
  private readonly main = new PointLight(0xffeed5, 0, 4.8);
  private readonly left = new PointLight(0xffbf80, 0, 1.85);
  private readonly right = new PointLight(0xffbf80, 0, 1.85);
  private readonly lights = [this.living, this.entry, this.dining, this.kitchen, this.main, this.left, this.right];
  private readonly warm = new Color(0xffcf97);
  private readonly cool = new Color(0xfff8ef);
  private readonly shades = new Map<MeshStandardMaterial, number>();
  private room?: Room;

  constructor(private readonly camera: Camera) {}

  init(scene: Scene, root: Object3D): void {
    this.living.position.set(4.34, 2.91, 1.97);
    this.entry.position.set(.58, 2.58, 2.13);
    this.dining.position.set(-4.75, 1.96, -1.39);
    this.kitchen.position.set(-4.47, 2.93, -3.76);
    // Check the ground-floor bathroom before the overlapping senior suite bounds.
    this.rooms.push(
      bath(1.13, .054, -3.96, .61, -3.19),
      bath(-5.9, 3.654, 2.19, -5.16, 1.31),
      bath(-3.55, 3.654, 2.19, -2.77, 1.31),
      bath(-5.59, 6.954, 2.71, -4.64, 1.88),
    );
    root.traverse(node => {
      const { bedroomLights: lamps, bedroomBounds: bounds } = node.userData;
      if (Array.isArray(lamps) && lamps.length === 9 && lamps.every(Number.isFinite)
        && Array.isArray(bounds) && bounds.length === 6 && bounds.every(Number.isFinite)) {
        this.rooms.push({
          bounds: new Box3().setFromArray(bounds),
          positions: [0, 3, 6].map(offset => new Vector3().fromArray(lamps, offset)),
        });
      }
      if (!(node instanceof Mesh)) return;
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        if (material instanceof MeshStandardMaterial && (material.name === 'Bedroom opal'
          || /^Light_(LivingRoom|Kitchen|Dining|MultiFunction)_glow$/.test(material.name))) {
          this.shades.set(material, material.emissiveIntensity);
        }
      }
    });
    scene.add(...this.lights);
  }

  update(_delta: number, state: HouseState): void {
    const { sceneMode, lightColorTemp, livingLightOn } = state.smart;
    const day = daylightAt(state.comfort.sunHour);
    const sleep = sceneMode === 'sleep';
    const power = sceneMode === 'emergency' ? 1 : sceneMode === 'home' ? 1 - day * .68 : 0;
    const living = Number(livingLightOn);
    for (const [material, strength] of this.shades) {
      const level = material.name === 'Light_LivingRoom_glow' ? living
        : material.name === 'Bedroom opal' && sleep ? .13 : power;
      material.emissiveIntensity = strength * level;
    }
    this.living.color.lerpColors(this.warm, this.cool, MathUtils.clamp((lightColorTemp - 2700) / 3800, 0, 1));
    this.living.intensity = 9.4 * living;
    this.entry.intensity = sleep ? .25 : 5.9 * power;
    this.dining.intensity = 2.85 * power;
    this.kitchen.intensity = 8.6 * power;

    const next = this.rooms.find(room => room.bounds.containsPoint(this.camera.position));
    if (next !== this.room) {
      this.room = next;
      if (next) {
        this.main.position.copy(next.positions[0]!);
        this.left.position.copy(next.positions[1]!);
        if (next.positions[2]) this.right.position.copy(next.positions[2]);
      }
    }
    this.main.color.copy(next?.bath ? this.cool : this.living.color);
    this.main.intensity = next ? (next.bath ? 5.2 : 7.8) * power : 0;
    this.left.color.setHex(next?.bath ? 0xffedce : 0xffbc7b);
    this.left.intensity = next ? (sleep ? .22 : 1.1 * power) : 0;
    this.right.intensity = next?.bath ? 0 : this.left.intensity;
  }

  reset(): void {
    this.room = undefined;
    for (const light of this.lights) light.intensity = 0;
    for (const [material, strength] of this.shades) material.emissiveIntensity = strength;
  }

  dispose(): void {
    this.reset();
    for (const light of this.lights) {
      light.removeFromParent();
      light.dispose();
    }
    this.rooms.length = 0;
    this.shades.clear();
  }
}
