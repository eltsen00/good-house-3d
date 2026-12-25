import { DirectionalLight, EquirectangularReflectionMapping, MathUtils } from 'three';
import type { Scene, Texture } from 'three';
import type { FeatureModule, HouseState } from '../../types/houseState';

// Blend the villa's indirect light from 06:00 to 19:00.
export function daylightAt(hour: number): number {
  return Math.max(0, Math.sin((hour - 6) * Math.PI / 13));
}

export class VillaDaylight implements FeatureModule {
  readonly id = 'villa-daylight';
  private restore?: () => void;
  private scene?: Scene;
  private sun?: DirectionalLight;
  private shadowElapsed = 0;
  private smooth = false;
  setSmooth(enabled:boolean) { this.smooth = enabled; }
  private lastHour = Number.NaN;

  constructor(private readonly panorama: Texture) {}

  init(scene: Scene): void {
    const environment = scene.environment;
    const lighting = scene.environmentIntensity;
    this.scene = scene;
    const core = scene.getObjectByName('Core_Environment');
    const sun = this.sun = core?.children.find(node => node instanceof DirectionalLight);
    const autoShadow = sun?.shadow.autoUpdate;
    if (sun && autoShadow) sun.shadow.autoUpdate = false;
    this.restore = () => {
      if (scene.environment === this.panorama) {
        scene.environment = environment;
        scene.environmentIntensity = lighting;
      }
      if (sun) {
        sun.shadow.autoUpdate = autoShadow ?? true;
        sun.shadow.needsUpdate = true;
      }
    };
    this.panorama.mapping = EquirectangularReflectionMapping;
    scene.environment = this.panorama;
    this.reset();
  }

  update(delta: number, state: HouseState): void {
    // ComfortModule controls the sun, hemisphere and sky. Only adjust the EXR here.
    const hour = state.comfort.sunHour;
    if (hour !== this.lastHour) {
      this.lastHour = hour;
      this.illuminate(hour);
      if (this.sun) this.sun.shadow.needsUpdate = true;
    }
    // Reuse the shadow map between animation samples when the sun is stationary.
    if (!this.sun || !(delta > 0) || (this.smooth && daylightAt(hour)===0)) return;
    const idle = state.character.currentAction === 'Idle';
    const interval = this.smooth ? (idle ? 1/5 : 1/24) : (idle ? 1/30 : 1/60);
    this.shadowElapsed += delta;
    if (this.shadowElapsed + 1e-6 >= interval) {
      this.sun.shadow.needsUpdate = true;
      this.shadowElapsed = Math.max(0, this.shadowElapsed - interval) % interval;
    }
  }

  private illuminate(hour: number): void {
    const sun = daylightAt(hour);
    const horizon = MathUtils.smoothstep(Math.min(hour - 5, 20 - hour), 0, 1.6);
    if (this.scene) this.scene.environmentIntensity = 0.036 + 0.04 * horizon + 0.32 * sun;
  }

  reset(): void {
    this.lastHour = Number.NaN;
    this.illuminate(10);
    this.shadowElapsed = 0;
    if (this.sun) this.sun.shadow.needsUpdate = true;
  }

  dispose(): void {
    this.restore?.();
    this.restore = undefined;
    this.scene = undefined;
    this.sun = undefined;
    this.panorama.dispose();
  }
}
