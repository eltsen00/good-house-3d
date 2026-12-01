<script setup lang="ts">
import { useHouseStore } from '@/store/useHouseStore';
import { getScoreBadgeClass } from '@/ui/labels';

const store = useHouseStore();
</script>

<template>
  <div class="green-panel">
    <div class="hud-section">
      <div class="hud-section-head">
        <span>绿色低碳子系统控制</span>
        <span class="hud-badge" :class="getScoreBadgeClass(store.scores.green)">
          绿色 {{ store.scores.green }} 分
        </span>
      </div>

      <div class="hud-toggle-row">
        <span>屋顶光伏发电</span>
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

      <div class="hud-toggle-row">
        <span>雨水收集与回用</span>
        <button
          type="button"
          class="hud-switch"
          :class="{ 'is-on': store.green.rainwaterRecycleActive }"
          role="switch"
          :aria-checked="store.green.rainwaterRecycleActive"
          aria-label="雨水回用循环开关"
          @click="store.toggleRainwaterRecycleActive()"
        />
      </div>

      <div class="hud-toggle-row">
        <span>全屋主动节能模式</span>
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

    <div class="hud-section">
      <div class="hud-section-head">
        <span>能源与节水实时统计</span>
      </div>
      <div class="hud-kpi-grid">
        <div class="hud-kpi-card">
          <div class="hud-kpi-label">光伏实时功率</div>
          <div class="hud-kpi-value">
            {{ store.green.solarPowerKw }}<span class="hud-kpi-unit">kW</span>
          </div>
        </div>
        <div class="hud-kpi-card">
          <div class="hud-kpi-label">电网实时取电</div>
          <div class="hud-kpi-value">
            {{ store.green.gridPowerUsageKw }}<span class="hud-kpi-unit">kW</span>
          </div>
        </div>
        <div class="hud-kpi-card">
          <div class="hud-kpi-label">今日累计节电</div>
          <div class="hud-kpi-value">
            {{ store.green.dailySavedKwh }}<span class="hud-kpi-unit">kWh</span>
          </div>
        </div>
        <div class="hud-kpi-card">
          <div class="hud-kpi-label">雨水回用节水</div>
          <div class="hud-kpi-value">
            {{ store.green.waterSavedLiters }}<span class="hud-kpi-unit">L</span>
          </div>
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
</style>
