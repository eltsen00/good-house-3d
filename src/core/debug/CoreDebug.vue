<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import type { PresetCameraId } from '@/types/houseState';
import { HouseViewer } from '../HouseViewer';
import type { ViewerMetrics } from '../HouseViewer';
import type { ModelFormat } from '../assets/ModelLoader';
import { createFixtureGlb } from './createFixtureGlb';
import { createFixtureFbx, createFixtureObj } from './createFormatFixtures';
import {
  collisionWorldUrl, collisionWorldLicenseUrl, defaultNavigationPoint, navigationFixtureLabel, navigationPoints,
  navigationTestPresetLabels, navigationTestPresets,
} from './navigationFixture';

type SceneKind = 'navigation' | 'blocks' | 'custom';
const host = ref<HTMLDivElement | null>(null);
const metrics = shallowRef<ViewerMetrics | null>(null);
const alive = ref(false);
const loading = ref(false);
const error = ref('');
const lastAttempt = ref('');
const successfulLoads = ref(0);
const loadOutcome = ref<'idle' | 'loading' | 'success' | 'error'>('idle');
const message = ref('正在创建视口……');
const source = ref('未加载');
const selected = ref<string | null>(null);
const hovered = ref<string | null>(null);
const url = ref(`${import.meta.env.BASE_URL}models/house.glb`);
const urlFormat = ref<'auto' | ModelFormat>('auto');
const generation = ref(0);
const activePreset = ref<PresetCameraId>('overview');
const sceneKind = ref<SceneKind>('custom');
const whitebox = ref(false);
const sunAzimuth = ref(50);
const navigationNote = ref('加载带地面和墙体的白模后，可进入胶囊碰撞漫游。');
const navigationPoint = ref(defaultNavigationPoint.id);
const spawnX = ref(-4);
const spawnY = ref(0.7979);
const spawnZ = ref(4);
let viewer: HouseViewer | null = null;
let operation = 0;
let unmounted = false;

const presets: readonly { id: PresetCameraId; label: string }[] = [
  { id: 'overview', label: '全景' }, { id: 'living', label: '客厅' },
  { id: 'kitchen', label: '厨房' }, { id: 'bedroom', label: '主卧' }, { id: 'roof', label: '屋顶' },
];
const statusLabels = {
  running: '运行中', paused: '已暂停', hidden: '后台挂起',
  'zero-size': '等待容器尺寸', 'context-lost': '上下文丢失', disposed: '已销毁',
};
const statusText = computed(() => metrics.value ? statusLabels[metrics.value.status] : '未创建');
const noticeTitle = computed(() => error.value ? '操作失败' : loading.value ? '正在加载' : loadOutcome.value === 'success' ? `加载成功 #${successfulLoads.value}` : '操作提示');
const isWalking = computed(() => metrics.value?.navigationMode === 'walk');
const diagnostics = computed(() => JSON.stringify({
  ...metrics.value, generation: generation.value, source: source.value, selected: selected.value,
  hovered: hovered.value, loading: loading.value, error: error.value,
  lastAttempt: lastAttempt.value, successfulLoads: successfulLoads.value, loadOutcome: loadOutcome.value,
  sceneKind: sceneKind.value, whitebox: whitebox.value, navigationNote: navigationNote.value,
}));

function describeError(reason: unknown): string { return reason instanceof Error ? reason.message : String(reason); }
function guarded(action: () => void): void {
  try { error.value = ''; action(); }
  catch (reason) { error.value = describeError(reason); }
}

