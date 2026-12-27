<script setup lang="ts">
import { useHouseStore } from '@/store/useHouseStore';
import type { DemoTab } from '@/types/houseState';
import { DEMO_TABS } from './labels';
import HudIcon from './HudIcon.vue';

defineProps<{ focusMode: boolean; leftCollapsed: boolean }>();
defineEmits<{ focus: []; tab: [id: DemoTab] }>();
const store = useHouseStore();
</script>

<template>
  <!-- Top-left floating brand pill -->
  <header class="brand-pill hud-surface hud-interactive">
    <span class="brand-badge" aria-hidden="true">
      <svg width="25" height="25" viewBox="0 0 32 32" fill="none">
        <path
          d="M2.8 14.1C8 14 12.4 4.4 17.3 5.6C21.7 6.6 21.8 12 29.1 12.3M7 16.8V22.3Q7 26.4 11.2 26.4H14V21Q14 18.1 16.7 18.1T19.4 21V26C23.5 25.7 25.2 23.9 25.2 20.1V16.3"
          stroke="currentColor" stroke-width="2.65" stroke-linecap="round" stroke-linejoin="round"
        />
        <circle cx="24.9" cy="5.6" r="2.25" fill="#ffdb98" />
      </svg>
    </span>
    <h1 class="brand-title">
      好房子<span class="brand-sep" aria-hidden="true" /><span class="brand-sub">三维可视化系统</span>
    </h1>
  </header>

  <!-- Left vertical floating navigation rail -->
  <nav
    v-show="!focusMode"
    class="nav-rail hud-surface hud-interactive"
    aria-label="演示功能模块切换"
  >
    <button
      v-for="tab in DEMO_TABS"
      :key="tab.id"
      type="button"
      class="nav-rail-btn"
      :class="{ 'is-active': !leftCollapsed && store.activeTab === tab.id }"
      aria-controls="left-control-dock"
      :aria-expanded="!leftCollapsed && store.activeTab === tab.id"
      @click="$emit('tab', tab.id)"
    >
      <HudIcon :name="tab.id" :size="18" />
      <span>{{ tab.label }}</span>
      <span v-if="tab.id === 'safety' && store.hasActiveAlert" class="hud-tab-dot" />
    </button>
  </nav>

  <!-- Floating focus-mode toggle pill -->
  <button
    type="button"
    class="focus-pill hud-surface hud-interactive"
    :class="{ 'is-focused': focusMode }"
    :title="focusMode ? '还原两侧面板' : '隐藏面板专注浏览三维别墅'"
    :aria-pressed="focusMode"
    @click="$emit('focus')"
  >
    <HudIcon :name="focusMode ? 'show' : 'hide'" :size="15" />
    <span>{{ focusMode ? '还原界面' : '专注模式' }}</span>
  </button>
</template>

<style scoped>
.brand-pill {
  position: fixed;
  top: var(--hud-gap);
  left: var(--hud-gap);
  height: 50px;
  padding: 6px 18px 6px 7px;
  border-radius: var(--hud-pill);
  display: inline-flex;
  align-items: center;
  gap: 10px;
  z-index: 5;
}

.brand-badge {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--accent-terracotta);
  color: #fffdf9;
  box-shadow: 0 4px 12px rgba(184, 83, 47, 0.34);
  flex-shrink: 0;
}

.brand-title {
  margin: 0;
  display: inline-flex;
  align-items: center;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--hud-text);
  white-space: nowrap;
}

.brand-sep {
  display: inline-block;
  width: 1px;
  height: 14px;
  margin: 0 10px;
  background: rgba(124, 98, 76, 0.24);
}

.brand-sub {
  font-size: 12px;
  font-weight: 500;
  color: var(--hud-text-muted);
  letter-spacing: 0.04em;
}

.nav-rail {
  position: fixed;
  top: var(--dock-y);
  left: var(--hud-gap);
  width: var(--rail-width);
  padding: 7px 6px;
  border-radius: var(--hud-pill);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  z-index: 4;
}

.nav-rail-btn {
  position: relative;
  width: 100%;
  min-height: 54px;
  padding: 6px 2px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--hud-text-muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
}

.nav-rail-btn:hover {
  color: var(--hud-text);
  background: rgba(124, 98, 76, 0.09);
}

.nav-rail-btn.is-active {
  background: var(--accent-terracotta);
  color: #fffdf9;
  box-shadow: 0 6px 16px rgba(184, 83, 47, 0.34);
}

.focus-pill {
  position: fixed;
  left: var(--hud-gap);
  bottom: 224px;
  height: 38px;
  padding: 0 15px;
  border-radius: var(--hud-pill);
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  color: var(--hud-text);
  cursor: pointer;
  z-index: 4;
  transition: background 0.16s ease, color 0.16s ease, transform 0.14s ease;
}

.focus-pill:hover {
  background: var(--hud-bg-elevated);
  color: var(--accent-terracotta);
  transform: translateY(-1px);
}

.focus-pill.is-focused {
  top: var(--dock-y);
  bottom: auto;
  background: var(--accent-espresso);
  border-color: var(--accent-espresso);
  color: #fffdf9;
}

@media (max-width: 1500px) {
  .brand-pill {
    height: 46px;
    padding: 5px 14px 5px 6px;
  }
  .brand-badge {
    width: 34px;
    height: 34px;
  }
  .nav-rail-btn {
    min-height: 48px;
    font-size: 10px;
  }
}

@media (max-width: 910px) {
  .brand-sub,
  .brand-sep {
    display: none;
  }
  .focus-pill {
    bottom: 204px;
  }
}
</style>
