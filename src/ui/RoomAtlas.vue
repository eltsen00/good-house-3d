<script setup lang="ts">
import {computed,inject,onBeforeUnmount,ref,shallowRef,watch} from 'vue';
import {useHouseStore} from '@/store/useHouseStore';
import FieldOverlay from '@/modules/interaction/FieldOverlay.vue';
import {floorImages} from '@/modules/interaction/floorImages';
import {levels,mapViewer,track} from '@/modules/interaction/villaFloors';
import {field,fraction,metrics,palette,reading,windows,type Field,type Metric} from '@/modules/interaction/roomFields';
import {formatSunHour} from './labels';

const props=defineProps<{activity?:boolean}>();
const store=useHouseStore(),viewer=inject(mapViewer,()=>null);
const shown=ref(false),floor=ref(0),index=ref(0),selected=ref(''),hover=ref('');
const metric=props.activity?ref<Metric>('dwell'):inject('mapMetric',ref<Metric>('temp'));
const keys=['temp','humidity','pm','light'] as const;
const meta=computed(()=>metrics[metric.value]);
const interval=computed(()=>windows[index.value]!);
const progress=ref(1),playing=ref(false);
const to=computed(()=>interval.value.from+(interval.value.to-interval.value.from)*progress.value);
const target=computed(()=>shown.value?field(store.$state,floor.value,metric.value,interval.value.from,to.value):{});
const values=shallowRef<Field>({}),baseline=shallowRef<Field>({});
const rooms=computed(()=>levels[floor.value]!.rooms.filter(r=>values.value[r.id]));
const active=computed(()=>hover.value||selected.value);
const display=(value:number)=>value.toFixed(metric.value==='temp'?1:0);
function delta(id:string){
  const diff=values.value[id]!.value-(baseline.value[id]?.value??values.value[id]!.value);
  return Math.abs(diff)<(metric.value==='temp'?.05:.5)?'':(diff>0?'+':'−')+display(Math.abs(diff));
}
let animation=0,playback=0;
const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
const identity=computed(()=>floor.value+'-'+metric.value);
watch([target,identity],([end,key],[prior,oldKey])=>{
  // Do not restart an in-flight transition for unrelated store updates.
  if(key===oldKey && Object.keys(prior).length===Object.keys(end).length &&
    Object.keys(end).every(id=>prior[id]?.value===end[id]!.value))return;
  cancelAnimationFrame(animation);
  const start=values.value;
  if(key!==oldKey||!shown.value||!Object.keys(start).length){
    values.value=baseline.value=end;
    selected.value=hover.value='';
    return;
  }
  if(!props.activity)baseline.value=start;
  if(reduced.matches||playing.value||progress.value!==1){
    values.value=end;
    return;
  }
  const begin=performance.now(),duration=props.activity?520:1250;
  let last=-100;
  function tick(now:number){
    const t=Math.max(0,Math.min(1,(now-begin)/duration));
    if(t>=1){values.value=end;return;}
    animation=requestAnimationFrame(tick);
    if(now-last<32)return;
    last=now;
    const ease=t*t*(3-2*t), next:Field={};
    for(const [id,r] of Object.entries(end)){
      const a=start[id]?.value??r.value;
      next[id]=reading(metric.value,a+(r.value-a)*ease);
    }
    values.value=next;
  }
  animation=requestAnimationFrame(tick);
});
function stop(){
  cancelAnimationFrame(playback);
  playing.value=false;
}
function replay(){
  if(playing.value){stop();return;}
  if(progress.value===1)progress.value=0;
  playing.value=true;
  const begin=performance.now()-progress.value*6500;
  let last=0;
  function frame(now:number){
    if(now-last>=48){
      progress.value=Math.max(0,Math.min(1,(now-begin)/6500));
      last=now;
    }
    if(progress.value>=1)stop();
    else playback=requestAnimationFrame(frame);
  }
  playback=requestAnimationFrame(frame);
}
function toggle(){
  if(shown.value){close();return;}
  const v=viewer(),i=v?track(v.getMapPosition()).index:0;
  floor.value=i<3?i:0;
  const h=store.comfort.sunHour%24;
  index.value=h<6?5:h<9?0:h<17?1:h<22?2:3;
  progress.value=1;
  shown.value=true;
  window.addEventListener('keydown',escape);
}
function escape(event:KeyboardEvent){if(event.key==='Escape')close();}
function close(){
  window.removeEventListener('keydown',escape);
  stop();
  cancelAnimationFrame(animation);
  const v=shown.value?viewer():null;
  shown.value=false;
  if(v && v.getMapPosition().mode!=='orbit' && !document.querySelector('dialog[open]'))v.canvas.focus({preventScroll:true});
}
const unsubscribe=store.$onAction(({name})=>{if(name==='resetAll')close();});
watch(inject('daylightRequest',ref(0)),()=>{
  if(props.activity)return;
  if(!shown.value)toggle();
  metric.value='light';
});
watch(()=>store.activeTab,close);
watch(inject('leftVisible',ref(true)),visible=>{if(!visible)close();});
onBeforeUnmount(()=>{close();unsubscribe();});
</script>
<template>
  <button class="atlas-launch hud-btn" :aria-expanded="shown" @click="toggle">
    {{ activity?'家庭活动热力图':'分房间环境分布' }} <span>{{ shown?'收起':'查看 ↗' }}</span>
  </button>
  <Teleport to="body">
    <section v-if="shown" class="atlas hud-surface" role="region" :aria-label="activity?'家庭活动热力图':'分房间环境分布'"
      @keydown.esc.stop.prevent="close" @pointerdown.stop @wheel.stop>
      <header>
        <strong>{{ activity?'家庭活动热力图':'分房间环境分布' }}</strong>
        <small>{{activity?'模拟作息 · 4 人':'模拟读数 · '+formatSunHour(store.comfort.sunHour)}}</small>
        <button aria-label="关闭分布图" @click="close">×</button>
      </header>
      <nav>
        <div class="group">
          <button v-for="i of 3" :key="i" :aria-pressed="floor===i-1" @click="floor=i-1">{{i}}F</button>
        </div>
        <div v-if="activity" class="group">
          <button v-for="(item,i) in windows" :key="i" :aria-pressed="index===i" @click="stop();progress=1;index=i">{{item.label}}</button>
        </div>
        <div v-else class="group">
          <button v-for="m of keys" :key="m" :aria-pressed="metric===m" @click="metric=m">{{metrics[m].name}}</button>
        </div>
      </nav>
      <main>
        <div class="plan" :class="{first:!floor}">
          <img :src="floorImages[floor]!.top" :alt="levels[floor]!.title+' 实景俯视图'" draggable="false">
          <FieldOverlay :style="{maskImage:'url('+floorImages[floor]!.top+')'}" v-if="rooms.length" :index="floor" :metric="metric" :values="values"/>
          <button v-for="r of rooms" :key="r.id" class="pin" :aria-pressed="active===r.id"
            :class="{quiet:activity&&!values[r.id]!.value}"
            :style="{left:(r.point[0]+8)*6.25+'%',top:(r.point[1]+6.6)/(floor?16:13.2)*100+'%','--tone':values[r.id]!.color}"
            @mouseenter="hover=r.id" @mouseleave="hover=''" @click="selected=selected===r.id?'':r.id">
            <span>{{r.name}}</span><b>{{display(values[r.id]!.value)}}</b>
          </button>
        </div>
        <aside>
          <div class="title">{{activity?'累计停留':meta.name}}<small>{{meta.unit}}</small></div>
          <button v-for="r of rooms" :key="r.id" :aria-pressed="active===r.id"
            @click="selected=selected===r.id?'':r.id" @mouseenter="hover=r.id" @mouseleave="hover=''">
            <span>{{r.name}} <i v-if="!activity">{{delta(r.id)}}</i><b>{{display(values[r.id]!.value)}}</b></span>
            <em><u :style="{background:values[r.id]!.color,width:100*fraction(metric,values[r.id]!.value)+'%'}"/></em>
          </button>
        </aside>
      </main>
      <footer>
        <span>{{activity?'无停留':meta.low}}</span><em :style="{background:'linear-gradient(90deg,'+palette.join(',')+')'}"><small>{{activity?135:(meta.low+meta.high)/2}}</small></em>
        <span>≥ {{meta.high}} {{meta.unit}}</span>
      </footer>
      <div class="hint" v-if="activity">
        <span>{{formatSunHour(interval.from)}} — {{formatSunHour(to)}}</span>
        <input type="range" aria-label="活动回放进度" min="0" max="1" step=".001" v-model.number="progress" @pointerdown="stop" @keydown="stop">
        <button @click="replay">{{playing?'暂停':progress===1?'重新播放':'继续播放'}}</button>
      </div>
      <div class="hint" v-else>
        <button v-if="metric==='light'" :aria-pressed="store.smart.curtainOpenRatio>=.5" @click="store.setCurtainOpenRatio(store.smart.curtainOpenRatio>=.5?0:1)">客厅窗帘 · {{Math.round(store.smart.curtainOpenRatio*100)}}%</button>
        <button v-else :aria-pressed="store.smart.acRunning" @click="store.toggleAcRunning()">客厅空调 · {{store.smart.acRunning?'开':'关'}}</button>
        <button :aria-pressed="store.comfort.windowOpen" @click="store.toggleWindowOpen()">南窗通风 · {{store.comfort.windowOpen?'开':'关'}}</button>
        <small>{{metric==='light'?'仅显示自然光':store.smart.acRunning&&store.comfort.windowOpen?'关窗可提高空调效率':metric==='pm'?'颗粒物随通风变化':'± 相对上次调节'}}</small>
      </div>
    </section>
  </Teleport>
