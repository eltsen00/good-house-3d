<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue';
import { useHouseStore } from '../../store/useHouseStore';
import { CHARACTER_ACTION_LABELS, DEMO_TABS, EMERGENCY_CALL_STATUS_LABELS } from '../../ui/labels';
import type { DemoTab } from '../../types/houseState';
import { villaItems } from './VillaCatalog';
import { deviceAction, lampOn, startsOpen, useVillaDevices } from './VillaDevices';

const store = useHouseStore();
const devices = useVillaDevices();
const action = computed(() => item.value && deviceAction(item.value, devices, store.$state));
const item = computed(() => villaItems.get(store.selectedObjectName ?? ''));
const control = computed(() => item.value?.control);
const panel = computed<DemoTab | undefined>(() => {
  switch (control.value) {
    case 'window': return 'comfort';
    case 'meal': case 'rack': case 'roomLight': case 'wallSwitch': case 'lamp': case 'curtain': case 'ac': return 'smart';
    case 'solar': case 'rain': case 'battery': return 'green';
    case 'smoke': case 'alarm': case 'entry': case 'resident': return 'safety';
    default: return undefined;
  }
});
const label = computed(() => DEMO_TABS.find(tab => tab.id === panel.value)?.label);
const status = computed(() => {
  const { comfort, smart, green, character, safety } = store;
  const key = item.value?.source ?? '';
  switch (control.value) {
    case 'fridge': case 'drawer': case 'cupboard':
      return devices.blocked[key] ? '前方有阻挡，请后退再试' : devices.open[key] ? '已打开' : '已关闭';
    case 'treadmill': return devices.running[key] ? '运行中 · 4.0 km/h' : '待机';
    case 'hood': return devices.running[key] ? '排烟中 · 灶台灯已亮' : '待机';
    case 'mirror': return devices.running[key] ? '镜前灯已亮' : '镜前灯已关';
    case 'meal': return devices.meal ? '全屋已通知' : '待机';
    case 'rack': return devices.open[key] ? '已展开' : '已收起';
    case 'fan': return devices.running[key] ? '换气中' : '已关闭';
    case 'door': return devices.blocked[key] ? '门口有阻挡，请让开后重试' :
      (devices.open[key] ?? startsOpen(key)) ? '开启' : '关闭';
    case 'roomLight': return smart.sceneMode === 'emergency' ? '应急照明中' :
      (lampOn(key,devices,store.$state) ? '已开启' : '已关闭') + (devices.lamps[key] == null ? ' · 自动' : ' · 手动');
    case 'drape': return '窗帘开合度 '+Math.round((devices.curtains[key] ?? .8)*100)+'%';
    case 'ac': return (smart.acRunning ? '运行中' : '已关闭')+' · 室温 '+comfort.indoorTemp+' °C';
    case 'tv': return devices.running[key] ? '正在播放' : '待机';
    case 'tap': return devices.running[key] ? '出水中' : '已关闭';
    case 'window':
      return [comfort.windowOpen ? '通风中' : '已关窗', comfort.windowOpen ? '隔音暂停' : comfort.ecoWindowEnabled ? '节能隔音窗' : '普通窗',
        comfort.indoorTemp+' °C', comfort.noiseDb+' dB'].join('  ·  ');
    case 'wallSwitch': case 'lamp': return (smart.livingLightOn ? '已开启' : '已关闭')+'  ·  '+smart.lightColorTemp+' K';
    case 'curtain': return '窗帘开合度 '+Math.round(smart.curtainOpenRatio*100)+'%';
    case 'solar': case 'battery':
      return (green.solarEnabled ? '光伏已启用' : '光伏已停用')+'  ·  '+green.solarPowerKw.toFixed(2)+' kW';
    case 'rain': return (green.rainwaterRecycleActive ? '雨水回用中' : '回用已关闭')+
      '  ·  已节水 '+green.waterSavedLiters.toFixed(2)+' L';
    case 'smoke': case 'alarm':
      return safety.fireAlarmActive ? (safety.fireLocation === 'living' ? '客厅' : '厨房')+'火灾告警' : '未触发火灾告警';
    case 'entry': return '入户门磁  ·  '+((devices.open.Entry_Door ?? true) ? '门已开' : '门已关');
    case 'resident': return CHARACTER_ACTION_LABELS[character.currentAction].split(' ')[0]+'  ·  紧急呼叫'+
      EMERGENCY_CALL_STATUS_LABELS[safety.emergencyCallStatus];
    default: return '';
  }
});

