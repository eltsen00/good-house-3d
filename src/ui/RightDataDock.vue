<script setup lang="ts">
import { computed, ref } from 'vue';
import { useHouseStore } from '@/store/useHouseStore';
import { getScoreBadgeClass } from '@/ui/labels';
import HudIcon from './HudIcon.vue';

defineProps<{
  collapsed: boolean;
}>();

const emit = defineEmits<{
  toggle: [];
}>();

const store = useHouseStore();
const expanded = ref<boolean>(false);

const isGreenFocus = computed<boolean>(() => store.activeTab === 'green');
const savings = computed(() => store.energySavingsSummary);
</script>

<template>
  <button
    v-if="collapsed"
    type="button"
    class="hud-dock-collapsed-btn is-right hud-surface hud-interactive"
    @click="emit('toggle')"
  >
    ‹ 实时环境
  </button>

  <aside
    v-else
    class="hud-dock-right hud-surface hud-interactive"
    :class="{ 'is-expanded': expanded }"
  >
    <div class="right-head">
      <h2 class="hud-dock-title">
        {{ expanded ? '实时评估与能源大屏' : '实时环境' }}
      </h2>
      <div class="right-head-actions">
        <button
          type="button"
          class="hud-icon-btn"
          :class="{ 'is-active-icon': expanded }"
          :title="expanded ? '切换精简环境卡' : '展开四维雷达与仪表大屏'"
          :aria-label="expanded ? '切换精简环境卡' : '展开四维雷达与仪表大屏'"
          :aria-pressed="expanded"
          @click="expanded = !expanded"
        >
          <HudIcon name="chart" :size="15" />
        </button>
        <button
          type="button"
          class="hud-icon-btn"
          title="收起面板"
          aria-label="收起实时环境"
          @click="emit('toggle')"
        >
          <HudIcon name="right" :size="14" />
        </button>
      </div>
    </div>

    <!-- Compact editorial view matching architectural mockup -->
    <div v-if="!expanded" class="compact-body">
      <div class="env-tiles">
        <div class="env-tile is-temp">
          <div class="env-tile-label">
            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
              <path d="M8 2.2v6.6m0 0a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4Z" />
              <path d="M6.2 4.5V9a3 3 0 1 0 3.6 0V4.5a1.8 1.8 0 1 0-3.6 0Z" />
            </svg>
            <span>室温</span>
          </div>
          <div class="env-tile-val">{{ store.comfort.indoorTemp }}°</div>
        </div>

        <div class="env-tile is-humid">
          <div class="env-tile-label">
            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M8 2.2C8 2.2 3.8 7 3.8 10a4.2 4.2 0 1 0 8.4 0C12.2 7 8 2.2 8 2.2Z" />
            </svg>
            <span>湿度</span>
          </div>
          <div class="env-tile-val">{{ store.comfort.humidity }}%</div>
        </div>
      </div>

      <div class="solar-strip-head">
        <span>光伏发电</span>
        <strong>{{ store.green.solarPowerKw.toFixed(2) }} kW</strong>
      </div>

      <div class="slot-box slot-box-mini-trend">
        <slot name="trend" />
      </div>
    </div>

    <!-- Expanded full ECharts digital twin dashboard -->
    <div v-else class="hud-dock-body dock-body-charts">
      <section class="hud-section">
        <div class="hud-section-head">
          <span>四维评估雷达</span>
          <span class="hud-badge" :class="getScoreBadgeClass(store.overallScore)">
            综合 {{ store.overallScore }}
          </span>
        </div>
        <div class="slot-box slot-box-radar">
          <slot name="radar" />
        </div>
      </section>

      <section class="hud-section">
        <div class="hud-section-head">
          <span>{{ isGreenFocus ? '光伏发电仪表' : '室内环境仪表' }}</span>
          <span class="hud-badge">
            {{ isGreenFocus ? '绿色监测' : '舒适监测' }}
          </span>
        </div>
        <div class="slot-box slot-box-gauge">
          <slot name="gauge" />
        </div>
      </section>

      <section class="hud-section">
        <div class="hud-section-head">
          <span>24h 能耗对比</span>
          <span
            class="hud-badge"
            :class="savings.savedPercent > 0 ? 'is-ok' : 'is-warn'"
          >
            省 {{ savings.savedPercent }}% · {{ savings.dailySavedKwh }} kWh
          </span>
        </div>
        <div class="slot-box slot-box-trend">
          <slot name="trend" />
        </div>
        <div class="energy-benefit-strip">
          <span>日省 ¥{{ savings.dailySavedYuan.toFixed(1) }}</span>
          <span>月估 ¥{{ Math.round(savings.monthlySavedYuan) }}</span>
          <span>减碳 {{ savings.dailyCo2SavedKg.toFixed(1) }} kg</span>
        </div>
      </section>
    </div>
  </aside>

  <!-- Subtle live FPS badge floating cleanly above the walk button -->
  <div class="fps-float" aria-live="polite">
    <span class="hud-status-dot" :class="{ 'is-alert': store.hasActiveAlert }" />
    <span>{{ store.fps > 0 ? `${Math.round(store.fps)} FPS` : '加载中' }}</span>
  </div>
</template>

<style scoped>
.right-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 13px 14px 8px;
}

.right-head-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.is-active-icon {
  background: var(--accent-peach-bg);
  color: var(--accent-terracotta);
}

.compact-body {
  padding: 2px 14px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.env-tiles {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 9px;
}

.env-tile {
  padding: 10px 11px;
  border-radius: 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.env-tile.is-temp {
  background: var(--accent-peach-bg);
  color: var(--accent-peach-text);
}

.env-tile.is-humid {
  background: var(--accent-sage-bg);
  color: var(--accent-sage-text);
}

.env-tile-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 600;
  opacity: 0.88;
}

.env-tile-val {
  font-size: 22px;
  font-weight: 800;
  line-height: 1.1;
  color: var(--hud-text);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
}

.solar-strip-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding-top: 2px;
  font-size: 12px;
  font-weight: 600;
  color: var(--hud-text);
  font-variant-numeric: tabular-nums;
}

.solar-strip-head strong {
  font-size: 13px;
  font-weight: 700;
  color: var(--hud-text);
}

.slot-box-mini-trend {
  min-height: 82px;
}

.slot-box-mini-trend :deep(.trend-chart-box) {
  height: 84px;
}

.dock-body-charts {
  padding: 4px 12px 12px;
  gap: 8px;
}

.dock-body-charts .hud-section {
  padding: 8px 10px;
  gap: 5px;
}

.slot-box {
  width: 100%;
}

.slot-box-radar {
  min-height: 124px;
}

.slot-box-gauge {
  min-height: 130px;
}

.slot-box-trend {
  min-height: 118px;
}

.energy-benefit-strip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 5px 8px;
  border-radius: 8px;
  background: var(--accent-sage-bg);
  font-size: 10px;
  font-weight: 600;
  color: var(--accent-sage-text);
  font-variant-numeric: tabular-nums;
}

.fps-float {
  position: fixed;
  right: calc(var(--hud-gap) + 6px);
  bottom: 69px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(251, 248, 242, 0.72);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  font-size: 11px;
  font-weight: 600;
  color: var(--hud-text);
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.fps-float .hud-status-dot {
  width: 6px;
  height: 6px;
}
</style>
