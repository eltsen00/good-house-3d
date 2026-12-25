<script setup lang="ts">
import { useHouseStore } from '@/store/useHouseStore';
import { DEMO_TABS } from './labels';
import HudIcon from './HudIcon.vue';

defineProps<{ focusMode: boolean }>();
defineEmits<{ focus: []; tab: [] }>();
const store = useHouseStore();
</script>

<template>
  <header class="hud-top-bar hud-surface hud-interactive">
    <div class="hud-brand">
      <span class="logo"><HudIcon name="brand" :size="24" /></span>
      <h1>好房子<span>三维数字孪生系统</span></h1>
    </div>
    <nav aria-label="演示功能模块切换">
      <button v-for="tab in DEMO_TABS" :key="tab.id" type="button"
        :aria-pressed="store.activeTab===tab.id" class="theme"
        @click="store.setActiveTab(tab.id); $emit('tab')">
        <HudIcon :name="tab.id" :size="17"/>{{ tab.label }}
        <span v-if="tab.id==='safety' && store.hasActiveAlert" class="hud-tab-dot"/>
      </button>
    </nav>
    <div class="metrics">
      <span class="score">综合 <strong>{{ store.overallScore }}</strong></span>
      <span class="fps"><span class="hud-status-dot" :class="{'is-alert':store.hasActiveAlert}"/>
        {{ store.fps>0? store.fps.toFixed(1)+' FPS':'加载中' }}</span>
      <button class="focus" :title="focusMode?'显示面板':'隐藏两侧面板'" :aria-pressed="focusMode" @click="$emit('focus')">
        <HudIcon :name="focusMode?'show':'hide'" :size="16"/>{{ focusMode?'还原':'专注' }}
      </button>
    </div>
  </header>
</template>

<style scoped>
.hud-top-bar { height:54px; width:auto; left:var(--hud-gap); right:var(--hud-gap); transform:none; display:grid; grid-template-columns:1fr auto 1fr; padding:0 13px; }
.logo { border-radius:9px; width:34px; height:34px; display:grid; place-items:center; color:#0d3638; background:linear-gradient(140deg,#97f7de,#46c4bc); }
h1 { font-size:17px; font-weight:720; letter-spacing:.06em; white-space:nowrap; margin:0; }
h1 span { font-weight:450; font-size:12px; margin-left:10px; color:#bad0df; letter-spacing:.06em; }
nav,.metrics,button,.fps,.score { display:flex; align-items:center; }
button { background:none; color:#becfdc; cursor:pointer; border:0; border-radius:9px; gap:7px; height:36px; font-weight:600; font-size:13px; justify-content:center; }
button:hover { color:white; background:#ffffff0d; }
nav { gap:4px; }
.theme { position:relative; min-width:clamp(76px,6.5vw,102px); }
.theme[aria-pressed=true] { background:#5ae3ca20; color:#8ff5dc; box-shadow:inset 0 0 0 1px #60e3d43d; }
.metrics { justify-self:end; gap:14px; font-size:12px; color:#bbcedd; font-variant-numeric:tabular-nums; white-space:nowrap; }
.score,.fps { gap:6px; }
.fps { font-size:11px; min-width:64px; }
.hud-status-dot { width:6px; height:6px; }
.score strong { color:#e4f5ff; font-size:18px; }
.focus { background:#ffffff0c; border:1px solid #ffffff1a; height:31px; font-size:12px; padding:0 10px; }
@media(max-width:1050px){h1 span,.score {display:none} .theme{min-width:70px} }
@media(max-width:820px){.fps,.theme svg,h1,.focus svg { display:none; } .theme { min-width:44px; } .hud-top-bar {padding:0 6px;} }
</style>
