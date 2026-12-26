<script setup lang="ts">
import { computed, type Component } from 'vue';
import { useHouseStore } from '@/store/useHouseStore';
import type { DemoTab } from '@/types/houseState';
import HudIcon from './HudIcon.vue';
import ComfortPanel from '@/ui/panels/ComfortPanel.vue';
import GreenPanel from '@/ui/panels/GreenPanel.vue';
import OverviewPanel from '@/ui/panels/OverviewPanel.vue';
import SafetyPanel from '@/ui/panels/SafetyPanel.vue';
import SmartPanel from '@/ui/panels/SmartPanel.vue';

const titles: Record<DemoTab, string> = {
  overview: '住宅概览',
  safety: '安全防护',
  comfort: '健康舒适',
  green: '绿色低碳',
  smart: '智慧联动',
};

defineProps<{
  collapsed: boolean;
}>();

const emit = defineEmits<{
  toggle: [];
}>();

const store = useHouseStore();

const panelMap: Record<DemoTab, Component> = {
  overview: OverviewPanel,
  safety: SafetyPanel,
  comfort: ComfortPanel,
  green: GreenPanel,
  smart: SmartPanel,
};

const activePanel = computed<Component>(() => panelMap[store.activeTab]);
</script>

<template>
  <button
    v-if="collapsed"
    type="button"
    class="hud-dock-collapsed-btn is-left hud-surface hud-interactive"
    @click="emit('toggle')"
  >
    {{ titles[store.activeTab] }} ›
  </button>

  <aside v-else class="hud-dock-left hud-surface hud-interactive">
    <div class="hud-dock-header">
      <h2 class="hud-dock-title">
        {{ titles[store.activeTab] }}
      </h2>
      <button
        type="button"
        class="hud-icon-btn"
        aria-label="收起控制"
        @click="emit('toggle')"
      >
        <HudIcon name="left" :size="15" />
      </button>
    </div>

    <div class="hud-dock-body">
      <component :is="activePanel" />
    </div>
  </aside>
</template>
