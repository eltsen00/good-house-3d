<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue';
import { useVillaDevices } from '@/modules/interaction/VillaDevices';
import {
  computeVentilationSummary,
  type VentilationSummary,
} from '@/store/simulationEngine';
import { useHouseStore } from '@/store/useHouseStore';
import { formatSunHour, getScoreBadgeClass } from '@/ui/labels';
import RoomAtlas from '@/ui/RoomAtlas.vue';
import {
  isVillaDoorOpen,
  VILLA_EXTERIOR_VENT_DOORS,
  VILLA_MECHANICAL_VENT_DEVICES,
} from '@/ui/villaControlCatalog';

const store = useHouseStore();
const devices = useVillaDevices();

const quickHours: ReadonlyArray<{ label: string; hour: number }> = [
  { label: '06:00', hour: 6 },
  { label: '12:00', hour: 12 },
  { label: '17:00', hour: 17 },
  { label: '21:00', hour: 21 },
];

const openExteriorDoorCount = computed<number>(() =>
  VILLA_EXTERIOR_VENT_DOORS.reduce(
    (count, door) => count + (isVillaDoorOpen(door.key, devices) ? 1 : 0),
    0,
  ),
);

const activeExhaustFanCount = computed<number>(() =>
  VILLA_MECHANICAL_VENT_DEVICES.reduce(
    (count, item) =>
      count + (item.kind === 'fan' && devices.running[item.key] ? 1 : 0),
    0,
  ),
);

const kitchenHoodRunning = computed<boolean>(() =>
  Boolean(devices.running.Kitchen_Hood),
);

const ventilationSummary = computed<VentilationSummary>(() =>
  computeVentilationSummary(store.$state, {
    kitchenHoodRunning: kitchenHoodRunning.value,
    activeExhaustFanCount: activeExhaustFanCount.value,
    openExteriorDoorCount: openExteriorDoorCount.value,
  }),
);

const ventBadgeClass = computed<string>(() => {
  switch (ventilationSummary.value.level) {
    case 'boost':
      return 'is-warn';
    case 'cross':
    case 'gentle':
      return 'is-ok';
    default:
      return '';
  }
});

// Coalesce high-frequency range drags to ~30Hz while always committing release value.
let pending: number | undefined;
let frame = 0;
let lastUpdate = -Infinity;

function commit(time?: number): void {
  if (time !== undefined && time - lastUpdate < 1000 / 30) {
    frame = requestAnimationFrame(commit);
    return;
  }
  lastUpdate = time ?? -Infinity;
  frame = 0;
  if (pending !== undefined && pending !== store.comfort.sunHour) {
    store.setSunHour(pending);
  }
  pending = undefined;
}

function handleSunHourInput(event: Event): void {
  pending = (event.target as HTMLInputElement).valueAsNumber;
  if (!frame) {
    frame = requestAnimationFrame(commit);
  }
}

function finishInput(): void {
  cancelAnimationFrame(frame);
  commit();
}

onBeforeUnmount(() => cancelAnimationFrame(frame));

function toggleExteriorDoor(key: string): void {
  devices.blocked[key] = false;
  devices.open[key] = !isVillaDoorOpen(key, devices);
}

function toggleMechanicalDevice(key: string): void {
  devices.running[key] = !devices.running[key];
}

function applyVentPreset(mode: 'sealed' | 'natural' | 'boost'): void {
  if (mode === 'sealed') {
    store.setWindowOpen(false);
    for (const door of VILLA_EXTERIOR_VENT_DOORS) {
      devices.blocked[door.key] = false;
      devices.open[door.key] = false;
    }
    for (const mech of VILLA_MECHANICAL_VENT_DEVICES) {
      devices.running[mech.key] = false;
    }
    return;
  }

  if (mode === 'natural') {
    store.setWindowOpen(true);
    devices.blocked.Door_Balcony_FamilyRoom = false;
    devices.open.Door_Balcony_FamilyRoom = true;
    devices.blocked.Door_Roof = false;
    devices.open.Door_Roof = true;
    devices.blocked.Door_Balcony_MasterSuite = false;
    devices.open.Door_Balcony_MasterSuite = false;
    devices.blocked.Door_SkyLounge = false;
    devices.open.Door_SkyLounge = false;
    for (const mech of VILLA_MECHANICAL_VENT_DEVICES) {
      devices.running[mech.key] = false;
    }
    return;
  }

  store.setWindowOpen(true);
  devices.blocked.Door_Balcony_FamilyRoom = false;
  devices.open.Door_Balcony_FamilyRoom = true;
  devices.blocked.Door_Roof = false;
  devices.open.Door_Roof = true;
  for (const mech of VILLA_MECHANICAL_VENT_DEVICES) {
    devices.running[mech.key] = true;
  }
}