function close() { store.setSelectedObject(null); }
function escape(event: KeyboardEvent) {
  if (item.value && event.key === 'Escape' && !event.defaultPrevented) close();
}
function adjust(event: Event) {
  const value = (event.target as HTMLInputElement).valueAsNumber;
  if (control.value === 'lamp'||control.value==='wallSwitch') store.setLightColorTemp(value);
  if (control.value === 'curtain') store.setCurtainOpenRatio(value / 100);
  if (control.value === 'drape' && item.value) devices.curtains[item.value.source] = value / 100;
}
onMounted(() => window.addEventListener('keydown', escape));
onUnmounted(() => window.removeEventListener('keydown', escape));
</script>

<template>
  <div v-if="devices.walking" class="vi-aim" aria-hidden="true"></div>
  <div v-if="devices.walking && devices.hint" class="vi-prompt" role="status"><kbd>E</kbd>{{ devices.hint }}</div>
  <section v-if="item" class="villa-inspector hud-surface" aria-label="别墅物件详情">
    <div class="vi-header">
      <div class="vi-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
          <path d="M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10"/>
        </svg>
      </div>
      <div class="vi-title"><small>{{ item.room }}</small><strong>{{ item.title }}</strong></div>
      <button v-if="panel" class="vi-link" @click="store.setActiveTab(panel)">{{ label }}面板 ↗</button>
      <button class="vi-close" aria-label="关闭物件详情" @click="close">×</button>
    </div>
    <div v-if="status" class="vi-status" aria-live="polite">{{ status }}</div>
    <div v-if="control === 'window'" class="vi-row">
      <button class="hud-btn is-primary" @click="store.toggleWindowOpen()">{{ store.comfort.windowOpen ? '关闭窗户' : '开窗通风' }}</button>
      <button class="hud-btn" @click="store.toggleEcoWindowEnabled()">{{ store.comfort.ecoWindowEnabled ? '换普通窗' : '换节能隔音窗' }}</button>
    </div>
    <div v-else-if="control === 'lamp' || control === 'wallSwitch'" class="vi-row">
      <button class="hud-btn is-primary"  :disabled="store.smart.sceneMode==='emergency'" @click="store.toggleLivingLight()">{{ store.smart.livingLightOn ? '关灯' : '开灯' }}</button>
      <label>暖<input aria-label="客厅灯色温" type="range" min="2700" max="6500" step="100"
        :value="store.smart.lightColorTemp" @input="adjust">冷</label>
    </div>
    <div v-else-if="control === 'curtain' || control === 'drape'" class="vi-row">
      <label>合<input :aria-label="item.title+'开度'" type="range" min="0" max="100"
        :value="(control === 'curtain' ? store.smart.curtainOpenRatio : devices.curtains[item.source] ?? .8)*100" @input="adjust">开</label>
    </div>
    <div v-else-if="control === 'roomLight'" class="vi-row">
      <button class="hud-btn is-primary" :disabled="!action" @click="devices.toggle(item)">{{ action || '应急照明' }}</button>
      <button class="hud-btn" :disabled="store.smart.sceneMode==='emergency'" @click="delete devices.lamps[item.source]">恢复自动</button>
    </div>
    <button v-else-if="control === 'solar'" class="hud-btn is-green" @click="store.toggleSolarEnabled()">
      {{ store.green.solarEnabled ? '关闭光伏' : '开启光伏' }}
    </button>
    <button v-else-if="control === 'rain'" class="hud-btn is-green" @click="store.toggleRainwaterRecycleActive()">
      {{ store.green.rainwaterRecycleActive ? '停止雨水回用' : '启动雨水回用' }}
    </button>
    <button v-else-if="action" class="hud-btn is-primary" @click="devices.toggle(item)">{{ action }}</button>
  </section>
