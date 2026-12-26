/**
 * 组合根（Composition Root）：唯一一处把 HouseViewer、Pinia HouseState、成员 B 的
 * 资产装配函数和成员 A 的舒适模块组装起来的地方。
 *
 * 设计要点：
 * - 依赖倒置：状态通过 `readState` 注入，回写通过 `setSelectedObject` / `setFps`
 *   注入，HouseScene 不 import Store，也不新建第二份状态。
 * - 资产解耦：模型与场景构建交给可替换的 `SceneComposer`（默认是成员 B 的
 *   `mountFurnishedHouse`）。B 换模型/改预设只影响该函数，不影响接线层。
 * - 故障隔离：房屋已经显示、但人物或绿色模块挂了时，降级为 `degraded` 继续渲染，
 *   不因为一个子模块失败而黑屏。
 */
import { HouseViewer } from './HouseViewer';
import { VillaLandscape } from './environment/VillaLandscape';
import { VillaLighting } from './environment/VillaLighting';
import { InteriorDetail } from './environment/InteriorDetail';
import { Appliances } from './environment/Appliances';
import { useVillaDevices } from '../modules/interaction/VillaDevices';
import { BathroomMirrors } from './environment/BathroomMirrors';
import type { ViewerMetrics } from './HouseViewer';
import type { HouseState } from '../types/houseState';
import { ComfortModule } from '../modules/comfort/ComfortModule';
import { SafetyModule } from '../modules/safety/SafetyModule';
import { mountFurnishedHouse } from '../modules/character/FurnishedHouseScene';

export type ScenePhase = 'idle' | 'mounting' | 'loading' | 'ready' | 'degraded' | 'error' | 'disposed';

export interface SceneComposition {
  /** 由成员 B 返回的绿色特效复位回调；目前所有效果都随 state 拉取，保留以兼容其接口。 */
  readonly resetGreen?: () => void;
}

/** 资产/场景装配策略：B 的模型或预设变化只需要替换这个函数。 */
export type SceneComposer = (viewer: HouseViewer, signal: AbortSignal) => Promise<SceneComposition | void>;

export interface HouseSceneDeps {
  readState(): HouseState;
  setSelectedObject(name: string | null): void;
  setFps(fps: number): void;
  onPhase?(phase: ScenePhase, detail?: string): void;
  onNotice?(message: string): void;
  onNavigationMode?(mode: 'orbit' | 'walk'): void;
  /** 默认 true；技术调试时可关闭，便于单独排查渲染问题。 */
  comfort?: boolean;
  composer?: SceneComposer;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function composeFurnishedHouse(viewer: HouseViewer, signal: AbortSignal): Promise<SceneComposition> {
  const resetGreen = await mountFurnishedHouse(viewer, signal);
  if (viewer.modelRoot?.getObjectByName('Site_Ground')) {
    const devices = useVillaDevices();
    const interior=new InteriorDetail(devices);
    viewer.registerModule(interior);
    viewer.registerModule(new Appliances(devices));
    viewer.registerModule(new VillaLighting(devices,interior,viewer.compact));
    viewer.registerModule(new VillaLandscape());
    viewer.registerModule(new BathroomMirrors(viewer.camera));
    await viewer.prepareInterior(devices);
  }
  return { resetGreen };
}

export class HouseScene {
  private viewer: HouseViewer | null = null;
  private safetyModule: SafetyModule | null = null;
  private abort: AbortController | null = null;
  private started = false;
  private phase: ScenePhase = 'idle';
  private readonly composer: SceneComposer;

  constructor(private readonly container: HTMLElement, private readonly deps: HouseSceneDeps) {
    this.composer = deps.composer ?? composeFurnishedHouse;
  }

  get currentPhase(): ScenePhase {
    return this.phase;
  }

