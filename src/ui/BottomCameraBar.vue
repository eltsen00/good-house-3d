<script setup lang="ts">
import { useHouseStore } from '@/store/useHouseStore';
import { PRESET_CAMERAS } from '@/ui/labels';

const store = useHouseStore();
</script>

<template>
  <nav
    class="hud-bottom-bar hud-surface hud-interactive"
    aria-label="预设视角与全局重置"
  >
    <button
      v-for="cam in PRESET_CAMERAS"
      :key="cam.id"
      type="button"
      class="hud-btn"
      :class="{ 'is-primary': store.activePresetCamera === cam.id }"
      @click="store.setActivePresetCamera(cam.id)"
    >
      {{ cam.label }}
    </button>

    <span class="hud-divider-v" aria-hidden="true" />

    <button
      type="button"
      class="hud-btn is-warn"
      @click="store.resetAll()"
    >
      一键重置
    </button>
  </nav>
</template>
