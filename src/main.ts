import { createPinia } from 'pinia';
import type { Pinia } from 'pinia';
import { createApp, h } from 'vue';
import { mapViewer } from './modules/interaction/villaFloors';
import { useVillaDevices } from './modules/interaction/VillaDevices';
import VillaInspector from './modules/interaction/VillaInspector.vue';
import App from './App.vue';
import { SceneStatusOverlay } from './core/SceneStatusOverlay';
import type { HouseScene, HouseSceneDeps } from './core/HouseScene';
import { useHouseStore } from './store/useHouseStore';

async function bootstrap(): Promise<void> {
  // 成员 A 的独立技术验收入口，不改成员 C 的 App.vue / 正式 HUD。
  const debugCore = new URLSearchParams(window.location.search).get('debug') === 'core';
  const pinia = createPinia();
  const root = debugCore ? (await import('./core/debug/CoreDebug.vue')).default
    : { render: () => [h(App), h(VillaInspector)] };
  const app = createApp(root);
  app.use(pinia);
  const map = { scene: null as HouseScene | null };
  app.provide(mapViewer, () => map.scene?.sceneViewer ?? null);
  app.mount('#app');

  if (!debugCore) void mountScene(pinia, map);
}

/**
 * 正式入口的三维接线（成员 A 独占的 main.ts）。
 *
 * 之所以挂在这里而不是改成员 C 的 App.vue：C 已经预留了带稳定 id 的
 * `#good-house-canvas-container`，并写了“等待 Three.js 场景引擎挂载”的占位逻辑，
 * 因此接线层可以完全落在成员 A 的文件里，不触碰他人独占目录。
 * 若之后 C 更愿意在 App.vue 内以 `<SceneBridge />` 组件方式接入，删掉本函数即可。
 */
async function mountScene(pinia: Pinia, map: { scene: HouseScene | null }): Promise<void> {
  const host = document.getElementById('good-house-canvas-container');
  if (host === null) return;

  const layer = document.createElement('div');
  layer.className = 'house-scene-layer';
  layer.style.cssText = 'position:absolute;inset:0;';
  host.append(layer);

  const store = useHouseStore(pinia);
  let scene: HouseScene | null = null;

  const overlay = new SceneStatusOverlay(layer, {
    onRetry: () => { void scene?.retry(); },
    navigation: {
      smooth: () => scene?.sceneViewer?.smooth ?? true,
      compact: () => !!scene?.sceneViewer?.compact,
      setSmooth: enabled => scene?.sceneViewer?.setSmooth(enabled),
      thirdPerson: () => scene?.sceneViewer?.thirdPerson ?? false,
      toggleView: () => scene?.sceneViewer?.toggleThirdPerson(),
      get: () => scene?.navigationMode ?? 'orbit',
      set: (mode) => scene?.setNavigationMode(mode),
    },
  });

  // 动态加载三维运行时：HUD 先出首屏，Three.js 与场景资产随后接入。
  let createScene: new (container: HTMLElement, deps: HouseSceneDeps) => HouseScene;
  try {
    ({ HouseScene: createScene } = await import('./core/HouseScene'));
  } catch (error) {
    overlay.setPhase('error', `三维运行时加载失败：${error instanceof Error ? error.message : String(error)}`);
    return;
  }

  scene = new createScene(layer, {
    readState: () => store.$state,
    setSelectedObject: (name) => store.setSelectedObject(name),
    setFps: (fps) => store.setFps(fps),
    onPhase: (phase, detail) => overlay.setPhase(phase, detail),
    onNotice: (message) => overlay.setNotice(message),
    onNavigationMode: (mode) => overlay.syncWalkLabel(mode),
  });

  map.scene = scene;
  // Actions fire even when the user clicks the already selected preset or resets
  // an unchanged store. Register before the asset modules install their hooks.
  const unsubscribe = store.$onAction(({ name, args, after }) => {
    if (name === 'setActivePresetCamera') after(() => {
      if (store.selectedObjectName?.startsWith('villa:')) store.setSelectedObject(null);
      scene?.sceneViewer?.requestPreset();
    });
    if (name === 'setWindowOpen' || name === 'setEcoWindowEnabled') after(() => {
      const viewer = scene?.sceneViewer;
      // Map controls should not move the camera underneath the floor plan.
      if (document.querySelector('.atlas') || store.selectedObjectName === 'villa:Window_LivingRoom_Frame' ||
          store.activeTab !== 'comfort' || scene?.navigationMode !== 'orbit' ||
          !viewer?.modelRoot?.getObjectByName('Window_LivingRoom_Sliding')) return;
      store.setActivePresetCamera('living');
      viewer.requestPreset(true);
    });
    if (name === 'triggerFire') after(() => {
      const viewer = scene?.sceneViewer;
      if (document.querySelector('.atlas') || scene?.navigationMode !== 'orbit' || !viewer?.modelRoot) return;
      const zone = args[0] === 'living' ? 'living' : 'kitchen';
      viewer.inspectSite(zone === 'living' ? 'fireLiving' : 'fireKitchen');
    });
    if (name === 'triggerFallDetection') after(() => {
      const viewer = scene?.sceneViewer;
      if (document.querySelector('.atlas') || scene?.navigationMode !== 'orbit' || !viewer?.modelRoot) return;
      viewer.inspectSite('fall');
    });
    if (name === 'resetSafety') after(() => { scene?.resetSafety(); });
    if (name === 'resetAll') after(() => { scene?.sceneViewer?.requestReset(); });
  });

  const villa = useVillaDevices(pinia);
  const handleExtinguishEvent = (event: Event) => {
    event.preventDefault();
    if (!store.safety.fireAlarmActive || villa.sprinkling) return;
    villa.sprinkling = true;
    if (scene) {
      scene.extinguishFire(() => {
        store.clearFireAlarm();
      });
    } else {
      store.clearFireAlarm();
    }
  };
  window.addEventListener('good-house:extinguish-fire', handleExtinguishEvent);

  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    window.removeEventListener('good-house:extinguish-fire', handleExtinguishEvent);
    unsubscribe();
    scene?.stop();
    overlay.dispose();
  });

  void scene.start();
}

void bootstrap().catch((error: unknown) => {
  const root = document.getElementById('app');
  if (root) root.textContent = `应用启动失败：${error instanceof Error ? error.message : String(error)}`;
});
