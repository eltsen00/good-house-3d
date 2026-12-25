<script setup lang="ts">
import {periods} from '@/store/lightingPolicy';
import RoomAtlas from "../RoomAtlas.vue";
import { computed } from 'vue';
import { useHouseStore } from '@/store/useHouseStore';
import type { DemoTab } from '@/types/houseState';
import {
  CHARACTER_ACTION_LABELS,
  getScoreBadgeClass,
  SCENE_MODE_LABELS,
} from '@/ui/labels';

import { useVillaDevices } from '@/modules/interaction/VillaDevices';

const devices = useVillaDevices();
const store = useHouseStore();

function resolveProgressColor(score: number, baseColor: string): string {
  if (score < 60) {
    return '#ef4444';
  }
  if (score < 80) {
    return '#f59e0b';
  }
  return baseColor;
}

const scoreItems = computed<
  ReadonlyArray<{
    tab: DemoTab;
    label: string;
    score: number;
    color: string;
  }>
>(() => [
  {
    tab: 'safety',
    label: '安全防护',
    score: store.scores.safety,
    color: resolveProgressColor(store.scores.safety, '#10b981'),
  },
  {
    tab: 'comfort',
    label: '健康舒适',
    score: store.scores.comfort,
    color: resolveProgressColor(store.scores.comfort, '#0ea5e9'),
  },
  {
    tab: 'green',
    label: '绿色低碳',
    score: store.scores.green,
    color: resolveProgressColor(store.scores.green, '#22c55e'),
  },
  {
    tab: 'smart',
    label: '智慧联动',
    score: store.scores.smart,
    color: resolveProgressColor(store.scores.smart, '#818cf8'),
  },
]);
</script>

<template>
  <div class="overview-panel">
    <RoomAtlas activity/>
    <button
      v-if="store.hasActiveAlert"
      type="button"
      class="hud-btn is-danger"
      style="width: 100%; margin-bottom: 8px"
      @click="store.setActiveTab('safety')"
    >
      检测到安全告警，点击进入安全处置面板
    </button>

    <div class="hud-section">
      <div class="hud-section-head">
        <span>四维评估</span>
        <span class="hud-badge" :class="getScoreBadgeClass(store.overallScore)">
          综合 {{ store.overallScore }} 分
        </span>
      </div>

      <div
        v-for="item in scoreItems"
        :key="item.tab"
        class="score-row"
        role="button"
        tabindex="0"
        @click="store.setActiveTab(item.tab)"
        @keydown.enter="store.setActiveTab(item.tab)"
      >
        <div class="score-row-top">
          <span>{{ item.label }}</span>
          <strong>{{ item.score }}</strong>
        </div>
        <div class="hud-progress-track">
          <div
            class="hud-progress-fill"
            :style="{ width: `${item.score}%`, background: item.color }"
          />
        </div>
      </div>
    </div>

    <div class="hud-section" style="margin-top: 8px">
      <div class="hud-section-head">
        <span>全屋运行摘要</span>
        <span class="hud-badge">{{store.smart.sceneMode==='home'?periods[store.smart.period!]:SCENE_MODE_LABELS[store.smart.sceneMode]}}</span>
      </div>
      <div class="hud-kpi-grid">
        <div class="hud-kpi-card">
          <div class="hud-kpi-label">室内温湿度</div>
          <div class="hud-kpi-value">
            {{ store.comfort.indoorTemp }}<span class="hud-kpi-unit">°C</span>
            / {{ store.comfort.humidity }}<span class="hud-kpi-unit">%</span>
          </div>
        </div>
        <div class="hud-kpi-card">
          <div class="hud-kpi-label">室内噪音 / 照度</div>
          <div class="hud-kpi-value">
            {{ store.comfort.noiseDb }}<span class="hud-kpi-unit">dB</span>
            / {{ store.comfort.daylightLux }}<span class="hud-kpi-unit">lx</span>
          </div>
        </div>
        <div class="hud-kpi-card">
          <div class="hud-kpi-label">光伏 / 电网</div>
          <div class="hud-kpi-value">
            {{ store.green.solarPowerKw }}
            / {{ store.green.gridPowerUsageKw }}<span class="hud-kpi-unit">kW</span>
          </div>
        </div>
        <div class="hud-kpi-card">
          <div class="hud-kpi-label">居民状态</div>
          <div class="hud-kpi-value" style="font-size: 11px; line-height: 1.4">
            {{ CHARACTER_ACTION_LABELS[devices.manualAction ?? store.character.currentAction] }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.overview-panel {
  display: flex;
  flex-direction: column;
}

.score-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 5px 6px;
  border-radius: 7px;
  cursor: pointer;
  transition: background 0.15s ease;
}

.score-row:hover {
  background: rgba(56, 189, 248, 0.1);
}

.score-row-top {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--hud-text);
  font-variant-numeric: tabular-nums;
}
</style>
