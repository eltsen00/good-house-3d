<script setup lang="ts">
import { computed } from 'vue';
import { useHouseStore } from '@/store/useHouseStore';
import type { DemoTab } from '@/types/houseState';
import { getScoreBadgeClass } from '@/ui/labels';

defineProps<{
  leftCollapsed: boolean;
  rightCollapsed: boolean;
}>();

const emit = defineEmits<{
  toggleLeft: [];
  toggleRight: [];
}>();

const store = useHouseStore();

const scorePills = computed<
  ReadonlyArray<{ tab: DemoTab; label: string; score: number }>
>(() => [
  { tab: 'safety', label: '安', score: store.scores.safety },
  { tab: 'comfort', label: '舒', score: store.scores.comfort },
  { tab: 'green', label: '绿', score: store.scores.green },
  { tab: 'smart', label: '智', score: store.scores.smart },
]);
</script>

<template>
  <header class="hud-top-bar hud-surface hud-interactive">
    <div class="hud-brand">
      <span
        class="hud-status-dot"
        :class="{ 'is-alert': store.hasActiveAlert }"
        :title="store.hasActiveAlert ? '存在安全告警' : '系统运行正常'"
      />
      <h1 class="hud-title">“好房子”三维数字孪生系统</h1>
    </div>

    <div class="hud-score-cluster">
      <div
        class="hud-overall-badge"
        :class="getScoreBadgeClass(store.overallScore)"
        title="四维综合评分"
      >
        <span>综合</span>
        <strong>{{ store.overallScore }}</strong>
      </div>
      <button
        v-for="pill in scorePills"
        :key="pill.tab"
        type="button"
        class="hud-mini-pill"
        :class="[
          {
            'is-active': store.activeTab === pill.tab,
            'is-alert': pill.tab === 'safety' && store.hasActiveAlert,
          },
          getScoreBadgeClass(pill.score),
        ]"
        @click="store.setActiveTab(pill.tab)"
      >
        {{ pill.label }} {{ pill.score }}
      </button>
    </div>

    <div class="hud-top-actions">
      <span class="hud-fps-tag" :class="{ 'is-live': store.fps > 0 }">
        {{ store.fps > 0 ? `${store.fps.toFixed(1)} FPS` : '3D 待接入' }}
      </span>
      <button
        type="button"
        class="hud-icon-btn"
        @click="emit('toggleLeft')"
      >
        {{ leftCollapsed ? '展开控制' : '收起控制' }}
      </button>
      <button
        type="button"
        class="hud-icon-btn"
        @click="emit('toggleRight')"
      >
        {{ rightCollapsed ? '展开看板' : '收起看板' }}
      </button>
    </div>
  </header>
</template>

<style scoped>
.hud-overall-badge.is-warn {
  background: rgba(245, 158, 11, 0.16);
  border-color: rgba(245, 158, 11, 0.45);
  color: #fde68a;
}

.hud-overall-badge.is-danger {
  background: rgba(239, 68, 68, 0.2);
  border-color: rgba(239, 68, 68, 0.55);
  color: #fecaca;
}

.hud-mini-pill.is-warn:not(.is-active):not(.is-alert) {
  border-color: rgba(245, 158, 11, 0.35);
  color: #fde68a;
}

.hud-mini-pill.is-danger:not(.is-alert) {
  border-color: rgba(239, 68, 68, 0.58);
  background: rgba(239, 68, 68, 0.16);
  color: #fecaca;
}
</style>
