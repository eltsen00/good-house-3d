import {
  ACESFilmicToneMapping, Box3, Color, DirectionalLight, GridHelper, Group, HemisphereLight,
  Mesh, MeshStandardMaterial, MOUSE, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import type { FeatureModule, HouseState, PresetCameraId } from '@/types/houseState';
import { ObjectPicker } from '@/modules/interaction/ObjectPicker';
import { ModelLoader } from './assets/ModelLoader';
import type { LoadedModel, ModelFormat } from './assets/ModelLoader';
import { WhiteboxAppearance } from './assets/WhiteboxAppearance';
import { CameraRig, DEFAULT_CAMERA_PRESETS } from './camera/CameraRig';
import type { CameraPose, CameraPresets } from './camera/CameraRig';
import type { DaylightState } from './daylight';
import { WalkController } from './navigation/WalkController';
import { WALK_DIMENSIONS } from './navigation/WalkCollisionWorld';
import { installCanvasInputPolicy } from './CanvasInputPolicy';

export type ViewerStatus = 'running' | 'paused' | 'hidden' | 'zero-size' | 'context-lost' | 'disposed';

export interface ViewerMetrics {
  status: ViewerStatus;
  fps: number | null;
  frames: number;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  canvasWidth: number;
  canvasHeight: number;
  selectedName: string | null;
  cameraPosition: readonly number[];
  cameraTarget: readonly number[];
  transitioning: boolean;
  navigationMode: 'orbit' | 'walk';
  hoveredName: string | null;
}

export interface HouseViewerOptions {
  /** 正式集成由 C 传入 () => store.$state；省略时不执行任何业务 FeatureModule。 */
  readState?: () => HouseState;
  onSelect?: (name: string | null) => void;
  onHover?: (name: string | null) => void;
  onNavigationMessage?: (message: string) => void;
  onMetrics?: (metrics: ViewerMetrics) => void;
  onError?: (message: string) => void;
  debug?: boolean;
}

/** 只拥有自己创建的场景和通过本实例加载的模型；不持有/创建业务 Store。 */
export class HouseViewer {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(45, 1, 0.05, 250);
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly rig: CameraRig;
  private readonly removeInputPolicy: () => void;
  private readonly loader = new ModelLoader();
  private readonly picker: ObjectPicker;
  private readonly walker: WalkController;
  private readonly modelBounds = new Box3();
  private readonly sceneCenter = new Vector3();
  private readonly sceneSize = new Vector3();
  private readonly sunDirection = new Vector3(8, 12, 6).normalize();
  private readonly spawnScratch = new Vector3();
  private whitebox: WhiteboxAppearance | null = null;
  private orbitBeforeWalk: CameraPose | null = null;
  private configuredSpawn: readonly [number, number, number] | null = null;
  private configuredLookAt: readonly [number, number, number] | null = null;
  private readonly environment = new Group();
  private readonly emptyRoot = new Group();
  private readonly modules = new Map<string, FeatureModule>();
  private readonly resizeObserver: ResizeObserver;
  private readonly floorGeometry = new PlaneGeometry(60, 60);
  private readonly floorMaterial = new MeshStandardMaterial({ color: 0x223448, roughness: 0.95 });
  private readonly grid = new GridHelper(30, 30, 0x5e8396, 0x344b5e);
  private readonly sun = new DirectionalLight(0xffebd2, 3);
  private readonly hemisphere = new HemisphereLight(0xcdeaff, 0x596054, 2);
  private model: LoadedModel | null = null;
  private requestVersion = 0;
  private loadAbort: AbortController | null = null;
  private raf = 0;
  private lastTime: number | null = null;
  private sampleStart: number | null = null;
  private sampleFrames = 0;
  private fps: number | null = null;
  private frames = 0;
  private selectedName: string | null = null;
  private lastStatePreset: PresetCameraId | null = null;
  private userPaused = false;
  private contextLost = false;
  private disposed = false;
  private width = 0;
  private height = 0;

  constructor(private readonly container: HTMLElement, private readonly options: HouseViewerOptions = {}) {
    // 若 WebGL 不可用，构造会抛出，由挂载方展示可恢复错误；不会启动 RAF。
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
    if (!context) throw new Error('当前浏览器无法创建 WebGL 2 上下文。');
    this.renderer = new WebGLRenderer({ canvas, context, antialias: true, powerPreference: 'high-performance' });
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'house-viewer-canvas';
    this.canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;';
    this.canvas.setAttribute('aria-label', '三维调试视口：左键旋转，滚轮缩放，中键或 Shift 加左键平移，单击选择物体');
    this.canvas.tabIndex = 0;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.background = new Color(0x101e2c);

    this.environment.name = 'Core_Environment';
    const floor = new Mesh(this.floorGeometry, this.floorMaterial);
    floor.name = 'Core_ReferenceGround';
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.005;
    floor.receiveShadow = true;
    this.grid.position.y = 0.005;
    this.grid.visible = options.debug === true;
    this.hemisphere.name = 'Core_Hemisphere';
    this.sun.name = 'Core_Sun';
    this.sun.position.set(8, 12, 6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.00015;
    this.sun.shadow.camera.left = -18;
    this.sun.shadow.camera.right = 18;
    this.sun.shadow.camera.top = 18;
    this.sun.shadow.camera.bottom = -18;
    this.sun.shadow.camera.near = 0.5;
    this.sun.shadow.camera.far = 60;
    this.sun.shadow.normalBias = 0.025;
    this.environment.add(floor, this.grid, this.hemisphere, this.sun, this.sun.target);
    this.scene.add(this.environment, this.emptyRoot);
    this.removeInputPolicy = installCanvasInputPolicy(this.canvas);
    this.rig = new CameraRig(this.camera, this.canvas);
    this.rig.controls.mouseButtons.MIDDLE = MOUSE.PAN;
    this.rig.controls.mouseButtons.RIGHT = null;
    this.picker = new ObjectPicker(this.canvas, this.camera, (name) => {
      if (this.options.readState) this.options.onSelect?.(name);
      else if (this.options.debug) {
        this.setDebugSelection(name);
        this.options.onSelect?.(name);
      }
    }, {
      onHover: (name) => this.options.onHover?.(name),
      onFocus: (object) => {
        if (this.walker?.active) return;
        try { if (this.rig.focus(object)) this.emitMetrics(); }
        catch (error) { this.reportError('无法聚焦', error); }
      },
    });
    this.walker = new WalkController(this.camera, this.canvas, {
      onMessage: (message) => this.options.onNavigationMessage?.(message),
      onExitRequested: () => this.setNavigationMode('orbit'),
    });
    this.picker.init(this.scene, this.emptyRoot);
    this.canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('resize', this.resize);
    container.append(this.canvas);
    this.resizeObserver = new ResizeObserver(this.resize);
    this.resizeObserver.observe(container);
    this.resize();
  }

  get status(): ViewerStatus {
    if (this.disposed) return 'disposed';
    if (this.contextLost) return 'context-lost';
    if (this.userPaused) return 'paused';
    if (document.hidden) return 'hidden';
    if (this.width <= 0 || this.height <= 0) return 'zero-size';
    return 'running';
  }

  get modelRoot(): Group | null {
    return this.model?.root ?? null;
  }

  /** 有新请求时取消旧 fetch；不可取消的旧解析结果也必须释放，不能覆盖新模型。 */
  async loadUrl(url: string, format?: ModelFormat): Promise<boolean> {
    this.assertAlive();
    const version = this.beginLoad();
    const abort = new AbortController();
    this.loadAbort = abort;
    try {
      const result = await this.loader.loadUrl(url, abort.signal, format);
      return this.acceptModel(result, version);
    } catch (error) {
      if (this.disposed || version !== this.requestVersion || abort.signal.aborted) return false;
      throw error;
    } finally {
      if (this.loadAbort === abort) this.loadAbort = null;
    }
  }

  loadGlb(data: ArrayBuffer): Promise<boolean> {
    return this.loadModel(data, 'glb');
  }

  async loadModel(data: ArrayBuffer, format: ModelFormat): Promise<boolean> {
    this.assertAlive();
    const version = this.beginLoad();
    try {
      return this.acceptModel(await this.loader.parseModel(data, format), version);
    } catch (error) {
      if (this.disposed || version !== this.requestVersion) return false;
      throw error;
    }
  }

  /** 撤销尚未交付的加载，不卸载最后一个成功模型；文件读取前即可声明新意图。 */
  cancelPendingLoad(): void {
    this.assertAlive();
    this.beginLoad();
  }

  private beginLoad(): number {
    this.leaveWalk();
    this.loadAbort?.abort();
    this.loadAbort = null;
    return ++this.requestVersion;
  }

  private acceptModel(model: LoadedModel, version: number): boolean {
    if (this.disposed || version !== this.requestVersion) {
      model.dispose();
      return false;
    }
    // A caller may have re-entered the old model during asynchronous parsing.
    this.leaveWalk();
    // 生命周期明确：先拆除依赖旧模型的模块，再释放旧模型，最后挂新模型。
    this.clearModules();
    this.picker.reset();
    this.walker.clearModel();
    this.whitebox?.dispose();
    this.whitebox = null;
    this.model?.dispose();
    this.model = model;
    this.configuredSpawn = null;
    this.configuredLookAt = null;
    this.rig.setPresets(DEFAULT_CAMERA_PRESETS);
    model.root.traverse((object) => {
      if (object instanceof Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    this.scene.add(model.root);
    this.whitebox = new WhiteboxAppearance(model.root);
    this.fitLighting();
    try { this.walker.setModel(model.root); }
    catch (error) { this.walker.clearModel(); this.options.onNavigationMessage?.(`模型已显示，但碰撞场景不可用：${String(error)}`); }
    this.selectedName = null;
    this.picker.init(this.scene, model.root);
    this.options.onSelect?.(null);
    this.reconcileLoop();
    return true;
  }

  unloadModel(): void {
    if (this.disposed) return;
    this.beginLoad();
    this.clearModules();
    this.picker.reset();
    this.walker.clearModel();
    this.whitebox?.dispose();
    this.whitebox = null;
    this.model?.dispose();
    this.model = null;
    this.configuredSpawn = null;
    this.configuredLookAt = null;
    this.rig.setPresets(DEFAULT_CAMERA_PRESETS);
    this.selectedName = null;
    this.picker.init(this.scene, this.emptyRoot);
    this.fitLighting();
    this.options.onSelect?.(null);
    this.emitMetrics();
  }

  registerModule(module: FeatureModule): void {
    this.assertAlive();
    if (!this.options.readState) throw new Error('业务模块必须先接入唯一 Pinia HouseState，调试模式禁止伪造状态。');
    if (!this.model) throw new Error('请先加载模型，再注册功能模块。');
    if (this.modules.has(module.id) || module.id === this.picker.id) throw new Error(`模块 id 重复：${module.id}`);
    try {
      module.init(this.scene, this.model.root);
      this.modules.set(module.id, module);
    } catch (error) {
      module.dispose();
      throw error;
    }
  }

  private clearModules(): void {
    for (const module of this.modules.values()) {
      try { module.dispose(); } catch (error) { this.reportError(`模块 ${module.id} 释放失败`, error); }
    }
    this.modules.clear();
  }

  goToPreset(id: PresetCameraId, durationSeconds = 0.7): void {
    this.assertAlive();
    this.leaveWalk();
    this.rig.goTo(id, durationSeconds);
    this.reconcileLoop();
  }

  /** 仅技术调试；正式选中状态必须由 readState / onSelect 对接 Pinia。 */
  setDebugSelection(name: string | null): void {
    if (!this.options.debug || this.options.readState || this.disposed) return;
    this.selectedName = name;
    this.picker.setSelectedName(name);
    this.emitMetrics();
  }

  configureNavigation(config: { presets?: CameraPresets; spawnFeet?: readonly [number, number, number]; lookAt?: readonly [number, number, number] }): void {
    this.assertAlive();
    if (config.spawnFeet && (config.spawnFeet.length !== 3 || !config.spawnFeet.every(Number.isFinite))) throw new Error('脚底导航点必须是三个有限数值。');
    if (config.lookAt && (config.lookAt.length !== 3 || !config.lookAt.every(Number.isFinite))) throw new Error('导航朝向必须是三个有限数值。');
    this.leaveWalk();
    if (config.presets) this.rig.setPresets(config.presets);
    if (config.spawnFeet) {
      if (!config.spawnFeet.every(Number.isFinite)) throw new Error('脚底导航点必须是有限数值。');
      this.configuredSpawn = [...config.spawnFeet];
      this.walker.setSpawn(this.spawnScratch.fromArray(config.spawnFeet));
    }
    if (config.lookAt) {
      if (!config.lookAt.every(Number.isFinite)) throw new Error('导航朝向必须是有限数值。');
      this.configuredLookAt = [...config.lookAt];
    }
    this.lastStatePreset = null;
    this.reconcileLoop();
  }

  setNavigationMode(mode: 'orbit' | 'walk'): void {
    this.assertAlive();
    if (mode === 'walk') {
      if (this.walker.active) return;
      if (this.status !== 'running') throw new Error('请恢复视口后再进入漫游。');
      if (!this.model) throw new Error('请先加载带地面与墙体的模型。');
      const orbit = this.rig.getPose();
      this.rig.cancelMotion();
      this.rig.setEnabled(false);
      this.picker.setEnabled(false);
      try {
        if (this.configuredSpawn && this.configuredLookAt) {
          this.camera.position.fromArray(this.configuredSpawn);
          this.camera.position.y += WALK_DIMENSIONS.eyeHeight;
          this.camera.lookAt(...this.configuredLookAt);
        }
        this.walker.enter(this.configuredSpawn ? this.spawnScratch.fromArray(this.configuredSpawn) : undefined);
        this.orbitBeforeWalk = orbit;
        this.lastStatePreset = this.options.readState?.().activePresetCamera ?? null;
        this.canvas.focus({ preventScroll: true });
        this.options.onNavigationMessage?.('漫游中：WASD 移动，左键拖动环顾，Esc 返回进入前的轨道视点；点击面板或切标签会清除按键。');
      } catch (error) {
        this.walker.exit();
        this.rig.goToPose(orbit, 0);
        this.reconcileLoop();
        throw error;
      }
    } else this.leaveWalk();
    this.reconcileLoop();
  }

  private leaveWalk(): void {
    if (!this.walker?.active) return;
    this.walker.exit();
    if (this.orbitBeforeWalk && !this.disposed) this.rig.goToPose(this.orbitBeforeWalk, 0);
    this.orbitBeforeWalk = null;
    this.rig.setEnabled(this.status === 'running');
    this.picker.setEnabled(this.status === 'running');
  }

  focusSelection(): boolean {
    this.assertAlive();
    return this.picker.focusSelected();
  }

  frameModel(): boolean {
    this.assertAlive();
    if (!this.model) return false;
    this.leaveWalk();
    const focused = this.rig.focus(this.model.root);
    this.reconcileLoop();
    return focused;
  }

  setWhitebox(enabled: boolean): void {
    this.assertAlive();
    if (!this.options.debug) throw new Error('白模材质覆盖仅用于独立技术验收。');
    this.whitebox?.setEnabled(enabled);
  }

  setDebugSunAzimuth(degrees: number): void {
    this.assertAlive();
    if (!this.options.debug || !Number.isFinite(degrees)) return;
    const radians = degrees * Math.PI / 180;
    this.sunDirection.set(Math.sin(radians), 1.2, Math.cos(radians)).normalize();
    this.fitLighting();
  }

  /**
   * Apply the daylight look driven by the Pinia store (`state.comfort.sunHour`).
   * Exposed as a narrow facade so feature modules never touch renderer internals.
   */
  setDaylight(state: DaylightState): void {
    this.assertAlive();
    if (!Number.isFinite(state.direction.x) || !Number.isFinite(state.direction.y) || !Number.isFinite(state.direction.z)) {
      return;
    }
    this.sunDirection.set(state.direction.x, state.direction.y, state.direction.z);
    if (this.sunDirection.lengthSq() < 1e-8) this.sunDirection.set(0.2, 1, 0.4);
    this.sunDirection.normalize();
    this.sun.color.setStyle(state.sunColor);
    this.sun.intensity = Math.max(0, state.sunIntensity);
    this.sun.castShadow = this.sun.intensity > 0.05;
    this.hemisphere.color.setStyle(state.hemisphereSky);
    this.hemisphere.groundColor.setStyle(state.hemisphereGround);
    this.hemisphere.intensity = Math.max(0, state.ambientIntensity);
    if (this.scene.background instanceof Color) this.scene.background.setStyle(state.background);
    this.renderer.toneMappingExposure = Math.min(2, Math.max(0.2, state.exposure));
    this.fitLighting();
  }

  private fitLighting(): void {
    if (this.model) this.modelBounds.setFromObject(this.model.root);
    else this.modelBounds.makeEmpty();
    if (this.modelBounds.isEmpty()) {
      this.sceneCenter.set(0, 0, 0);
      this.sceneSize.set(16, 4, 16);
    } else {
      this.modelBounds.getCenter(this.sceneCenter);
      this.modelBounds.getSize(this.sceneSize);
    }
    const groundY = this.modelBounds.isEmpty() ? 0 : this.modelBounds.min.y;
    const floor = this.environment.getObjectByName('Core_ReferenceGround');
    if (floor) floor.position.y = groundY - 0.01;
    this.grid.position.y = groundY + 0.005;
    this.repositionSun();
  }

  private repositionSun(): void {
    const radius = Math.max(4, this.sceneSize.length() * 0.55);
    this.sun.target.position.copy(this.sceneCenter);
    this.sun.position.copy(this.sceneCenter).addScaledVector(this.sunDirection, radius * 2 + 5);
    const shadow = this.sun.shadow.camera;
    shadow.left = shadow.bottom = -radius;
    shadow.right = shadow.top = radius;
    shadow.near = 0.1;
    shadow.far = radius * 4 + 15;
    shadow.updateProjectionMatrix();
    this.sun.shadow.normalBias = 0.06;
    this.sun.shadow.needsUpdate = true;
  }

  reset(): void {
    this.assertAlive();
    this.leaveWalk();
    // 此方法仅复位本实例效果；正式使用还须先调用成员 C 的 store.resetAll()。
    this.rig.reset();
    this.picker.reset();
    this.selectedName = null;
    this.options.onSelect?.(null);
    for (const module of this.modules.values()) {
      try { module.reset(); } catch (error) { this.reportError(`模块 ${module.id} 复位失败`, error); }
    }
    this.lastStatePreset = null;
    this.emitMetrics();
  }

  pause(): void {
    if (this.disposed) return;
    this.userPaused = true;
    this.reconcileLoop();
  }

  resume(): void {
    this.assertAlive();
    this.userPaused = false;
    this.reconcileLoop();
  }

  private readonly resize = (): void => {
    if (this.disposed) return;
    this.width = this.container.clientWidth;
    this.height = this.container.clientHeight;
    if (this.width > 0 && this.height > 0) {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(this.width, this.height, false);
      this.camera.aspect = this.width / this.height;
      this.camera.updateProjectionMatrix();
    }
    this.reconcileLoop();
  };

  private reconcileLoop(): void {
    const enabled = this.status === 'running';
    this.rig.setEnabled(enabled && !this.walker.active);
    this.picker.setEnabled(enabled && !this.walker.active);
    this.walker.setEnabled(enabled);
    if (!enabled) {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.lastTime = null;
      this.sampleStart = null;
      this.sampleFrames = 0;
      this.fps = null;
    } else if (!this.raf) {
      this.raf = requestAnimationFrame(this.renderFrame);
    }
    this.emitMetrics();
  }

  private readonly renderFrame = (time: number): void => {
    this.raf = 0;
    if (this.status !== 'running') return;
    const deltaSeconds = this.lastTime === null ? 0 : Math.min(Math.max((time - this.lastTime) / 1000, 0), 0.1);
    this.lastTime = time;
    try {
      const state = this.options.readState?.();
      if (state) {
        if (state.activePresetCamera !== this.lastStatePreset) {
          this.goToPreset(state.activePresetCamera);
          this.lastStatePreset = state.activePresetCamera;
        }
        this.selectedName = state.selectedObjectName;
        this.picker.update(deltaSeconds, state);
        for (const module of this.modules.values()) module.update(deltaSeconds, state);
      } else this.picker.refresh();
      if (this.walker.active) this.walker.update(deltaSeconds);
      else this.rig.update(deltaSeconds);
      this.renderer.render(this.scene, this.camera);
      this.frames += 1;
      if (this.sampleStart === null) {
        this.sampleStart = time;
        this.sampleFrames = 0;
      } else {
        this.sampleFrames += 1;
        const elapsed = time - this.sampleStart;
        if (elapsed >= 500) {
          this.fps = this.sampleFrames * 1000 / elapsed;
          this.sampleStart = time;
          this.sampleFrames = 0;
          this.emitMetrics();
        }
      }
    } catch (error) {
      this.userPaused = true;
      this.reconcileLoop();
      this.reportError('渲染已安全暂停', error);
      return;
    }
    if (this.status === 'running' && !this.raf) this.raf = requestAnimationFrame(this.renderFrame);
  };

  private readonly onVisibilityChange = (): void => { this.reconcileLoop(); };
  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    this.reconcileLoop();
    this.options.onError?.('WebGL 上下文已丢失；恢复后可继续，也可点击“重建视口”。');
  };
  private readonly onContextRestored = (): void => {
    if (this.disposed) return;
    this.contextLost = false;
    this.reconcileLoop();
  };

  getMetrics(): ViewerMetrics {
    const info = this.renderer.info;
    const target = this.walker.active ? this.camera.getWorldDirection(this.spawnScratch).add(this.camera.position) : this.rig.controls.target;
    return {
      status: this.status,
      fps: this.fps,
      frames: this.frames,
      calls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      canvasWidth: this.canvas.width,
      canvasHeight: this.canvas.height,
      selectedName: this.selectedName,
      cameraPosition: this.camera.position.toArray(),
      cameraTarget: target.toArray(),
      transitioning: this.walker.active ? false : this.rig.isTransitioning,
      navigationMode: this.walker.active ? 'walk' : 'orbit',
      hoveredName: this.picker.hoveredName,
    };
  }

  private emitMetrics(): void {
    this.options.onMetrics?.(this.getMetrics());
  }

  private reportError(prefix: string, error: unknown): void {
    this.options.onError?.(`${prefix}：${error instanceof Error ? error.message : String(error)}`);
  }

  private assertAlive(): void {
    if (this.disposed) throw new Error('视口已销毁，请创建新实例。');
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.beginLoad();
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('resize', this.resize);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.clearModules();
    this.picker.dispose();
    this.removeInputPolicy();
    this.rig.dispose();
    this.walker.dispose();
    this.whitebox?.dispose();
    this.whitebox = null;
    this.model?.dispose();
    this.model = null;
    this.loader.dispose();
    this.grid.geometry.dispose();
    if (Array.isArray(this.grid.material)) this.grid.material.forEach((material) => material.dispose());
    else this.grid.material.dispose();
    this.floorGeometry.dispose();
    this.floorMaterial.dispose();
    this.sun.shadow.dispose();
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
    this.fps = null;
    this.selectedName = null;
    this.emitMetrics();
  }
}
