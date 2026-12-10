<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useHouseStore } from '@/store/useHouseStore';
import AlertLocationPopup from '@/ui/AlertLocationPopup.vue';
import BottomCameraBar from '@/ui/BottomCameraBar.vue';
import HouseMinimapCanvas from '@/ui/HouseMinimapCanvas.vue';
import LeftControlDock from '@/ui/LeftControlDock.vue';
import RightDataDock from '@/ui/RightDataDock.vue';
import SelectedObjectCard from '@/ui/SelectedObjectCard.vue';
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
const leftCollapsed = ref<boolean>(false);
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
    leftCollapsed.value = false;
  },
);

function handleOverlayClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  const button = target?.closest('button');
  if (button instanceof HTMLButtonElement) {
    button.blur();
  }
}

function toggleLeft(): void {
  leftCollapsed.value = !leftCollapsed.value;
}

function toggleRight(): void {
  rightCollapsed.value = !rightCollapsed.value;
}
</script>

<template>
  <div class="app-shell">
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
    <div class="hud-overlay" @click="handleOverlayClick">
      <TopStatusBar
        :left-collapsed="leftCollapsed"
        :right-collapsed="rightCollapsed"
        @toggle-left="toggleLeft"
        @toggle-right="toggleRight"
      />

      <AlertLocationPopup />

      <LeftControlDock
        :collapsed="leftCollapsed"
        @toggle="toggleLeft"
      />

      <HouseMinimapCanvas />

      <RightDataDock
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
