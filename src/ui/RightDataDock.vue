<script setup lang="ts">
import HudIcon from './HudIcon.vue';
import { computed } from 'vue';
import { useHouseStore } from '@/store/useHouseStore';
import { getScoreBadgeClass } from '@/ui/labels';

defineProps<{
  collapsed: boolean;
}>();

const emit = defineEmits<{
  toggle: [];
}>();

const store = useHouseStore();

const isGreenFocus = computed<boolean>(() => store.activeTab === 'green');

const savings = computed(() => store.energySavingsSummary);

const dailyTotals = computed<{
  baselineKwh: number;
  gridKwh: number;
  solarKwh: number;
}>(() => ({
  baselineKwh: savings.value.baselineDailyKwh,
  gridKwh: savings.value.currentGridDailyKwh,
  solarKwh: savings.value.solarDailyKwh,
}));
</script>

<template>
  <button
    v-if="collapsed"
    type="button"
    class="hud-dock-collapsed-btn is-right hud-surface hud-interactive"
    @click="emit('toggle')"
  >
    ‹ 数据大屏
  </button>

  <aside v-else class="hud-dock-right hud-surface hud-interactive">
    <div class="hud-dock-header">
      <h2 class="hud-dock-title"><HudIcon name="chart"/>实时看板</h2>
      <button type="button" class="hud-icon-btn" aria-label="收起看板" @click="emit('toggle')">
        <HudIcon name="right" :size="15"/>
      </button>
    </div>

    <div class="hud-dock-body dock-body-charts">
      <section class="hud-section">
        <div class="hud-section-head">
          <span>四维评估雷达</span>
          <span class="hud-badge" :class="getScoreBadgeClass(store.overallScore)">
            综合 {{ store.overallScore }}
          </span>
        </div>
        <div class="slot-box slot-box-radar">
          <slot name="radar">
            <div class="slot-summary-grid">
              <span>安全 {{ store.scores.safety }}</span>
              <span>舒适 {{ store.scores.comfort }}</span>
              <span>绿色 {{ store.scores.green }}</span>
              <span>智慧 {{ store.scores.smart }}</span>
            </div>
          </slot>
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
          <slot name="gauge">
            <div v-if="isGreenFocus" class="slot-summary-grid">
              <span>光伏 {{ store.green.solarPowerKw }} kW</span>
              <span>电网 {{ store.green.gridPowerUsageKw }} kW</span>
              <span>节电 {{ store.green.dailySavedKwh }} kWh</span>
              <span>节水 {{ store.green.waterSavedLiters }} L</span>
            </div>
            <div v-else class="slot-summary-grid">
              <span>温度 {{ store.comfort.indoorTemp }} °C</span>
              <span>湿度 {{ store.comfort.humidity }} %</span>
              <span>噪音 {{ store.comfort.noiseDb }} dB</span>
              <span>照度 {{ store.comfort.daylightLux }} lx</span>
            </div>
          </slot>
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
          <slot name="trend">
            <div class="slot-summary-list">
              <div class="slot-line">
                <span>基准总耗电</span>
                <strong>{{ dailyTotals.baselineKwh }} kWh</strong>
              </div>
              <div class="slot-line">
                <span>当前电网取电</span>
                <strong>{{ dailyTotals.gridKwh }} kWh</strong>
              </div>
              <div class="slot-line">
                <span>光伏总发电</span>
                <strong>{{ dailyTotals.solarKwh }} kWh</strong>
              </div>
            </div>
          </slot>
        </div>
        <div class="energy-benefit-strip">
          <span>日省 ¥{{ savings.dailySavedYuan.toFixed(1) }}</span>
          <span>月估 ¥{{ Math.round(savings.monthlySavedYuan) }}</span>
          <span>减碳 {{ savings.dailyCo2SavedKg.toFixed(1) }} kg</span>
        </div>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.dock-body-charts {
  padding: 8px 10px 9px;
  gap: 7px;
}

.dock-body-charts .hud-section {
  padding: 7px 9px;
  gap: 5px;
}

.slot-box {
  width: 100%;
}

.slot-box-radar {
  min-height: 124px;
}

.slot-box-gauge {
  min-height: 133px;
}

.slot-box-trend {
  min-height: 126px;
}

.slot-summary-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px;
  font-size: 11px;
  color: var(--hud-text-muted);
  font-variant-numeric: tabular-nums;
}

.slot-summary-grid > span {
  padding: 5px 7px;
  border-radius: 6px;
  background: rgba(6, 15, 29, 0.55);
  border: 1px solid rgba(148, 163, 184, 0.14);
}

.slot-summary-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.slot-line {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--hud-text-muted);
  font-variant-numeric: tabular-nums;
}

.slot-line strong {
  color: var(--hud-text);
}

.energy-benefit-strip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 7px;
  border-radius: 6px;
  background: rgba(6, 15, 29, 0.56);
  border: 1px solid rgba(34, 197, 94, 0.18);
  font-size: 10px;
  color: #a7f3d0;
  font-variant-numeric: tabular-nums;
}
</style>
