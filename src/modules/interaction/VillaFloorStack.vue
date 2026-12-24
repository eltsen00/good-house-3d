<script setup lang="ts">
import { levels } from './villaFloors';
import { floorImages } from './floorImages';

defineProps<{ order: number[]; active?: number }>();
const emit = defineEmits<{
  preview: [index?: number];
  select: [index: number];
}>();

function hover(event:PointerEvent, index:number) {
  if (event.pointerType !== 'touch') emit('preview', index);
}
function focus(event:FocusEvent, index:number) {
  if ((event.target as HTMLElement).matches(':focus-visible')) emit('preview', index);
}
</script>

<template>
  <div class="stack" :class="{ browsing: active!==undefined }"
    @pointerleave="emit('preview')" @focusout="emit('preview')">
    <button v-for="i in order" :key="i" type="button" class="deck"
      :class="{ featured: active===i }" :style="{ '--floor': i }"
      :aria-label="'查看'+levels[i]!.label+' '+levels[i]!.title+'剖切'"
      @pointerenter="hover($event,i)" @pointermove="hover($event,i)"
      @focus="focus($event,i)" @click="emit('select',i)">
      <span class="info">
        <b>{{ levels[i]!.label }}</b>
        <span class="height">+{{ levels[i]!.base.toFixed(2) }} m</span>
      </span>
      <img :src="floorImages[i]!.side" alt="" draggable="false">
    </button>
  </div>
</template>

<style scoped>
.stack {
  container-type:size;
  height:100%;
  display:flex;
  flex-direction:column;
  isolation:isolate;
  --ease:cubic-bezier(.22,.8,.23,1);
}
/* Keep the hover bands contiguous and independent of the overlapping artwork. */
.deck {
  --shift:calc((var(--floor) - 1.5) * 3cqh);
  flex:1 1 0;
  position:relative;
  min-height:0;
  padding:0;
  border:0;
  background:none;
  color:#eaf6ff;
  text-align:left;
  cursor:pointer;
  font:inherit;
  z-index:var(--floor);
  transition:flex-grow .32s var(--ease);
}
.browsing .deck { flex-grow:.56; --shift:calc((var(--floor) - 1.5) * 1.8cqh); }
.browsing .featured { flex-grow:2.32; --shift:0px; z-index:5; }
.deck img,.info {
  pointer-events:none;
  position:absolute;
  top:calc(50% + var(--shift));
  transition:top .32s var(--ease),transform .32s var(--ease),filter .26s ease,opacity .26s ease;
}
.deck img {
  width:min(99cqw,108cqh);
  height:auto;
  left:56%;
  transform:translate(-50%,-50%) scale(.65);
  filter:drop-shadow(0 4px 0 #456078) drop-shadow(0 15px 11px #000b);
}
.browsing .deck:not(.featured) img {
  transform:translate(-50%,-50%) scale(.49);
  filter:brightness(.58) saturate(.65) drop-shadow(0 3px 0 #354e63) drop-shadow(0 9px 8px #020a14cc);
}
.deck.featured img {
  transform:translate(-50%,-50%);
  filter:drop-shadow(0 3px 0 #77d6ef) drop-shadow(0 0 9px #50cffe57) drop-shadow(0 18px 14px #020e1bcc);
}
.info {
  left:4%;
  transform:translateY(-50%);
  display:flex;
  flex-direction:column;
  gap:4px;
}
.info::after {
  content:'';
  position:absolute;
  top:38%;
  left:calc(100% + 12px);
  width:clamp(18px,9cqw,76px);
  height:1px;
  background:linear-gradient(to right,#7397b9,transparent);
}
.info b { font-size:clamp(16px,3.8cqh,26px); letter-spacing:-.04em; line-height:1.05; }
.height { color:#9bb5c8; font-size:12px; font-variant-numeric:tabular-nums; }
.browsing .deck:not(.featured) .info { opacity:.65; }
.featured .info { color:#8ceaff; transform:translateY(-50%) scale(1.12); }
.featured .info::after { background:linear-gradient(to right,#80dffa,transparent); width:5cqw; }
.deck:focus-visible { outline:none; }
.deck:focus-visible .info { outline:2px solid #90def9; outline-offset:6px; border-radius:3px; }
@container (aspect-ratio < 1) {
  .deck img { width:103cqw; transform:translate(-50%,-50%) scale(.83); }
  .deck.featured img { transform:translate(-50%,-50%); }
  .browsing .deck:not(.featured) img { transform:translate(-50%,-50%) scale(.6); }
  .info::after { display:none; }
  .info { left:2%; }
}
@container (width < 480px) {
  .height { display:none; }
}
@media (prefers-reduced-motion:reduce) {
  .deck,.info,.deck img { transition:none; }
}
</style>
