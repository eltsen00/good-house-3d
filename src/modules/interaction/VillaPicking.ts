import { Box3, BoxGeometry, InstancedMesh, Mesh, MeshBasicMaterial, SkinnedMesh, Vector3 } from 'three';
import type { Intersection, Object3D, Raycaster } from 'three';
import { bathCeilings } from '../character/FixtureLayout';
import { byNode, villaItems } from './VillaCatalog';
import type { VillaItem } from './VillaCatalog';

type Hit = Intersection<Object3D>;
const ignored = /^(?:Comfort_|Solar_Energy_Flow|Garden_Rainwater_Flow|WalkObstacles|WalkRamp_|WalkPad_)/;
const bedroom = /^Bedroom_(.+)_Suite$/;

// Batches such as Living_Joinery contain unrelated pieces of oak. Resolve
// these from the *real hit*, never by hitting an invisible bounding box.
function piece(group: string, p: Vector3): string | undefined {
  const { x, y, z } = p;
  switch (group) {
    case 'FlowerBoxes_Site_Root':
      return x < 0 ? 'Planter_West' : x < 7 ? 'Planter_Window' : 'Planter_East';
    case 'Window_East_1':
      return z < 0 ? 'Window_Bedroom_1F_Senior' : z < 2 ? 'Window_Narrow_1' : group;
    case 'Window_East_2':
      return z < 0 ? 'Window_Bedroom_2F_C' : z < 2 ? 'Window_Narrow_2' : group;
    case 'Core_Living_Decor':
      return x < 5 ? 'Living_Vase_Curated' : 'Sideboard';
    case 'Living_Joinery':
      if (y > 2.8 && x > 3.45 && x < 5.2 && z > 1.29 && z < 2.65) return 'Light_LivingRoom';
      if (x > 6.17 && z > .52 && z < 2.86 && y < 1.3) return 'Sideboard';
      if (z < .06 && x > 2.85 && x < 5.83) {
        if (y > .86 && y < 2.08 && x > 3.4 && x < 5.3) return 'Living_TV';
        if (y < .65) return 'Living_MediaConsole';
      }
      break;
    case 'Core_KitchenDetail':
      if (x < -6.15) return 'Kitchen_Island';
      if (x > -4.45) return 'Kitchen_Stove';
      return y > .964 ? 'Tap' : 'Sink';
    case 'Kitchen_Millwork':
    case 'Kitchen_Cookware':
      if (x < -6.09 && z < -4.59) return 'Kitchen_Fridge';
      if (x < -6.12) return y < 1.29 ? 'Kitchen_Island' : undefined;
      if (x > -4.32 && y > 2.32) return 'UpperCabinet';
      if (x > -3.96 && x < -2.8 && y > 1.78) return 'Kitchen_Hood';
      if (y > .959 && y < 1.28 && x > -3.89 && x < -2.81) return 'Kitchen_Stove';
      if (y < .96) return 'Kitchen_BackCabinets';
      break;
    case 'Dining_Joinery':
    case 'Dining_Seating':
      if (y > 1.90) return 'Light_Dining';
      if (z < -1.90 || z > -.89) return 'Chair_' + (x < -5.1 ? -5.45 : x < -4.4 ? -4.75 : -4.05) +
        '_' + (z < -1.4 ? -2.19 : -.59);
      return 'Dining_Table_Top';
    case 'Core_Lounge_Decor':
    case 'Family_Study':
      if (x > 3.18 && x < 4.53 && z > 1.32 && z < 1.97 && y > 3.69 && y < 4.21) return 'Family_Table';
      if (x > 2.44 && x < 4.49 && z < -.20 && y < 4.32) return 'Family_Lounge_Console';
      break;
    case 'Courtyard_Lounge':
      if (z < 9.03) return 'PatioSofa';
      if (z < 10.17) return 'PatioTable';
      return x < 2.88 ? 'PatioWest' : 'PatioEast';
  }
}

export class VillaPicking {
  obstruction = Infinity;
  private readonly proxies = new Map<string, Mesh>();
  private readonly geometry = new BoxGeometry();
  private readonly material = new MeshBasicMaterial();
  private readonly box = new Box3();
  private readonly bedBounds = new Map<string, Box3>();
  private readonly extras: Object3D[] = [];
  private readonly meshes: Mesh[] = [];
  private readonly scene: Object3D;
  private readonly sample = new Vector3();
  private lastResidentUpdate = 0;

  constructor(private readonly root: Object3D) {
    this.scene = root.parent ?? root;
    for (const name of ['Core_Family_Ceiling','Core_DrivewayCar','Core_VanityMirror']) {
      const extra = this.scene.getObjectByName(name);
      if (extra && !root.getObjectByName(name)) this.extras.push(extra);
    }
    root.traverse(node => {
      if (!node.name.startsWith('Core_Bedding_')) return;
      const box = new Box3().setFromObject(node);
      if (box.isEmpty()) return;
      box.min.y -= .28;
      this.bedBounds.set(node.name.slice('Core_Bedding_'.length), box.expandByScalar(.06));
    });
  }