  get sceneViewer(): HouseViewer | null {
    return this.viewer;
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    this.setPhase('mounting');

    let viewer: HouseViewer;
    try {
      viewer = new HouseViewer(this.container, {
        readState: () => this.deps.readState(),
        onSelect: (name) => this.deps.setSelectedObject(name),
        onMetrics: (metrics: ViewerMetrics) => this.deps.setFps(metrics.fps ?? 0),
        onError: (message) => this.deps.onNotice?.(message),
        onNavigationMessage: (message) => this.deps.onNotice?.(message),
        onNavigationMode: (mode) => this.deps.onNavigationMode?.(mode),
      });
    } catch (error) {
      this.setPhase('error', `无法创建三维视口：${describeError(error)}`);
      return;
    }
    this.viewer = viewer;

    const abort = new AbortController();
    this.abort = abort;
    this.setPhase('loading');

    try {
      const composition = await this.composer(viewer, abort.signal);
      if (abort.signal.aborted || this.viewer !== viewer) return;
      const comfortIssue = this.registerComfort(viewer);
      if (comfortIssue) this.deps.onNotice?.(comfortIssue);
      const safetyIssue = this.registerSafety(viewer);
      if (safetyIssue) this.deps.onNotice?.(safetyIssue);
      this.setPhase('ready');
      void composition;
    } catch (error) {
      if (abort.signal.aborted || this.viewer !== viewer) return;
      const detail = describeError(error);
      const comfortIssue = viewer.modelRoot ? this.registerComfort(viewer) : null;
      if (comfortIssue) this.deps.onNotice?.(comfortIssue);
      const safetyIssue = viewer.modelRoot ? this.registerSafety(viewer) : null;
      if (safetyIssue) this.deps.onNotice?.(safetyIssue);
      if (viewer.modelRoot) {
        // 房屋已经在渲染，只是人物/绿色等子模块没挂上：保留场景并明确降级。
        this.setPhase('degraded', detail);
      } else {
        this.setPhase('error', detail);
      }
    }
  }

  stop(): void {
    this.abort?.abort();
    this.abort = null;
    this.safetyModule = null;
    const viewer = this.viewer;
    this.viewer = null;
    if (viewer) {
      try { viewer.dispose(); } catch (error) { this.deps.onNotice?.(`视口释放失败：${describeError(error)}`); }
    }
    this.setPhase('disposed');
  }

  async retry(): Promise<void> {
    this.stop();
    this.started = false;
    await this.start();
  }

  /** 与成员 C 的 store.resetAll() 配套调用；只复位本视口效果，不碰 Store。 */
  reset(): void {
    try { this.viewer?.reset(); } catch (error) { this.deps.onNotice?.(`视口复位失败：${describeError(error)}`); }
  }

  /** 单独复位安全模块三维特效（供安全演示独立重置调用）。 */
  resetSafety(): void {
    try { this.safetyModule?.reset(); } catch (error) { this.deps.onNotice?.(`安全模块复位失败：${describeError(error)}`); }
  }

  /** 启动 3D 消防喷淋水雾灭火序列，熄灭完成后执行回调。 */
  extinguishFire(onComplete?: () => void): void {
    if (!this.safetyModule) {
      onComplete?.();
      return;
    }
    try {
      this.safetyModule.startSprinklerExtinguish(onComplete);
    } catch (error) {
      this.deps.onNotice?.(`喷淋灭火启动失败：${describeError(error)}`);
      onComplete?.();
    }
  }

  /** 技术相机模式（漫游/轨道），按契约不进 HouseState。 */
  get navigationMode(): 'orbit' | 'walk' {
    return this.viewer?.getMetrics().navigationMode ?? 'orbit';
  }

  setNavigationMode(mode: 'orbit' | 'walk'): void {
    this.viewer?.setNavigationMode(mode);
  }

  private registerComfort(viewer: HouseViewer): string | null {
    if (this.deps.comfort === false) return null;
    try {
      viewer.registerModule(new ComfortModule(viewer));
      return null;
    } catch (error) {
      return `舒适模块未挂载：${describeError(error)}`;
    }
  }

  private registerSafety(viewer: HouseViewer): string | null {
    try {
      const safety = new SafetyModule();
      viewer.registerModule(safety);
      this.safetyModule = safety;
      return null;
    } catch (error) {
      this.safetyModule = null;
      return `安全模块未挂载：${describeError(error)}`;
    }
  }

  private setPhase(phase: ScenePhase, detail?: string): void {
    if (this.phase === phase && detail === undefined) return;
    this.phase = phase;
    this.deps.onPhase?.(phase, detail);
  }
}
