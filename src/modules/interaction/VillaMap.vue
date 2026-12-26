<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { levels, mapViewer, track, type Position } from './villaFloors';
import { useHouseStore } from '../../store/useHouseStore';
import VillaFloorStack from './VillaFloorStack.vue';
import {field,metrics,type Metric} from './roomFields';
import VillaPlan from './VillaPlan.vue';
import { floorImages } from './floorImages';

defineEmits<{ environment: [] }>();
const store = useHouseStore();
const viewer = inject(mapViewer, () => null);
const dialog = ref<HTMLDialogElement>();
const folded = ref(false);
const opened = ref(false);
const position = shallowRef<Position>();
const location = shallowRef<ReturnType<typeof track>>();
const actual = computed(() => location.value?.index ?? 0);
const mapMetric=inject('mapMetric',ref<Metric>('temp'));
const showField=computed(()=>store.activeTab==='comfort'&&actual.value<3&&location.value?.room?.id!=='yard');
const readings=computed(()=>showField.value?field(store.$state,actual.value,mapMetric.value):undefined);
const manual = ref<number>();
const selected = computed(() => manual.value ?? actual.value);
const level = computed(() => levels[selected.value]!);
const modes = ['实景平面图','整栋分层'];
const mode = ref(0);
const preview = ref<number>();
watch([mode,opened],()=>{ preview.value=undefined; });
const labels = ref(true);
const highlight = ref('');
const order = [3,2,1,0];
const here = computed(() => levels[actual.value]!.label+' · '+(location.value?.name ?? '定位中'));
const caption = computed(() => position.value?.mode==='orbit'?(location.value?.room?'镜头':'远景'):'所在');
const activeRoom = computed(() => selected.value===actual.value ? location.value?.room?.id : undefined);
let timer = 0;

function sample() {
  if (document.hidden) return;
  const v = viewer();
  if (!v?.modelRoot) return;
  const p = v.getMapPosition(), last = position.value;
  if (last && last.mode===p.mode && Math.abs(p.x-last.x)+Math.abs(p.z-last.z)+Math.abs(p.y-last.y)<.004
      && Math.abs(p.angle-last.angle)<.25) return;
  position.value = p;
  location.value = track(p,location.value?.index);
}
function show() {
  sample();
  manual.value = undefined;
  mode.value = 0;
  highlight.value = '';
  opened.value = true;
  dialog.value?.showModal();
}
function close() {
  opened.value = false;
  dialog.value?.close();
  const v = viewer();
  if (v && position.value?.mode!=='orbit') v.canvas.focus({preventScroll:true});
}
function select(i?:number) {
  manual.value = i;
  highlight.value = '';
  mode.value=0;
}

// The first comfort view and the map share this static cutaway. Decode
// during the loading screen rather than at the first room transition.
onMounted(()=>{
  sample();
  timer=window.setInterval(sample,60);
  const photo=new Image();
  photo.src=floorImages[0].top;
  void photo.decode().catch(()=>{});
});
onBeforeUnmount(()=>{ window.clearInterval(timer); dialog.value?.close(); });
</script>

