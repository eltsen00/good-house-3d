<script setup lang="ts">
import { computed, inject } from 'vue';
import { useVillaDevices } from '@/modules/interaction/VillaDevices';
import { mapViewer } from '@/modules/interaction/villaFloors';
import {
  computePowerBreakdown,
  type PowerBreakdown,
} from '@/store/simulationEngine';
import { useHouseStore } from '@/store/useHouseStore';
import { getScoreBadgeClass } from '@/ui/labels';
import { collectVillaEnergyContext } from '@/ui/villaControlCatalog';

const viewer = inject(mapViewer, () => null);
const store = useHouseStore();
const devices = useVillaDevices();

const powerBreakdown = computed<PowerBreakdown>(() =>
  computePowerBreakdown(
    store.$state,
    collectVillaEnergyContext(devices, store.$state),
  ),
);

const savings = computed(() => store.energySavingsSummary);

const isWaterSystemActive = computed<boolean>(
  () => store.green.raining || store.green.rainwaterRecycleActive,
);

const tankPercent = computed<number>(() => {
  if (store.green.tankCapacity <= 0) {
    return 0;
  }
  return Math.min(
    100,
    Math.max(0, (100 * store.green.tankLitres) / store.green.tankCapacity),
  );
});

const rainwaterStatusLabel = computed<string>(() => {
  if (store.green.raining && store.green.rainwaterRecycleActive) {
    return '降雨集水·滴灌中';
  }
  if (store.green.raining) {
    return '降雨蓄水中';
  }
  if (store.green.rainwaterRecycleActive) {
    return store.green.irrigationRate > 0 ? '储水滴灌中' : '蓄水不足·暂停';
  }
  return '装置已关闭';
});

interface LoadSegment {
  readonly id: string;
  readonly label: string;
  readonly kw: number;
  readonly pct: number;
  readonly color: string;
}

const loadSegments = computed<readonly LoadSegment[]>(() => {
  const b = powerBreakdown.value;
  const total = Math.max(0.01, b.totalLoadKw);
  const raw = [
    { id: 'base', label: '基础家电', kw: b.baseApplianceKw, color: '#64748b' },
    { id: 'hvac', label: '空调温控', kw: b.hvacKw, color: '#38bdf8' },
    { id: 'light', label: '全屋照明', kw: b.lightingKw, color: '#f59e0b' },
    { id: 'vent', label: '厨卫排风', kw: b.ventilationKw, color: '#a78bfa' },
  ];
  return raw.map((item) => ({
    ...item,
    pct: Math.round((item.kw / total) * 100),
  }));
});
</script>

