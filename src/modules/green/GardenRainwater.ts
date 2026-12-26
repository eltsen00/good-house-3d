import * as THREE from 'three';
import type { FeatureModule, HouseState } from '../../types/houseState';
import { FlowParticles, locate, makeFlowRoute } from './FlowParticles';
import type { FlowRoute } from './FlowParticles';
import { RainShower } from './RainShower';

type Point = readonly [number, number, number];
const DEMO_COLLECTION_LITRES_PER_MINUTE = 3;

interface GardenDripData {
  headerWaypoints: Point[];
  bedWaypoints: Point[][];
  overflowWaypoints: Point[];
  designLitresPerMinute: number;
  capacityLitres: number;
  initialWaterLitres: number;
  demoCollectionLitresPerMinute: number;
}

function readGardenData(data: Record<string, unknown>): GardenDripData {
  const isPolyline = (value: unknown): value is Point[] => Array.isArray(value)
    && value.length >= 2
    && value.every(point => Array.isArray(point) && point.length === 3
      && point.every(component => typeof component === 'number' && Number.isFinite(component)));
  const { headerWaypoints, bedWaypoints, overflowWaypoints, designLitresPerMinute,
    capacityLitres, initialWaterLitres, demoCollectionLitresPerMinute = DEMO_COLLECTION_LITRES_PER_MINUTE } = data;

  if (!isPolyline(headerWaypoints) || !isPolyline(overflowWaypoints)
    || !Array.isArray(bedWaypoints) || bedWaypoints.length !== 2 || !bedWaypoints.every(isPolyline)
    || typeof designLitresPerMinute !== 'number' || !Number.isFinite(designLitresPerMinute) || designLitresPerMinute <= 0
    || typeof capacityLitres !== 'number' || !Number.isFinite(capacityLitres) || capacityLitres <= 0
    || typeof initialWaterLitres !== 'number' || !Number.isFinite(initialWaterLitres)
    || initialWaterLitres < 0 || initialWaterLitres > capacityLitres
    || typeof demoCollectionLitresPerMinute !== 'number' || !Number.isFinite(demoCollectionLitresPerMinute)
    || demoCollectionLitresPerMinute < 0) {
    throw new Error('Garden_Drip has invalid rainwater path or tank metadata.');
  }

  return { headerWaypoints, bedWaypoints, overflowWaypoints, designLitresPerMinute,
    capacityLitres, initialWaterLitres, demoCollectionLitresPerMinute };
}

function makeCollectionRoute(root: THREE.Object3D): FlowRoute {
  const outlet = locate(root, 'Rainwater_Outlet');
  const wall = locate(root, 'Rainwater_Collector_Wall');
  const end = locate(root, 'Rainwater_Collector_End');
  const filter = locate(root, 'Rainwater_Filter_Inlet');
  const tee = locate(root, 'Rainwater_FirstFlush_Tee');
  const tank = locate(root, 'Rainwater_Tank_Inlet');
  const gutter = locate(root, 'Gutter_South');

  // Trace the open gutter channel and keep the particles just outside the opaque pipes.
  return makeFlowRoute([
    new THREE.Vector3(gutter.x - 3.44, gutter.y + .22, gutter.z-2.3),
    new THREE.Vector3(gutter.x - 3.44, gutter.y + 0.101, gutter.z),
    outlet.clone().add(new THREE.Vector3(0, 0.1, 0)),
    outlet.clone().add(new THREE.Vector3(0.085, 0, 0)),
    outlet.clone().add(new THREE.Vector3(0.085, -0.066, 0)),
    wall.add(new THREE.Vector3(0.06, 0.024, 0.064)),
    end.add(new THREE.Vector3(0.06, 0.024, 0.064)),
    filter.add(new THREE.Vector3(0.08, 0.02, 0)),
    new THREE.Vector3(tee.x + 0.08, 3.01, tee.z),
    new THREE.Vector3(tee.x + 0.15, 2.85, tee.z),
    new THREE.Vector3(tee.x + 0.13, 2.39, tee.z),
    tee.clone().add(new THREE.Vector3(0.075, 0, 0)),
    new THREE.Vector3(tank.x - 0.35, tank.y + 0.09, tank.z + 0.02),
    tank.clone().add(new THREE.Vector3(0.015, 0.12, 0)),
    tank.add(new THREE.Vector3(0.08, -0.12, 0)),
  ], 92);
}

export class GardenRainwater implements FeatureModule {
  readonly id = 'garden-rainwater';

  private model?: GardenDripData;
  private state?: HouseState;
  private particles?: FlowParticles;
  private collection?: FlowRoute;
  private irrigation: FlowRoute[] = [];
  private overflow?: FlowRoute;
  private shower?: RainShower;
  private level?: THREE.Object3D;
  private pool?: THREE.Object3D;
  private pooledLitres = 0;
  private wasActive = false;
  private remainingLitres = 0;
  private savedLitres = 0;
  private rainfallLitresPerMinute = DEMO_COLLECTION_LITRES_PER_MINUTE;
  private elapsedSeconds = 0;

  constructor(private readonly onStart?: () => void) {}

