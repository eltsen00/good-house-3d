<script setup lang="ts">
import { computed, ref } from 'vue';
import { useVillaDevices } from '@/modules/interaction/VillaDevices';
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
import {
  isVillaLightOn,
  VILLA_FLOOR_TABS,
  VILLA_LIGHT_CONTROLS,
  type VillaFloorId,
  type VillaLightControlItem,
} from '@/ui/villaControlCatalog';

const devices = useVillaDevices();
const store = useHouseStore();

const activeFloor = ref<VillaFloorId>('1F');
const physicalGradient = getColorTempGradientCss(9);

const quickColorTemps: ReadonlyArray<{ label: string; kelvin: number }> = [
  { label: '2700K 暖光', kelvin: 2700 },
  { label: '4000K 中性', kelvin: 4000 },
  { label: '6000K 冷白', kelvin: 6000 },
];

const isEmergencyLocked = computed<boolean>(
  () => store.smart.sceneMode === 'emergency',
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

const activeLightCount = computed<number>(() =>
  VILLA_LIGHT_CONTROLS.reduce(
    (count, item) =>
      count + (isVillaLightOn(item, devices, store.$state) ? 1 : 0),
    0,
  ),
);

const floorActiveCounts = computed<Record<VillaFloorId, number>>(() => {
  const counts: Record<VillaFloorId, number> = { '1F': 0, '2F': 0, '3F': 0 };
  for (const item of VILLA_LIGHT_CONTROLS) {
    if (isVillaLightOn(item, devices, store.$state)) {
      counts[item.floor] += 1;
    }
  }
  return counts;
});

const currentFloorLights = computed<readonly VillaLightControlItem[]>(() =>
  VILLA_LIGHT_CONTROLS.filter((item) => item.floor === activeFloor.value),
);

function getLightModeTag(item: VillaLightControlItem): string {
  const on = isVillaLightOn(item, devices, store.$state);
  if (item.kind === 'roomLight') {
    if (isEmergencyLocked.value) {
      return '应急';
    }
    const mode = devices.lamps[item.key] == null ? '自动' : '手动';
    return `${on ? '开' : '关'}·${mode}`;
  }
  return on ? '已开启' : '已关闭';
}

function toggleLightItem(item: VillaLightControlItem): void {
  if (item.kind === 'living') {
    store.toggleLivingLight();
    return;
  }
  if (item.kind === 'mirror') {
    devices.running[item.key] = !devices.running[item.key];
    return;
  }
  if (isEmergencyLocked.value) {
    return;
  }
  devices.lamps[item.key] = !isVillaLightOn(item, devices, store.$state);
}

function setAllLights(on: boolean): void {
  store.setLivingLightOn(on);
  for (const item of VILLA_LIGHT_CONTROLS) {
    if (item.kind === 'roomLight' && !isEmergencyLocked.value) {
      devices.lamps[item.key] = on;
    } else if (item.kind === 'mirror') {
      devices.running[item.key] = on;
    }
  }
}

function restoreAutoLighting(): void {
  for (const item of VILLA_LIGHT_CONTROLS) {
    if (item.kind === 'roomLight') {
      delete devices.lamps[item.key];
    } else if (item.kind === 'mirror') {
      devices.running[item.key] = false;
    }
  }
  const autoLivingOn =
    store.smart.sceneMode === 'emergency' ||
    (store.smart.sceneMode === 'home' && store.sunGeometry.irradianceWm2 < 260);
  store.setLivingLightOn(autoLivingOn);
}

function handleColorTempInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  store.setLightColorTemp(Number(target.value));
}

function handleCurtainInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  store.setCurtainOpenRatio(Number(target.value));
}

function handleResetSmart(): void {
  for (const item of VILLA_LIGHT_CONTROLS) {
    if (item.kind === 'roomLight') {
      delete devices.lamps[item.key];
    } else if (item.kind === 'mirror') {
      devices.running[item.key] = false;
    }
  }
  store.resetSmart();
}
</script>

<template>
  <div class="smart-panel">
    <div class="hud-section">
      <div class="hud-section-head">
        <span>一键多设备场景联动</span>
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

    <div class="hud-section">
      <div class="hud-section-head">
        <span>全屋三层智能照明</span>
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
          @click="restoreAutoLighting()"
        >
          智能自动
        </button>
      </div>

      <div class="hud-segmented" role="tablist" aria-label="照明楼层切换">
        <button
          v-for="floor in VILLA_FLOOR_TABS"
          :key="floor.id"
          type="button"
          role="tab"
          class="hud-segmented-btn"
          :class="{ 'is-active': activeFloor === floor.id }"
          :aria-selected="activeFloor === floor.id"
          @click="activeFloor = floor.id"
        >
          <span>{{ floor.id }}</span>
          <em class="floor-count">{{ floorActiveCounts[floor.id] }}</em>
        </button>
      </div>

      <div class="hud-device-grid">
        <button
          v-for="item in currentFloorLights"
          :key="item.key"
          type="button"
          class="hud-device-chip"
          :class="{
            'is-on': isVillaLightOn(item, devices, store.$state),
            'is-amber': isVillaLightOn(item, devices, store.$state),
          }"
          :disabled="isEmergencyLocked && item.kind === 'roomLight'"
          @click="toggleLightItem(item)"
        >
          <span class="hud-device-chip-top">
            <span class="hud-device-dot" />
            <span class="hud-device-name">{{ item.label }}</span>
          </span>
          <span class="hud-device-state">{{ getLightModeTag(item) }}</span>
        </button>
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
            客厅主灯色温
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
          aria-label="客厅主灯照明色温调节"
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
    </div>

    <div class="hud-section">
      <div class="hud-section-head">
        <span>遮阳与暖通设备</span>
      </div>

      <div class="hud-range-wrap">
        <div class="hud-range-meta">
          <span>1F 客厅电动窗帘</span>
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
          <span class="hud-switch-state" :class="{ 'is-on': store.smart.acRunning }">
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
      @click="handleResetSmart()"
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

.floor-count {
  font-style: normal;
  font-size: 9px;
  padding: 0 5px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.55);
  color: var(--hud-text-muted);
  font-variant-numeric: tabular-nums;
}

.hud-segmented-btn.is-active .floor-count {
  background: rgba(56, 189, 248, 0.25);
  color: #e0f2fe;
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
