<script setup lang="ts">
import { computed, type Component } from 'vue';
import { useHouseStore } from '@/store/useHouseStore';
import type { DemoTab } from '@/types/houseState';
import { DEMO_TABS } from '@/ui/labels';
import ComfortPanel from '@/ui/panels/ComfortPanel.vue';
import GreenPanel from '@/ui/panels/GreenPanel.vue';
import OverviewPanel from '@/ui/panels/OverviewPanel.vue';
import SafetyPanel from '@/ui/panels/SafetyPanel.vue';
import SmartPanel from '@/ui/panels/SmartPanel.vue';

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
    控制台 ›
  </button>

  <aside v-else class="hud-dock-left hud-surface hud-interactive">
    <div class="hud-dock-header">
      <h2 class="hud-dock-title">数字孪生演示控制台</h2>
      <button type="button" class="hud-icon-btn" @click="emit('toggle')">
        收起
      </button>
    </div>

    <nav class="hud-tab-strip" aria-label="演示功能模块切换">
      <button
        v-for="tab in DEMO_TABS"
        :key="tab.id"
        type="button"
        class="hud-tab-btn"
        :class="{ 'is-active': store.activeTab === tab.id }"
        @click="store.setActiveTab(tab.id)"
      >
        {{ tab.label }}
        <span
          v-if="tab.id === 'safety' && store.hasActiveAlert"
          class="hud-tab-dot"
        />
      </button>
    </nav>

    <div class="hud-dock-body">
      <component :is="activePanel" />
    </div>
  </aside>
</template>
