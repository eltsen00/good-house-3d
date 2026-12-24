import { Box3, Color, MathUtils, Mesh, MeshStandardMaterial, PointLight, Vector3 } from 'three';
import type { Camera, Object3D, Scene } from 'three';
import type { FeatureModule, HouseState } from '../../types/houseState';
import { bathCeilings, bedroomEmitters, bedroomLightKey, fixedEmitters } from './FixtureLayout';
import { daylightAt } from './VillaDaylight';

interface Room {
  key: string;
  bounds: Box3;
  positions: Vector3[];
  bath?: boolean;
}

function bath(ceiling: typeof bathCeilings[number]): Room {
  const [x, floor, z] = ceiling.room;
  return {
    key: 'Bath_Vanity_'+ceiling.name,
    bounds: new Box3().setFromCenterAndSize(new Vector3(x, floor + 1.5, z), new Vector3(ceiling.name==='East' ? 4.5 : 2.18, 3, 2.92)),
    positions: ceiling.z.map((depth,i) => new Vector3(
      i && 'secondX' in ceiling ? ceiling.secondX : ceiling.x, ceiling.y - .065, depth)),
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
  private smooth=false;
  setSmooth(enabled:boolean) { this.smooth=enabled; }

  // Reposition only unused shadow slots. Keep the current candidate until
  // another room is clearly closer, including when standing in a doorway.
  private approach(): Room | undefined {
    let candidate:Room|undefined, best=.95;
    for (const room of this.rooms) {
      const distance=room.bounds.distanceToPoint(this.camera.position);
      const cost=distance+(room===this.room ? 0 : .12);
      if (cost<best) { best=cost; candidate=room; }
    }
    return candidate;
  }

  constructor(private readonly camera: Camera, private readonly person?:()=>string|undefined) {}

  init(scene: Scene, root: Object3D): void {
    for (const key of Object.keys(fixedEmitters) as (keyof typeof fixedEmitters)[]) {
      this[key].position.fromArray(fixedEmitters[key]);
    }
    // Check the ground-floor bathroom before the overlapping senior suite bounds.
    this.rooms.push(...bathCeilings.map(bath));
    root.traverse(node => {
      const { bedroomLights: lamps, bedroomBounds: bounds } = node.userData;
      if (Array.isArray(lamps) && lamps.length === 9 && lamps.every(Number.isFinite)
        && Array.isArray(bounds) && bounds.length === 6 && bounds.every(Number.isFinite)) {
        const sources = bedroomEmitters(node.name, lamps);
        this.rooms.push({
          key: bedroomLightKey(node.name),
          bounds: new Box3().setFromArray(bounds),
          positions: [0, 3, 6].map(offset => new Vector3().fromArray(sources, offset)),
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

    const occupied=this.person?.();
    const next = this.rooms.find(room => this.person ? room.key===occupied : room.bounds.containsPoint(this.camera.position));
    // A shadow target can be prepared from the corridor. Only the
    // room actually entered powers its diffusers and automatic switch.
    this.main.userData.occupiedFixture = next?.key;
    const target = next ?? (this.smooth ? this.approach() : undefined);
    if (target !== this.room) {
      this.room = target;
      this.left.distance = target?.bath ? 4.8 : 1.85;
      if (target) {
        this.main.position.copy(target.positions[0]!);
        this.left.position.copy(target.positions[1]!);
        if (target.positions[2]) this.right.position.copy(target.positions[2]);
      }
    }
    const prepare = !!target && !next && (power>0 || sleep);
    this.main.userData.prepareRoom = this.left.userData.prepareRoom = prepare;
    this.right.userData.prepareRoom = prepare && !target?.bath;
    this.main.color.copy(next?.bath ? this.cool : this.living.color);
    this.main.intensity = next ? (next.bath ? 2.85 : 7.8) * power : 0;
    this.left.color.setHex(next?.bath ? 0xfff8ef : 0xffbc7b);
    this.left.intensity = next?.bath ? 2.85 * power : next ? (sleep ? .22 : 1.1 * power) : 0;
    this.right.intensity = next?.bath ? 0 : this.left.intensity;
  }

  reset(): void {
    this.room = undefined;
    this.main.userData.occupiedFixture = undefined;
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