  // Unregistered solids remain blockers. Navigation, particle and hidden
  // geometry cannot intercept the mouse, even if the source mesh is dense.
  private collect = (node: Object3D): void => {
    if (!node.visible || node.userData.pickable === false || node.userData.walkSurface || ignored.test(node.name)) return;
    if (node instanceof Mesh && (!node.material.isShaderMaterial || node.name === 'Core_VanityMirror')) this.meshes.push(node);
    for (const child of node.children) this.collect(child);
  };

  candidates(): Mesh[] {
    this.meshes.length = 0;
    this.collect(this.root);
    for (const extra of this.extras) this.collect(extra);
    return this.meshes;
  }

  private readonly queue: { mesh: Mesh; entry: number }[] = [];

  // A ray aimed at a kitchen light also crosses the furnished rooms above.
  // Test boxes first, then stop once even the nearest corner of the next
  // candidate is beyond a solid hit. Transparent glass must not stop a ray.
  intersect(caster: Raycaster, hits: Hit[]) {
    const { ray } = caster;
    const queue = this.queue;
    let count = 0;
    for (const mesh of this.candidates()) {
      if (!mesh.layers.test(caster.layers)) continue;
      let entry = 0;
      if (!(mesh instanceof SkinnedMesh || mesh instanceof InstancedMesh || mesh.morphTargetInfluences)) {
        const geo = mesh.geometry;
        if (!geo.boundingBox) geo.computeBoundingBox();
        this.box.copy(geo.boundingBox!).applyMatrix4(mesh.matrixWorld);
        if (!this.box.containsPoint(ray.origin)) {
          if (!ray.intersectBox(this.box, this.sample)) continue;
          entry = this.sample.distanceTo(ray.origin);
          if (entry > caster.far) continue;
        }
      }
      const slot = queue[count++] ??= { mesh, entry };
      slot.mesh = mesh;
      slot.entry = entry;
    }
    queue.length = count;
    queue.sort((a,b) => a.entry - b.entry);
    let limit = caster.far;
    for (const { mesh, entry } of queue) {
      if (entry > limit + 1e-5) break;
      const first = hits.length;
      mesh.raycast(caster, hits);
      for (let i = first; i < hits.length; i++) {
        const hit = hits[i]!;
        const mat = Array.isArray(mesh.material) ? mesh.material[hit.face?.materialIndex ?? 0] : mesh.material;
        if (!mat?.visible || mat.opacity === 0 || (mat.transparent && /glass|glazing/i.test(mat.name))) continue;
        limit = Math.min(limit, hit.distance);
      }
    }
    hits.sort((a,b) => a.distance - b.distance);
  }

  private match(hit: Hit): VillaItem | undefined {
    for (let node: Object3D | null = hit.object; node; node = node.parent) {
      if (node.userData.deviceKey) return byNode.get(node.userData.deviceKey);
      if (node.userData.drape) return byNode.get(node.userData.drape);
      if (node.name === 'Core_VanityMirror') return byNode.get('Bath_Mirror_' + node.userData.vanity);
      const key = piece(node.name, hit.point);
      if (key) return byNode.get(key);
      const direct = byNode.get(node.name);
      if (direct) {
        if (node.name.startsWith('Bath_Vanity_')) {
          const lamp=bathCeilings.find(l=>'Bath_Vanity_'+l.name===node.name);
          if(lamp && hit.point.y>=lamp.y-.04 && lamp.z.some((z,i)=>
            Math.hypot(hit.point.x-(i && 'secondX' in lamp?lamp.secondX:lamp.x),hit.point.z-z)<.18))
            return byNode.get('Light_Bath_'+lamp.name);
          const mirror = byNode.get(node.name.replace('Vanity','Mirror'));
          const b = mirror?.bounds;
          const {x,y,z} = hit.point;
          if (b && x>=b[0] && x<=b[3] && y>=b[1] && y<=b[4] && z>=b[2] && z<=b[5]) return mirror;
          const sink = direct.bounds!;
          if (x<sink[0] || x>sink[3] || y>sink[4] || z<sink[2] || z>sink[5]) return;
        }
        return direct;
      }
      const suite = bedroom.exec(node.name);
      if (suite) {
        const code = suite[1]!;
        const wardrobe = byNode.get('Wardrobe_' + code);
        const b = wardrobe?.bounds;
        const { x,y,z } = hit.point;
        if (b && x >= b[0]-.035 && x <= b[3]+.035 && y > b[1] && y <= b[4] && z >= b[2]-.05 && z <= b[5]+.05) return wardrobe;
        const bed = this.bedBounds.get(code);
        if (bed && y > bed.min.y + .07 && bed.containsPoint(hit.point)) return byNode.get('Core_Bedding_' + code);
      }
    }
  }