</template>

<style>
.vi-aim,.vi-prompt { position:fixed; left:50%; top:50%; transform:translate(-50%,-50%); z-index:5; pointer-events:none }
.vi-aim { width:6px; height:6px; border-radius:50%; background:white; box-shadow:0 0 0 2px #09213788 }
.vi-prompt { margin-top:46px; padding:7px 13px; color:white; font-size:14px; background:#0b1d30e8;
  border:1px solid #c4eeff77; border-radius:10px; white-space:nowrap }
.vi-prompt kbd { padding:2px 6px; color:#a0eaff; border:1px solid #a0eaff; border-radius:4px; margin-right:9px }
/* Only the villa uses the richer card. The team's generic inspector remains
   the default for older assets and imported objects. */
#app:has(.villa-inspector) .hud-selected-card { display:none }
.villa-inspector {
  position:fixed; left:50%; transform:translateX(-50%); bottom:76px; z-index:11;
  width:min(336px,calc(100vw - 32px)); display:grid; gap:10px; padding:13px 15px;
  background:var(--hud-bg-elevated); border-color:var(--hud-border); color:var(--hud-text);
  font-size:13px; line-height:1.4;
}
.villa-inspector .vi-header,.vi-row,.vi-row label { display:flex;align-items:center;gap:10px }
.vi-mark { display:grid;place-items:center;color:var(--accent-terracotta);background:var(--accent-peach-bg);width:36px;height:36px;border-radius:11px }
.vi-title { display:grid; flex:1; gap:1px }
.vi-title small { font-size:11px; color:var(--hud-text-dim) }
.vi-title strong { font-size:15px;font-weight:700;color:var(--hud-text) }
.vi-link,.vi-close { border:0; background:none; padding:4px 6px; color:var(--accent-terracotta); cursor:pointer; font-size:12px; font-weight:600; border-radius:8px }
.vi-close { font-size:20px; color:var(--hud-text-muted); line-height:1 }
.vi-link:hover,.vi-close:hover { color:var(--accent-peach-text); background:var(--accent-peach-bg) }
.vi-status { color:var(--hud-text-muted); font-variant-numeric:tabular-nums; font-size:12px }
.vi-row label,.vi-row button,.vi-row input { flex:1; min-width:0; accent-color:var(--accent-terracotta) }
.vi-row .hud-btn, .villa-inspector .hud-btn { font-size:12px; min-height:32px }
.vi-row label { flex:2; color:var(--hud-text-muted); font-size:12px }
.vi-row input { width:100%; cursor:pointer }
.villa-hint,.villa-marker { position:absolute; left:0; top:0; pointer-events:none; z-index:1 }
.villa-hint { padding:6px 11px; font-size:12px; font-weight:600; border:1px solid var(--hud-border); background:var(--hud-bg-elevated);
  color:var(--hud-text); border-radius:999px; white-space:nowrap; box-shadow:0 6px 18px rgba(42,30,20,.18) }
.villa-marker { --stroke:linear-gradient(currentColor,currentColor); color:#80e7ff;
  background:var(--stroke) left top, var(--stroke) left top, var(--stroke) right top, var(--stroke) right top,
    var(--stroke) left bottom, var(--stroke) left bottom, var(--stroke) right bottom, var(--stroke) right bottom;
  background-size:12px 2px,2px 12px; background-repeat:no-repeat; filter:drop-shadow(0 1px 2px #04101dd9) }
.villa-marker.is-selected { color:#ffda86 }
@media(max-width:970px) { .villa-inspector { width:min(305px,calc(100vw - 22px)); bottom:78px } }
</style>
