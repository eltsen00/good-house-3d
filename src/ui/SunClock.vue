<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { useHouseStore } from '@/store/useHouseStore';
import { formatSunHour } from './labels';
import { ringScale, ringDragMinutes } from './clockDial';
import HudIcon from './HudIcon.vue';

const store=useHouseStore();
const emit=defineEmits<{scaleChange:[factor:number]}>();
const scaleKey='villa-clock-size';
const scale=ref(100);
const minScale=70, maxScale=150;
watch(scale, value=>emit('scaleChange',value/100));
function saveScale(){
  try { localStorage.setItem(scaleKey,String(scale.value)); } catch { /* Private mode */ }
}
function resetScale(){
  scale.value=100;
  saveScale();
}
const styles=['直尺','弧盘'];
const variant=ref(1);
const handwriting=ref(true);
const root=ref<HTMLElement>();
const open=ref(false);
const hour=computed(()=>store.comfort.sunHour);
const time=computed(()=>formatSunHour(hour.value===24?0:hour.value));
const night=computed(()=>store.sunGeometry.altitudeDeg<=0);
const key='villa-clock-face-v3';
const ring=computed(()=>variant.value ? ringScale(hour.value) : null);
const ticks=computed(()=>{
  const current=hour.value*6;
  return Array.from({length:53},(_,n)=>{
    const i=Math.floor(current)-26+n;
    const offset=i-current;
    return {x:132+offset*5,major:i%6===0,mid:i%3===0,alpha:Math.min(1,Math.max(0,26-Math.abs(offset))*.4),
      label:String(((i/6)%24+24)%24).padStart(2,'0')};
  });
});
const pen=[
 'M16 2C5 0 -5 43 10 42C25 40 30 -3 14 3',
 'M5 13Q16 5 19 1L9 42',
 'M2 11C17 -12 35 5 9 29L0 40Q12 36 23 39',
 'M2 7C30 -7 27 8 10 19C36 14 15 52 0 39',
 'M18 1L0 27L25 24M20 10L14 42',
 'M24 3L9 4L4 20C30 5 27 44 2 41',
 'M23 2C-2 15 -5 49 12 41C29 31 21 8 3 27',
 'M1 5Q10 2 25 3Q12 24 6 42',
 'M9 19C32 11 26 -6 11 5C-6 18 31 24 18 38C6 49 -11 34 9 19',
 'M21 12C16 -12 -5 15 5 22Q15 27 22 8Q19 29 6 42',
];
const strokes=['M4 2H20','M22 5V19','M22 25V39','M20 42H4','M2 39V25','M2 19V5','M4 22H20'];
const numerals=['012345','12','01643','01623','5612','05623','056234','012','0123456','012356'];
const digits=computed(()=>[...time.value.replace(':','')].map(Number));
function dismiss(e:KeyboardEvent) {
  if (!open.value) return;
  e.stopPropagation();
  e.preventDefault();
  open.value=false;
  root.value?.querySelector<HTMLButtonElement>('.time')?.focus();
}
function outside(e:Event) {
  if (!root.value?.contains(e.target as Node)) open.value=false;
}
onMounted(()=>{
  try {
    const size=Number(localStorage.getItem(scaleKey));
    if(size>=minScale && size<=maxScale && size%5===0) scale.value=size;
    const saved=localStorage.getItem(key);
    if (saved!==null) {
      variant.value=Number(saved[0]==='1');
      handwriting.value=saved[1]==='1';
    }
  } catch { /* Storage is optional in a local demo. */ }
  document.addEventListener('pointerdown',outside);
  document.addEventListener('focusin',outside);
});
watch([variant,handwriting],([v,ink])=>{ try { localStorage.setItem(key,String(v)+Number(ink)); } catch { /* Private mode */ } });
onBeforeUnmount(()=>{
  document.removeEventListener('pointerdown',outside);
  document.removeEventListener('focusin',outside);
});