<template>
  <div class="green-panel">
    <div class="hud-section">
      <div class="hud-section-head">
        <span>光伏与主动节能控制</span>
        <span class="hud-badge" :class="getScoreBadgeClass(store.scores.green)">
          绿色 {{ store.scores.green }} 分
        </span>
      </div>

      <div class="hud-toggle-row">
        <div class="toggle-copy">
          <span>屋顶光伏发电</span>
          <small>实时发电抵消电网取电负荷</small>
        </div>
        <div class="hud-switch-group">
          <span
            class="hud-switch-state"
            :class="{ 'is-on': store.green.solarEnabled }"
          >
            {{ store.green.solarEnabled ? '发电中' : '已停机' }}
          </span>
          <button
            type="button"
            class="hud-switch"
            :class="{ 'is-on': store.green.solarEnabled }"
            role="switch"
            :aria-checked="store.green.solarEnabled"
            aria-label="屋顶光伏发电开关"
            @click="store.toggleSolarEnabled()"
          />
        </div>
      </div>

      <div class="hud-toggle-row">
        <div class="toggle-copy">
          <span>全屋主动节能模式</span>
          <small>优化空调设定与待机功耗 (-26%)</small>
        </div>
        <div class="hud-switch-group">
          <span
            class="hud-switch-state"
            :class="{ 'is-on': store.green.energySavingMode }"
          >
            {{ store.green.energySavingMode ? '已开启' : '已关闭' }}
          </span>
          <button
            type="button"
            class="hud-switch"
            :class="{ 'is-on': store.green.energySavingMode }"
            role="switch"
            :aria-checked="store.green.energySavingMode"
            aria-label="全屋节能模式开关"
            @click="store.toggleEnergySavingMode()"
          />
        </div>
      </div>
    </div>

    <div
      class="hud-section rainwater-card water"
      :class="{ 'is-active': isWaterSystemActive }"
    >
      <div class="hud-section-head">
        <span class="rainwater-title">
          <span
            class="rainwater-dot"
            :class="{ 'is-active': isWaterSystemActive }"
          />
          庭院雨水收集与蓄水滴灌
        </span>
        <span
          class="hud-badge"
          :class="isWaterSystemActive ? 'is-water' : ''"
        >
          {{ rainwaterStatusLabel }}
        </span>
      </div>

      <div class="hud-toggle-row">
        <div class="toggle-copy">
          <span>模拟降雨集水</span>
          <small>开启后由屋面沟经落水管汇入蓄水池</small>
        </div>
        <div class="hud-switch-group">
          <span
            class="hud-switch-state"
            :class="{ 'is-on': store.green.raining }"
          >
            {{ store.green.raining ? '降雨中' : '晴天' }}
          </span>
          <button
            type="button"
            class="hud-switch"
            role="switch"
            aria-label="模拟降雨"
            :aria-checked="store.green.raining"
            :class="{ 'is-on': store.green.raining }"
            @click="store.green.raining = !store.green.raining"
          />
        </div>
      </div>

      <div
        class="hud-segmented rainwater-segmented"
        role="group"
        aria-label="储水滴灌启停控制"
      >
        <button
          type="button"
          class="hud-segmented-btn"
          :class="{ 'is-active': !store.green.rainwaterRecycleActive }"
          :aria-pressed="!store.green.rainwaterRecycleActive"
          @click="store.setRainwaterRecycleActive(false)"
        >
          停止滴灌
        </button>
        <button
          type="button"
          class="hud-segmented-btn is-water-btn"
          :class="{ 'is-active': store.green.rainwaterRecycleActive }"
          :aria-pressed="store.green.rainwaterRecycleActive"
          @click="store.setRainwaterRecycleActive(true)"
        >
          启动储水滴灌
        </button>
      </div>

      <div class="tank-head">
        <span>雨水蓄水池液位</span>
        <b>
          {{ store.green.tankLitres.toFixed(1) }} /
          {{ store.green.tankCapacity }} L
        </b>
      </div>
      <div class="hud-progress-track">
        <div
          class="hud-progress-fill"
          :style="{ width: `${tankPercent}%`, background: '#61dafa' }"
        />
      </div>

      <div class="water-rates">
        <span>收集 {{ store.green.collectionRate }} L/min</span>
        <span>滴灌 {{ store.green.irrigationRate }} L/min</span>
      </div>

      <div class="hud-kpi-grid">
        <div class="hud-kpi-card rainwater-kpi">
          <div class="hud-kpi-label">实时滴灌累计回用</div>
          <div class="hud-kpi-value">
            {{ store.green.waterSavedLiters.toFixed(2)
            }}<span class="hud-kpi-unit">L</span>
          </div>
        </div>
        <div class="hud-kpi-card rainwater-kpi">
          <div class="hud-kpi-label">策略日均节水目标</div>
          <div class="hud-kpi-value">
            {{ store.estimatedDailyRainwaterLiters
            }}<span class="hud-kpi-unit">L/天</span>
          </div>
        </div>
      </div>

      <div class="rainwater-flow-hint">
        {{
          store.green.overflowRate
            ? `溢流至雨水花园 · ${store.green.overflowRate} L/min`
            : store.green.rainwaterRecycleActive && !store.green.irrigationRate
              ? '蓄水池水量不足 · 滴灌暂停（可开启模拟降雨补水）'
              : '屋面沟集水 → 东侧落水管 → 蓄水池 → 菜床滴灌'
        }}
      </div>

      <button
        type="button"
        class="hud-btn"
        :class="{
          'is-primary': store.green.fastIrrigation && !store.green.raining,
        }"
        :aria-pressed="store.green.fastIrrigation"
        :disabled="store.green.raining"
        @click="store.green.fastIrrigation = !store.green.fastIrrigation"
      >
        {{
          store.green.raining
            ? '停雨后可快进灌溉'
            : store.green.fastIrrigation
              ? '灌溉演示 ×60 · 恢复原速'
              : '灌溉演示快进 ×60'
        }}
      </button>

      <div class="views">
        <button
          type="button"
          class="hud-btn"
          @click="viewer()?.inspectSite('gutter')"
        >
          屋面沟
        </button>
        <button
          type="button"
          class="hud-btn"
          @click="viewer()?.inspectSite('water')"
        >
          落水管
        </button>
        <button
          type="button"
          class="hud-btn"
          @click="viewer()?.inspectSite('tank')"
        >
          蓄水池
        </button>
      </div>
    </div>

    <div class="hud-section">
      <div class="hud-section-head">
        <span>实时耗能与供电平衡</span>
        <span
          class="hud-badge"
          :class="
            powerBreakdown.solarSelfSufficiencyPct >= 60
              ? 'is-ok'
              : powerBreakdown.solarSelfSufficiencyPct > 0
                ? 'is-water'
                : 'is-warn'
          "
        >
          光伏自给 {{ powerBreakdown.solarSelfSufficiencyPct }}%
        </span>
      </div>

      <div class="power-balance-head">
        <span>全屋实时总负荷</span>
        <strong>{{ powerBreakdown.totalLoadKw.toFixed(2) }} kW</strong>
      </div>

      <div class="hud-progress-track" aria-label="光伏实时自给率">
        <div
          class="hud-progress-fill power-solar-fill"
          :style="{ width: `${powerBreakdown.solarSelfSufficiencyPct}%` }"
        />
      </div>

      <div class="power-source-row">
        <span class="src-solar">
          光伏自用 {{ powerBreakdown.solarOffsetKw.toFixed(2) }} kW
        </span>
        <span v-if="powerBreakdown.solarSurplusKw > 0" class="src-surplus">
          余电 +{{ powerBreakdown.solarSurplusKw.toFixed(2) }} kW
        </span>
        <span v-else class="src-grid">
          电网取电 {{ powerBreakdown.gridDrawKw.toFixed(2) }} kW
        </span>
      </div>

      <div class="hud-stacked-bar" aria-label="实时分项耗电构成">
        <span
          v-for="seg in loadSegments"
          :key="seg.id"
          class="hud-stacked-seg"
          :style="{
            width: `${Math.max(seg.kw > 0 ? 4 : 0, seg.pct)}%`,
            background: seg.color,
          }"
          :title="`${seg.label} ${seg.kw.toFixed(2)} kW (${seg.pct}%)`"
        />
      </div>

      <div class="breakdown-legend">
        <div v-for="seg in loadSegments" :key="seg.id" class="legend-item">
          <span class="legend-dot" :style="{ background: seg.color }" />
          <span class="legend-name">{{ seg.label }}</span>
          <strong class="legend-val">{{ seg.kw.toFixed(2) }} kW</strong>
        </div>
      </div>
    </div>

    <div class="hud-section">
      <div class="hud-section-head">
        <span>较传统住宅直观效益</span>
        <span
          class="hud-badge"
          :class="savings.savedPercent >= 30 ? 'is-ok' : 'is-warn'"
        >
          日省电 {{ savings.savedPercent }}%
        </span>
      </div>

      <div class="benefit-grid-3">
        <div class="hud-kpi-card benefit-card">
          <div class="hud-kpi-label">今日省电</div>
          <div class="hud-kpi-value is-accent-green">
            {{ savings.dailySavedKwh.toFixed(1)
            }}<span class="hud-kpi-unit">kWh</span>
          </div>
          <div class="benefit-sub">
            基准 {{ savings.baselineDailyKwh.toFixed(1) }}
          </div>
        </div>

        <div class="hud-kpi-card benefit-card">
          <div class="hud-kpi-label">预计省电费</div>
          <div class="hud-kpi-value is-accent-cyan">
            ¥{{ savings.dailySavedYuan.toFixed(1) }}
          </div>
          <div class="benefit-sub">
            约 ¥{{ Math.round(savings.monthlySavedYuan) }}/月
          </div>
        </div>

        <div class="hud-kpi-card benefit-card">
          <div class="hud-kpi-label">日减碳排</div>
          <div class="hud-kpi-value">
            {{ savings.dailyCo2SavedKg.toFixed(1)
            }}<span class="hud-kpi-unit">kg</span>
          </div>
          <div class="benefit-sub">CO₂ 当量</div>
        </div>
      </div>
    </div>

    <button
      type="button"
      class="hud-btn hud-btn-reset"
      @click="store.resetGreen()"
    >
      重置绿色演示
    </button>
  </div>
