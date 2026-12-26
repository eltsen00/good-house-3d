<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useVillaDevices } from '@/modules/interaction/VillaDevices';
import { useHouseStore } from '@/store/useHouseStore';
import {
  CHARACTER_ACTION_LABELS,
  EMERGENCY_CALL_STATUS_LABELS,
  FIRE_LOCATION_LABELS,
  getScoreBadgeClass,
} from '@/ui/labels';

const devices = useVillaDevices();
const store = useHouseStore();
const extinguishing = ref<boolean>(false);
let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

function clearFallback(): void {
  if (fallbackTimer !== null) {
    clearTimeout(fallbackTimer);
    fallbackTimer = null;
  }
}

watch(
  () => store.safety.fireAlarmActive,
  (active) => {
    if (!active) {
      extinguishing.value = false;
      clearFallback();
    }
  },
);

onBeforeUnmount(clearFallback);

function handleSprinklerExtinguish(): void {
  if (!store.safety.fireAlarmActive || extinguishing.value) {
    return;
  }
  extinguishing.value = true;
  window.dispatchEvent(new CustomEvent('good-house:extinguish-fire'));
  clearFallback();
  // Fallback guard in case 3D scene has not mounted yet
  fallbackTimer = setTimeout(() => {
    fallbackTimer = null;
    if (store.safety.fireAlarmActive) {
      store.clearFireAlarm();
    }
    extinguishing.value = false;
  }, 2400);
}

function handleEmergencyLinkage(): void {
  devices.blocked.Entry_Door = false;
  devices.open.Entry_Door = true;
  store.applySceneMode('emergency');
}

const callStatusText = computed<string>(() => {
  switch (store.safety.emergencyCallStatus) {
    case 'idle':
      return store.hasActiveAlert
        ? '已检测到异常，请立即呼叫物业与社区救援'
        : '待命（未触发异常告警）';
    case 'calling':
      return '正在连线物业与社区救援...';
    case 'dispatched':
      return store.safety.fireAlarmActive
        ? '救援队已派发（请启动喷淋灭火并沿绿线疏散）'
        : '救援已派发（联动通道已开启）';
  }
});

const callBadgeClass = computed<string>(() => {
  switch (store.safety.emergencyCallStatus) {
    case 'idle':
      return '';
    case 'calling':
      return 'is-warn';
    case 'dispatched':
      return 'is-ok';
  }
});

const callButtonText = computed<string>(() => {
  if (!store.hasActiveAlert) {
    return '暂无告警';
  }
  switch (store.safety.emergencyCallStatus) {
    case 'idle':
      return '一键呼叫救援';
    case 'calling':
      return '呼叫接通中...';
    case 'dispatched':
      return '救援已派发';
  }
});
</script>

<template>
  <div class="safety-panel">
    <div class="hud-section">
      <div class="hud-section-head">
        <span>火灾报警演示</span>
        <span
          class="hud-badge"
          :class="
            store.safety.fireAlarmActive
              ? 'is-danger'
              : getScoreBadgeClass(store.scores.safety)
          "
        >
          {{
            extinguishing
              ? '喷淋灭火中'
              : store.safety.fireAlarmActive
                ? `${FIRE_LOCATION_LABELS[store.safety.fireLocation ?? 'kitchen']}火情告警`
                : `消防正常 · ${store.scores.safety} 分`
          }}
        </span>
      </div>
      <div class="hud-btn-grid-2">
        <button
          type="button"
          class="hud-btn"
          :class="{
            'is-danger':
              store.safety.fireAlarmActive &&
              store.safety.fireLocation === 'kitchen',
          }"
          @click="store.triggerFire('kitchen')"
        >
          触发厨房火灾
        </button>
        <button
          type="button"
          class="hud-btn"
          :class="{
            'is-danger':
              store.safety.fireAlarmActive &&
              store.safety.fireLocation === 'living',
          }"
          @click="store.triggerFire('living')"
        >
          触发客厅火灾
        </button>
      </div>
      <button
        type="button"
        class="hud-btn"
        :class="{ 'is-primary': store.safety.fireAlarmActive && !extinguishing }"
        :disabled="!store.safety.fireAlarmActive || extinguishing"
        @click="handleSprinklerExtinguish()"
      >
        {{ extinguishing ? '喷淋水雾灭火中...' : '启动喷淋灭火' }}
      </button>
    </div>

    <div class="hud-section">
      <div class="hud-section-head">
        <span>老人跌倒检测</span>
        <span
          class="hud-badge"
          :class="store.safety.fallDetected ? 'is-danger' : 'is-ok'"
        >
          {{ store.safety.fallDetected ? '检测到跌倒' : '姿态正常' }}
        </span>
      </div>
      <div class="status-note">
        当前骨骼动作：{{
          CHARACTER_ACTION_LABELS[
            devices.manualAction ?? store.character.currentAction
          ]
        }}
      </div>
      <div class="hud-btn-grid-2">
        <button
          type="button"
          class="hud-btn"
          :class="{ 'is-danger': store.safety.fallDetected }"
          @click="store.triggerFallDetection()"
        >
          模拟老人跌倒
        </button>
        <button
          type="button"
          class="hud-btn"
          :disabled="!store.safety.fallDetected"
          @click="store.clearFallDetection()"
        >
          恢复站立状态
        </button>
      </div>
    </div>

    <div class="hud-section">
      <div class="hud-section-head">
        <span>一键呼叫救援闭环</span>
        <span class="hud-badge" :class="callBadgeClass">
          {{ EMERGENCY_CALL_STATUS_LABELS[store.safety.emergencyCallStatus] }}
        </span>
      </div>
      <div class="status-note">{{ callStatusText }}</div>
      <div class="hud-btn-row">
        <button
          type="button"
          class="hud-btn is-warn"
          style="flex: 1"
          :disabled="
            !store.hasActiveAlert ||
            store.safety.emergencyCallStatus !== 'idle'
          "
          @click="store.triggerEmergencyCall()"
        >
          {{ callButtonText }}
        </button>
        <button
          type="button"
          class="hud-btn"
          :class="{ 'is-danger': store.smart.sceneMode === 'emergency' }"
          :disabled="
            !store.hasActiveAlert || store.smart.sceneMode === 'emergency'
          "
          @click="handleEmergencyLinkage()"
        >
          {{ store.smart.sceneMode === 'emergency' ? '应急已联动' : '应急联动' }}
        </button>
      </div>
    </div>

    <button
      type="button"
      class="hud-btn hud-btn-reset"
      @click="store.resetSafety()"
    >
      重置安全演示
    </button>
  </div>
</template>

<style scoped>
.safety-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.status-note {
  font-size: 11px;
  color: var(--hud-text-muted);
}
</style>
