<script setup lang="ts">
import { computed, inject } from 'vue';
import { useVillaDevices } from '@/modules/interaction/VillaDevices';
import { mapViewer } from '@/modules/interaction/villaFloors';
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
import LightControls from '@/ui/panels/LightControls.vue';
import {
  isVillaLightOn,
  VILLA_LIGHT_CONTROLS,
  VILLA_MIRROR_LIGHTS,
} from '@/ui/villaControlCatalog';

const viewer = inject(mapViewer, () => null);
const devices = useVillaDevices();
const store = useHouseStore();

const physicalGradient = getColorTempGradientCss(9);

const quickColorTemps: ReadonlyArray<{ label: string; kelvin: number }> = [
  { label: '2700K 暖光', kelvin: 2700 },
  { label: '4000K 中性', kelvin: 4000 },
  { label: '6000K 冷白', kelvin: 6000 },
];

const isEmergencyLocked = computed<boolean>(
  () => store.smart.sceneMode === 'emergency',
);

const activeLightCount = computed<number>(() =>
  VILLA_LIGHT_CONTROLS.reduce(
    (count, item) =>
      count + (isVillaLightOn(item, devices, store.$state) ? 1 : 0),
    0,
  ),
);

const lightColorMeta = computed(() => {
  const srgb = kelvinToSrgb(store.smart.lightColorTemp);
  const linear = kelvinToLinearRgb(store.smart.lightColorTemp);
  return {
    hex: srgb.hex,
    css: srgb.css,
    linearText: `(${linear.r.toFixed(2)}, ${linear.g.toFixed(2)}, ${linear.b.toFixed(2)})`,
  };
});

function setAllLights(on: boolean): void {
  if (isEmergencyLocked.value) {
    return;
  }
  store.setLivingLightOn(on);
  for (const item of VILLA_LIGHT_CONTROLS) {
    if (item.kind === 'roomLight') {
      devices.lamps[item.key] = on;
    } else if (item.kind === 'mirror') {
      devices.running[item.key] = on;
    }
  }
}

function restoreAutoLighting(): void {
  for (const item of VILLA_MIRROR_LIGHTS) {
    devices.running[item.key] = false;
  }
  store.restoreAutomatic();
}