<template>
  <button v-if="folded" type="button" class="hud-minimap-collapsed hud-surface hud-interactive" @click="folded=false">{{ here }} ›</button>
  <section v-else class="hud-minimap-card hud-surface hud-interactive villa-map" :data-floor="actual" aria-label="楼层定位">
    <button class="mini sheet" aria-label="展开楼层图" :title="position?.mode==='orbit'?'点击带预设视点的房间名切换镜头，点击空白处展开地图':'展开楼层图'" @click="show">
      <VillaPlan mini :values="readings" :image="floorImages[actual]!.top" @preset="store.setActivePresetCamera" :index="actual" :current="location?.room?.id" :position="position"/>
      <span class="north">▲<br>北</span>
      <span class="source">{{ showField?metrics[mapMetric].name:caption==='远景'?'方向示意':caption }}</span>
    </button>
    <header>
      <strong>{{ here }}</strong>
      <button class="primary" @click="show">分层查看</button>
      <button class="mini-fold" aria-label="收起小地图" title="收起小地图" @click="folded=true">−</button>
    </header>
  </section>
  <Teleport to="body">
    <dialog ref="dialog" aria-label="别墅楼层导览" @keydown.stop @keydown.esc.stop.prevent="close" @cancel.prevent="close" @click.self="close">
      <div v-if="opened" class="panel">
        <header>
          <h2>楼层导览</h2>
          <nav><button v-for="(title,i) in modes" :key="i" :aria-pressed="i===mode" @click="mode=i">{{ title }}</button></nav>
          <button class="exit" aria-label="关闭楼层导览" @click="close">×</button>
        </header>
        <main>
          <aside>
            <strong class="location">{{ caption }}　{{ here }}</strong>
            <button class="follow" @click="select()">{{ manual===undefined?'正在跟随':'回到跟随' }} ◎</button>
            <div v-if="mode===1" class="stairs-title">北侧双跑楼梯</div>
            <div class="floors" :class="{rail:mode===1}" @pointerleave="preview=undefined" @focusout="preview=undefined">
              <button v-for="i in order" :key="i" class="level" :class="{lit:mode===1 && preview===i}"
                :aria-pressed="selected===i && mode!==1" @click="select(i)"
                @pointerenter="mode===1 && (preview=i)" @focus="mode===1 && (preview=i)">
                <b>{{ levels[i]!.label }}</b><small>+{{ levels[i]!.base.toFixed(2) }} m</small>
                <span>{{ levels[i]!.title }}</span>
              </button>
            </div>
            <p v-if="mode!==1">{{ manual===undefined?'自动跟随':'预览 '+level.label }} · 点房间名高亮</p>
            <div v-if="mode!==1" class="rooms">
              <button v-for="r in level.rooms.filter(r=>r.id!=='yard'||(activeRoom==='yard'))" :key="r.id"
                :aria-pressed="highlight===r.id" @click="highlight=highlight===r.id?'':r.id">{{ r.name }}</button>
            </div>
          </aside>
          <section class="sheet large" :class="{ overview:mode===1 }">
            <VillaFloorStack v-if="mode===1" :order="order" :active="preview"
              @preview="preview=$event" @select="select" />
            <template v-else>
              <span class="north">▲<br>北</span>
              <button class="toggle" @click="labels=!labels">{{ labels?'隐藏':'显示' }}标注</button>
              <VillaPlan :index="selected" :current="activeRoom" :position="selected===actual?position:undefined"
                :image="floorImages[selected]!.top" :labels="labels" :highlight="highlight"/>
            </template>
            <footer v-if="mode===1">移入展开楼层　·　点击查看实景平面图</footer>
            <footer v-else>日间实景切片　·　{{ selected===actual ? caption+'与朝向' : level.title }}</footer>
          </section>
        </main>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
