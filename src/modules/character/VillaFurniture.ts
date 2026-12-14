import { Box3, Group, Light, Mesh, MeshPhysicalMaterial, Object3D, Vector3 } from 'three';
import type { Scene } from 'three';
import type { LoadedModel, ModelLoader } from '../../core/assets/ModelLoader';
import type { FeatureModule } from '../../types/houseState';

interface FurniturePlacement {
  readonly name: string;
  readonly url: string;
  readonly replaceNode?: string;
  readonly position: readonly [number, number, number];
  readonly rotationY: number;
  readonly castShadow: boolean;
  readonly champagneFabric?: boolean;
}

export interface LoadedFurniturePlacement {
  readonly placement: FurniturePlacement;
  readonly model: LoadedModel;
}

interface MeshSnapshot {
  readonly mesh: Mesh;
  readonly visible: boolean;
  readonly rangeStart: number;
  readonly rangeCount: number;
}

const RUG_TOP_Y = 0.105;
const COFFEE_TABLE_TOP_Y = RUG_TOP_Y + 0.39;

// VILLA-REF-06 merged the old coffee-table pedestals and tabletop props into
// Living_Joinery primitives. These retained triangle ranges keep the
// media-console and room details while the new table replaces the old pieces.
const RETAINED_JOINERY_RANGES = [
  { mesh: 'Cube4226', totalTriangles: 560, firstTriangle: 472, lastTriangle: 560 },
  { mesh: 'Cube4226_9', totalTriangles: 4036, firstTriangle: 0, lastTriangle: 1864 },
] as const;
const HIDDEN_LEGACY_TABLETOP_DECOR = ['Cube4226_5', 'Cube4226_6'] as const;

const PLACEMENTS: readonly FurniturePlacement[] = [
  {
    name: 'Living_Sofa_Main_1_Curated',
    url: 'models/villa/furniture/seating/GlamVelvetSofa.glb',
    replaceNode: 'Living_Sofa_Main_1',
    position: [4.35, RUG_TOP_Y, 3.3],
    rotationY: Math.PI,
    castShadow: true,
    champagneFabric: true,
  },
  {
    name: 'Living_CoffeeTable_Curated',
    url: 'models/villa/furniture/tables/modern_coffee_table_01.glb',
    replaceNode: 'Living_CoffeeTable',
    position: [4.35, RUG_TOP_Y, 1.58],
    rotationY: Math.PI / 2,
    castShadow: false,
  },
  {
    name: 'Living_Plant_Curated',
    url: 'models/villa/furniture/decor/potted_plant_04.glb',
    position: [4.69, COFFEE_TABLE_TOP_Y, 1.58],
    rotationY: 0,
    castShadow: false,
  },
  {
    name: 'Living_Vase_Curated',
    url: 'models/villa/furniture/decor/ceramic_vase_03.glb',
    position: [4.02, COFFEE_TABLE_TOP_Y, 1.58],
    rotationY: 0,
    castShadow: false,
  },
];

function applyMaterialChoice(root: Object3D, placement: FurniturePlacement): void {
  if (!placement.champagneFabric) return;
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (!(material instanceof MeshPhysicalMaterial)) continue;
      if (!/fabric/i.test(material.name) && !/fabric/i.test(node.name)) continue;
      // Lift the sample's Champagne variant for the villa's daylight exposure
      // so the velvet reads as warm sand against the oak floor and ivory rug.
      material.color.setRGB(0.34, 0.275, 0.20);
      material.specularColor.setRGB(0, 0, 0);
      material.sheenColor.setRGB(0.84, 0.75, 0.63);
      material.sheen = 0.28;
      material.sheenRoughness = 0.72;
      material.roughness = 0.82;
    }
  });
}