  resolve(hits: readonly Hit[]): { target: Mesh; hit: Hit } | null {
    this.obstruction = Infinity;
    let pane: { target: Mesh; hit: Hit } | null = null;
    for (const hit of hits) {
      const mesh = hit.object;
      if (!(mesh instanceof Mesh)) continue;
      const mat = Array.isArray(mesh.material) ? mesh.material[hit.face?.materialIndex ?? 0] : mesh.material;
      if (!mat?.visible || mat.opacity === 0) continue;
      const item = this.match(hit);
      const glass = mat.transparent && /glass|glazing/i.test(mat.name);
      if (!glass || item?.control === 'door') this.obstruction = Math.min(this.obstruction,hit.distance);
      if (glass && !item) continue;
      if (!item) return pane;
      const target = this.target(item.id);
      if (!target) return pane;
      if (item.control === 'roomLight' && (item.source.startsWith('Light_Bedroom_') || item.source === 'Light_Master_Suite')) {
        // Pendants and the ceiling disc are batched by finish. Frame the
        // chosen fitting while keeping a single switch for the bedroom.
        const ceiling = item.source.includes('1F_') ? 3.24 : item.source.includes('2F_') ? 6.58 : 9.88;
        const top = hit.point.y > ceiling-.36;
        const size = top ? .81 : .32;
        target.scale.set(size,top ? .18 : .42,size);
        target.position.copy(hit.point);
        if (top) target.position.y = ceiling-.08;
        target.updateMatrixWorld();
      }
      if(item.source==='Light_Dining' || item.source==='Light_Reading'){
        const wall=hit.point.y<1.6;
        if(item.source==='Light_Dining'&&!wall){
          target.position.set(-4.75,2.11,-1.39);
          target.scale.set(1.78,.34,.39);
        }else{
          target.position.copy(hit.point);
          target.scale.set(wall?.17:.82,wall?.18:.23,wall?.06:.82);
        }
        target.updateMatrixWorld();
      }
      if(item.source.startsWith('Light_Bath_')){
        target.position.copy(hit.point);
        target.updateMatrixWorld();
      }
      if (glass && item.source.startsWith('Window_')) {
        pane ??= { target, hit };
        continue;
      }
      return { target, hit };
    }
    return pane;
  }

  // Proxies live off-scene. One unit box is shared for framing, never for
  // occlusion, physics, shadow passes or rendering.
  target(id: string): Mesh | null {
    const existing = this.proxies.get(id);
    if (existing) return existing;
    const item = villaItems.get(id);
    if (!item) return null;
    const bounds = item.bounds;
    if (bounds) {
      this.box.min.fromArray(bounds);
      this.box.max.fromArray(bounds, 3);
    } else {
      const source = this.scene.getObjectByName('Moving_' + item.source)
        ?? this.scene.getObjectByName('Fit_' + item.source) ?? this.scene.getObjectByName(item.source);
      if (!source) return null;
      this.box.setFromObject(source);
      if (item.source.startsWith('Core_Bedding_')) this.box.min.y -= .28;
    }
    if (this.box.isEmpty()) return null;
    const proxy = new Mesh(this.geometry, this.material);
    proxy.name = item.id;
    this.box.getSize(proxy.scale);
    this.box.getCenter(proxy.position);
    proxy.updateMatrixWorld();
    this.proxies.set(id, proxy);
    return proxy;
  }

  trackMoving(object: Object3D | null): void {
    if (object && ['door','fridge','drawer','cupboard','rack'].includes(villaItems.get(object.name)?.control ?? '')) {
      const id=object.name.slice(6);
      const moving = this.root.getObjectByName(id.startsWith('Drying_') ? id : 'Moving_' + id);
      if (moving) {
        this.box.setFromObject(moving);
        this.box.getSize(object.scale);
        this.box.getCenter(object.position);
        object.updateMatrixWorld();
      }
      return;
    }
    if (object?.name !== 'villa:Character_Resident') return;
    const time = performance.now();
    if (time - this.lastResidentUpdate < 80) return;
    this.lastResidentUpdate = time;
    const resident = this.root.getObjectByName('Character_Resident');
    if (!resident) return;
    this.box.setFromObject(resident, true);
    if (!this.box.isEmpty()) {
      this.box.getSize(this.sample);
      object.scale.copy(this.sample);
      this.box.getCenter(object.position);
      object.updateMatrixWorld();
    }
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.proxies.clear();
    this.queue.length = 0;
    this.meshes.length = 0;
  }
}
