/**
 * 「舒适」FeatureModule：把 Pinia 里已经算好的采光/通风参数映射到 Three.js 表现。
 *
 * - 24 小时时间滑块 → 太阳方向、光强、色温、天空/环境光（阴影随之实时变化）
 * - 开窗 → 客厅窗口处的穿堂风粒子流
 *
 * 本模块只依赖宿主暴露的 `setDaylight()` 门面与 `state`，不直接持有 renderer、
 * 不新建 Store，也不在渲染循环里分配对象。开窗的窗扇几何动画需要模型给出铰链
 * 信息，等成员 B 定稿后再补（见 src/modules/comfort/README.md）。
 */
import type { Object3D, Scene } from 'three';
import type { FeatureModule, HouseState } from '../../types/houseState';
import { computeDaylight } from '../../core/daylight';
import type { DaylightState } from '../../core/daylight';
import { AirflowField } from './AirflowField';

/** The narrow slice of the renderer that the comfort feature needs. */
export interface DaylightHost {
  setDaylight(state: DaylightState): void;
}

export class ComfortModule implements FeatureModule {
  readonly id = 'comfort';

  private readonly airflow = new AirflowField();
  private appliedHour = Number.NaN;
  private active = false;

  constructor(private readonly host: DaylightHost) {}

  init(scene: Scene, rootModel: Object3D): void {
    this.airflow.init(scene, rootModel);
    this.appliedHour = Number.NaN;
    this.active = true;
  }

  update(deltaSeconds: number, state: HouseState): void {
    if (!this.active) return;

    const hour = state.comfort.sunHour;
    if (hour !== this.appliedHour) {
      this.appliedHour = hour;
      this.host.setDaylight(computeDaylight(hour));
    }

    this.airflow.setTarget(state.comfort.windowOpen ? 1 : 0);
    this.airflow.update(deltaSeconds);
  }

  reset(): void {
    this.appliedHour = Number.NaN;
    this.airflow.reset();
  }

  dispose(): void {
    this.active = false;
    this.airflow.dispose();
  }
}
