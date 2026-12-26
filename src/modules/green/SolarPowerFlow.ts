import { MathUtils, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Object3D, Scene } from 'three';
import type { FeatureModule, HouseState } from '../../types/houseState';
import { FlowParticles, locate, makeFlowRoute } from './FlowParticles';
import type { FlowRoute } from './FlowParticles';

export class SolarPowerFlow implements FeatureModule {
  readonly id = 'solar-power-flow';

  private particles?: FlowParticles;
  private routes: FlowRoute[] = [];
  private capacityKw = 0;
  private distance = 0;
  private indicators?: MeshStandardMaterial;
  private initialBrightness = 0;

  init(_scene: Scene, rootModel: Object3D): void {
    this.dispose();
    const panel = rootModel.getObjectByName('SolarPanel_Roof');
    const capacity: unknown = panel?.userData.capacityKwpDc;
    if (typeof capacity !== 'number' || !Number.isFinite(capacity) || capacity <= 0) {
      throw new Error('SolarPanel_Roof is missing its rated capacity.');
    }

    const array = locate(rootModel, 'SolarPanel_Roof');
    const head = locate(rootModel, 'SolarConduit_East');
    const eave = locate(rootModel, 'SolarConduit_Eave');
    const service = locate(rootModel, 'SolarConduit_Service');
    const inverter = locate(rootModel, 'Inverter_East');
    const battery = locate(rootModel, 'Battery_Storage');
    // Offset the particles above the opaque roof conduit and outside the east wall.
    const roofEdge = eave.x + 0.37;
    const wallX = eave.x + 0.06;
    const inverterFace = inverter.x + 0.35;
    const batteryFace = battery.x + 0.44;
    // The tilted rack feeds the fixed combiner at its east end. Follow the
    // centre gap above the panels, then drop to the original roof conduit.
    const combiner = rootModel.getObjectByName('PV_Combiner') && locate(rootModel, 'PV_Combiner');
    const rackRoute = combiner
      ? [
          new Vector3(array.x, array.y + 0.09, array.z),
          new Vector3(combiner.x, array.y + 0.09, combiner.z),
          new Vector3(combiner.x, combiner.y + 0.05, combiner.z),
        ]
      : [new Vector3(array.x, head.y + 0.105, head.z)];
    const roofBends = rootModel.getObjectByName('PV_Corner')
      ? ['PV_Corner', 'PV_Turn', 'PV_Edge'].map(name => {
          const point = locate(rootModel, name);
          point.y += 0.06;
          return point;
        })
      : [
          new Vector3(roofEdge, head.y + 0.04, head.z),
          new Vector3(roofEdge, head.y - 0.10, head.z),
          new Vector3(wallX, head.y - 0.16, eave.z),
        ];
    this.routes = [
      makeFlowRoute([
        ...rackRoute,
        new Vector3(head.x, head.y + 0.065, head.z),
        ...roofBends,
        new Vector3(wallX, eave.y + 0.04, eave.z),
        new Vector3(wallX, service.y + 0.04, service.z),
        new Vector3(wallX, inverter.y + 0.30, service.z),
        new Vector3(inverterFace, inverter.y + 0.30, inverter.z),
        new Vector3(inverterFace, inverter.y + 0.1, inverter.z),
      ], 38),
      makeFlowRoute([
        new Vector3(inverterFace, inverter.y + 0.1, inverter.z),
        new Vector3(inverterFace, inverter.y - 0.42, inverter.z),
        new Vector3(wallX, inverter.y - 0.45, inverter.z),
        new Vector3(wallX, battery.y - 0.76, inverter.z),
        new Vector3(wallX, battery.y - 0.76, battery.z),
        new Vector3(batteryFace, battery.y - 0.76, battery.z),
        new Vector3(batteryFace, battery.y + 0.25, battery.z),
      ], 8),
    ];
    this.capacityKw = capacity;
    rootModel.getObjectByName('Energy_Cabinet_Trim')?.traverse(node => {
      if (node instanceof Mesh && node.material instanceof MeshStandardMaterial
        && node.material.name === 'Green status') {
        this.indicators = node.material;
        this.initialBrightness = node.material.emissiveIntensity;
      }
    });
    const count = this.routes.reduce((total, route) => total + route.count, 0);
    this.particles = new FlowParticles(rootModel, 'Solar_Energy_Flow', count, 0xffb627, 9);
  }

  update(deltaSeconds: number, state: HouseState): void {
    const particles = this.particles;
    if (!particles || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    const { solarEnabled, solarPowerKw } = state.green;
    if (!solarEnabled || !Number.isFinite(solarPowerKw) || solarPowerKw <= 0) {
      if (this.indicators) this.indicators.emissiveIntensity = 0;
      particles.hide();
      return;
    }
    const load = MathUtils.clamp(solarPowerKw / this.capacityKw, 0, 1);
    if (this.indicators) this.indicators.emissiveIntensity = this.initialBrightness * (0.3 + load * 1.2);
    if(state.activeTab && state.activeTab!=='green'){
      particles.hide();
      return;
    }
    this.distance += deltaSeconds * (0.65 + load * 1.35);
    particles.begin();
    for (const route of this.routes) particles.add(route, this.distance, 0.48 + load * 0.52);
    particles.end();
  }

  reset(): void {
    this.distance = 0;
    if (this.indicators) this.indicators.emissiveIntensity = this.initialBrightness;
    this.particles?.hide();
  }

  dispose(): void {
    if (this.indicators) this.indicators.emissiveIntensity = this.initialBrightness;
    this.indicators = undefined;
    this.particles?.dispose();
    this.particles = undefined;
    this.routes = [];
    this.capacityKw = 0;
    this.distance = 0;
  }
}
