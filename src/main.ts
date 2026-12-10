import { createPinia } from 'pinia';
import type { Pinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import { SceneStatusOverlay } from './core/SceneStatusOverlay';
import type { HouseScene, HouseSceneDeps } from './core/HouseScene';
import { useHouseStore } from './store/useHouseStore';

async function bootstrap(): Promise<void> {
  // 成员 A 的独立技术验收入口，不改成员 C 的 App.vue / 正式 HUD。
  const debugCore = new URLSearchParams(window.location.search).get('debug') === 'core';
  const pinia = createPinia();
  const root = debugCore ? (await import('./core/debug/CoreDebug.vue')).default : App;
  const app = createApp(root);
  app.use(pinia);
  app.mount('#app');

  if (!debugCore) void mountScene(pinia);
}

/**
 * 正式入口的三维接线（成员 A 独占的 main.ts）。
 *
 * 之所以挂在这里而不是改成员 C 的 App.vue：C 已经预留了带稳定 id 的
 * `#good-house-canvas-container`，并写了“等待 Three.js 场景引擎挂载”的占位逻辑，
 * 因此接线层可以完全落在成员 A 的文件里，不触碰他人独占目录。
 * 若之后 C 更愿意在 App.vue 内以 `<SceneBridge />` 组件方式接入，删掉本函数即可。
 */
async function mountScene(pinia: Pinia): Promise<void> {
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
  });

  window.addEventListener('pagehide', () => {
    scene?.stop();
    overlay.dispose();
  }, { once: true });

  void scene.start();
}

void bootstrap().catch((error: unknown) => {
  const root = document.getElementById('app');
  if (root) root.textContent = `应用启动失败：${error instanceof Error ? error.message : String(error)}`;
});
