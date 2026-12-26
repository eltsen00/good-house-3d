<script setup lang="ts">
import { onUnmounted, watch } from 'vue';
import { useVillaDevices } from '@/modules/interaction/VillaDevices';

const devices=useVillaDevices();
let timer:number|undefined, audio:AudioContext|undefined;
function stop(){
  if(audio)void audio.close().catch(()=>{});
  audio=undefined;
}
function ring(){
  if(!window.AudioContext)return;
  try{
    const ctx=audio=new AudioContext();
    for(const [hz,delay] of [[659,0],[523,.24]] as const){
      const osc=ctx.createOscillator(), gain=ctx.createGain(), at=ctx.currentTime+delay;
      osc.frequency.value=hz;
      gain.gain.setValueAtTime(.0001,at);
      gain.gain.exponentialRampToValueAtTime(.055,at+.012);
      gain.gain.exponentialRampToValueAtTime(.0001,at+.84);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);osc.stop(at+.86);
    }
  }catch{stop();}
}
watch(()=>devices.meal,active=>{
  window.clearTimeout(timer);
  stop();
  if(!active)return;
  timer=window.setTimeout(()=>{devices.meal=false;},8000);
  if(!devices.muted)ring();
},{flush:'sync'});
watch(()=>devices.muted,muted=>{if(muted)stop();},{flush:'sync'});
onUnmounted(()=>{window.clearTimeout(timer);stop();});
</script>

<template>
  <Transition name="meal">
    <aside v-if="devices.meal" class="meal" role="status">
      <strong>开饭啦</strong><span>一楼餐厅 · 已通知全屋</span>
      <button class="hud-btn" :aria-pressed="devices.muted" @click="devices.muted=!devices.muted">{{ devices.muted?'已静音':'静音' }}</button>
      <button class="hud-btn is-primary" @click="devices.meal=false">知道了</button>
    </aside>
  </Transition>
</template>

<style scoped>
.meal {
  position:absolute; z-index:45; top:calc(var(--dock-y) + 70px); left:50%; transform:translateX(-50%);
  display:flex; align-items:center; justify-content:center; gap:10px; flex-wrap:wrap;
  padding:9px 12px; background:var(--hud-bg); color:var(--hud-text); font-size:12px;
  border:1px solid #efd19b80; border-radius:var(--hud-radius); box-shadow:var(--hud-shadow);
  width:max-content; max-width:calc(100% - 36px);
}
.meal strong { color:#f9d99e; font-size:14px; }
.meal-enter-active,.meal-leave-active { transition:opacity .18s ease; }
.meal-enter-from,.meal-leave-to { opacity:0; }
@media(max-width:960px){.meal span{display:none}}
@media(max-width:640px){.meal{top:auto;bottom:90px}}
</style>
