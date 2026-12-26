<script setup lang="ts">
import { computed, inject } from 'vue';
import { mapViewer } from '@/modules/interaction/villaFloors';
import { useHouseStore } from '@/store/useHouseStore';
import type { PresetCameraId } from '@/types/houseState';
import { EMERGENCY_CALL_STATUS_LABELS, FIRE_LOCATION_LABELS } from '@/ui/labels';

const store = useHouseStore();
const viewer = inject(mapViewer, () => null);

function focusAlertSite(): void {
  const v = viewer();
  if (v?.modelRoot) {
    if (store.safety.fireAlarmActive) {
      v.inspectSite(
        store.safety.fireLocation === 'living' ? 'fireLiving' : 'fireKitchen',
      );
      return;
    }
    if (store.safety.fallDetected) {
      v.inspectSite('fall');
      return;
    }
  }
  store.setActivePresetCamera(alertSummary.value.targetCamera);
}

function triggerSprinkler(): void {
  window.dispatchEvent(new CustomEvent('good-house:extinguish-fire'));
}

const alertSummary = computed<{
  title: string;
  detail: string;
  targetCamera: PresetCameraId;
}>(() => {
  const fire = store.safety.fireAlarmActive;
  const fall = store.safety.fallDetected;
  const fireRoom =
    FIRE_LOCATION_LABELS[store.safety.fireLocation ?? 'kitchen'];

  if (fire && fall) {
    return {
      title: `复合紧急告警：${fireRoom}火警 + 客厅老人跌倒`,
      detail: '异常位置已高亮标定，请立即联动应急通道并呼叫救援',
      targetCamera: store.safety.fireLocation === 'living' ? 'living' : 'kitchen',
    };
  }
  if (fire) {
    const locationDetail =
      store.safety.fireLocation === 'living'
        ? '客厅活动区 / 烟感节点（应急疏散引导已准备）'
        : '厨房灶台 / 烟感节点（应急疏散引导已准备）';
    return {
      title: `消防紧急告警：${fireRoom}检测到烟感火情`,
      detail: `定位区域：${locationDetail}`,
      targetCamera: store.safety.fireLocation === 'living' ? 'living' : 'kitchen',
    };
  }
  return {
    title: '看护紧急告警：客厅检测到老人跌倒',
    detail: '定位区域：客厅活动区 · 居民骨骼状态已切为异常跌倒 (Fall)',
    targetCamera: 'living',
  };
});

const callButtonLabel = computed<string>(() => {
  switch (store.safety.emergencyCallStatus) {
    case 'idle':
      return '一键呼叫';
    case 'calling':
      return '呼叫接通中...';
    case 'dispatched':
      return '救援已派发';
  }
});
</script>

<template>
  <aside
    v-if="store.hasActiveAlert"
    class="hud-alert-popup hud-surface hud-interactive"
    role="alert"
    aria-live="assertive"
  >
    <div class="alert-popup-head">
      <div class="alert-popup-title-row">
        <span class="hud-status-dot is-alert" />
        <strong>{{ alertSummary.title }}</strong>
      </div>
      <span
        class="hud-badge"
        :class="
          store.safety.emergencyCallStatus === 'dispatched'
            ? 'is-ok'
            : 'is-danger'
        "
      >
        救援{{ EMERGENCY_CALL_STATUS_LABELS[store.safety.emergencyCallStatus] }}
      </span>
    </div>

    <div class="alert-popup-detail">{{ alertSummary.detail }}</div>

    <div class="hud-btn-row">
      <button
        type="button"
        class="hud-btn is-primary"
        @click="focusAlertSite()"
      >
        定位视角
      </button>
      <button
        v-if="store.safety.fireAlarmActive"
        type="button"
        class="hud-btn"
        @click="triggerSprinkler()"
      >
        喷淋灭火
      </button>
      <button
        type="button"
        class="hud-btn is-warn"
        style="flex: 1"
        :disabled="store.safety.emergencyCallStatus !== 'idle'"
        @click="store.triggerEmergencyCall()"
      >
        {{ callButtonLabel }}
      </button>
      <button
        type="button"
        class="hud-btn"
        @click="store.setActiveTab('safety')"
      >
        安全处置
      </button>
    </div>
  </aside>
</template>

<style scoped>
.alert-popup-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.alert-popup-title-row {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: #8f2218;
  min-width: 0;
}

.alert-popup-title-row strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.alert-popup-detail {
  font-size: 11px;
  line-height: 1.4;
  color: #9e3d32;
}
</style>