function handleResetComfort(): void {
  for (const door of VILLA_EXTERIOR_VENT_DOORS) {
    delete devices.open[door.key];
    devices.blocked[door.key] = false;
  }
  for (const mech of VILLA_MECHANICAL_VENT_DEVICES) {
    devices.running[mech.key] = false;
  }
  store.resetComfort();
}
</script>

<template>
  <div class="comfort-panel">
    <RoomAtlas />

    <div class="hud-section">
      <div class="hud-section-head">
        <span>24 小时太阳采光模拟</span>
        <span class="hud-badge is-ok">{{
          formatSunHour(store.comfort.sunHour % 24)
        }}</span>
      </div>
      <div class="hud-range-wrap">
        <input
          class="hud-range"
          type="range"
          min="0"
          max="24"
          :step="1 / 60"
          aria-label="24 小时太阳时间滑块"
          :value="store.comfort.sunHour"
          @input="handleSunHourInput"
          @change="finishInput"
          @pointerup="finishInput"
        />
        <div class="hud-range-meta">
          <span>00:00</span>
          <span>12:00</span>
          <span>24:00</span>
        </div>
      </div>
      <div class="hud-btn-grid-4">
        <button
          v-for="item in quickHours"
          :key="item.hour"
          type="button"
          class="hud-btn"
          :class="{ 'is-primary': store.comfort.sunHour === item.hour }"
          @click="store.setSunHour(item.hour)"
        >
          {{ item.label }}
        </button>
      </div>
      <div class="optics-meta">
        <span>高度角 {{ store.sunGeometry.altitudeDeg }}°</span>
        <span>N·L {{ store.sunGeometry.roofCosTheta.toFixed(2) }}</span>
        <span>{{ store.sunGeometry.irradianceWm2 }} W/m²</span>
      </div>
    </div>

    <div class="hud-section">
      <div class="hud-section-head">
        <span>全屋通风与排烟换气</span>
        <span class="hud-badge" :class="ventBadgeClass">
          {{ ventilationSummary.label }} · {{ ventilationSummary.ach }} 次/h
        </span>
      </div>

      <div class="hud-btn-grid-3">
        <button
          type="button"
          class="hud-btn"
          :class="{ 'is-primary': ventilationSummary.level === 'sealed' }"
          @click="applyVentPreset('sealed')"
        >
          密闭节能
        </button>
        <button
          type="button"
          class="hud-btn"
          :class="{ 'is-green': ventilationSummary.level === 'cross' }"
          @click="applyVentPreset('natural')"
        >
          自然通风
        </button>
        <button
          type="button"
          class="hud-btn"
          :class="{ 'is-warn': ventilationSummary.level === 'boost' }"
          @click="applyVentPreset('boost')"
        >
          强力排风
        </button>
      </div>

      <div class="vent-group-label">
        <span>自然风口（窗 / 阳台 / 屋顶）</span>
        <span>已开 {{ ventilationSummary.naturalOpenCount }}/5</span>
      </div>

      <div class="hud-device-grid">
        <button
          type="button"
          class="hud-device-chip"
          :class="{ 'is-on': store.comfort.windowOpen }"
          @click="store.toggleWindowOpen()"
        >
          <span class="hud-device-chip-top">
            <span class="hud-device-dot" />
            <span class="hud-device-name">1F 南落地窗</span>
          </span>
          <span class="hud-device-state">
            {{ store.comfort.windowOpen ? '开·3D气流' : '已关闭' }}
          </span>
        </button>

        <button
          v-for="door in VILLA_EXTERIOR_VENT_DOORS"
          :key="door.key"
          type="button"
          class="hud-device-chip"
          :class="{ 'is-on': isVillaDoorOpen(door.key, devices) }"
          @click="toggleExteriorDoor(door.key)"
        >
          <span class="hud-device-chip-top">
            <span class="hud-device-dot" />
            <span class="hud-device-name">{{ door.label }}</span>
          </span>
          <span class="hud-device-state">
            {{ isVillaDoorOpen(door.key, devices) ? '已开启' : '已关闭' }}
          </span>
        </button>
      </div>

      <div class="vent-group-label">
        <span>机械排烟与卫浴换气</span>
        <span>运行 {{ ventilationSummary.mechanicalActiveCount }}/4</span>
      </div>

      <div class="hud-device-grid">
        <button
          v-for="mech in VILLA_MECHANICAL_VENT_DEVICES"
          :key="mech.key"
          type="button"
          class="hud-device-chip"
          :class="{ 'is-on': Boolean(devices.running[mech.key]) }"
          @click="toggleMechanicalDevice(mech.key)"
        >
          <span class="hud-device-chip-top">
            <span class="hud-device-dot" />
            <span class="hud-device-name">{{ mech.label }}</span>
          </span>
          <span class="hud-device-state">
            {{
              devices.running[mech.key]
                ? mech.kind === 'hood'
                  ? '排烟中'
                  : '换气中'
                : '待机'
            }}
          </span>
        </button>
      </div>

      <div class="compare-hint">
        {{ ventilationSummary.hint }}
      </div>
    </div>

    <div class="hud-section">
      <div class="hud-section-head">
        <span>门窗方案对比</span>
        <span
          class="hud-badge"
          :class="
            store.comfort.ecoWindowEnabled && !store.comfort.windowOpen
              ? 'is-ok'
              : ''
          "
        >
          {{
            store.comfort.windowOpen
              ? '开窗通风中'
              : store.comfort.ecoWindowEnabled
                ? '节能隔音窗'
                : '普通窗'
          }}
        </span>
      </div>
      <div class="hud-btn-grid-2">
        <button
          type="button"
          class="hud-btn"
          :class="{ 'is-primary': !store.comfort.ecoWindowEnabled }"
          @click="store.setEcoWindowEnabled(false)"
        >
          普通单层窗
        </button>
        <button
          type="button"
          class="hud-btn"
          :class="{ 'is-green': store.comfort.ecoWindowEnabled }"
          @click="store.setEcoWindowEnabled(true)"
        >
          节能隔音窗
        </button>
      </div>
      <div class="compare-hint">
        <template v-if="store.comfort.windowOpen">
          开窗状态下隔音保温暂不生效，点击「密闭节能」可实时对比两种窗体性能
        </template>
        <template v-else>
          节能窗对比普通窗：降噪 {{ store.ecoWindowComparison.noiseReductionDb }} dB ·
          隔热温差 {{ store.ecoWindowComparison.tempDiffC }} °C
        </template>
      </div>
    </div>

    <div class="hud-section">
      <div class="hud-section-head">
        <span>实时室内环境参数</span>
        <span class="hud-badge" :class="getScoreBadgeClass(store.scores.comfort)">
          舒适 {{ store.scores.comfort }} 分
        </span>
      </div>
      <div class="hud-kpi-grid">
        <div class="hud-kpi-card">
          <div class="hud-kpi-label">室内温度</div>
          <div class="hud-kpi-value">
            {{ store.comfort.indoorTemp }}<span class="hud-kpi-unit">°C</span>
          </div>
        </div>
        <div class="hud-kpi-card">
          <div class="hud-kpi-label">相对湿度</div>
          <div class="hud-kpi-value">
            {{ store.comfort.humidity }}<span class="hud-kpi-unit">%</span>
          </div>
        </div>
        <div class="hud-kpi-card">
          <div class="hud-kpi-label">室内噪音</div>
          <div class="hud-kpi-value">
            {{ store.comfort.noiseDb }}<span class="hud-kpi-unit">dB</span>
          </div>
        </div>
        <div class="hud-kpi-card">
          <div class="hud-kpi-label">采光照度</div>
          <div class="hud-kpi-value">
            {{ store.comfort.daylightLux }}<span class="hud-kpi-unit">lux</span>
          </div>
        </div>
      </div>
    </div>

    <button
      type="button"
      class="hud-btn hud-btn-reset"
      @click="handleResetComfort()"
    >
      重置舒适演示
    </button>
  </div>
</template>

<style scoped>
.comfort-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.optics-meta {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: var(--hud-text-dim);
  font-variant-numeric: tabular-nums;
}

.vent-group-label {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 10px;
  color: var(--hud-text-dim);
  margin-top: 2px;
  font-variant-numeric: tabular-nums;
}

.compare-hint {
  font-size: 10px;
  line-height: 1.4;
  color: var(--hud-text-muted);
  padding: 6px 8px;
  border-radius: 8px;
  background: rgba(255, 253, 249, 0.78);
  border: 1px solid var(--hud-border-subtle);
}
</style>
