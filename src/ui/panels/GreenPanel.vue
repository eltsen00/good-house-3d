<script setup lang="ts">
import { inject } from 'vue';
import { mapViewer } from '@/modules/interaction/villaFloors';
import { useHouseStore } from '@/store/useHouseStore';
import { getScoreBadgeClass } from '@/ui/labels';

const viewer=inject(mapViewer,()=>null);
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
        <span>模拟降雨</span>
        <button type="button" class="hud-switch" role="switch" aria-label="模拟降雨" :aria-checked="store.green.raining"
          :class="{'is-on':store.green.raining}" @click="store.green.raining=!store.green.raining"/>
      </div>
      <div class="hud-toggle-row">
        <span>储水滴灌</span>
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

    <div class="hud-section water">
      <div class="hud-section-head">雨水蓄水池 <b>{{ store.green.tankLitres.toFixed(2) }} / {{ store.green.tankCapacity }} L</b></div>
      <div class="hud-progress-track"><div class="hud-progress-fill" :style="{width:100*store.green.tankLitres/store.green.tankCapacity+'%',background:'#61dafa'}"/></div>
      <small>收集 {{ store.green.collectionRate }} · 滴灌 {{ store.green.irrigationRate }} L/min</small>
      <small>{{ store.green.overflowRate?'溢流至雨水花园 · '+store.green.overflowRate+' L/min':store.green.rainwaterRecycleActive&&!store.green.irrigationRate?'无水 · 滴灌暂停':'累计回用 '+store.green.waterSavedLiters.toFixed(2)+' L' }}</small>
      <button class="hud-btn" :class="{'is-primary':store.green.fastIrrigation&&!store.green.raining}"
        :aria-pressed="store.green.fastIrrigation" :disabled="store.green.raining"
        @click="store.green.fastIrrigation=!store.green.fastIrrigation">{{store.green.raining?'停雨后可快进':store.green.fastIrrigation?'灌溉演示 ×60 · 恢复原速':'灌溉演示快进 ×60'}}</button>
      <div class="views">
        <button class="hud-btn" @click="viewer()?.inspectSite('gutter')">屋面沟</button>
        <button class="hud-btn" @click="viewer()?.inspectSite('water')">落水管</button>
        <button class="hud-btn" @click="viewer()?.inspectSite('tank')">蓄水池</button>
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
.water b {color:#7de1fa;font-variant-numeric:tabular-nums}
.water small{font-size:12px;color:#bed7e7}
.views{display:grid;gap:5px;grid-template-columns:repeat(3,1fr)}
.views button{padding:6px 1px}
.green-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>
