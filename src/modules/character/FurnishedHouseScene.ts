import { Mesh } from 'three';
import type { Object3D } from 'three';
import type { HouseViewer } from '../../core/HouseViewer';
import { ModelLoader } from '../../core/assets/ModelLoader';
import type { CameraPresets } from '../../core/camera/CameraRig';
import { GardenRainwater } from '../green/GardenRainwater';
import { SolarPowerFlow } from '../green/SolarPowerFlow';
import { ResidentCharacter } from './ResidentCharacter';

const PRESETS: CameraPresets = {
  overview: { position: [13, 12, 15], target: [0, 1, 0] },
  living: { position: [1.22, 1.53, 3.57], target: [2.55, 1.08, -0.08] },
  kitchen: { position: [2.72, 1.65, -1.28], target: [3.33, 1.07, -3.38] },
  bedroom: { position: [-2.216, 1.62, 1.11], target: [-3.26, 0.94, 2.82] },
  roof: { position: [12.4, 7.3, 8.2], target: [3.1, 1.7, 1.0] },
};

const SHADOW_CASTERS = ['Building_Walls', 'Building_Roof', 'Porch_Canopy', 'Living_Sofa'];

function configureShadows(house: Object3D): void {
  // Keep direct shadows on the main surfaces while leaving draw calls for interactive effects.
  house.traverse(object => {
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
    const loaded = await viewer.loadUrl(`${baseUrl}models/house.glb`);
    signal.throwIfAborted();
    if (!loaded) throw new Error('房屋加载已取消。');
  } finally {
    signal.removeEventListener('abort', cancelHouseLoad);
  }

  const house = viewer.scene.getObjectByName('House');
  if (!house) throw new Error('房屋资源缺少 House 节点。');
  configureShadows(house);
  viewer.camera.fov = 55;
  viewer.camera.updateProjectionMatrix();
  viewer.configureNavigation({ presets: PRESETS, spawnFeet: [2.02, 0, 2.78], lookAt: [2.46, 1.4, 0.1] });

  const loader = new ModelLoader();
  try {
    const asset = await loader.loadUrl(`${baseUrl}models/character/resident.glb`, signal);
    try {
      signal.throwIfAborted();
      viewer.registerModule(new ResidentCharacter(asset));
    } catch (error) {
      asset.dispose();
      throw error;
    }
  } finally {
    loader.dispose();
  }

  const solar = new SolarPowerFlow();
  const rain = new GardenRainwater();
  viewer.registerModule(solar);
  viewer.registerModule(rain);
  return () => {
    solar.reset();
    rain.reset();
  };
}
