<script setup lang="ts">
import { onBeforeUnmount } from 'vue';
import RoomAtlas from "../RoomAtlas.vue";
import { useHouseStore } from '@/store/useHouseStore';
import { formatSunHour, getScoreBadgeClass } from '@/ui/labels';

const store = useHouseStore();

const quickHours: ReadonlyArray<{ label: string; hour: number }> = [
  { label: '06:00', hour: 6 },
  { label: '12:00', hour: 12 },
  { label: '17:00', hour: 17 },
  { label: '21:00', hour: 21 },
];

// The browser moves the thumb immediately. Avoid recalculating the entire
// environment for every mouse report, and always apply the release value.
let pending: number | undefined;
let frame = 0, lastUpdate = -Infinity;
function commit(time?: number) {
  if (time !== undefined && time - lastUpdate < 1000 / 30) {
    frame = requestAnimationFrame(commit);
    return;
  }
  lastUpdate = time ?? -Infinity;
  frame = 0;
  if (pending !== undefined && pending !== store.comfort.sunHour) store.setSunHour(pending);
  pending = undefined;
}
function handleSunHourInput(event: Event): void {
  pending = (event.target as HTMLInputElement).valueAsNumber;
  if (!frame) frame = requestAnimationFrame(commit);
}
function finishInput() {
  cancelAnimationFrame(frame);
  commit();
}
onBeforeUnmount(() => cancelAnimationFrame(frame));
</script>

<template>
  <div class="comfort-panel">
    <RoomAtlas/>
    <div class="hud-section">
      <div class="hud-section-head">
        <span>24 小时太阳采光模拟</span>
        <span class="hud-badge is-ok">{{ formatSunHour(store.comfort.sunHour % 24) }}</span>
      </div>
      <div class="hud-range-wrap">
        <input
          class="hud-range"
          type="range"
          min="0"
          max="24"
          :step="1/60"
          aria-label="24 小时太阳时间滑块"
          :value="store.comfort.sunHour"
          @input="handleSunHourInput" @change="finishInput" @pointerup="finishInput"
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
      <div class="hud-toggle-row">
        <span>开窗通风气流</span>
        <button
          type="button"
          class="hud-switch"
          :class="{ 'is-on': store.comfort.windowOpen }"
          role="switch"
          :aria-checked="store.comfort.windowOpen"
          aria-label="开关窗户通风"
          @click="store.toggleWindowOpen()"
        />
      </div>

      <div class="hud-section-head" style="margin-top: 2px">
        <span>门窗方案对比</span>
        <span
          class="hud-badge"
          :class="store.comfort.ecoWindowEnabled && !store.comfort.windowOpen ? 'is-ok' : ''"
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
          开窗状态下隔音保温暂不生效，关闭窗户可实时对比两种窗体性能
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
      @click="store.resetComfort()"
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

.compare-hint {
  font-size: 10px;
  line-height: 1.4;
  color: var(--hud-text-muted);
  padding: 5px 7px;
  border-radius: 6px;
  background: rgba(6, 15, 29, 0.48);
  border: 1px solid rgba(56, 189, 248, 0.14);
}
</style>