function prepareModel(root: Object3D, placement: FurniturePlacement): void {
  applyMaterialChoice(root, placement);
  const lights: Light[] = [];
  root.traverse((node) => {
    if (node instanceof Light) {
      lights.push(node);
      return;
    }
    if (!(node instanceof Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      // The baked distance field still describes the swapped-out villa furniture.
      material.userData.skipVillaInterior = true;
    }
    node.castShadow = placement.castShadow && /fabric/i.test(node.name);
    node.receiveShadow = true;
  });
  // The sofa sample ships with a presentation key light; the villa owns lighting.
  for (const light of lights) light.removeFromParent();
}

export async function loadVillaFurniture(
  loader: ModelLoader,
  baseUrl: string,
  signal: AbortSignal,
): Promise<LoadedFurniturePlacement[]> {
  const loaded: LoadedFurniturePlacement[] = [];
  try {
    for (const placement of PLACEMENTS) {
      signal.throwIfAborted();
      try {
        const model = await loader.loadUrl(`${baseUrl}${placement.url}`, signal);
        loaded.push({ placement, model });
      } catch (error) {
        if (signal.aborted) throw error;
        console.warn(`Optional furniture asset skipped: ${placement.url}`, error);
      }
    }
    signal.throwIfAborted();
    return loaded;
  } catch (error) {
    for (const item of loaded) item.model.dispose();
    throw error;
  }
}

export class VillaFurniture implements FeatureModule {
  readonly id = 'villa-furniture';
  private readonly snappedMeshes: MeshSnapshot[] = [];
  private readonly placed: {
    readonly holder: Group;
    readonly model: LoadedModel;
    readonly replaced?: Object3D;
    readonly previousVisibility?: boolean;
  }[] = [];
  private disposed = false;

  constructor(private readonly items: readonly LoadedFurniturePlacement[]) {}

  init(_scene: Scene, root: Object3D): void {
    if (this.disposed) throw new Error('Disposed furniture modules cannot be reused.');
    const bounds = new Box3();
    const center = new Vector3();
    const house = root.getObjectByName('House') ?? root;
    try {
      for (const { placement, model } of this.items) {
        prepareModel(model.root, placement);
        model.root.position.set(0, 0, 0);
        model.root.rotation.set(0, 0, 0);
        model.root.scale.set(1, 1, 1);
        model.root.updateMatrixWorld(true);
        bounds.setFromObject(model.root);
        bounds.getCenter(center);
        model.root.position.set(-center.x, -bounds.min.y, -center.z);

        const holder = new Group();
        holder.name = placement.name;
        holder.position.fromArray(placement.position);
        holder.rotation.y = placement.rotationY;
        holder.add(model.root);

        const replaced = placement.replaceNode ? root.getObjectByName(placement.replaceNode) : undefined;
        const previousVisibility = replaced?.visible;
        if (replaced) replaced.visible = false;
        house.add(holder);
        this.placed.push({
          holder,
          model,
          replaced,
          previousVisibility,
        });
      }
      if (this.items.some(item => item.placement.replaceNode === 'Living_CoffeeTable')) {
        this.hideLegacyCoffeeTable(root);
      }
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  update(): void {}

  reset(): void {}

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const snapshot of this.snappedMeshes) {
      snapshot.mesh.visible = snapshot.visible;
      snapshot.mesh.geometry.setDrawRange(snapshot.rangeStart, snapshot.rangeCount);
    }
    this.snappedMeshes.length = 0;
    for (const item of this.placed) {
      if (item.replaced && item.previousVisibility !== undefined) {
        item.replaced.visible = item.previousVisibility;
      }
      item.holder.removeFromParent();
    }
    this.placed.length = 0;
    for (const item of this.items) item.model.dispose();
  }

  private hideLegacyCoffeeTable(root: Object3D): void {
    const joinery = root.getObjectByName('Living_Joinery');
    if (!joinery) return;
    for (const spec of RETAINED_JOINERY_RANGES) {
      const mesh = joinery.getObjectByName(spec.mesh);
      if (!(mesh instanceof Mesh)) continue;
      const drawCount = mesh.geometry.index?.count ?? mesh.geometry.attributes.position?.count ?? 0;
      if (drawCount !== spec.totalTriangles * 3) {
        console.warn(`Skipped legacy coffee-table range cleanup for ${spec.mesh}.`);
        continue;
      }
      this.snappedMeshes.push({
        mesh,
        visible: mesh.visible,
        rangeStart: mesh.geometry.drawRange.start,
        rangeCount: mesh.geometry.drawRange.count,
      });
      mesh.geometry.setDrawRange(
        spec.firstTriangle * 3,
        (spec.lastTriangle - spec.firstTriangle) * 3,
      );
    }
    for (const name of HIDDEN_LEGACY_TABLETOP_DECOR) {
      const mesh = joinery.getObjectByName(name);
      if (!(mesh instanceof Mesh)) continue;
      this.snappedMeshes.push({
        mesh,
        visible: mesh.visible,
        rangeStart: mesh.geometry.drawRange.start,
        rangeCount: mesh.geometry.drawRange.count,
      });
      mesh.visible = false;
    }
  }
}
