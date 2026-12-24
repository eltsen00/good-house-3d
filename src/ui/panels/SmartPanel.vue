<script setup lang="ts">
import { inject } from 'vue';
import { mapViewer } from '@/modules/interaction/villaFloors';
import LightControls from './LightControls.vue';
import { computed } from 'vue';
import {
  getColorTempGradientCss,
  kelvinToLinearRgb,
  kelvinToSrgb,
} from '@/store/colorPhysics';
import { useHouseStore } from '@/store/useHouseStore';
import {
  CHARACTER_ACTION_LABELS,
  getScoreBadgeClass,
  SCENE_MODES,
} from '@/ui/labels';

import { useVillaDevices } from '@/modules/interaction/VillaDevices';

const viewer=inject(mapViewer,()=>null);
const devices = useVillaDevices();
const store = useHouseStore();

const physicalGradient = getColorTempGradientCss(9);

const lightColorMeta = computed(() => {
  const srgb = kelvinToSrgb(store.smart.lightColorTemp);
  const linear = kelvinToLinearRgb(store.smart.lightColorTemp);
  return {
    hex: srgb.hex,
    css: srgb.css,
    linearText: `(${linear.r.toFixed(2)}, ${linear.g.toFixed(2)}, ${linear.b.toFixed(2)})`,
  };
});

function handleColorTempInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  store.setLightColorTemp(Number(target.value));
}

function handleCurtainInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  store.setCurtainOpenRatio(Number(target.value));
}
</script>

<template>
  <div class="smart-panel">
    <div class="hud-section">
      <div class="hud-section-head">
        <span>全屋场景</span>
        <span class="hud-badge" :class="getScoreBadgeClass(store.scores.smart)">
          智慧 {{ store.scores.smart }} 分
        </span>
      </div>
      <div class="hud-btn-grid-2">
        <button
          v-for="mode in SCENE_MODES"
          :key="mode.id" :aria-pressed="store.smart.sceneMode===mode.id" :disabled="store.hasActiveAlert && store.smart.sceneMode==='emergency'"
          type="button"
          class="hud-btn"
          :class="{
            'is-primary': store.smart.sceneMode === mode.id && mode.id !== 'emergency',
            'is-danger': store.smart.sceneMode === mode.id && mode.id === 'emergency',
          }"
          @click="store.applySceneMode(mode.id)"
        >
          {{ mode.label }}
        </button>
      </div>
    </div>

    <button class="hud-btn" @click="viewer()?.inspectSite('switch')">查看客厅墙壁开关 ↗</button>
    <LightControls/>
    <section class="hud-section">
      <div class="hud-section-head">家庭提醒与晾晒</div>
      <div class="hud-btn-grid-2">
        <button class="hud-btn is-primary" :disabled="devices.meal" @click="devices.meal=true">{{ devices.meal?'已通知全屋':'通知开饭' }}</button>
        <button class="hud-btn" :aria-pressed="devices.muted" @click="devices.muted=!devices.muted">{{ devices.muted?'开启铃声':'静音提醒' }}</button>
      </div>
      <div class="hud-btn-grid-2">
        <button v-for="(label,i) in ['庭院','西阳台','南阳台','屋顶']" :key="label" class="hud-btn"
          :aria-pressed="!!devices.open['Drying_'+(i+1)]" @click="devices.open['Drying_'+(i+1)]=!devices.open['Drying_'+(i+1)]">
          {{ label }} · {{ devices.open['Drying_'+(i+1)]?'收起':'展开' }}晾衣架
        </button>
      </div>
    </section>
    <div class="hud-section">
      <div class="hud-section-head">
        <span>全屋单设备精细控制</span>
      </div>

      <div class="hud-toggle-row">
        <span>客厅智能照明 · {{ store.smart.sceneMode==='emergency'?'应急':store.smart.livingManual?'手动':'自动' }}</span>
        <button
          type="button"
          class="hud-switch"
          :class="{ 'is-on': store.smart.livingLightOn }"
          role="switch"
          :aria-checked="store.smart.livingLightOn"
          aria-label="客厅智能照明开关" :disabled="store.smart.sceneMode==='emergency'"
          @click="store.toggleLivingLight()"
        />
      </div>

      <div
        class="hud-range-wrap"
        :class="{ 'is-muted': !store.smart.livingLightOn }"
      >
        <div class="hud-range-meta">
          <span class="temp-label-with-halo">
            <span
              class="temp-halo-dot"
              :style="{
                background: lightColorMeta.css,
                boxShadow: store.smart.livingLightOn
                  ? `0 0 10px ${lightColorMeta.css}`
                  : 'none',
              }"
            />
            照明色温
            <em v-if="!store.smart.livingLightOn" class="light-off-tip">
              （开灯后生效）
            </em>
          </span>
          <span>{{ store.smart.lightColorTemp }} K · {{ lightColorMeta.hex }}</span>
        </div>
        <input
          class="hud-range temp-slider"
          type="range"
          min="2700"
          max="6500"
          step="100"
          aria-label="照明色温调节"
          :style="{ background: physicalGradient }"
          :value="store.smart.lightColorTemp"
          @input="handleColorTempInput"
        />
        <div class="hud-range-meta">
          <span>2700K 暖光</span>
          <span>线性 {{ lightColorMeta.linearText }}</span>
          <span>6500K 冷光</span>
        </div>
      </div>

      <div class="hud-range-wrap">
        <div class="hud-range-meta">
          <span>电动窗帘开合</span>
          <span>{{ Math.round(store.smart.curtainOpenRatio * 100) }}%</span>
        </div>
        <input
          class="hud-range"
          type="range"
          min="0"
          max="1"
          step="0.05"
          aria-label="电动窗帘开合比例"
          :value="store.smart.curtainOpenRatio"
          @input="handleCurtainInput"
        />
      </div>

      <div class="hud-toggle-row">
        <span>客厅变频空调</span>
        <button
          type="button"
          class="hud-switch"
          :class="{ 'is-on': store.smart.acRunning }"
          role="switch"
          :aria-checked="store.smart.acRunning"
          aria-label="客厅空调开关"
          @click="store.toggleAcRunning()"
        />
      </div>
    </div>

    <div class="hud-section">
      <div class="hud-section-head">
        <span>真人角色联动状态</span>
        <span class="hud-badge">{{ store.character.patrolEnabled ? '巡游开启' : '巡游暂停' }}</span>
      </div>
      <div class="character-line">
        {{ CHARACTER_ACTION_LABELS[devices.manualAction ?? store.character.currentAction] }}
      </div>
    </div>

    <button
      type="button"
      class="hud-btn hud-btn-reset"
      @click="store.resetSmart()"
    >
      重置智慧演示
    </button>
  </div>
</template>

<style scoped>
.smart-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.temp-label-with-halo {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.temp-halo-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.45);
  flex-shrink: 0;
}

.light-off-tip {
  font-style: normal;
  font-size: 10px;
  color: var(--hud-text-dim);
}

.character-line {
  font-size: 11px;
  color: var(--hud-text-muted);
}
</style>
