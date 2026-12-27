<script setup lang="ts">
import { computed, inject } from 'vue';
import { useVillaDevices } from '@/modules/interaction/VillaDevices';
import { mapViewer } from '@/modules/interaction/villaFloors';
import { useHouseStore } from '@/store/useHouseStore';
import { FIRE_LOCATION_LABELS } from '@/ui/labels';

const devices = useVillaDevices();
const store = useHouseStore();
const viewer = inject(mapViewer, () => null);
const fireRoom = computed(() => FIRE_LOCATION_LABELS[store.safety.fireLocation ?? 'kitchen']);
const rescue = { idle: '一键呼叫救援', calling: '呼叫中…', dispatched: '救援已派发' } as const;

function locate(site: 'fall' | 'fire') {
  const kitchen = site === 'fire' && store.safety.fireLocation === 'kitchen';
  const v = viewer();
  if (v?.modelRoot) v.inspectSite(site === 'fall' ? 'fall' : kitchen ? 'fireKitchen' : 'fireLiving');
  else store.setActivePresetCamera(kitchen ? 'kitchen' : 'living');
}

function extinguish() {
  if (devices.sprinkling || !store.safety.fireAlarmActive) return;
  // The scene owns completion, even when the user switches tabs during the spray.
  const event = new CustomEvent('good-house:extinguish-fire', { cancelable: true });
  if (window.dispatchEvent(event)) store.clearFireAlarm();
}
</script>

<template>
  <div class="safety-panel">
    <section class="hud-section">
      <div class="hud-section-head">
        <span>模拟警情</span>
        <span class="hud-badge" :class="store.hasActiveAlert ? 'is-danger' : 'is-ok'">
          {{ store.hasActiveAlert ? '正在告警' : '监测正常' }} · {{ store.scores.safety }} 分
        </span>
      </div>
      <div class="hud-btn-grid-2">
        <button v-for="zone in (['kitchen','living'] as const)" :key="zone" type="button"
          class="hud-btn" :class="{ 'is-danger': store.safety.fireLocation === zone }"
          :disabled="devices.sprinkling || store.safety.fireLocation === zone" @click="store.triggerFire(zone)">
          触发{{ FIRE_LOCATION_LABELS[zone] }}火灾
        </button>
      </div>
      <button type="button" class="hud-btn" :disabled="store.safety.fallDetected" @click="store.triggerFallDetection()">
        {{ store.safety.fallDetected ? '已检测到老人跌倒' : '模拟老人跌倒' }}
      </button>
    </section>

    <section class="hud-section">
      <div class="hud-section-head">
        <span>呼叫与联动</span>
        <span class="hud-badge" :class="{ 'is-ok': devices.emergencyLinked }">
          {{ devices.emergencyLinked ? '已联动' : store.hasActiveAlert ? '待联动' : '待命' }}
        </span>
      </div>
      <div class="hud-btn-grid-2">
        <button type="button" class="hud-btn is-warn"
          :disabled="!store.hasActiveAlert || store.safety.emergencyCallStatus !== 'idle'"
          @click="store.triggerEmergencyCall()">
          {{ rescue[store.safety.emergencyCallStatus] }}
        </button>
        <button type="button" class="hud-btn" :disabled="!store.hasActiveAlert || devices.emergencyLinked"
          @click="devices.linkEmergency()">
          {{ devices.emergencyLinked ? '应急已联动' : '应急联动' }}
        </button>
      </div>
      <small>{{ devices.emergencyLinked ? '入户门已开启，应急照明已开启' : '应急联动将打开入户门和应急照明' }}</small>
    </section>

    <section class="hud-section">
      <div class="hud-section-head">
        <span>现场处置</span>
        <span v-if="!store.hasActiveAlert" class="hud-badge is-ok">暂无警情</span>
      </div>
      <div v-if="store.safety.fireAlarmActive" class="hud-btn-grid-2">
        <button type="button" class="hud-btn" @click="locate('fire')">定位{{ fireRoom }}火情</button>
        <button type="button" class="hud-btn is-primary" :disabled="devices.sprinkling" @click="extinguish">
          {{ devices.sprinkling ? '喷淋灭火中…' : '启动喷淋灭火' }}
        </button>
      </div>
      <div v-if="store.safety.fallDetected" class="hud-btn-grid-2">
        <button type="button" class="hud-btn" @click="locate('fall')">定位跌倒位置</button>
        <button type="button" class="hud-btn is-primary" @click="store.clearFallDetection()">恢复站立状态</button>
      </div>
      <small v-if="!store.hasActiveAlert">触发警情后，可在这里定位和处置。</small>
    </section>
    <button type="button" class="hud-btn hud-btn-reset" @click="store.resetSafety()">重置安全演示</button>
  </div>
</template>

<style scoped>
.safety-panel { display:flex; flex-direction:column; gap:8px; }
small { font-size:11px; color:var(--hud-text-muted); }
</style>
