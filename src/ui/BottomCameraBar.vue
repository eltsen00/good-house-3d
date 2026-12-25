<script setup lang="ts">
import { useVillaDevices } from '@/modules/interaction/VillaDevices';
import HudIcon from './HudIcon.vue';
import { useHouseStore } from '@/store/useHouseStore';
import type { PresetCameraId } from '@/types/houseState';
import { PRESET_CAMERAS } from '@/ui/labels';

const store = useHouseStore();
const devices = useVillaDevices();

function releaseFocus(event: MouseEvent): void {
  const button = event.currentTarget as HTMLButtonElement | null;
  button?.blur();
}

function selectCamera(cameraId: PresetCameraId, event: MouseEvent): void {
  store.setActivePresetCamera(cameraId);
  releaseFocus(event);
}

function handleResetAll(event: MouseEvent): void {
  devices.resetVilla();
  store.resetAll();
  releaseFocus(event);
}
</script>

<template>
  <nav
    class="hud-bottom-bar hud-surface hud-interactive"
    aria-label="预设视角与全局重置"
  >
    <HudIcon name="camera"/>
    <button
      v-for="cam in PRESET_CAMERAS"
      :key="cam.id"
      type="button"
      class="hud-btn"
      :class="{ 'is-primary': store.activePresetCamera === cam.id }"
      @click="selectCamera(cam.id, $event)"
    >
      {{ cam.label }}
    </button>

    <span class="hud-divider-v" aria-hidden="true" />

    <button
      type="button"
      class="hud-btn is-warn"
      @click="handleResetAll($event)"
    >
      <HudIcon name="reset" :size="14"/>一键重置
    </button>
  </nav>
</template>
