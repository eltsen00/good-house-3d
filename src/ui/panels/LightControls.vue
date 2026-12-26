<script setup lang="ts">
import { computed } from 'vue';
import { periods, bedrooms } from '@/store/lightingPolicy';
import { levels } from '@/modules/interaction/villaFloors';
import { byNode } from '@/modules/interaction/VillaCatalog';
import { lampOn,useVillaDevices } from '@/modules/interaction/VillaDevices';
import { useHouseStore } from '@/store/useHouseStore';
const store=useHouseStore(), devices=useVillaDevices();
const zoneName=computed(()=>levels.flatMap(f=>f.rooms).find(r=>r.id===devices.zone)?.name);
const shortcuts=[
  {id:'day',label:'日间',at:12},
  {id:'evening',label:'晚间',at:20},
  {id:'late',label:'起夜',at:23.5}
];
const overrides=computed(()=>Object.keys(devices.lamps).length+Number(!!store.smart.livingManual));
const circuits = [
  ['Light_LivingRoom','客厅'],
  ['Light_Kitchen','厨房'],['Light_Dining','餐厅'],['Core_Family_Ceiling','家庭厅'],['Light_StudyDesk','学习区台灯'],['Light_MultiFunction','休闲厅'],['Light_Reading','书房'],
  ['Light_Bath_Senior','1F 公卫'],['Light_Bath_East','2F 浴室'],['Light_Bath_Main','3F 卫浴'],
  ...Object.entries(bedrooms).map(([id,key])=>[key,levels.flatMap(f=>f.rooms).find(r=>r.id===id)!.name])
].map(([key,name])=>({key:key!,name:name!,item:byNode.get(key!)!}));
function manual(key:string){
  return key==='Light_LivingRoom'?store.smart.livingManual:devices.lamps[key]!=null;
}
</script>
<template>
  <div class="hud-section">
    <div class="hud-section-head">
      <span>{{ store.smart.sceneMode==='emergency'?'应急照明':store.smart.sceneMode==='away'?'离家关灯':store.smart.sceneMode==='sleep'?'睡眠引导':periods[store.smart.period!] }}</span>
      <button v-if="store.smart.sceneMode==='emergency'" class="hud-btn" :disabled="store.hasActiveAlert" @click="store.exitEmergencySceneIfActive()">{{store.hasActiveAlert?'先解除告警':'解除应急'}}</button>
      <button v-else class="hud-btn" @click="store.restoreAutomatic()">恢复自动</button>
    </div>
    <div class="periods" role="group" aria-label="照明时段">
      <button v-for="t in shortcuts" :key="t.id" :aria-pressed="store.smart.period===t.id"
        :title="'调时至 '+Math.floor(t.at)+(t.at%1?':30':':00')" @click="store.setSunHour(t.at)">
        {{t.label}}
      </button>
    </div>
    <small>{{ store.smart.sceneMode==='home'?'照明随时间变化 · 点选可调时':'时段仅作参考 · 全屋场景优先' }}</small>
    <div class="circuits">
      <button v-for="c of circuits" :key="c.key" :aria-label="c.name.endsWith('灯')?c.name:c.name+'灯'" :disabled="store.smart.sceneMode==='emergency'"
        :aria-pressed="lampOn(c.key,devices,store.$state)" @click="devices.toggle(c.item)">
        {{ c.name }}{{ manual(c.key) && store.smart.sceneMode!=='emergency'?' · 手':'' }}
      </button>
    </div>
    <small>暖色为亮灯 · {{overrides && store.smart.sceneMode!=='emergency'?overrides+' 盏手动控制':'浴室顶灯与镜前灯独立'}}</small>
    <small v-if="zoneName">人体感应 · {{zoneName}}</small>
  </div>
</template>
<style scoped>
.periods{display:flex;border-radius:10px;padding:3px;background:rgba(124,98,76,.1)}
.periods button{flex:1;cursor:pointer;color:var(--hud-text-muted);background:none;border:0;font-size:12px;font-weight:600;padding:5px;border-radius:8px;transition:color .16s,background .16s,box-shadow .16s}
.periods [aria-pressed=true]{background:#fffdfb;color:var(--accent-terracotta);box-shadow:0 2px 6px rgba(42,30,20,.1)}
.periods button:hover{color:var(--hud-text)}
.circuits{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}
.circuits button{cursor:pointer;border-radius:8px;border:1px solid rgba(124,98,76,.16);background:rgba(255,253,249,.82);color:var(--hud-text-muted);font-size:11px;font-weight:600;padding:5px 0;transition:all .14s ease}
.circuits [aria-pressed=true]{color:var(--accent-peach-text);background:var(--accent-peach-bg);border-color:rgba(184,83,47,.46)}
.circuits button:hover{border-color:var(--accent-terracotta);color:var(--hud-text)}
small{color:var(--hud-text-dim);font-size:11px}
</style>
