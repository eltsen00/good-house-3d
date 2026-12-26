<script setup lang="ts">
import { computed } from 'vue';
import { useHouseStore } from '@/store/useHouseStore';
import type { DemoTab } from '@/types/houseState';
import RoomAtlas from '../RoomAtlas.vue';

const store = useHouseStore();

const RING_RADIUS = 37;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const ringDashOffset = computed<number>(() => {
  const ratio = Math.min(1, Math.max(0, store.overallScore / 100));
  return RING_CIRCUMFERENCE * (1 - ratio);
});

const ringStrokeColor = computed<string>(() => {
  if (store.hasActiveAlert || store.overallScore < 60) {
    return '#cf4234';
  }
  return '#b8532f';
});

const scoreItems = computed<
  ReadonlyArray<{
    tab: DemoTab;
    label: string;
    score: number;
    color: string;
  }>
>(() => [
  { tab: 'safety', label: '安全', score: store.scores.safety, color: '#18a58b' },
  { tab: 'comfort', label: '舒适', score: store.scores.comfort, color: '#e59a32' },
  { tab: 'green', label: '绿色', score: store.scores.green, color: '#6ead58' },
  { tab: 'smart', label: '智慧', score: store.scores.smart, color: '#8776e0' },
]);
</script>

<template>
  <div class="overview-panel">
    <button
      v-if="store.hasActiveAlert"
      type="button"
      class="hud-btn is-danger alert-jump-btn"
      @click="store.setActiveTab('safety')"
    >
      检测到紧急告警 · 点击前往安全处置 →
    </button>

    <div class="hero-score-grid">
      <div class="score-donut" :aria-label="`综合评分 ${store.overallScore} 分`">
        <svg viewBox="0 0 92 92" class="donut-svg" aria-hidden="true">
          <circle
            cx="46"
            cy="46"
            :r="RING_RADIUS"
            fill="none"
            stroke="#ece2d7"
            stroke-width="7.5"
          />
          <circle
            cx="46"
            cy="46"
            :r="RING_RADIUS"
            fill="none"
            :stroke="ringStrokeColor"
            stroke-width="7.5"
            stroke-linecap="round"
            :stroke-dasharray="RING_CIRCUMFERENCE"
            :stroke-dashoffset="ringDashOffset"
            transform="rotate(-90 46 46)"
            class="donut-progress"
          />
        </svg>
        <div class="donut-center">
          <strong>{{ store.overallScore }}</strong>
          <span>综合评分</span>
        </div>
      </div>

      <div class="dim-bars">
        <button
          v-for="item in scoreItems"
          :key="item.tab"
          type="button"
          class="dim-row"
          @click="store.setActiveTab(item.tab)"
        >
          <span class="dim-label">{{ item.label }}</span>
          <span class="dim-track">
            <span
              class="dim-fill"
              :style="{ width: `${item.score}%`, background: item.color }"
            />
          </span>
          <strong class="dim-val">{{ item.score }}</strong>
        </button>
      </div>
    </div>

    <div class="atlas-cta-wrap">
      <RoomAtlas activity />
    </div>
  </div>
</template>

<style scoped>
.overview-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.alert-jump-btn {
  width: 100%;
  border-radius: var(--hud-pill);
}

.hero-score-grid {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr);
  align-items: center;
  gap: 12px;
  padding: 2px 0;
}

.score-donut {
  position: relative;
  width: 92px;
  height: 92px;
  display: grid;
  place-items: center;
}

.donut-svg {
  width: 100%;
  height: 100%;
  display: block;
}

.donut-progress {
  transition: stroke-dashoffset 0.3s ease, stroke 0.2s ease;
}

.donut-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  line-height: 1.1;
}

.donut-center strong {
  font-size: 27px;
  font-weight: 800;
  color: var(--hud-text);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
}

.donut-center span {
  margin-top: 2px;
  font-size: 10px;
  font-weight: 600;
  color: var(--hud-text-muted);
}

.dim-bars {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.dim-row {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) 22px;
  align-items: center;
  gap: 6px;
  padding: 3px 4px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  cursor: pointer;
  font-family: inherit;
  transition: background 0.14s ease;
}

.dim-row:hover {
  background: rgba(124, 98, 76, 0.08);
}

.dim-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--hud-text-muted);
  text-align: left;
}

.dim-track {
  height: 5px;
  border-radius: 999px;
  background: rgba(124, 98, 76, 0.13);
  overflow: hidden;
}

.dim-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  transition: width 0.25s ease;
}

.dim-val {
  font-size: 11px;
  font-weight: 700;
  color: var(--hud-text);
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.atlas-cta-wrap {
  width: 100%;
}
</style>