async function runLoad(label: string, task: (current: HouseViewer, isCurrent: () => boolean) => Promise<boolean>, kind: SceneKind = 'custom'): Promise<void> {
  const current = viewer;
  if (!current) return;
  const token = ++operation;
  current.cancelPendingLoad();
  loading.value = true;
  loadOutcome.value = 'loading';
  lastAttempt.value = label;
  error.value = '';
  message.value = `正在加载：${label}`;
  try {
    const isCurrent = (): boolean => !unmounted && token === operation && current === viewer;
    const applied = await task(current, isCurrent);
    if (!isCurrent()) return;
    if (applied) {
      sceneKind.value = kind;
      whitebox.value = kind === 'navigation';
      current.setWhitebox(whitebox.value);
      if (kind === 'navigation') {
        navigationPoint.value = defaultNavigationPoint.id;
        current.configureNavigation({ presets: navigationTestPresets, spawnFeet: defaultNavigationPoint.feet, lookAt: defaultNavigationPoint.lookAt });
        [spawnX.value, spawnY.value, spawnZ.value] = defaultNavigationPoint.feet;
      }
      current.goToPreset('overview', 0);
      current.setDebugSunAzimuth(sunAzimuth.value);
      activePreset.value = 'overview';
      source.value = label;
      selected.value = null;
      hovered.value = null;
      successfulLoads.value += 1;
      loadOutcome.value = 'success';
      navigationNote.value = kind === 'navigation' ? '默认中央高台出生点已校准。WASD 移动，左键拖动环顾，Esc 退出；没有跳跃和自动上台阶。' : '自定义模型可自动找站立点，也可展开高级设置指定脚底坐标；按米制导出。';
      message.value = `加载成功 #${successfulLoads.value}：${label}。相同模型重载外观不变，无需先卸载。`;
    }
  } catch (reason) {
    if (unmounted || token !== operation || current !== viewer) return;
    loadOutcome.value = 'error';
    error.value = `无法加载“${label}”：${describeError(reason)}`;
    message.value = '导入失败；未替换当前模型。修正文件后可直接重新选择，无需先卸载。';
  } finally {
    if (!unmounted && token === operation && current === viewer) loading.value = false;
  }
}

