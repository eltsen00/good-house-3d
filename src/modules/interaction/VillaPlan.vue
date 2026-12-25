<script setup lang="ts">
import { computed, useId } from 'vue';
import type { PresetCameraId } from '../../types/houseState';
import yardPhoto from './maps/yard.webp';
import { levels, type Position, type Room } from './villaFloors';

const heatId = useId() + '-heat-';
const props = defineProps<{
  index: number; mini?: boolean; position?: Position; current?: string;
  values?:import('./roomFields').Field;
  image: string; labels?: boolean; highlight?: string;
}>();
const emit = defineEmits<{ preset: [id:PresetCameraId] }>();
function shortcut(room:Room) {
  return props.mini && props.position?.mode==='orbit' ? room.preset : undefined;
}
function jump(event:MouseEvent, room:Room) {
  const id=shortcut(room);
  if (!id) return;
  event.stopPropagation();
  emit('preset',id);
}
const floor = computed(() => levels[props.index]!);
const yard = computed(() => props.current === 'yard');
const rooms = computed(() => floor.value.rooms.filter(r => r.id !== 'yard' || yard.value).reverse());
const extent = computed(() => yard.value ? 20 : 8);
const center = computed(() => yard.value ? 0 : props.index===1 || props.index===2 ? 1.4 : 0);
const view = computed(() => {
  const e = extent.value;
  const h = yard.value ? 16.5 : center.value ? 7.8 : 6.55;
  const w = props.mini ? h * 1.65 : Math.max(e,h);
  return [-w,center.value-h,2*w,2*h].join(' ');
});
const marker = computed(() => {
  const p = props.position;
  if (!p) return;
  const x = p.x, z = p.z;
  const scale = Math.max(1, Math.abs(x)/(extent.value-.6), Math.abs(z-center.value)/(yard.value?16:center.value?7:6));
  if (scale>1 && p.mode!=='orbit') return;
  return 'translate('+x/scale+' '+(center.value+(z-center.value)/scale)+') rotate('+p.angle+') scale('+(props.mini ? yard.value ? 1.6 : .87 : .54)+')';
});
</script>

<template>
  <div class="plan-layers">
  <svg :viewBox="view" role="img" :aria-label="floor.label+' '+floor.title" class="drawing">
    <image v-if="yard" :href="yardPhoto" x="-20" y="-20" width="40" height="40"/>
    <image v-else :href="image" x="-8" y="-6.6" width="16" height="16"/>
    <g v-if="mini && values">
      <g v-for="r in rooms" :key="r.id">
        <template v-if="values[r.id]">
          <defs><radialGradient :id="heatId+r.id">
            <stop class="heat" :stop-color="values[r.id]!.color" stop-opacity=".89"/>
            <stop class="heat" offset="1" :stop-color="values[r.id]!.color" stop-opacity="0"/>
          </radialGradient></defs>
          <ellipse :cx="r.point[0]" :cy="r.point[1]" :rx="(r.bounds[2]-r.bounds[0])*.66" :ry="(r.bounds[3]-r.bounds[1])*.66" :fill="'url(#'+heatId+r.id+')'"/>
        </template>
      </g>
    </g>
    <template v-for="{id,bounds:[x,z,right,bottom]} in rooms" :key="id">
      <rect v-if="highlight===id" :x="x" :y="z" :width="right-x" :height="bottom-z"
        fill="#3174a1" fill-opacity=".34" stroke="#7dd3fc" stroke-width=".048"/>
    </template>
    <g v-if="mini || labels" text-anchor="middle" fill="#f1f7fb" font-weight="600"
      :font-size="mini ? yard ? 1.62 : .95 : yard ? .86 : .41">
      <template v-for="room in rooms" :key="room.id">
        <g v-if="!mini || (room.short && (!yard || ['yard','garage','living','kitchen','senior'].includes(room.id)))"
          :transform="'translate('+room.point.join(' ')+')'">
          <rect v-if="mini" :transform="yard?'scale(1.7)':undefined" :x="-.47*room.short.length-.16" y="-.57"
            :width=".94*room.short.length+.32" height="1.14" rx=".19" :fill="current===room.id?'#006953':'#0b2036'" opacity=".85"/>
          <rect v-else :transform="yard?'scale(2)':undefined" :x="-.24*room.name.length-.12" y="-.36"
            :width=".48*room.name.length+.24" height=".7" rx=".14" :fill="current===room.id?'#006953':'#0b2036'" opacity=".86"/>
          <text v-if="!mini && values?.[room.id]" y=".74" font-size=".51" fill="white" stroke="#102337" stroke-width=".085" style="paint-order:stroke">{{ values[room.id]?.value }}</text>
          <text :y="!mini && values?.[room.id]? '-.02em':'.34em'" :class="{shortcut:shortcut(room)}" @click="jump($event,room)" style="paint-order:stroke" stroke="#102337" stroke-width=".067">{{ mini ? room.short : room.name }}</text>
        </g>
      </template>
    </g>
  </svg>
  <!-- Rotate only the locator. The photograph, room labels and colour field stay cached. -->
  <svg v-if="marker" :viewBox="view" class="drawing locator" aria-hidden="true">
    <g :transform="marker">
      <path d="M0 0 L-1.42 -2.3 Q0 -3.12 1.42 -2.3Z" fill="#56defc" opacity=".38"/>
      <circle r=".54" fill="#056cba" stroke="#fff" stroke-width=".13"/>
      <path d="M0 -.42 .31 .26 0 .12 -.31 .26Z" fill="white"/>
    </g>
  </svg>
  </div>
</template>

<style scoped>
.heat{transition:stop-color 1.25s ease-in-out}
.shortcut:hover { fill:#86efcf; text-decoration:underline; }
.plan-layers { position:relative; width:100%; height:100%; }
.locator { position:absolute; inset:0; pointer-events:none; will-change:transform; }
.drawing { width:100%; height:100%; display:block; }
</style>