let pointer:number|undefined;
let pending:number|undefined;
let frame=0;
let lastUpdate=-Infinity;
function flush(time?:number){
  // Coalesce high-rate pointer input. Pointer release always commits the exact minute.
  if(time!==undefined && time-lastUpdate<1000/30){
    frame=requestAnimationFrame(flush);
    return;
  }
  lastUpdate=time??-Infinity;
  frame=0;
  if(pending!==undefined && pending!==hour.value) store.setSunHour(pending);
  pending=undefined;
}
let origin=0, lastX=0, lastY=0, distance=0;
let bounds:DOMRect;
function scrub(e:PointerEvent) {
  if(pointer!==e.pointerId) return;
  const rect=bounds;
  const x=(e.clientX-rect.left)*264/rect.width;
  const y=(e.clientY-rect.top)*120/rect.height;
  distance+=variant.value ? ringDragMinutes(lastX,lastY,x,y) : (x-lastX)*2;
  lastX=x; lastY=y;
  const minutes=origin-Math.round(distance);
  pending=((minutes%1440+1440)%1440)/60;
  if(!frame) frame=requestAnimationFrame(flush);
}
function start(e:PointerEvent){
  if(e.button!==0||pointer!==undefined) return;
  (e.currentTarget as SVGElement).focus({preventScroll:true});
  pointer=e.pointerId;
  (e.currentTarget as Element).setPointerCapture(pointer);
  open.value=false;
  const rect=bounds=(e.currentTarget as Element).getBoundingClientRect();
  lastX=(e.clientX-rect.left)*264/rect.width;
  lastY=(e.clientY-rect.top)*120/rect.height;
  distance=0;
  origin=Math.round(hour.value*60);
}
function end(e:PointerEvent){
  if(pointer!==e.pointerId) return;
  if(e.type==='pointerup') scrub(e);
  pointer=undefined;
  cancelAnimationFrame(frame);
  flush();
}
onBeforeUnmount(()=>cancelAnimationFrame(frame));
function move(e:KeyboardEvent){
  const arrows:Record<string,number>={ArrowRight:1,ArrowUp:1,ArrowDown:-1,ArrowLeft:-1};
  if(e.key==='Home'||e.key==='End')store.setSunHour(e.key==='Home'?0:1439/60);
  else if(arrows[e.key])store.setSunHour((Math.round(hour.value*60)+arrows[e.key]!*(e.shiftKey?60:1)+1440)%1440/60);
  else return;
  e.preventDefault();
}
function setTime(e:Event){
  const field=e.target as HTMLInputElement;
  if(field.validity.valid && Number.isFinite(field.valueAsNumber))store.setSunHour(field.valueAsNumber/3600000);
}
</script>

