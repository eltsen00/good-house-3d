<script setup lang="ts">
import MealCall from './ui/MealCall.vue';
import { nextTick, provide, computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useHouseStore } from '@/store/useHouseStore';
import type { DemoTab } from '@/types/houseState';
import AlertLocationPopup from '@/ui/AlertLocationPopup.vue';
import BottomCameraBar from '@/ui/BottomCameraBar.vue';
import { useVillaDevices } from '@/modules/interaction/VillaDevices';
import VillaMap from '@/modules/interaction/VillaMap.vue';
import LeftControlDock from '@/ui/LeftControlDock.vue';
import RightDataDock from '@/ui/RightDataDock.vue';
import SelectedObjectCard from '@/ui/SelectedObjectCard.vue';
import ThemeLayer from './ui/ThemeLayer.vue';
import HudWarmup from '@/ui/HudWarmup.vue';
import SunClock from '@/ui/SunClock.vue';
import TopStatusBar from '@/ui/TopStatusBar.vue';
import '@/ui/styles/hud.css';

const ScoreRadarChart = defineAsyncComponent(
  () => import('@/charts/ScoreRadarChart.vue'),
);
const EnvEnergyGaugeChart = defineAsyncComponent(
  () => import('@/charts/EnvEnergyGaugeChart.vue'),
);
const EnergyTrendChart = defineAsyncComponent(
  () => import('@/charts/EnergyTrendChart.vue'),
);

const store = useHouseStore();
const devices=useVillaDevices();
const focusMode = ref(false);
const clockScale = ref(1);
const leftCollapsed = ref<boolean>(false);
provide('leftVisible',computed(()=>!focusMode.value&&!leftCollapsed.value));
const mapMetric=ref('temp');
provide('mapMetric',mapMetric);
store.$onAction(({name})=>{if(name==='resetAll')mapMetric.value='temp';});
const daylightRequest=ref(0);
provide('daylightRequest',daylightRequest);
async function openDaylight(){
  leftCollapsed.value=false;
  store.setActiveTab('comfort');
  await nextTick();
  daylightRequest.value++;
}
const rightCollapsed = ref<boolean>(false);
const canvasHostRef = ref<HTMLElement | null>(null);
const hasMountedCanvas = ref<boolean>(false);

let canvasObserver: MutationObserver | null = null;

function syncCanvasPresence(): void {
  const host = canvasHostRef.value;
  hasMountedCanvas.value = host !== null && host.querySelector('canvas') !== null;
}

onMounted(() => {
  syncCanvasPresence();
  if (canvasHostRef.value !== null) {
    canvasObserver = new MutationObserver(() => {
      syncCanvasPresence();
    });
    canvasObserver.observe(canvasHostRef.value, {
      childList: true,
      subtree: true,
    });
  }
});

onBeforeUnmount(() => {
  if (canvasObserver !== null) {
    canvasObserver.disconnect();
    canvasObserver = null;
  }
});

const showStandbyPlaceholder = computed<boolean>(
  () => !hasMountedCanvas.value && store.fps <= 0,
);

watch(
  () => store.activeTab,
  () => {
    focusMode.value = false;
    leftCollapsed.value = false;
  },
);

function handleOverlayClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  const button = target?.closest('button');
  if (event.detail > 0 && button instanceof HTMLButtonElement) {
    button.blur();
    // A pointer click on a light must not strand the walker with focus on
    // document.body. Leave keyboard users, dialogs and form editing alone.
    void nextTick(resumeWalk);
  }
}

function resumeWalk(){
  if(!devices.walking || document.querySelector('dialog[open], .atlas') || document.activeElement!==document.body)return;
  canvasHostRef.value?.querySelector('canvas')?.focus({preventScroll:true});
}
function releaseSlider(event:PointerEvent){
  const input=event.target;
  if(devices.walking && ((input instanceof HTMLInputElement && input.type==='range') ||
      (input instanceof SVGSVGElement && input.matches('.dial[role="slider"]')))){
    input.blur();
    resumeWalk();
  }
}
function toggleLeft(): void {
  leftCollapsed.value = !leftCollapsed.value;
}

function selectModule(id: DemoTab): void {
  if (store.activeTab === id) toggleLeft();
  else store.setActiveTab(id);
}

function toggleRight(): void {
  rightCollapsed.value = !rightCollapsed.value;
}
</script>

<template>
  <div class="app-shell">
    <HudWarmup/>
    <MealCall/>
    <!-- Fullscreen 3D Canvas host reserved for Member A's Three.js WebGLRenderer -->
    <div
      id="good-house-canvas-container"
      ref="canvasHostRef"
      class="scene-canvas-host"
      data-scene-host="true"
    >
      <div
        v-if="showStandbyPlaceholder"
        class="scene-canvas-grid"
        aria-hidden="true"
      />
      <div
        v-if="showStandbyPlaceholder"
        class="scene-standby-hint"
        aria-live="polite"
      >
        <p class="scene-standby-title">3D 数字孪生视口容器已就绪</p>
        <p class="scene-standby-sub">
          等待 Three.js 场景引擎挂载至 #good-house-canvas-container，HUD 全程保持指针透传
        </p>
      </div>
    </div>

    <!-- Floating Digital Twin HUD Overlay (pointer-events: none; interactive cards opt in) -->
    <div class="hud-overlay" :style="{ '--clock-scale': clockScale }" @click="handleOverlayClick" @pointerup="releaseSlider">
      <ThemeLayer v-if="!focusMode"/>
      <TopStatusBar :focus-mode="focusMode" :left-collapsed="leftCollapsed"
        @focus="focusMode=!focusMode" @tab="selectModule"/>
      <SunClock @scale-change="clockScale = $event"/>

      <AlertLocationPopup />

      <LeftControlDock v-show="!focusMode && !leftCollapsed"
        @toggle="toggleLeft"
      />

      <div v-show="!focusMode"><VillaMap @environment="openDaylight"/></div>

      <RightDataDock v-show="!focusMode"
        :collapsed="rightCollapsed"
        @toggle="toggleRight"
      >
        <template #radar>
          <ScoreRadarChart />
        </template>
        <template #gauge>
          <EnvEnergyGaugeChart />
        </template>
        <template #trend>
          <EnergyTrendChart />
        </template>
      </RightDataDock>

      <SelectedObjectCard />

      <BottomCameraBar />
    </div>
  </div>
</template>