function loadFixture(): Promise<void> {
  return runLoad('内置 GLB 调试夹具', (current) => current.loadGlb(createFixtureGlb()), 'blocks');
}
function loadNavigationFixture(): Promise<void> {
  return runLoad(navigationFixtureLabel, (current) => current.loadUrl(collisionWorldUrl, 'glb'), 'navigation');
}
function loadUrl(): Promise<void> {
  const value = url.value.trim();
  if (!value) { error.value = '请先填写模型地址。'; return Promise.resolve(); }
  return runLoad(value, (current) => current.loadUrl(value, urlFormat.value === 'auto' ? undefined : urlFormat.value));
}
function prepareFileInput(event: Event): void {
  // Clear BEFORE choosing, not after change: repeat imports work and the selected name remains visible.
  (event.currentTarget as HTMLInputElement).value = '';
}
async function loadFile(event: Event): Promise<void> {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  await runLoad(file.name, async (current, isCurrent) => {
    const extension = file.name.toLowerCase().split('.').pop();
    if (extension !== 'glb' && extension !== 'obj' && extension !== 'fbx') throw new Error('请选择自包含 .glb、无材质 .obj 或自包含 .fbx。');
    if (file.size === 0) throw new Error('文件为空（0 字节），不是有效的模型。');
    if (file.size > 50 * 1024 * 1024) throw new Error('调试导入限制为 50 MB，请先优化模型。');
    const data = await file.arrayBuffer();
    return isCurrent() ? current.loadModel(data, extension) : false;
  });
}
function disposeViewer(): void {
  operation += 1;
  loading.value = false;
  loadOutcome.value = 'idle';
  error.value = '';
  viewer?.dispose();
  viewer = null;
  alive.value = false;
  selected.value = hovered.value = null;
  source.value = '未加载';
  whitebox.value = false;
  sceneKind.value = 'custom';
  message.value = '视口已销毁，渲染循环和监听器已停止。点击“重建视口”重新创建。';
}
async function rebuildViewer(): Promise<void> {
  disposeViewer();
  const element = host.value;
  if (!element || unmounted) return;
  try {
    viewer = new HouseViewer(element, {
      debug: true,
      onMetrics: (value) => { if (!unmounted) metrics.value = value; },
      onSelect: (name) => { if (!unmounted) selected.value = name; },
      onHover: (name) => { if (!unmounted) hovered.value = name; },
      onNavigationMessage: (value) => { if (!unmounted) navigationNote.value = value; },
      onError: (value) => { if (!unmounted) error.value = value; },
    });
    alive.value = true;
    generation.value += 1;
    activePreset.value = 'overview';
    if (new URLSearchParams(location.search).get('fixture') === 'blocks') await loadFixture();
    else await loadNavigationFixture();
  } catch (reason) {
    error.value = `无法创建三维视口：${describeError(reason)}。请确认浏览器硬件加速可用后重试。`;
    message.value = '创建失败，页面控制面板仍可用。';
  }
}
function goTo(id: PresetCameraId): void {
  guarded(() => { viewer?.goToPreset(id); activePreset.value = id; });
}
function reset(): void {
  guarded(() => {
    viewer?.reset(); activePreset.value = 'overview';
    message.value = '已复位相机、漫游模式和选框；保留当前模型，不代替业务 Store 的 resetAll()。';
  });
}
function toggleWalk(): void { guarded(() => viewer?.setNavigationMode(isWalking.value ? 'orbit' : 'walk')); }
function focusSelected(): void { guarded(() => { if (!viewer?.focusSelection()) throw new Error('请先单击选中模型中的物体。'); }); }
function frameModel(): void { guarded(() => { viewer?.frameModel(); }); }
function applyNavigationPoint(): void {
  guarded(() => {
    const point = navigationPoints.find((item) => item.id === navigationPoint.value);
    if (!point) return;
    [spawnX.value, spawnY.value, spawnZ.value] = point.feet;
    viewer?.configureNavigation({ spawnFeet: point.feet, lookAt: point.lookAt });
    navigationNote.value = `已选择${point.label}；点击“进入 WASD 漫游”从该点出发。各测试区不保证相互连通。`;
  });
}
function applyCustomSpawn(): void {
  guarded(() => {
    viewer?.configureNavigation({ spawnFeet: [spawnX.value, spawnY.value, spawnZ.value], lookAt: [spawnX.value, spawnY.value + 1.6, spawnZ.value - 3] });
    navigationNote.value = '脚底导航点已设置；进入漫游时将检查地面和站立净空，非法点会拒绝进入。';
  });
}
function toggleWhitebox(): void { guarded(() => viewer?.setWhitebox(whitebox.value)); }
function setSun(): void { guarded(() => viewer?.setDebugSunAzimuth(sunAzimuth.value)); }
function togglePause(): void {
  guarded(() => { if (viewer?.status === 'paused') viewer.resume(); else viewer?.pause(); });
}
function unload(): void {
  operation += 1; loading.value = false; loadOutcome.value = 'idle'; error.value = '';
  viewer?.unloadModel(); source.value = '未加载'; selected.value = hovered.value = null;
  whitebox.value = false; sceneKind.value = 'custom';
  message.value = '模型已卸载，参考环境保留；漫游已退出。';
}
function downloadFixture(format: ModelFormat = 'glb'): void {
  const data = format === 'glb' ? createFixtureGlb() : format === 'obj' ? createFixtureObj() : createFixtureFbx();
  const blobUrl = URL.createObjectURL(new Blob([data], { type: format === 'glb' ? 'model/gltf-binary' : 'application/octet-stream' }));
  const anchor = document.createElement('a');
  anchor.href = blobUrl; anchor.download = `core-debug-fixture.${format}`; anchor.click();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}
onMounted(() => { void rebuildViewer(); });
onBeforeUnmount(() => { unmounted = true; disposeViewer(); });
</script>