  init(_scene: THREE.Scene, rootModel: THREE.Object3D): void {
    this.dispose();
    const garden = rootModel.getObjectByName('Garden_Drip');
    if (!garden) throw new Error('The house GLB is missing Garden_Drip.');

    const model = readGardenData(garden.userData);
    const gardenRoute = (points: Point[], count: number, lift: number): FlowRoute => makeFlowRoute(
      points.map(([x, y, z]) => rootModel.worldToLocal(garden.localToWorld(new THREE.Vector3(x, y + lift, z)))),
      count,
    );
    const collection = makeCollectionRoute(rootModel);
    const irrigation = [
      gardenRoute(model.headerWaypoints, 14, 0.026),
      ...model.bedWaypoints.map(path => gardenRoute(path, 20, 0.034)),
    ];
    const overflow = gardenRoute(model.overflowWaypoints, 12, 0.05);
    const capacity = [collection, ...irrigation, overflow].reduce((sum, route) => sum + route.count, 0);
    this.particles = new FlowParticles(rootModel, 'Garden_Rainwater_Flow', capacity, 0x30d7fa, 8);
    this.collection = collection;
    this.irrigation = irrigation;
    this.overflow = overflow;
    this.model = model;
    this.level = rootModel.getObjectByName('Rainwater_Level');
    this.pool = rootModel.getObjectByName('RainGarden_Pool');
    this.shower = new RainShower(rootModel);
    this.reset();
  }

  /** Net simulated inflow after first flush and filtration, while the demo is active. */
  setCollectedRainfallLitresPerMinute(rate: number): void {
    this.rainfallLitresPerMinute = Number.isFinite(rate) ? Math.max(0, rate) : 0;
  }

  update(deltaSeconds: number, state: HouseState): void {
    const { model, particles, collection, overflow } = this;
    if (!model || !particles || !collection || !overflow || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    this.state = state;
    const active = state.green.rainwaterRecycleActive;
    const raining = state.green.raining;
    const minutes = deltaSeconds / 60 * (!raining && state.green.fastIrrigation ? 60 : 1);
    if ((raining||active) && !this.wasActive && state.activeTab === 'green') this.onStart?.();
    this.wasActive = raining||active;
    if (active||raining) this.elapsedSeconds += deltaSeconds;
    const collected = raining ? this.rainfallLitresPerMinute * minutes : 0;
    const available = this.remainingLitres + collected;
    const requested = active ? model.designLitresPerMinute * minutes : 0;
    const delivered = Math.min(available, requested);
    const afterIrrigation = available - delivered;
    this.remainingLitres = Math.min(afterIrrigation, model.capacityLitres);
    const spilled = afterIrrigation - this.remainingLitres;
    // Retain a shallow pool during overflow. Infiltration never counts as irrigation.
    this.pooledLitres = THREE.MathUtils.clamp(this.pooledLitres + spilled - 0.4 * deltaSeconds, 0, 18);
    const green=state.green;
    green.tankLitres=Number(this.remainingLitres.toFixed(2));
    green.tankCapacity=model.capacityLitres;
    green.collectionRate=Number((collected/minutes).toFixed(2));
    green.irrigationRate=Number((delivered/minutes).toFixed(2));
    green.overflowRate=Number((spilled/minutes).toFixed(2));
    this.syncWater();
    this.shower?.render(this.elapsedSeconds, collected > 0, spilled > 0);
    this.savedLitres += delivered;
    const displayLitres = Math.round(this.savedLitres * 100) / 100;
    if (state.green.waterSavedLiters !== displayLitres) state.green.waterSavedLiters = displayLitres;

    if(state.activeTab && state.activeTab!=='green') {
      particles.hide();
      return;
    }
    particles.begin();
    if (collected > 0) particles.add(collection, this.elapsedSeconds * 1.7, 0.99);
    if (delivered > 0) {
      for (const route of this.irrigation) particles.add(route, this.elapsedSeconds * 0.63, 0.93);
    }
    if (spilled > 0) particles.add(overflow, this.elapsedSeconds * 1.05, 0.99);
    particles.end();
  }

  private syncWater(): void {
    if (this.level && this.model) {
      this.level.visible = this.remainingLitres > 0;
      this.level.scale.y = Math.max(0.001, this.remainingLitres / this.model.capacityLitres);
    }
    if (this.pool) {
      const extent = Math.sqrt(this.pooledLitres / 18);
      this.pool.visible = extent > 0;
      this.pool.scale.x = this.pool.scale.z = Math.max(0.001, extent);
    }
  }

  reset(): void {
    this.remainingLitres = this.model?.initialWaterLitres ?? 0;
    this.rainfallLitresPerMinute = this.model?.demoCollectionLitresPerMinute ?? DEMO_COLLECTION_LITRES_PER_MINUTE;
    this.pooledLitres = 0;
    this.wasActive = false;
    this.syncWater();
    this.shower?.render(0, false);
    this.elapsedSeconds = 0;
    this.savedLitres = 0;
    if (this.state) Object.assign(this.state.green,{
      waterSavedLiters:0,tankLitres:this.remainingLitres,collectionRate:0,irrigationRate:0,overflowRate:0
    });
    this.particles?.hide();
  }

  dispose(): void {
    this.shower?.dispose();
    this.shower = undefined;
    if (this.level) {
      this.level.visible = true;
      this.level.scale.y = 1;
    }
    if (this.pool) {
      this.pool.visible = true;
      this.pool.scale.x = this.pool.scale.z = 1;
    }
    this.level = this.pool = undefined;
    this.particles?.dispose();
    this.model = undefined;
    this.state = undefined;
    this.particles = undefined;
    this.collection = undefined;
    this.irrigation = [];
    this.overflow = undefined;
    this.remainingLitres = 0;
    this.savedLitres = 0;
    this.rainfallLitresPerMinute = DEMO_COLLECTION_LITRES_PER_MINUTE;
    this.elapsedSeconds = 0;
  }
}
