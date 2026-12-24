<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { getColorTempGradientCss } from '@/store/colorPhysics';
import { useHouseStore } from '@/store/useHouseStore';
import { field, palette } from '@/modules/interaction/roomFields';
import { floorImages } from '@/modules/interaction/floorImages';
import VillaPlan from '@/modules/interaction/VillaPlan.vue';
import FieldOverlay from '@/modules/interaction/FieldOverlay.vue';

// Edge can compile raster pipelines on first paint of a multistop ramp,
// masked canvas and SVG heat spot. Decode alone does not exercise those
// paths. Paint a small inert sample during loading, then release it.
const active=ref(true);
const photo=floorImages[0].top;
const values=field(useHouseStore().$state,0,'temp');
let timer=0;
onMounted(()=>{timer=window.setTimeout(()=>active.value=false,2600);});
onBeforeUnmount(()=>window.clearTimeout(timer));
</script>

<template>
  <div v-if="active" class="paint-sample" inert aria-hidden="true">
    <input class="hud-range" type="range" :style="{background:getColorTempGradientCss(9)}">
    <div class="mini"><VillaPlan mini :index="0" :image="photo" :values="values"/></div>
    <img :src="photo" alt="" width="96" height="96">
    <FieldOverlay :index="0" :values="values" metric="temp" :style="{maskImage:'url('+photo+')'}"/>
    <div :style="{background:'linear-gradient(90deg,'+palette.join(',')+')'}"/>
  </div>
</template>

<style scoped>
.paint-sample{position:fixed;left:0;top:0;z-index:1;pointer-events:none;opacity:.005;width:292px;contain:layout paint}
img{opacity:.91}
canvas{width:96px;height:96px;mask-size:100% 100%}
.mini{height:146px;width:264px}
.paint-sample div:last-child{height:8px;border-radius:6px}
</style>