header, nav, main { display:flex; align-items:center; gap:6px; }
button { color:var(--hud-text-muted); background:rgba(255,253,249,.8); border:1px solid var(--hud-border-subtle); padding:5px 10px; border-radius:8px; font:inherit; cursor:pointer; }
button:hover, button:focus-visible { background:#fffdfb; color:var(--accent-terracotta); border-color:var(--hud-border-strong); }
button.primary,button[aria-pressed=true] { background:var(--accent-terracotta); color:#fffdf9; border-color:var(--accent-terracotta); }
.villa-map header { font-size:11px; gap:5px; padding:0 2px; }
.villa-map strong { flex:1; font-size:12px; font-weight:700; color:var(--hud-text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.villa-map header button { padding:3px 7px; border-radius:999px; font-size:11px; font-weight:600; background:transparent; border-color:transparent; color:var(--hud-text-muted); }
.villa-map header button.primary { background:transparent; color:var(--hud-text-muted); }
.villa-map header button:hover { background:rgba(124,98,76,.1); color:var(--accent-terracotta); }
.villa-map header button.mini-fold { padding:2px 6px; }
.sheet { position:relative; overflow:hidden; border-radius:14px; background-color:#e8dfd3; background-image:linear-gradient(rgba(124,98,76,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(124,98,76,.07) 1px,transparent 1px);background-size:22px 22px; }
.mini { height:136px; padding:0; border:1px solid rgba(124,98,76,.12); width:100%; }
.mini:hover { background-color:#e2d7c9; }
.north,.source { position:absolute; right:4%; top:7%; font-size:10px; font-weight:700; color:#fffdf9; text-shadow:0 1px 3px rgba(30,22,16,.65); text-align:center; line-height:1.25; }
.source { bottom:5%; top:auto; font-size:10px; }
dialog { width:min(1000px,94vw); height:min(790px,91vh); padding:0; color:var(--hud-text); background:var(--hud-bg-elevated); border:1px solid var(--hud-border); border-radius:22px; font-size:14px; margin:auto; box-shadow:0 24px 64px rgba(42,30,20,.28); }
dialog::backdrop { background:rgba(32,24,18,.48); backdrop-filter:blur(4px); }
.panel { height:100%; display:flex; flex-direction:column; }
.panel header { padding:14px 20px; border-bottom:1px solid var(--hud-border-subtle); justify-content:space-between; }
h2 { margin:0; font-size:18px; color:var(--hud-text); }
.exit { font-size:22px; padding:0 9px; border-radius:999px; }
main { align-items:stretch; min-height:0; flex:1; gap:0; }
aside { width:220px; flex-shrink:0; padding:18px; overflow:auto; display:flex; flex-direction:column; gap:9px; background:rgba(246,240,232,.55); border-right:1px solid var(--hud-border-subtle); }
.location { color:var(--accent-terracotta); }
.follow { margin-bottom:7px; }
.level { text-align:left; padding:9px 12px; }
.level b { font-size:16px; }
small { font-size:12px; color:var(--hud-text-dim); }
.level small { float:right; }
.level span { display:block; margin-top:4px; font-size:13px; }
p { margin:7px 0 0; font-size:12px; color:var(--hud-text-muted); line-height:1.7; }
.rooms { display:flex; flex-wrap:wrap; gap:5px; }
.rooms button { font-size:12px; padding:4px 8px; }
.large { flex:1; padding:26px 14px 42px; border-radius:0; background:#efe8de; }
.large .north { top:18px; left:18px; right:auto; color:var(--hud-text); text-shadow:none; }
.toggle { position:absolute; right:14px; top:12px; font-size:12px; z-index:1; }
footer { position:absolute; bottom:12px; width:100%; left:0; text-align:center; font-size:12px; color:var(--hud-text-muted); }
.overview {
  padding:30px 14px 52px;
  background:radial-gradient(ellipse at 55% 48%,#f8f3ec 0,#eae0d3 60%,#dfd3c3 100%);
}
.overview footer { bottom:16px; color:var(--hud-text-muted); }
.floors { display:flex; flex-direction:column; gap:9px; }
.stairs-title { margin-top:15px; font-size:12px; color:var(--hud-text-dim); }
.rail { position:relative; gap:14px; padding-left:16px; }
.rail::before { content:''; position:absolute; top:31px; bottom:31px; left:4px; border-left:1px solid rgba(124,98,76,.35); }
.rail .level { position:relative; background:transparent; border-color:transparent; }
.rail .level::before {
  content:''; position:absolute; top:calc(50% - 5px); left:-18px;
  width:10px; height:10px; border-radius:50%; background:#fffdfb; border:2px solid rgba(124,98,76,.45);
}
.rail .level.lit { color:var(--accent-peach-text); border-color:var(--hud-border-strong); background:var(--accent-peach-bg); }
.rail .level.lit::before { background:var(--accent-terracotta); border-color:var(--accent-terracotta); box-shadow:0 0 8px rgba(184,83,47,.45); }
@media(max-width:730px) {
  aside { width:125px; padding:8px; }
  .level small,h2 { display:none; }
  .panel header { padding:8px; }
  .panel button { font-size:12px; padding:4px; }
  .rail .level span { font-size:11px; }
}
</style>
