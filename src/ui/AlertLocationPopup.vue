<script setup lang="ts">
import { computed } from 'vue';
import { useVillaDevices } from '@/modules/interaction/VillaDevices';
import { useHouseStore } from '@/store/useHouseStore';
import { FIRE_LOCATION_LABELS } from '@/ui/labels';

const store = useHouseStore();
const devices = useVillaDevices();
const incidents = computed(() => {
  const { fireAlarmActive, fireLocation, fallDetected } = store.safety;
  const events = [];
  if (fireAlarmActive) events.push(FIRE_LOCATION_LABELS[fireLocation ?? 'kitchen'] + '火情');
  if (fallDetected) events.push('客厅老人跌倒');
  return events.join(' · ');
});
const rescue = { idle: '待呼叫', calling: '呼叫中', dispatched: '救援已派发' } as const;
</script>

<template>
  <aside v-if="store.hasActiveAlert" class="hud-alert-popup hud-surface" role="alert" aria-atomic="true">
    <div class="alert-popup-head">
      <span class="hud-status-dot is-alert" />
      <strong>{{ incidents }}</strong>
      <span class="hud-badge" :class="store.safety.emergencyCallStatus === 'dispatched' ? 'is-ok' : 'is-danger'">
        {{ rescue[store.safety.emergencyCallStatus] }}
      </span>
    </div>
    <div class="alert-popup-detail">
      <span v-if="store.safety.fireAlarmActive">{{ devices.sprinkling ? '喷淋灭火中' : '疏散引导已开启' }}</span>
      <span v-if="store.safety.fallDetected">跌倒位置已标记</span>
      <span>{{ devices.emergencyLinked ? '应急已联动' : '待应急联动' }}</span>
    </div>
  </aside>
</template>

<style scoped>
.alert-popup-head { display:flex; align-items:center; gap:7px; font-size:13px; color:#8f2218; }
.alert-popup-head strong { flex:1; }
.alert-popup-detail { display:flex; flex-wrap:wrap; color:#8d4234; font-size:11px; line-height:1.45; padding-left:14px; }
.alert-popup-detail span + span::before { content:'·'; margin:0 6px; }
</style>
