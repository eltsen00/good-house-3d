import { getActivePinia } from 'pinia';
import { Mesh, Object3D } from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import type { HouseViewer } from '../../core/HouseViewer';
import { ModelLoader } from '../../core/assets/ModelLoader';
import type { LoadedModel } from '../../core/assets/ModelLoader';
import type { CameraPresets } from '../../core/camera/CameraRig';
import { useHouseStore } from '../../store/useHouseStore';
import { GardenRainwater } from '../green/GardenRainwater';
import { SolarPowerFlow } from '../green/SolarPowerFlow';
import { ResidentCharacter } from './ResidentCharacter';
import { VillaDaylight } from './VillaDaylight';
import { loadVillaFurniture, VillaFurniture } from './VillaFurniture';
import type { LoadedFurniturePlacement } from './VillaFurniture';
import { VillaPerformance } from './VillaPerformance';
import { BedroomLighting } from './BedroomLighting';
import { InteriorShading, loadInteriorField } from './InteriorShading';

const PRESETS: CameraPresets = {
  overview: { position: [15.4, 12.9, 23.8], target: [0, 4.4, 2.45] },
  living: { position: [0.46, 1.659, 4.633], target: [3.81, 1.22, 0.54] },
  kitchen: { position: [-2.526, 1.83, -0.342], target: [-4.977, 1.165, -3.68] },
  bedroom: { position: [-2.83, 8.449, -0.335], target: [-4.92, 8.111, -4.14] },
  roof: { position: [13.8, 16.8, 14.4], target: [1.6, 9.3, 0.35] },
};

const RAIN_GARDEN_VIEW: CameraPresets['overview'] = {
  position: [14.56, 5.32, 4.57], target: [8.68, 0.79, 2.38],
};

const SHADOW_CASTERS = [
  'Site_Tree_Canopies',
  'PV_Modules',
  'PV_Supports',
  'Roof_Terrace_Pergola',
  'Roof_Stair_Canopy',
  'Roof_Terrace_Deck',
  'Roof_Terrace_Lounge',
  'Loggia_Lounge',
  'Courtyard_Lounge',
  'Driveway_Car_02',
  'Floor_01_Base_East',
  'Floor_02_Slab_South',
  'Floor_03_Slab_South',
  'Roof_West_Slab',
  'Balcony_2F_West_Floor',
  'Balcony_2F_East_Floor',
  'Balcony_3F_Floor',
  'Living_Sofa_Main_1',
];

function configureShadows(house: Object3D): void {
  // Keep direct shadows on the main surfaces while leaving draw calls for interactive effects.
  house.traverse(object => {
    // Navigation uses the smooth stair surfaces. Only the treads belong in the render.
    if (object.userData.walkSurface === true) object.visible = false;
    if (object instanceof Mesh) object.castShadow = false;
  });
  for (const name of SHADOW_CASTERS) {
    house.getObjectByName(name)?.traverse(object => {
      if (object instanceof Mesh) object.castShadow = true;
    });
  }
}

export async function mountFurnishedHouse(viewer: HouseViewer, signal: AbortSignal): Promise<() => void> {
  signal.throwIfAborted();
  const baseUrl = import.meta.env.BASE_URL;
  const cancelHouseLoad = () => {
    if (viewer.status !== 'disposed') viewer.cancelPendingLoad();
  };

  signal.addEventListener('abort', cancelHouseLoad, { once: true });
  try {
    const loaded = await viewer.loadUrl(`${baseUrl}models/villa/villa.glb`);
    signal.throwIfAborted();
    if (!loaded) throw new Error('房屋加载已取消。');
  } finally {
    signal.removeEventListener('abort', cancelHouseLoad);
  }

  const house = viewer.scene.getObjectByName('House');
  if (!house) throw new Error('房屋资源缺少 House 节点。');
  // Anchor the comfort module's airflow at the pane without renaming the selectable mesh.
  const pane = house.getObjectByName('Window_LivingRoom_Glass');
  if (pane && !house.getObjectByName('Window_LivingRoom')) {
    const anchor = new Object3D();
    anchor.name = 'Window_LivingRoom';
    pane.add(anchor);
  }
  const referenceGround = viewer.scene.getObjectByName('Core_ReferenceGround');
  if (referenceGround) referenceGround.visible = false;
  configureShadows(house);
  viewer.registerModule(new VillaPerformance());
  viewer.camera.fov = 55;
  viewer.camera.updateProjectionMatrix();
  const presets = { ...PRESETS };
  viewer.configureNavigation({ presets, spawnFeet: [0, 0.054, 2.55], lookAt: PRESETS.living.target });

  const daylight = await fetch(`${baseUrl}textures/villa/sunrise.exr`, { signal });
  signal.throwIfAborted();
  if (!daylight.ok) throw new Error(`庭院环境贴图加载失败（HTTP ${daylight.status}）。`);
  const daylightBytes = await daylight.arrayBuffer();
  signal.throwIfAborted();
  const panorama = new EXRLoader().createDataTexture(daylightBytes);
  viewer.registerModule(new VillaDaylight(panorama));
  viewer.registerModule(new BedroomLighting(viewer.camera));

  const loader = new ModelLoader();
  let residentModel: LoadedModel | undefined;
  let interiorField: Awaited<ReturnType<typeof loadInteriorField>> | undefined;
  let furniture: LoadedFurniturePlacement[] = [];
  try {
    residentModel = await loader.loadUrl(`${baseUrl}models/character/resident.glb`, signal);
    signal.throwIfAborted();
    interiorField = await loadInteriorField(baseUrl, signal);
    signal.throwIfAborted();
    furniture = await loadVillaFurniture(loader, baseUrl, signal);
    signal.throwIfAborted();
    if (furniture.length) {
      viewer.registerModule(new VillaFurniture(furniture));
      furniture = [];
    }
    viewer.registerModule(new InteriorShading(interiorField, residentModel.root));
    interiorField = undefined;
    viewer.registerModule(new ResidentCharacter(residentModel, PRESETS.living.position));
    residentModel = undefined;
  } catch (error) {
    for (const item of furniture) item.model.dispose();
    interiorField?.dispose();
    residentModel?.dispose();
    throw error;
  } finally {
    loader.dispose();
  }

  const solar = new SolarPowerFlow();
  const rain = new GardenRainwater(() => {
    if (viewer.getMetrics().navigationMode === 'walk') return;
    // CameraRig snapshots the pose synchronously. Keep the five normal presets intact.
    presets.overview = RAIN_GARDEN_VIEW;
    try {
      viewer.goToPreset('overview', 0);
    } finally {
      presets.overview = PRESETS.overview;
    }
  });
  viewer.registerModule(solar);
  viewer.registerModule(rain);
  const resetGreen = () => {
    solar.reset();
    rain.reset();
  };
  // The HUD dispatches store actions only. Reset the simulation after Pinia
  // finishes its patch, including when the controls were already at defaults.
  const pinia = getActivePinia();
  if (pinia) {
    const unsubscribe = useHouseStore(pinia).$onAction(({ name, after }) => {
      if (name === 'resetGreen') after(resetGreen);
      if (name === 'resetAll') after(() => viewer.reset());
    });
    signal.addEventListener('abort', unsubscribe, { once: true });
  }
  return resetGreen;
}
