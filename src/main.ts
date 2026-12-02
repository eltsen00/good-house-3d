import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';

async function bootstrap(): Promise<void> {
  // 成员 A 的独立技术验收入口，不改成员 C 的 App.vue / 正式 HUD。
  const debugCore = new URLSearchParams(window.location.search).get('debug') === 'core';
  const root = debugCore ? (await import('./core/debug/CoreDebug.vue')).default : App;
  const app = createApp(root);
  app.use(createPinia());
  app.mount('#app');
}

void bootstrap().catch((error: unknown) => {
  const root = document.getElementById('app');
  if (root) root.textContent = `应用启动失败：${error instanceof Error ? error.message : String(error)}`;
});