function toggleMirrorLight(key: string): void {
  devices.running[key] = !devices.running[key];
}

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
          :key="mode.id"
          type="button"
          class="hud-btn"
          :aria-pressed="store.smart.sceneMode === mode.id"
          :disabled="store.hasActiveAlert && store.smart.sceneMode === 'emergency'"
          :class="{
            'is-primary':
              store.smart.sceneMode === mode.id && mode.id !== 'emergency',
            'is-danger':
              store.smart.sceneMode === mode.id && mode.id === 'emergency',
          }"
          @click="store.applySceneMode(mode.id)"
        >
          {{ mode.label }}
        </button>
      </div>
    </div>

    <button
      type="button"
      class="hud-btn"
      @click="viewer()?.inspectSite('switch')"
    >
      查看客厅墙壁开关 ↗
    </button>

    <LightControls />

    <div class="hud-section">
      <div class="hud-section-head">
        <span>全屋照明总控与卫浴镜前灯</span>
        <span
          class="hud-badge"
          :class="
            isEmergencyLocked
              ? 'is-danger'
              : activeLightCount > 0
                ? 'is-ok'
                : ''
          "
        >
          {{
            isEmergencyLocked
              ? '应急全亮'
              : `已亮 ${activeLightCount}/${VILLA_LIGHT_CONTROLS.length}`
          }}
        </span>
      </div>

      <div class="hud-btn-grid-3">
        <button
          type="button"
          class="hud-btn"
          :disabled="isEmergencyLocked"
          @click="setAllLights(true)"
        >
          全屋全开
        </button>
        <button
          type="button"
          class="hud-btn"
          :disabled="isEmergencyLocked"
          @click="setAllLights(false)"
        >
          全屋全关
        </button>
        <button
          type="button"
          class="hud-btn is-primary"
          :disabled="isEmergencyLocked"
          @click="restoreAutoLighting()"
        >
          智能自动
        </button>
      </div>

      <div class="hud-btn-grid-3">
        <button
          v-for="mirror in VILLA_MIRROR_LIGHTS"
          :key="mirror.key"
          type="button"
          class="hud-chip-btn"
          :class="{ 'is-active': Boolean(devices.running[mirror.key]) }"
          :aria-pressed="Boolean(devices.running[mirror.key])"
          @click="toggleMirrorLight(mirror.key)"
        >
          {{ mirror.label }}
        </button>
      </div>
    </div>

    <section class="hud-section">
      <div class="hud-section-head">家庭提醒与晾晒</div>
      <div class="hud-btn-grid-2">
        <button
          type="button"
          class="hud-btn is-primary"
          :disabled="devices.meal"
          @click="devices.meal = true"
        >
          {{ devices.meal ? '已通知全屋' : '通知开饭' }}
        </button>
        <button
          type="button"
          class="hud-btn"
          :aria-pressed="devices.muted"
          @click="devices.muted = !devices.muted"
        >
          {{ devices.muted ? '开启铃声' : '静音提醒' }}
        </button>
      </div>
      <div class="hud-btn-grid-2">
        <button
          v-for="(label, i) in ['庭院', '西阳台', '南阳台', '屋顶']"
          :key="label"
          type="button"
          class="hud-btn"
          :aria-pressed="!!devices.open['Drying_' + (i + 1)]"
          @click="
            devices.open['Drying_' + (i + 1)] =
              !devices.open['Drying_' + (i + 1)]
          "
        >
          {{ label }} ·
          {{ devices.open['Drying_' + (i + 1)] ? '收起' : '展开' }}晾衣架
        </button>
      </div>
    </section>

    <div class="hud-section">
      <div class="hud-section-head">
        <span>客厅主灯色温与遮阳暖通</span>
      </div>

      <div class="hud-toggle-row">
        <span>
          客厅智能照明 ·
          {{
            store.smart.sceneMode === 'emergency'
              ? '应急'
              : store.smart.livingManual
                ? '手动'
                : '自动'
          }}
        </span>
        <button
          type="button"
          class="hud-switch"
          :class="{ 'is-on': store.smart.livingLightOn }"
          role="switch"
          :aria-checked="store.smart.livingLightOn"
          aria-label="客厅智能照明开关"
          :disabled="isEmergencyLocked"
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
              （开客厅灯生效）
            </em>
          </span>
          <span>{{ store.smart.lightColorTemp }} K</span>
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
        <div class="hud-btn-grid-3">
          <button
            v-for="preset in quickColorTemps"
            :key="preset.kelvin"
            type="button"
            class="hud-chip-btn"
            :class="{
              'is-active': store.smart.lightColorTemp === preset.kelvin,
            }"
            @click="store.setLightColorTemp(preset.kelvin)"
          >
            {{ preset.label }}
          </button>
        </div>
        <div class="hud-range-meta">
          <span>{{ lightColorMeta.hex }}</span>
          <span>线性 {{ lightColorMeta.linearText }}</span>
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
        <div class="hud-switch-group">
          <span
            class="hud-switch-state"
            :class="{ 'is-on': store.smart.acRunning }"
          >
            {{ store.smart.acRunning ? '运行中' : '已关闭' }}
          </span>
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
    </div>

    <div class="hud-section">
      <div class="hud-section-head">
        <span>真人角色联动状态</span>
        <span class="hud-badge">{{
          store.character.patrolEnabled ? '巡游开启' : '巡游暂停'
        }}</span>
      </div>
      <div class="character-line">
        {{
          CHARACTER_ACTION_LABELS[
            devices.manualAction ?? store.character.currentAction
          ]
        }}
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