<template>
  <div class="core-lab">
    <header class="lab-header">
      <div><span class="lab-eyebrow">GOOD HOUSE / MEMBER A</span><h1>三维底座 · 第一阶段验收台</h1></div>
      <span class="lab-badge">技术白模 · 非正式住宅</span>
    </header>
    <main class="lab-layout">
      <section class="lab-stage" aria-label="三维视口区">
        <div ref="host" class="lab-canvas-host" data-testid="viewport"></div>
        <div class="lab-stage-top"><span class="lab-status" :data-status="metrics?.status" data-testid="status">{{ statusText }} · {{ isWalking ? 'WASD 漫游' : '轨道观察' }}</span><span>Y ↑ · 1 单位 = 1 米</span></div>
        <div v-if="!alive" class="lab-empty">视口未运行<br /><small>使用右侧“重建视口”恢复</small></div>
        <div class="lab-stage-notice" :class="{ 'is-error': error }" data-testid="viewport-notice" aria-live="polite"><strong>{{ noticeTitle }}</strong><span>{{ error || message }}</span></div>
        <div v-if="isWalking" class="lab-crosshair" aria-hidden="true">＋</div>
        <div class="lab-stage-bottom">{{ isWalking ? '先点画布获得焦点 · WASD 移动 · 左键拖动环顾 · Esc 返回轨道' : '左键旋转 · 滚轮缩放 · 中键 / Shift＋左键平移 · 悬停绿色 / 选中黄色 · 双击聚焦' }}</div>
      </section>
      <aside class="lab-controls" aria-label="成员 A 技术调试控制">
        <section class="lab-section">
          <h2><span>01</span> 相机、漫游与拾取</h2>
          <div class="lab-presets"><button v-for="preset in presets" :key="preset.id" :data-testid="`preset-${preset.id}`" :aria-pressed="activePreset === preset.id && !isWalking" :disabled="!alive || metrics?.status !== 'running'" @click="goTo(preset.id)">{{ sceneKind === 'navigation' ? navigationTestPresetLabels[preset.id] : preset.label }}</button></div>
          <p class="lab-hint">{{ sceneKind === 'navigation' ? '五视点对应测试区，不是真实客厅/厨房/卧室；正式房屋接入后用同一组接口校准。' : '自定义模型默认使用调试坐标；可先点“适配模型”。正式房间需模型提供方校准。' }}</p>
          <div class="lab-row"><button class="lab-primary" data-testid="walk" :disabled="!alive || loading || source === '未加载' || metrics?.status !== 'running'" :aria-pressed="isWalking" @click="toggleWalk">{{ isWalking ? '退出漫游（Esc）' : '进入 WASD 漫游' }}</button><button data-testid="reset" :disabled="!alive || metrics?.status !== 'running'" @click="reset">复位相机与选框</button></div>
          <p class="lab-hint" data-testid="navigation-note">{{ navigationNote }}</p>
          <p class="lab-hint" data-testid="camera-position">相机坐标（眼睛）：{{ metrics?.cameraPosition.map(value => value.toFixed(2)).join(', ') ?? '—' }}</p>
          <label v-if="sceneKind === 'navigation'" class="lab-field">漫游出生区<select v-model="navigationPoint" data-testid="nav-point" :disabled="!alive || loading" @change="applyNavigationPoint"><option v-for="point in navigationPoints" :key="point.id" :value="point.id">{{ point.label }}</option></select></label>
          <details class="lab-advanced"><summary>自定义脚底导航点（米）</summary><div class="lab-coordinates"><label>X<input v-model.number="spawnX" data-testid="spawn-x" type="number" step="0.1" /></label><label>Y<input v-model.number="spawnY" data-testid="spawn-y" type="number" step="0.1" /></label><label>Z<input v-model.number="spawnZ" data-testid="spawn-z" type="number" step="0.1" /></label></div><button data-testid="set-spawn" :disabled="!alive || loading" @click="applyCustomSpawn">设置导航点</button><p class="lab-hint">Y 是脚底而非眼睛高度。需要可靠地面与 1.7 米站立净空；选择点后重新进入漫游。</p></details>
          <p class="lab-selected">悬停：<strong data-testid="hover">{{ hovered ?? '无' }}</strong><br />选中：<strong data-testid="selection">{{ selected ?? '无' }}</strong></p>
          <div class="lab-row"><button data-testid="focus" :disabled="!alive || !selected || isWalking || metrics?.status !== 'running'" @click="focusSelected">聚焦选中（或双击）</button><button data-testid="frame-model" :disabled="!alive || loading" @click="frameModel">适配模型</button></div>
        </section>
        <section class="lab-section">
          <h2><span>02</span> 模型加载与光影</h2>
          <div class="lab-load-result" :class="{ 'is-error': error }" data-testid="load-result" :data-outcome="error ? 'error' : loadOutcome"><strong>{{ noticeTitle }}</strong><p class="lab-message" role="status" data-testid="message">{{ message }}</p><p v-if="error" class="lab-error" role="alert" data-testid="error">{{ error }}</p></div>
          <div class="lab-row"><button class="lab-primary" data-testid="navigation-fixture" :disabled="!alive" @click="loadNavigationFixture">加载导航白模</button><button data-testid="fixture" :disabled="!alive" @click="loadFixture">三块 GLB 夹具</button></div>
          <div class="lab-row lab-downloads"><span>下载解析样例：</span><button data-testid="download-glb" @click="downloadFixture('glb')">GLB</button><button data-testid="download-obj" @click="downloadFixture('obj')">OBJ</button><button data-testid="download-fbx" @click="downloadFixture('fbx')">FBX</button></div>
          <label class="lab-file">导入单文件 GLB / OBJ / FBX<input data-testid="file" type="file" accept=".glb,.obj,.fbx" :disabled="!alive" @click="prepareFileInput" @change="loadFile" /></label>
          <label class="lab-url" for="model-url">或填写本地服务 / HTTP(S) 模型地址</label>
          <div class="lab-url-row"><input id="model-url" v-model="url" data-testid="url" type="text" spellcheck="false" :disabled="!alive" @keydown.enter="loadUrl" /><select v-model="urlFormat" data-testid="url-format" aria-label="模型格式"><option value="auto">自动</option><option value="glb">GLB</option><option value="obj">OBJ</option><option value="fbx">FBX</option></select></div>
          <div class="lab-row"><button data-testid="load-url" :disabled="!alive" @click="loadUrl">{{ loading ? '重新发起加载' : '加载地址' }}</button><button data-testid="unload" :disabled="!alive" @click="unload">卸载模型</button></div>
          <p class="lab-hint">GLB 支持本地 Draco；OBJ 须不引用 MTL；FBX 须无外部纹理或使用内嵌纹理。缺文件明确报错，不偷偷显示残缺模型。默认正式房屋地址尚未交付。</p>
          <label class="lab-checkbox"><input v-model="whitebox" data-testid="whitebox" type="checkbox" :disabled="!alive || loading" @change="toggleWhitebox" />白模材质（可逆，不修改原资产）</label>
          <label class="lab-field">太阳方位（基础阴影测试）<input v-model.number="sunAzimuth" data-testid="sun-angle" type="range" min="0" max="360" step="5" :disabled="!alive" @input="setSun" /></label>
          <p class="lab-hint">方向光＋PCF 阴影；此旋钮仅验证阴影方向，不是第二阶段采光指标或真实太阳轨迹。</p>
          <p class="lab-source">当前：{{ source }}<br />最近尝试：{{ lastAttempt || '无' }}<br />成功加载：<strong data-testid="load-count">{{ successfulLoads }}</strong> 次</p>
          <p class="lab-hint">导航测试场来自 Three.js r187 / Paul Brunt（<a :href="collisionWorldLicenseUrl" target="_blank" rel="noopener noreferrer">MIT 许可全文</a>），不替代成员 B 的正式住宅；各平台不保证互通。相同模型重载以成功次数增加为准。</p>
        </section>
        <section class="lab-section">
          <h2><span>03</span> 生命周期与真实诊断</h2>
          <div class="lab-row"><button data-testid="pause" :disabled="!alive || !['running', 'paused'].includes(metrics?.status ?? '')" @click="togglePause">{{ metrics?.status === 'paused' ? '恢复渲染' : '暂停渲染' }}</button><button data-testid="dispose" :disabled="!alive" @click="disposeViewer">销毁视口</button><button data-testid="rebuild" @click="rebuildViewer">重建视口</button></div>
          <dl class="lab-metrics"><div><dt>采样 FPS</dt><dd data-testid="fps">{{ metrics?.fps == null ? '—' : metrics.fps.toFixed(1) }}</dd></div><div><dt>已渲染帧</dt><dd>{{ metrics?.frames ?? 0 }}</dd></div><div><dt>Draw Calls</dt><dd>{{ metrics?.calls ?? 0 }}</dd></div><div><dt>三角面</dt><dd>{{ metrics?.triangles ?? 0 }}</dd></div><div><dt>几何体 / 纹理</dt><dd>{{ metrics?.geometries ?? 0 }} / {{ metrics?.textures ?? 0 }}</dd></div><div><dt>创建代次</dt><dd>{{ generation }}</dd></div></dl>
          <p class="lab-hint">诊断取自实际渲染；测试白模 FPS 不能代替正式房屋性能验收。漫游仅静态三角碰撞，不含跳跃、台阶控制器或动态门碰撞更新。</p>
        </section>
        <details class="lab-details"><summary>诊断快照</summary><code data-testid="diagnostics">{{ diagnostics }}</code></details>
      </aside>
    </main>
    <footer class="lab-footer">独立技术验收，不创建业务 HouseState、不伪造评分。正式住宅由 B 提供，业务 Store 与正式界面由 C 集成。本轮等待人工验收，不提交或推送。</footer>
  </div>