</template>
<style scoped>
.atlas-launch{display:flex;justify-content:space-between;width:100%;color:#9ef6df;background:#164147;border:1px solid #68d7c566}
.atlas-launch span{font-size:11px}
.atlas{position:fixed;z-index:11;top:50%;left:50%;transform:translate(-50%,-50%);padding:18px 20px;width:min(760px,100vw - var(--dock-left-width) - var(--dock-right-width) - 48px);max-height:calc(100vh - 140px);overflow:auto;color:#e4f4ff;background:linear-gradient(140deg,#142e40fa,#0d1e30fc 65%);font-size:13px;font-variant-numeric:tabular-nums;border-radius:18px;box-shadow:0 14px 50px #020c1c66;backdrop-filter:none}
header,nav,footer,.hint,.title,aside button span,.group{display:flex;align-items:center;gap:9px}
header strong{font-size:18px;letter-spacing:.045em}
button{color:inherit;background:none;border:0;border-radius:7px;cursor:pointer;padding:6px 10px;font:inherit;font-size:12px}
button:hover,button[aria-pressed=true]{background:#26535b;color:#aef8e9}
header button{margin-left:auto;font:20px/1 system-ui;background:#adc9df10}
small,.hint{color:#a2bfd4;font-size:12px}
nav{margin:12px 0;justify-content:space-between;flex-wrap:wrap}
.group{background:#07182999;gap:2px;padding:3px;border-radius:10px}
main{display:grid;grid-template-columns:minmax(0,1fr) 162px;gap:14px;align-items:center;background:#071828;border-radius:13px;padding:10px}
.plan{position:relative;overflow:hidden;width:min(100%,100vh - 380px);margin:auto;aspect-ratio:1}
.plan.first{aspect-ratio:16/13.2;width:min(100%,(100vh - 380px)*1.21)}
img,canvas{position:absolute;top:0;left:0;width:100%;height:auto;pointer-events:none}
img{opacity:.91}
canvas{mask-size:100% 100%}
.pin{position:absolute;transform:translate(-50%,-50%);padding:4px 7px;border:1px solid #ffffff38;border-radius:8px;font-size:11px;line-height:1.2;color:white;background:#102032d9;box-shadow:0 2px 6px #04142433;white-space:nowrap}
.pin b{display:block;font-size:14px;color:var(--tone);margin-top:1px}
.pin.quiet{opacity:.71}
.pin:hover,.pin[aria-pressed=true]{border-color:var(--tone);background:#091827;box-shadow:0 0 0 4px #ffffff38;opacity:1;z-index:1}
aside{padding-right:3px}
.title{justify-content:space-between;padding:0 7px 9px;border-bottom:1px solid #a8c5dd26;margin-bottom:5px}
aside button{display:block;padding:8px 7px;width:100%;text-align:left}
aside b{margin-left:auto;font-size:14px}
i{font-size:11px;font-style:normal;color:#b1ccdc}
em,u{display:block;border-radius:6px;height:4px}
aside em{background:#23394c;margin-top:6px}
footer{padding:13px 3px;color:#c2d6e8;font-size:12px}
footer em{height:6px;flex:1;position:relative}
footer small{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:1px 5px;background:#102338;color:#c2d6e8;font-size:11px;border-radius:4px}
.hint{border-top:1px solid #335168;padding-top:12px;flex-wrap:wrap}
.hint small{margin-left:auto}
.hint button{background:#243e52;color:#d8edfa}
.hint button[aria-pressed=true]{color:#a4f3de;background:#175453}
input{flex:1;min-width:50px;accent-color:#71d9c2}
@media(max-width:1170px){.atlas{width:min(94vw,620px)}}
@media(max-height:800px),(max-width:1270px){
  .atlas{padding:12px 14px;max-height:calc(100vh - 118px)}
  .plan{width:min(100%,max(275px,100vh - 338px))}
  .plan.first{width:min(100%,max(320px,(100vh - 338px)*1.21))}
  aside button{padding:6px}
  main{grid-template-columns:minmax(0,1fr) 145px;gap:7px}
  nav{margin:8px 0}
  .group button{padding:6px 8px}
  .pin{padding:3px 5px}
}
@media(max-width:570px){
  main{grid-template-columns:1fr}
  aside{display:none}
  .hint small{display:none}
}
</style>
