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
    <HudIcon name="camera" :size="16" />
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

    <button
      type="button"
      class="hud-btn is-reset-icon"
      title="一键重置全部演示状态"
      aria-label="一键重置"
      @click="handleResetAll($event)"
    >
      <HudIcon name="reset" :size="15" />
    </button>
  </nav>
</template>