</template>

<style scoped>
.green-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.toggle-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.toggle-copy small {
  font-size: 10px;
  color: var(--hud-text-dim);
}

.rainwater-card {
  border-color: rgba(42, 140, 184, 0.28);
  background: rgba(227, 242, 249, 0.62);
  transition: border-color 0.18s ease, background 0.18s ease, box-shadow 0.18s ease;
}

.rainwater-card.is-active {
  border-color: rgba(42, 140, 184, 0.56);
  background: rgba(214, 237, 248, 0.78);
  box-shadow: inset 0 0 14px rgba(42, 140, 184, 0.08);
}

.rainwater-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.rainwater-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: rgba(124, 98, 76, 0.35);
  flex-shrink: 0;
}

.rainwater-dot.is-active {
  background: #2a8cb8;
  box-shadow: 0 0 6px rgba(42, 140, 184, 0.7);
}

.rainwater-segmented {
  grid-template-columns: repeat(2, 1fr);
}

.is-water-btn.is-active {
  background: #2a8cb8;
  border-color: #2a8cb8;
  color: #fffdf9;
}

.tank-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  color: var(--hud-text-muted);
}

.water b {
  color: #1c6588;
  font-variant-numeric: tabular-nums;
}

.water-rates {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: #2c627b;
  font-variant-numeric: tabular-nums;
}

