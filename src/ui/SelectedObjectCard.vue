<script setup lang="ts">
import { computed } from 'vue';
import { useHouseStore } from '@/store/useHouseStore';
import type { DemoTab } from '@/types/houseState';
import {
  CHARACTER_ACTION_LABELS,
  FIRE_LOCATION_LABELS,
  resolveRoomLabel,
} from '@/ui/labels';

const store = useHouseStore();

interface ObjectInspectorMeta {
  title: string;
  category: string;
  targetTab: DemoTab;
  statusText: string;
  actionLabel?: string;
  onAction?: () => void;
}

const objectMeta = computed<ObjectInspectorMeta | null>(() => {
  const name = store.selectedObjectName;
  if (!name) {
    return null;
  }

  const room = resolveRoomLabel(name);

  if (name.startsWith('Window_')) {
    return {
      title: `${room}外窗`,
      category: '建筑门窗 · 舒适系统',
      targetTab: 'comfort',
      statusText: `${store.comfort.windowOpen ? '已开启通风' : '已关闭'} · ${
        store.comfort.ecoWindowEnabled ? '节能隔音窗' : '普通窗'
      } (${store.comfort.noiseDb} dB)`,
      actionLabel: store.comfort.windowOpen ? '关闭窗户' : '开窗通风',
      onAction: () => store.toggleWindowOpen(),
    };
  }

  if (name.startsWith('Door_')) {
    return {
      title: name === 'Door_Entrance' ? '入户门' : `${room}房门`,
      category: '建筑主体结构',
      targetTab: 'overview',
      statusText: `安防状态：${store.hasActiveAlert ? '应急通道解锁' : '正常门禁值守'}`,
    };
  }

  if (name.startsWith('Light_')) {
    return {
      title: `${room}照明`,
      category: '智慧照明设备',
      targetTab: 'smart',
      statusText: `${store.smart.livingLightOn ? '已开启' : '已关闭'} · ${store.smart.lightColorTemp} K`,
      actionLabel: store.smart.livingLightOn ? '关闭照明' : '开启照明',
      onAction: () => store.toggleLivingLight(),
    };
  }

  if (name.startsWith('Curtain_')) {
    return {
      title: `${room}电动窗帘`,
      category: '智慧遮阳设备',
      targetTab: 'smart',
      statusText: `当前开合度 ${Math.round(store.smart.curtainOpenRatio * 100)}%`,
      actionLabel: store.smart.curtainOpenRatio > 0.5 ? '拉合窗帘' : '拉开窗帘',
      onAction: () =>
        store.setCurtainOpenRatio(store.smart.curtainOpenRatio > 0.5 ? 0.1 : 0.85),
    };
  }

  if (name.startsWith('AC_')) {
    return {
      title: `${room}变频空调`,
      category: '温控与新风设备',
      targetTab: 'smart',
      statusText: `${store.smart.acRunning ? '制冷运行中' : '已待机'} · 室内 ${store.comfort.indoorTemp} °C`,
      actionLabel: store.smart.acRunning ? '关闭空调' : '开启空调',
      onAction: () => store.toggleAcRunning(),
    };
  }

  if (name.startsWith('Sensor_') || name.startsWith('Alarm_')) {
    const fireRoom = FIRE_LOCATION_LABELS[store.safety.fireLocation ?? 'kitchen'];
    return {
      title: name.startsWith('Sensor_Fire')
        ? `${room}烟感报警器`
        : `${room}声光报警器`,
      category: '安防物联网设备',
      targetTab: 'safety',
      statusText: store.safety.fireAlarmActive
        ? `告警激活（${fireRoom}）`
        : '实时在线监测中',
    };
  }

  if (name.startsWith('SolarPanel_') || name.startsWith('Battery_')) {
    return {
      title: name.startsWith('Battery_') ? '户用储能箱' : `${room}光伏阵列`,
      category: '绿色能源设施',
      targetTab: 'green',
      statusText: `${store.green.solarEnabled ? '发电中' : '已停机'} · 实时 ${store.green.solarPowerKw} kW`,
      actionLabel: store.green.solarEnabled ? '关闭光伏' : '开启光伏',
      onAction: () => store.toggleSolarEnabled(),
    };
  }

  if (name.startsWith('RainPipe_')) {
    return {
      title: `${room}雨水回用管道`,
      category: '绿色水循环设施',
      targetTab: 'green',
      statusText: `${store.green.rainwaterRecycleActive ? '回用运行中' : '未启用'} · 节水 ${store.green.waterSavedLiters} L`,
      actionLabel: store.green.rainwaterRecycleActive ? '停止回用' : '启动回用',
      onAction: () => store.toggleRainwaterRecycleActive(),
    };
  }

  if (name === 'Character_Resident') {
    return {
      title: '居家居民（真人模型）',
      category: 'Mixamo 骨骼角色',
      targetTab: 'safety',
      statusText: CHARACTER_ACTION_LABELS[store.character.currentAction],
    };
  }

  return {
    title: name,
    category: '场景交互节点',
    targetTab: 'overview',
    statusText: '已由 3D 射线拾取选中',
  };
});
</script>

<template>
  <section
    v-if="objectMeta && store.selectedObjectName"
    class="hud-selected-card hud-surface hud-interactive"
    aria-label="选中物体属性卡"
  >
    <div class="hud-section-head">
      <span>{{ objectMeta.title }}</span>
      <button
        type="button"
        class="hud-icon-btn"
        @click="store.setSelectedObject(null)"
      >
        关闭
      </button>
    </div>
    <div class="inspector-meta">
      <span class="hud-badge">{{ objectMeta.category }}</span>
      <span class="inspector-id">{{ store.selectedObjectName }}</span>
    </div>
    <div class="inspector-status">{{ objectMeta.statusText }}</div>
    <div class="hud-btn-row">
      <button
        v-if="objectMeta.actionLabel && objectMeta.onAction"
        type="button"
        class="hud-btn is-primary"
        style="flex: 1"
        @click="objectMeta.onAction()"
      >
        {{ objectMeta.actionLabel }}
      </button>
      <button
        type="button"
        class="hud-btn"
        @click="store.setActiveTab(objectMeta.targetTab)"
      >
        进入面板
      </button>
    </div>
  </section>
</template>

<style scoped>
.inspector-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.inspector-id {
  font-size: 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: var(--hud-text-dim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.inspector-status {
  font-size: 11px;
  line-height: 1.45;
  color: var(--hud-text);
}
</style>