</template>

<style scoped>
.core-lab { --lab-border: #dce3e7; min-height: 100vh; color: #233d49; background: #f3f6f7; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; font-synthesis: none; }
.core-lab * { box-sizing: border-box; }
.lab-header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1.2rem 1.6rem; border-bottom: 1px solid var(--lab-border); background: white; }
.lab-eyebrow { font-size: .65rem; font-weight: 750; letter-spacing: .16em; color: #478577; }
h1 { margin: .4rem 0 0; font-size: 1.3rem; letter-spacing: .025em; }
.lab-badge { border: 1px solid #c3d8ce; color: #357360; padding: .45rem .7rem; border-radius: 2rem; font-size: .75rem; white-space: nowrap; }
.lab-layout { display: grid; grid-template-columns: minmax(0, 1fr) 370px; gap: 1rem; padding: 1rem; max-width: 1800px; margin: auto; }
.lab-stage { min-width: 0; position: sticky; top: 1rem; align-self: start; min-height: 560px; height: calc(100vh - 130px); border-radius: .8rem; overflow: hidden; background: #101e2c; }
.lab-canvas-host { position: absolute; inset: 0; }
.lab-stage-top, .lab-stage-bottom { position: absolute; pointer-events: none; color: #bad2df; font-size: .7rem; }
.lab-stage-top { top: 1rem; left: 1rem; right: 1rem; display: flex; justify-content: space-between; gap: .5rem; align-items: center; }
.lab-status { padding: .4rem .65rem; border: 1px solid #50726f; border-radius: 2rem; color: #c3ead7; background: #152d35e8; }
.lab-status[data-status="disposed"], .lab-status[data-status="context-lost"] { color: #ffd8a3; }
.lab-stage-bottom { left: 1rem; right: 1rem; bottom: 1rem; text-align: center; line-height: 1.7; text-shadow: 0 1px 3px #101e2c; }
.lab-crosshair { position: absolute; top: 50%; left: 50%; transform: translate(-50%,-50%); color: #fff; text-shadow: 0 0 2px #000; pointer-events: none; }
.lab-stage-notice { position: absolute; top: 4rem; left: 1rem; right: 1rem; max-width: 34rem; padding: .55rem .8rem; border: 1px solid #547c70; border-radius: .45rem; background: #17372fe8; color: #d7f0e4; font-size: .72rem; line-height: 1.6; pointer-events: none; overflow-wrap: anywhere; }
.lab-stage-notice strong { display: block; margin-bottom: .2rem; }
.lab-stage-notice.is-error { border-color: #d09278; background: #592a24ed; color: #ffe6d8; }
.lab-empty { position: absolute; top: 45%; width: 100%; text-align: center; color: #a9c6d5; line-height: 2; pointer-events: none; }
.lab-controls { min-width: 0; align-self: start; display: grid; gap: .7rem; }
.lab-section { padding: .9rem; border: 1px solid var(--lab-border); border-radius: .7rem; background: white; }
h2 { display: flex; gap: .6rem; font-size: .85rem; margin: 0 0 .85rem; align-items: center; }
h2 span { color: #8a9aa2; font-size: .7rem; }
.lab-row, .lab-presets { display: flex; flex-wrap: wrap; gap: .35rem; align-items: center; }
button { padding: .48rem .6rem; border: 1px solid #cbd9df; border-radius: .3rem; background: #f8fafb; color: #284e63; cursor: pointer; font: inherit; font-size: .72rem; line-height: 1.35; }
button:hover:not(:disabled) { background: #eaf2f2; border-color: #7eb3a6; }
button[aria-pressed="true"], button.lab-primary { background: #285e51; color: white; border-color: #285e51; }
button:disabled { opacity: .45; cursor: not-allowed; }
button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid #439d89; outline-offset: 2px; }
.lab-hint { margin: .55rem 0; font-size: .7rem; color: #718793; line-height: 1.65; }
.lab-selected { font-size: .72rem; line-height: 1.8; overflow-wrap: anywhere; }
.lab-selected strong { color: #276a59; }
.lab-load-result { margin-bottom: .8rem; padding: .6rem; border: 1px solid #bddbcb; border-radius: .4rem; background: #edf7f1; font-size: .72rem; color: #27654e; overflow-wrap: anywhere; }
.lab-load-result.is-error { border-color: #dfab9e; background: #fff1ed; color: #923b30; }
.lab-message, .lab-error { margin: .25rem 0 0; line-height: 1.65; }
.lab-error { color: #a53a2c; }
.lab-downloads { margin-top: .6rem; font-size: .7rem; }
.lab-file, .lab-field, .lab-url { display: block; margin: .7rem 0 .35rem; font-size: .73rem; }
.lab-file input { display: block; max-width: 100%; margin-top: .4rem; font-size: .7rem; }
.lab-url-row { display: flex; gap: .3rem; margin-bottom: .5rem; }
input[type="text"], input[type="number"], select { min-width: 0; width: 100%; padding: .5rem; border: 1px solid #cbd9df; border-radius: .3rem; background: #fbfcfd; color: #284e63; font: inherit; font-size: .72rem; }
.lab-url-row select { width: 5rem; flex-shrink: 0; }
.lab-field select, .lab-field input { display: block; margin-top: .3rem; width: 100%; }
.lab-checkbox { display: flex; gap: .35rem; align-items: center; margin-top: .7rem; font-size: .72rem; }
.lab-source { font-size: .73rem; line-height: 1.8; overflow-wrap: anywhere; }
.lab-advanced, .lab-details { font-size: .7rem; color: #71828a; margin-top: .6rem; }
summary { cursor: pointer; padding: .35rem 0; }
.lab-coordinates { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: .3rem; margin: .4rem 0; }
.lab-metrics { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: .7rem .4rem; margin: 1rem 0; }
.lab-metrics dt { color: #809198; font-size: .65rem; margin-bottom: .25rem; }
.lab-metrics dd { margin: 0; font: .85rem ui-monospace, monospace; color: #294b60; }
.lab-details code { display: block; padding: .5rem; white-space: pre-wrap; overflow-wrap: anywhere; font-size: .65rem; }
.lab-footer { padding: 1rem; text-align: center; color: #809198; font-size: .68rem; }
@media (max-width: 1000px) { .lab-layout { grid-template-columns: 1fr; } .lab-stage { position: relative; top: auto; min-height: 360px; height: 58vh; } .lab-controls { grid-template-columns: repeat(2,minmax(0,1fr)); } .lab-details { grid-column: 1 / -1; } }
@media (max-width: 540px) { .lab-header { padding: 1rem; align-items: start; } .lab-badge { font-size: .6rem; padding: .35rem; } h1 { font-size: 1.02rem; } .lab-layout { padding: .6rem; gap: .6rem; } .lab-controls { grid-template-columns: 1fr; } .lab-stage { min-height: 330px; height: 48vh; } }
</style>
<style>
body { margin: 0; }
</style>