<template>
  <section class="sun-clock hud-interactive" ref="root" aria-label="模拟时间"
    @keydown.esc="dismiss" @click.stop @pointerdown.stop @wheel.stop>
    <div class="face" :class="{dark:night, rounded:variant}" :data-clock="scale">
      <svg class="dial" role="slider" tabindex="0" :aria-valuenow="hour" :aria-valuetext="time"
        aria-valuemin="0" aria-valuemax="24" :aria-label="styles[variant]+'调时'"
        viewBox="0 0 264 120" preserveAspectRatio="none"
        @pointerdown.prevent.stop="start" @pointermove="scrub" @lostpointercapture="end" @pointercancel="end" @pointerup="end" @keydown="move">
        <g v-if="ring">
          <defs>
            <linearGradient id="near-scale" gradientUnits="userSpaceOnUse" x1="0" y1="20" x2="0" y2="88">
              <stop stop-color="currentColor" stop-opacity="0"/>
              <stop offset=".23" stop-color="currentColor" stop-opacity=".1"/>
              <stop offset=".54" stop-color="currentColor" stop-opacity=".75"/>
              <stop offset="1" stop-color="currentColor"/>
            </linearGradient>
            <linearGradient id="far-scale" gradientUnits="userSpaceOnUse" x1="0" y1="16" x2="0" y2="61">
              <stop stop-color="currentColor" stop-opacity=".26"/>
              <stop offset=".46" stop-color="currentColor" stop-opacity=".58"/>
              <stop offset="1" stop-color="currentColor" stop-opacity="0"/>
            </linearGradient>
            <filter id="ring-defocus" filterUnits="userSpaceOnUse" x="6" y="6" width="252" height="60">
              <feGaussianBlur stdDeviation="1.35"/>
            </filter>
            <g id="ring-ticks" fill="none" stroke-linecap="round">
              <ellipse cx="132" cy="56" rx="114" ry="39" stroke-width=".85" opacity=".45"/>
              <path v-for="(path,i) in ring.strokes" :key="i" :d="path" :stroke-width="[1.15,1.55,2.1][i]" :opacity="[.75,.9,1][i]"/>
            </g>
          </defs>
          <use href="#ring-ticks" stroke="url(#far-scale)" filter="url(#ring-defocus)"/>
          <use href="#ring-ticks" stroke="url(#near-scale)"/>
          <g text-anchor="middle" font-weight="650" fill="currentColor">
            <text v-for="label in ring.labels" :key="label.text" :x="label.x" :y="label.y"
              :opacity="label.alpha" :font-size="label.size">{{ label.text }}</text>
          </g>
        </g>
        <g v-else>
          <g v-for="(tick,n) in ticks" :key="n" :opacity="tick.alpha" :transform="'translate('+tick.x+' 82)'">
            <path :d="tick.major?'M0 -10V4':tick.mid?'M0 -6V3':'M0 -3V3'"
              stroke="currentColor" :opacity="tick.major?1:.66" :stroke-width="tick.major?1.8:1.1" stroke-linecap="round"/>
            <text v-if="tick.major" x="0" y="18" text-anchor="middle" font-weight="600" font-size="10" fill="currentColor">{{ tick.label }}</text>
          </g>
        </g>
        <g :transform="variant?'translate(132 93)':'translate(132 82)'" fill="var(--index)">
          <path d="M-4 -20H4L0 -14Z"/><rect x="-1.45" y="-13" width="2.9" height="20" rx="1.45"/>
        </g>
      </svg>
      <button class="time" :aria-expanded="open" :aria-label="'精确调时 '+time" title="精确调时" @click="open=!open">
        <svg viewBox="0 0 142 52" fill="currentColor" aria-hidden="true">
          <g v-for="(d,i) in digits" :key="i" :transform="'translate('+([4,35,81,112][i])+' 4)'"
             stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round">
            <path v-if="handwriting" :d="pen[d]" stroke-width="3.1"/>
            <template v-else>
              <path v-for="(path,j) in strokes" :key="j" :d="path" stroke-width="4"
                :opacity="numerals[d]!.includes(String(j))?1:.04"/>
            </template>
          </g>
          <circle cx="71" cy="18" r="2.5"/><circle cx="71" cy="34" r="2.5"/>
        </svg>
      </button>
      <HudIcon class="weather" :name="store.green.raining?'rain':night?'moon':'sun'" :size="17"/>
      <button class="edit" title="设置时间与表盘" aria-label="设置时间与表盘" :aria-expanded="open" @click="open=!open">
        <HudIcon name="adjust" :size="16"/>
      </button>
    </div>
    <div v-if="open" class="options hud-surface">
      <header>模拟时间<input aria-label="输入模拟时间" type="time" :value="time" @change="setTime"></header>
      <div class="presets">
        <button v-for="h of [6,12,18,23]" :key="h" @click="store.setSunHour(h)">{{ formatSunHour(h) }}</button>
      </div>
      <header>表盘样式</header>
      <div class="presets">
        <button v-for="(name,i) in styles" :key="name" :aria-pressed="variant===i" @click="variant=i">{{ name }}</button>
      </div>
      <div class="presets">
        <button :aria-pressed="!handwriting" @click="handwriting=false">电子数字</button>
        <button :aria-pressed="handwriting" @click="handwriting=true">手写数字</button>
      </div>
      <div class="size-control">
        <header>
          <label for="clock-size">时钟大小 <strong>{{ scale }}%</strong></label>
          <button type="button" :disabled="scale===100" @click="resetScale">恢复默认</button>
        </header>
        <input id="clock-size" type="range" v-model.number="scale" aria-label="时钟大小"
          :aria-valuetext="scale+'%'" :min="minScale" :max="maxScale" step="5"
          @pointerup.stop @change="saveScale">
      </div>
      <small>拖动刻度调时 · 方向键微调 1 分钟</small>
    </div>
  </section>
</template>