.rainwater-kpi {
  background: rgba(255, 253, 249, 0.85);
}

.rainwater-flow-hint {
  font-size: 10px;
  line-height: 1.4;
  color: var(--hud-text-muted);
}

.views {
  display: grid;
  gap: 5px;
  grid-template-columns: repeat(3, 1fr);
}

.views button {
  padding: 6px 2px;
}

.power-balance-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 11px;
  color: var(--hud-text-muted);
  font-variant-numeric: tabular-nums;
}

.power-balance-head strong {
  font-size: 14px;
  color: var(--hud-text);
}

.power-solar-fill {
  background: linear-gradient(90deg, #6ead58, #b8532f);
}

.power-source-row {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.src-solar {
  color: var(--accent-sage-text);
  font-weight: 600;
}

.src-surplus {
  color: var(--accent-terracotta);
  font-weight: 600;
}

.src-grid {
  color: var(--hud-text-muted);
}

.breakdown-legend {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 4px 8px;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 10px;
  color: var(--hud-text-muted);
  font-variant-numeric: tabular-nums;
}

.legend-dot {
  width: 7px;
  height: 7px;
  border-radius: 2px;
  flex-shrink: 0;
}

.legend-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.legend-val {
  color: var(--hud-text);
  font-weight: 600;
}

.benefit-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 5px;
}

.benefit-card {
  padding: 6px;
}

.benefit-card .hud-kpi-value {
  font-size: 13px;
}

.benefit-card .is-accent-green {
  color: var(--accent-sage-text);
}

.benefit-card .is-accent-cyan {
  color: var(--accent-terracotta);
}

.benefit-sub {
  margin-top: 2px;
  font-size: 9px;
  color: var(--hud-text-dim);
  font-variant-numeric: tabular-nums;
}
</style>
