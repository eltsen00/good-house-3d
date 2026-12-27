import { sensorZone } from '../modules/interaction/villaFloors';
import { bedrooms, privateFixture } from '../store/lightingPolicy';
import { ClockBackdrop } from './ClockBackdrop';
import {
  ACESFilmicToneMapping, Box3, Color, DirectionalLight, GridHelper, Group, HemisphereLight,
  LightShadow, Mesh, MeshStandardMaterial, MOUSE, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import type { FeatureModule, HouseState, PresetCameraId } from '@/types/houseState';
import type { ResidentCharacter } from '@/modules/character/ResidentCharacter';
import { ObjectPicker } from '@/modules/interaction/ObjectPicker';
import { ModelLoader } from './assets/ModelLoader';
import type { LoadedModel, ModelFormat } from './assets/ModelLoader';
import { WhiteboxAppearance } from './assets/WhiteboxAppearance';
import { CameraRig, DEFAULT_CAMERA_PRESETS } from './camera/CameraRig';
import type { CameraPose, CameraPresets } from './camera/CameraRig';
import type { DaylightState } from './daylight';
import type { DoorBarrier } from './navigation/DoorBarrier';
import { WalkController } from './navigation/WalkController';
import { WALK_DIMENSIONS } from './navigation/WalkCollisionWorld';
import { installCanvasInputPolicy } from './CanvasInputPolicy';
import type { VillaLandscape } from './environment/VillaLandscape';
import type { BathroomMirrors } from './environment/BathroomMirrors';
import { ContactShadows } from './environment/ContactShadows';
import { FacadeGlass } from './environment/FacadeGlass';
import { gradeDecks } from './environment/WeatherAccess';
import { installPatioAccess } from './environment/PatioAccess';
import type { InteriorDetail } from './environment/InteriorDetail';
import { RoamMonitor } from './RoamMonitor';
import { RoomShadows } from './environment/RoomShadows';
import { VillaDoors } from './environment/VillaDoors';
import type { VillaDevices } from '../modules/interaction/VillaDevices';
import { deviceAction } from '../modules/interaction/VillaDevices';
import { LightingTime, lightModules } from './environment/LightingTime';

type RenderModule = FeatureModule & { setSmooth?(enabled: boolean): void };
const qualityKey = 'villa.renderQuality';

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
  onNavigationMode?: (mode: 'orbit' | 'walk') => void;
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
  private doors?: VillaDoors;
  private devices?: VillaDevices;
  private nextPrompt = 0;
  private warningUntil = 0;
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
  private removePatioAccess?: () => void;
  private contacts?: ContactShadows;
  private glass?: FacadeGlass;
  private readonly clockBackdrop = new ClockBackdrop();
  private readonly lightingTime=new LightingTime();
  private readonly reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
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
  private presetRequested = false;
  private windowView = false;
  private resetRequested = false;
  private snapshot: HTMLCanvasElement | null = null;
  private userPaused = false;
  private monitor?: RoamMonitor;
  // Explicit session-only fallback for a busy GPU. Allocate the smaller
  // shadow atlases before warmup, never during a room transition.
  readonly compact = typeof location !== 'undefined' && new URLSearchParams(location.search).get('compact') === '1';
  private get smoothShadowSize() { return this.compact ? 1024 : 2048; }
  private smoothMode = false;
  get smooth(): boolean { return this.smoothMode; }

  setSmooth(enabled: boolean): void {
    if (this.disposed || this.options.debug || this.smoothMode===enabled) return;
    this.smoothMode=enabled;
    this.canvas.classList.toggle('smooth-render',enabled);
    if (!this.compact) try { localStorage.setItem(qualityKey,enabled?'smooth':'quality'); } catch { /* session only */ }
    this.clearSnapshot();
    this.contacts?.setSmooth(enabled);
    for (const module of this.modules.values()) (module as RenderModule).setSmooth?.(enabled);
    const shadow=this.sun.shadow;
    shadow.mapSize.setScalar(Math.min(enabled?this.smoothShadowSize:4096,this.renderer.capabilities.maxTextureSize));
    // Keep the sampler bound at night. Three resizes this 2D target on
    // the next sun pass without changing the number of shadow lights.
    shadow.needsUpdate=true;
    this.resize();
  }
  private contextLost = false;
  private disposed = false;
  private width = 0;
  private height = 0;

  constructor(private readonly container: HTMLElement, private readonly options: HouseViewerOptions = {}) {
    // 若 WebGL 不可用，构造会抛出，由挂载方展示可恢复错误；不会启动 RAF。
    if (!options.debug) {
      this.smoothMode=true;
      if (!this.compact) try { this.smoothMode=localStorage.getItem(qualityKey)!=='quality'; } catch { /* storage unavailable */ }
    }
    const canvas = document.createElement('canvas');
    // The production scene resolves MSAA on its HDR target. The default
    // framebuffer only receives a fullscreen triangle, with no exposed edges.
    const antialias=!!options.debug;
    const context = canvas.getContext('webgl2', { antialias, powerPreference: 'high-performance' });
    if (!context) throw new Error('当前浏览器无法创建 WebGL 2 上下文。');
    this.renderer = new WebGLRenderer({ canvas, context, antialias, powerPreference: 'high-performance' });
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'house-viewer-canvas';
    this.canvas.classList.toggle('smooth-render',this.smoothMode);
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
    const shadowSize = options.debug || this.smoothMode ? this.smoothShadowSize : Math.min(4096,this.renderer.capabilities.maxTextureSize);
    this.sun.shadow.mapSize.setScalar(shadowSize);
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
      onFocus: (object, point) => {
        if (this.walker?.active) return;
        try { if (this.rig.focus(object, .6, this.modules.has('villa-lighting') ? point : undefined)) this.emitMetrics(); }
        catch (error) { this.reportError('无法聚焦', error); }
      },
    });
    this.walker = new WalkController(this.camera, this.canvas, {
      onMessage: (message) => this.options.onNavigationMessage?.(message),
      onExitRequested: () => this.setNavigationMode('orbit'),
      onInteract: () => this.checkInteraction(true),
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
    this.clearSnapshot();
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
    this.releaseModel();
    this.model = model;
    const patio=installPatioAccess(model.root), decks=gradeDecks(model.root);
    this.removePatioAccess=()=>{decks?.();patio?.();};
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

  private releaseModel(): void {
    this.whitebox?.dispose();
    this.whitebox = null;
    this.removePatioAccess?.();
    this.removePatioAccess = undefined;
    this.model?.dispose();
    this.model = null;
  }

  unloadModel(): void {
    if (this.disposed) return;
    this.beginLoad();
    this.clearModules();
    this.picker.reset();
    this.walker.clearModel();
    this.releaseModel();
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
      (module as RenderModule).setSmooth?.(this.smoothMode);
      this.modules.set(module.id, module);
    } catch (error) {
      module.dispose();
      throw error;
    }
  }

  private checkInteraction(activate: boolean): void {
    const { devices, doors } = this;
    if (!devices || !doors || !this.walker.active) return;
    const time = performance.now();
    if (!activate && time < this.nextPrompt) return;
    this.nextPrompt = time+80;
    const item = this.picker.nearby(doors, this.walker.thirdPerson?.eye);
    const state = this.options.readState?.();
    const action = item && state && deviceAction(item,devices,state);
    if (!action || !item || !state) { devices.hint = ''; return; }
    if (activate) devices.toggle(item);
    if (devices.blocked[item.source]) {
      this.warningUntil = time+1450;
      devices.blocked[item.source] = false;
    }
    if (activate) this.warningUntil = 0;
    devices.hint = time<this.warningUntil ? '请退开后重试' : deviceAction(item,devices,state)+' · '+item.title;
  }

  connectGlazing(original:Box3,leaves:DoorBarrier[]){
    return this.walker.connectGlazing(original,leaves);
  }

  async prepareInterior(devices?: VillaDevices): Promise<void> {
    if (this.modelRoot) this.walker.syncLivingFurniture(this.modelRoot);
    if (devices) {
      this.devices = devices;
      this.doors = new VillaDoors(devices,this.walker);
      this.registerModule(this.doors);
      this.registerModule(new RoomShadows());
      const interior = this.modules.get('interior-detail') as InteriorDetail | undefined;
      interior?.fitout?.connect(this.walker);
      interior?.sharedBath?.connect(this.walker);
      interior?.connectTV?.(this.walker);
      interior?.connectReading?.(this.walker);
      interior?.connectBalcony?.(this.walker);
      interior?.family?.connect(this.walker);
    }
    this.picker.useVilla();
    // Keep existing texture bindings. Sharpen oblique views of floors,
    // slats and the drive without increasing per-material sampler counts.
    const filter = Math.min(this.compact ? 4 : 8,this.renderer.capabilities.getMaxAnisotropy());
    if (filter>1) this.scene.traverseVisible(node => {
      if (!(node instanceof Mesh)) return;
      for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
        if (!(mat instanceof MeshStandardMaterial)) continue;
        for (const map of [mat.map,mat.normalMap,mat.roughnessMap,mat.metalnessMap]) {
          if (!map || map.anisotropy>=filter) continue;
          map.anisotropy = filter;
          map.needsUpdate = true;
        }
      }
    });
    this.monitor?.dispose();
    this.monitor = undefined;
    if (!this.renderer.extensions.has('EXT_color_buffer_float')) {
      this.monitor = new RoamMonitor(this.renderer, this.scene);
      return;
    }
    if (this.modelRoot) this.glass ??= new FacadeGlass(this.modelRoot);
    this.contacts ??= new ContactShadows();
    this.contacts.setSmooth(this.smoothMode);
    await this.contacts.prepare(this.renderer, this.scene, this.camera);
    if (this.disposed || !this.contacts) return;
    // compileAsync(scene) misses the indoor AO quad and the hidden mirror.
    // Draw into the real targets while loading without moving the visitor.
    const probe = this.camera.clone();
    const contacts = this.contacts;
    const draw = () => contacts.render(this.renderer, this.scene, probe, false);
    probe.position.set(-2.06, 5.25, .60);
    probe.lookAt(4.82, 5.15, .72);
    draw();
    const mirrors = this.modules.get('bathroom-mirrors') as BathroomMirrors | undefined;
    mirrors?.warmup(probe, draw);
    this.monitor = new RoamMonitor(this.renderer, this.scene);
  }

  private clearModules(): void {
    this.monitor?.dispose();
    this.monitor = undefined;
    this.releaseResident();
    if (this.devices) this.devices.walking = false;
    this.devices = undefined;
    this.doors = undefined;
    this.lightingTime.reset();
    this.glass?.dispose();
    this.glass = undefined;
    this.contacts?.dispose();
    this.contacts = undefined;
    // Later modules can wrap materials and lights installed by earlier ones.
    for (const module of [...this.modules.values()].reverse()) {
      try { module.dispose(); } catch (error) { this.reportError(`模块 ${module.id} 释放失败`, error); }
    }
    this.modules.clear();
  }

  requestPreset(windowView = false): void {
    this.presetRequested = true;
    this.windowView = windowView;
  }

  // Coalesce the HUD request with the villa's synchronous resetAll subscription.
  // If asset loading failed before that hook was installed the next frame handles it.
  requestReset(): void { this.resetRequested = true; }

  private clearSnapshot(): void {
    this.snapshot?.remove();
    this.snapshot = null;
  }

  /** Cross-fade the last rendered image for room changes. An orbit path between
   * floors would pass through walls and slabs. Capture only on a preset change,
   * immediately after rendering, while WebGL's default framebuffer is valid. */
  private switchRoom(id: PresetCameraId): void {
    if (id === 'living' && this.windowView) {
      this.windowView = false;
      this.clearSnapshot();
      this.leaveWalk();
      this.rig.goToPose({position:[1.08,1.64,1.46],target:[4.46,1.44,5.23]},0);
    } else if (id === 'living' && this.options.readState?.().safety.fallDetected &&
               this.modelRoot?.getObjectByName('Character_Resident')) {
      // The alarm's location action uses the living preset. Keep the whole
      // patrol aisle clear of both side panels while the alert is active.
      this.clearSnapshot();
      this.leaveWalk();
      this.rig.goToPose({position:[3.58,2.48,4.42],target:[1.4,.59,1.68]},0);
    } else this.goToPreset(id, 0);
    if (this.smoothMode || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const snapshot = document.createElement('canvas');
    snapshot.width = this.canvas.width;
    snapshot.height = this.canvas.height;
    const context = snapshot.getContext('2d');
    if (!context) return;
    context.drawImage(this.canvas, 0, 0);
    snapshot.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    snapshot.setAttribute('aria-hidden', 'true');
    this.snapshot = snapshot;
    this.container.append(snapshot);
    const fade = snapshot.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, easing: 'ease-out', fill: 'forwards' });
    fade.onfinish = () => { if (this.snapshot === snapshot) this.clearSnapshot(); };
  }

  inspectSite(view:'gutter'|'tank'|'water'|'switch'|'fireKitchen'|'fireLiving'|'fall') {
    const poses={
      gutter:[[9,13.8,12],[2,10,5]],
      tank:[[13.6,4.2,8.4],[8.5,1.1,3.3]],
      water:[[17,9,16],[5.5,5,4.9]],
      switch:[[2.04,1.42,.52],[2.32,1.23,-.51]],
      fireKitchen:[[-5.15,1.88,-1.75],[-3.30,1.12,-4.65]],
      fireLiving:[[1.55,2.05,4.35],[3.65,0.95,1.65]],
      fall:[[3.95,2.55,4.35],[1.65,0.27,1.4]]
    } as const;
    this.clearSnapshot();
    this.leaveWalk();
    const [position,target]=poses[view];
    const duration = view === 'fireKitchen' || view === 'fireLiving' || view === 'fall' ? 0.55 : 0;
    this.rig.goToPose({position:[...position],target:[...target]}, duration);
    this.reconcileLoop();
  }

  goToPreset(id: PresetCameraId, durationSeconds = 0.7): void {
    this.assertAlive();
    this.clearSnapshot();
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

  private get resident() { return this.modules.get('character') as ResidentCharacter | undefined; }
  get privateLightTarget(){return privateFixture(this.devices?.zone);}
  getMapPosition() {
    const body = this.walker.body;
    const origin = body?.start ?? this.camera.position;
    const dir = this.camera.getWorldDirection(this.spawnScratch);
    return {
      x: origin.x, z: origin.z, y: origin.y - (body?.radius ?? 1.55),
      angle: Math.atan2(dir.x, -dir.z) * 180 / Math.PI,
      mode: body ? (this.thirdPerson ? 'third' as const : 'walk' as const) : 'orbit' as const,
    };
  }

  get thirdPerson() { return !!this.walker.thirdPerson; }

  toggleThirdPerson(): void {
    const state = this.options.readState?.();
    if (!this.resident?.drive) throw new Error('住户模型尚未就绪，请先使用第一人称漫游。');
    if (state?.safety.fallDetected || state?.character.currentAction === 'Fall') {
      throw new Error('请先恢复住户站立状态，再进入第三人称。');
    }
    if (!this.walker.active) this.setNavigationMode('walk');
    this.walker.setThirdPerson(!this.thirdPerson);
    if (!this.thirdPerson) this.releaseResident();
    this.nextPrompt = 0;
    this.canvas.focus({ preventScroll: true });
    this.options.onNavigationMode?.('walk');
  }

  private releaseResident() {
    this.resident?.releaseControl?.();
    if (this.devices) this.devices.manualAction = undefined;
  }

  setNavigationMode(mode: 'orbit' | 'walk'): void {
    this.assertAlive();
    if (mode === 'walk') {
      if (this.walker.active) return;
      this.clearSnapshot();
      if (this.status !== 'running') throw new Error('请恢复视口后再进入漫游。');
      if (!this.model) throw new Error('请先加载带地面与墙体的模型。');
      const orbit = this.rig.getPose();
      this.rig.cancelMotion();
      this.rig.setEnabled(false);
      this.picker.setEnabled(false);
      if (this.selectedName) this.options.onSelect?.(null);
      try {
        const feet = this.spawnScratch.copy(this.camera.position);
        feet.y -= WALK_DIMENSIONS.eyeHeight;
        // The living-room camera sits against a partition. Allow one radius of
        // clearance adjustment, never a search across the room or another floor.
        const localEntry = !this.options.debug && !!this.configuredSpawn &&
          this.walker.findStandingPoint(feet);
        if (!localEntry && this.configuredSpawn && this.configuredLookAt) {
          this.camera.position.fromArray(this.configuredSpawn);
          this.camera.position.y += WALK_DIMENSIONS.eyeHeight;
          this.camera.lookAt(...this.configuredLookAt);
        }
        this.walker.enter(localEntry ? feet : undefined);
        if (this.devices) { this.devices.walking = true; this.devices.hint = ''; }
        this.orbitBeforeWalk = orbit;
        this.lastStatePreset = this.options.readState?.().activePresetCamera ?? null;
        this.canvas.focus({ preventScroll: true });
        this.options.onNavigationMode?.('walk');
        this.options.onNavigationMessage?.(this.devices
          ? 'WASD 移动，Shift 跑步，空格跳跃，左键环顾，V 切换视角，E 操作，Esc 返回。'
          : 'WASD 移动，左键拖动环顾，Esc 返回。');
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
    if (this.devices) { this.devices.walking = false; this.devices.hint = ''; }
    this.releaseResident();
    this.walker.exit();
    if (this.orbitBeforeWalk && !this.disposed) this.rig.goToPose(this.orbitBeforeWalk, 0);
    this.orbitBeforeWalk = null;
    if (!this.disposed) this.options.onNavigationMode?.('orbit');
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
    // Model bounds are cached on load. A time change only moves the sun.
    this.repositionSun();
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
    const villa = !!this.model?.root.getObjectByName('Site_Ground');
    const radius = villa ? 21 : Math.max(4, this.sceneSize.length() * 0.55);
    this.sun.target.position.copy(this.sceneCenter);
    this.sun.position.copy(this.sceneCenter).addScaledVector(this.sunDirection, radius * 2 + 5);
    const shadow = this.sun.shadow.camera;
    shadow.left = shadow.bottom = -radius;
    shadow.right = shadow.top = radius;
    shadow.near = 0.1;
    shadow.far = radius * 4 + 15;
    shadow.updateProjectionMatrix();
    this.sun.shadow.normalBias = villa ? 0.014 : 0.06;
    this.sun.shadow.bias = villa ? -0.00004 : -0.00015;
    this.sun.shadow.radius = villa ? 1.5 : 1;
    this.sun.shadow.needsUpdate = true;
  }

  reset(): void {
    this.assertAlive();
    this.resetRequested = false;
    this.presetRequested = false;
    this.windowView = false;
    this.clearSnapshot();
    this.leaveWalk();
    // 此方法仅复位本实例效果；正式使用还须先调用成员 C 的 store.resetAll()。
    this.rig.reset();
    this.lightingTime.reset();
    this.glass?.reset();
    this.picker.reset();
    this.selectedName = null;
    this.options.onSelect?.(null);
    for (const module of this.modules.values()) {
      try { module.reset(); } catch (error) { this.reportError(`模块 ${module.id} 复位失败`, error); }
    }
    this.lastStatePreset = 'overview';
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
      const native = Math.min(window.devicePixelRatio || 1, 2);
      const budget = this.smoothMode ? (this.compact ? 1440*900 : 1920*1080) : 2560*1440;
      const scale = Math.sqrt(budget/(this.width*this.height));
      // Apply the pixel budget after DPR. Otherwise a 2x display allocates
      // a 4K multisample HDR buffer even when the CSS viewport is only 1080p.
      const ratio = this.options.debug ? native : Math.min(scale, this.smoothMode ? native : Math.max(native, 1.5));
      if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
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
      this.monitor?.resume();
      this.sampleStart = null;
      this.sampleFrames = 0;
      this.fps = null;
    } else if (!this.raf) {
      this.raf = requestAnimationFrame(this.renderFrame);
    }
    this.emitMetrics();
  }

  private pressureUntil=0;
  private slowFrames=0;
  private readonly renderFrame = (time: number): void => {
    this.raf = 0;
    if (this.status !== 'running') return;
    // Follow display cadence, leaving the GPU time for newly visible rooms.
    // 165 Hz -> 55, 144 Hz -> 72, 120 Hz -> 60, 60 Hz -> 60.
    // After a foreground stall leave graphics scheduling headroom for a
    // few seconds, without reallocating targets or lowering resolution.
    const gap=this.lastTime===null?0:time-this.lastTime;
    const recovering=this.smoothMode && time<this.pressureUntil;
    if (this.smoothMode && this.lastTime!==null && gap<(recovering?19:12.8)) {
      this.raf=requestAnimationFrame(this.renderFrame);
      return;
    }
    this.slowFrames=gap>40?Math.min(12,this.slowFrames+3):Math.max(0,this.slowFrames-1);
    if(gap>150 || this.slowFrames>=9)this.pressureUntil=time+4000;
    const deltaSeconds = this.lastTime === null ? 0 : Math.min(Math.max((time - this.lastTime) / 1000, 0), 0.1);
    this.lastTime = time;
    try {
      const probe=this.monitor;
      const trace=probe?.start(time,performance.now());
      let mark=performance.now();
      if (this.resetRequested) this.reset();
      const state = this.options.readState?.();
      const lighting=state && this.modules.has('villa-lighting')
        ? this.lightingTime.sample(state,deltaSeconds,this.reducedMotion.matches,this.smoothMode) : state;
      if (this.thirdPerson && (state?.safety.fallDetected || state?.character.currentAction === 'Fall')) {
        this.leaveWalk();
      }
      if (this.walker.active) {
        this.walker.update(deltaSeconds);
        const pose = this.walker.thirdPerson;
        if (pose) {
          this.resident?.drive(pose);
          if (this.devices) this.devices.manualAction = pose.jumpPhase!=null ? 'Jump' : pose.speed>1.75 ? 'Run' : pose.speed > .05 ? 'Walk' : 'Idle';
        }
      }
      if(this.devices) {
        const zone=this.walker.active ? sensorZone(this.getMapPosition(),this.devices.zone) : undefined;
        if(this.devices.zone!==zone) this.devices.zone=zone;
        const key=zone ? bedrooms[zone] : undefined;
        if(this.devices.occupiedBedroom!==key)this.devices.occupiedBedroom=key;
      }
      if(trace) trace.walk=+(performance.now()-mark).toFixed(2);
      mark=performance.now();
      let roomCut: PresetCameraId | null = null;
      if (state) {
        const next = state.activePresetCamera;
        if (this.presetRequested || next !== this.lastStatePreset) {
          const prev = this.lastStatePreset;
          this.presetRequested = false;
          if (!prev) this.goToPreset(next, 0);
          else if (!this.walker.active && (prev === 'overview' || prev === 'roof') &&
                   (next === 'overview' || next === 'roof')) this.goToPreset(next);
          else if (this.smoothMode) this.switchRoom(next);
          else roomCut = next;
          this.lastStatePreset = next;
        }
        this.selectedName = state.selectedObjectName;
        this.picker.update(deltaSeconds, state);
        for (const module of this.modules.values()) {
          const start=performance.now();
          module.update(deltaSeconds,lighting && lightModules.has(module.id) ? lighting : state);
          const duration=performance.now()-start;
          if (trace && duration>trace.moduleMs && duration>=.5) {
            trace.module=module.id;
            trace.moduleMs=+duration.toFixed(2);
          }
        }
      } else this.picker.refresh();
      if (trace) trace.update=+(performance.now()-mark).toFixed(2);
      mark=performance.now();
      if (this.walker.active) this.checkInteraction(false);
      else this.rig.update(deltaSeconds);
      if (trace) {
        trace.pick=+(performance.now()-mark).toFixed(2);
        probe?.beginDraw(trace);
      }
      mark=performance.now();
      // Preserve the daylight intensity and cached shadows across the weather transition.
      const clearSun=this.sun.intensity;
      const weather=this.modules.get('villa-landscape') as VillaLandscape|undefined;
      if(weather)this.sun.intensity*=1-.85*weather.overcast;
      try {
        if (lighting) this.glass?.render(this.renderer,this.scene,this.camera,lighting.comfort.sunHour,lighting.smart.sceneMode);
        if (trace) trace.glass=+(performance.now()-mark).toFixed(2);
        mark=performance.now();
        if (this.contacts) {
          this.contacts.render(this.renderer, this.scene, this.camera,true,recovering);
        } else this.renderer.render(this.scene, this.camera);
      } finally {
        this.sun.intensity=clearSun;
        if(trace) probe?.endDraw(trace);
      }
      if(trace) {
        trace.render=+(performance.now()-mark).toFixed(2);
        trace.recovering=recovering;
        trace.zone=this.devices?.zone;
        trace.tab=state?.activeTab;
        trace.targetHour=state?.comfort.sunHour;
      }
      if (!this.options.debug && !recovering && state) {
        const start=performance.now();
        this.clockBackdrop.sample(this.renderer.getContext() as WebGL2RenderingContext,this.canvas,time,this.camera,
          state.comfort.sunHour+'|'+state.smart.sceneMode+'|'+state.smart.livingLightOn+'|'+(trace?.power??0)+'|'+this.width+'|'+this.height+'|'+Math.round(weather?.overcast??0));
        if(trace)trace.clock=+(performance.now()-start).toFixed(2);
      }
      if (roomCut) this.switchRoom(roomCut);
      this.frames += 1;
      if(trace) probe?.finish(trace,this.camera,this.thirdPerson?'third':this.walker.active?'walk':'orbit',
        lighting?.comfort.sunHour??0,this.smoothMode);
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
    this.monitor?.dispose();
    this.monitor = undefined;
    this.clockBackdrop.reset();
    this.contextLost = true;
    this.reconcileLoop();
    this.options.onError?.('WebGL 上下文已丢失；恢复后可继续，也可点击“重建视口”。');
  };
  private readonly onContextRestored = (): void => {
    if (this.disposed) return;
    this.glass?.reset();
    this.contextLost = false;
    if (this.contacts || this.devices) this.monitor = new RoamMonitor(this.renderer, this.scene);
    this.scene.traverse(node => {
      if ('shadow' in node && node.shadow instanceof LightShadow) node.shadow.needsUpdate = true;
    });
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
    this.releaseModel();
    this.loader.dispose();
    this.grid.geometry.dispose();
    if (Array.isArray(this.grid.material)) this.grid.material.forEach((material) => material.dispose());
    else this.grid.material.dispose();
    this.floorGeometry.dispose();
    this.floorMaterial.dispose();
    this.sun.shadow.dispose();
    this.scene.clear();
    this.clockBackdrop.dispose(this.renderer.getContext() as WebGL2RenderingContext);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
    this.fps = null;
    this.selectedName = null;
    this.emitMetrics();
  }
}