<style scoped>
.sun-clock { position:fixed; top:calc(var(--hud-gap) - 4px); right:var(--hud-gap); width:var(--clock-w); z-index:4; font-variant-numeric:tabular-nums; }
.face {
  --index:#b8430e; --mist:236 248 252; color:#082131;
  position:relative; height:var(--clock-h); isolation:isolate;
}
.face.dark:not([data-light]),.face[data-light="low"] {
  --index:#ffbb67; --mist:5 19 34; color:#f7fcff;
}
/* Feather the backing to zero before its bounds, including over bright sky. */
.face::before {
  content:''; position:absolute; inset:-8% -7%; z-index:-1; pointer-events:none;
  background:rgb(var(--mist) / .50); backdrop-filter:blur(5px);
  mask-image:radial-gradient(ellipse 50% 50% at 50% 50%,black 40%,#000e 71%,transparent);
}
.face:not(.rounded)::before {
  mask-image:radial-gradient(ellipse 46% 48% at 50% 36%,black 30%,transparent),
    radial-gradient(ellipse 50% 29% at 50% 73%,black 48%,transparent);
}
.face svg { filter:drop-shadow(0 0 1.5px rgb(var(--mist) / .94)); }
.app-shell:has(.smooth-render) .face::before {backdrop-filter:none;background:rgb(var(--mist) / .57)}
.app-shell:has(.smooth-render) .face svg {filter:none}
.rounded .time { top:19%; height:39%; }
button,input { color:inherit; border:0; background:none; padding:0; font:inherit; cursor:pointer; }
.dial { position:absolute; width:100%; height:100%; left:0; top:0; cursor:grab; touch-action:none; }
.dial text {
  stroke:rgb(var(--mist) / .65); stroke-width:1.7px;
  stroke-linejoin:round; paint-order:stroke fill;
}
.dial:active { cursor:grabbing; }
.dial:focus-visible { outline:2px solid var(--index); outline-offset:-3px; }
.time { position:absolute; top:8%; left:50%; transform:translateX(-50%); height:44%; }
.time svg { height:100%; display:block; }
.weather,.edit { position:absolute; top:10%; }
.weather { left:6%; pointer-events:none; width:6.34%; height:auto; }
.edit { right:4%; top:6%; display:grid; place-items:center; width:9.33%; aspect-ratio:1; opacity:.9; border-radius:50%; }
.edit svg { width:64%; height:auto; }
.edit:hover,.time:hover { opacity:1; color:var(--index); }
/* A stable panel keeps the slider under the pointer as the face grows. */
.options {
  --panel-top:calc(min(94vw, var(--clock-base-w) * 1.5) * 132 / 268 + 7px);
  position:absolute; right:0; top:var(--panel-top); width:min(var(--dock-right-width),94vw);
  max-height:calc(100dvh - var(--panel-top) - 2 * var(--hud-gap)); overflow-y:auto;
  background:var(--hud-bg-elevated); color:var(--hud-text); display:grid; gap:10px; padding:14px; font-size:12px;
}
.size-control { border-top:1px solid var(--hud-border-subtle); padding-top:8px; }
.size-control strong { margin-left:4px; color:var(--accent-terracotta); }
.size-control button { color:var(--accent-terracotta); padding:3px 0; }
.size-control button:hover:not(:disabled) { text-decoration:underline; }
.size-control button:disabled { color:var(--hud-text-dim); cursor:default; }
.size-control input { display:block; width:100%; height:22px; margin:3px 0 0; padding:0; accent-color:var(--accent-terracotta); }
header,.presets { display:flex; align-items:center; justify-content:space-between; gap:6px; }
input { color-scheme:light; background:var(--hud-bg-soft); border:1px solid var(--hud-border-subtle); border-radius:8px; padding:4px 8px; font-size:14px; color:var(--hud-text); }
.presets button { padding:6px 0; flex:1; font-size:12px; font-weight:600; border:1px solid var(--hud-border-subtle); background:rgba(255,253,249,.8); border-radius:8px; color:var(--hud-text-muted); }
.presets button:hover { background:#fffdfb; color:var(--hud-text); }
.presets [aria-pressed=true] { color:#fffdf9; background:var(--accent-terracotta); border-color:var(--accent-terracotta); }
small { color:var(--hud-text-dim); font-size:11px; }
</style>
