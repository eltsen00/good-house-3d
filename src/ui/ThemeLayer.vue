<script setup lang="ts">
import {inject, onBeforeUnmount, shallowRef, watch} from 'vue';
import {mapViewer,track,levels} from '@/modules/interaction/villaFloors';
import {field} from '@/modules/interaction/roomFields';
import {bedrooms} from '@/store/lightingPolicy';
import {lampOn,useVillaDevices} from '@/modules/interaction/VillaDevices';
import {useHouseStore} from '@/store/useHouseStore';
const store=useHouseStore(), d=useVillaDevices(), viewer=inject(mapViewer,()=>null);
type Pin={text:string;x:number;y:number;color:string;below:boolean};
const pins=shallowRef<Pin[]>([]);
const line=shallowRef('');
let timer=0;
function sample(){
  const v=viewer(),tab=store.activeTab;
  if(!v?.modelRoot || document.hidden ||tab==='overview'||document.querySelector('.atlas'))return;
  const {smart,green,safety}=store;
  const camera=v.camera, vec=camera.position.clone();
  const next:Pin[]=[];
  const w=innerWidth,h=innerHeight;
  const margin=(w>1500?288:w>1030?268:250)+69;
  const project=(x:number,y:number,z:number)=>{
    vec.set(x,y,z).project(camera);
    return {x:Math.round((vec.x+1)*w/2),y:Math.round((1-vec.y)*h/2),visible:Math.abs(vec.z)<1};
  };
  function add(text:string,x:number,y:number,z:number,color='#88edda',below=false){
    const pos=project(x,y,z);
    if(!pos.visible||pos.x<margin||pos.x>w-margin||pos.y<130||pos.y>h-(below?120:70))return;
    if(next.some(p=>Math.abs(pos.x-p.x)<142&&Math.abs(pos.y-p.y)<54))return;
    next.push({text,x:pos.x,y:pos.y,color,below});
  }
  const loc=track(v.getMapPosition());
  const outside=!loc.room||loc.room.id==='yard'||loc.index===3;
  let path='';
  if(tab==='safety'){
    if(safety.fallDetected){
      const person=v.modelRoot.getObjectByName('Safety_FallSosRings') ?? v.modelRoot.getObjectByName('Character_Resident');
      if(person) {
        const {x,y,z}=person.getWorldPosition(vec);
        add('客厅 · 跌倒',x,y+.53,z,'#ff8679');
      }
    }
    if(safety.fireAlarmActive){
      const kitchen=safety.fireLocation==='kitchen';
      add(kitchen?'厨房 · 火情':'客厅 · 火情',kitchen?-3.586:4.35,kitchen?1.005:.49,kitchen?-5.215:1.58,'#ff8679',true);
    }
  }else if(tab==='comfort'){
    const idx=outside?0:loc.index;
    const temp=field(store.$state,idx,'temp'),rh=field(store.$state,idx,'humidity');
    const rooms=levels[idx]!.rooms;
    for(const r of rooms){
      const t=temp[r.id],humid=rh[r.id];
      if(!t||!humid||(!outside && loc.room!==r && r.id!==store.activePresetCamera))continue;
      add(r.name+' '+t.value+'° · '+humid.value+'%',r.point[0],levels[idx]!.base+1.35,r.point[1],t.color);
    }
  }else if(tab==='green'){
    const water=green.raining||green.rainwaterRecycleActive;
    if(water){
      add('蓄水 '+green.tankLitres.toFixed(1)+' L',8.26,1.32,4.78,'#66dcff');
      if(green.raining){
        add('檐沟 · 收集',3.52,10.17,6.13,'#66dcff');
        add('初滤',7.49,3.06,4.8,'#66dcff');
        const projected=[[0,10.27,4.1],[0,10.17,6.15],[3.53,10.17,6.15],[3.53,7.1,6.15],
          [7.48,7.1,6.15],[7.48,7.1,4.82],[7.48,1.94,4.82],[8.26,1.7,4.82]]
          .map(([x,y,z])=>project(x!,y!,z!));
        if(outside && projected.every(p=>p.visible))path=projected.map(p=>p.x+','+p.y).join(' ');
      }
      if(green.irrigationRate)add('滴灌 '+green.irrigationRate+' L/min',8.8,.58,1.4,'#66dcff');
    }
    add('光伏 '+green.solarPowerKw+' kW',-3.6,10.8,2.4,'#ffda83');
  }else if(tab==='smart'){
    const on=(value:boolean)=>value?'开':'关';
    if(!outside && ['living','entry','hall1'].includes(loc.room?.id??'')){
      add('墙壁开关 · '+on(smart.livingLightOn),2.32,1.32,-.50);
      add('空调 · '+on(smart.acRunning),4.34,2.62,-.36);
      add('电视 · '+on(!!d.running.Living_TV),4.34,1.38,-.38);
      add('窗帘 '+Math.round(smart.curtainOpenRatio*100)+'%',4.25,1.9,5.51);
    }
    for(const [id,k] of Object.entries({...bedrooms,bath1:'Light_Bath_Senior',bath2:'Light_Bath_East',bath3:'Light_Bath_Main',family:'Core_Family_Ceiling',lounge:'Light_MultiFunction',study2:'Light_StudyDesk',study3:'Light_Reading',
      kitchen:'Light_Kitchen',dining:'Light_Dining',living:'Light_LivingRoom'})){
      const idx=levels.findIndex(f=>f.rooms.some(r=>r.id===id));
      if(outside?!['master','family','living','kitchen'].includes(id):
        idx!==loc.index || (id!==loc.room?.id &&
          !(id==='living'&&loc.room?.id==='entry') &&
          !(['kitchen','dining'].includes(id)&&['kitchen','dining'].includes(loc.room?.id??''))))continue;
      const r=levels[idx]!.rooms.find(r=>r.id===id)!;
      const lit=lampOn(k,d,store.$state);
      add(r.name+'灯 · '+on(lit),r.point[0],levels[idx]!.base+2.72,r.point[1],lit?'#ffca79':'#b7cadc');
    }
  }
  line.value=path;
  if(next.length!==pins.value.length || next.some((p,i)=>{
    const old=pins.value[i]!;
    return old.x!==p.x||old.y!==p.y||old.text!==p.text||old.color!==p.color;
  }))pins.value=next;
}
watch(()=>store.activeTab,tab=>{
  clearInterval(timer);pins.value=[];line.value='';
  if(tab!=='overview'){ sample();timer=window.setInterval(sample,70); }
},{immediate:true});
onBeforeUnmount(()=>clearInterval(timer));
</script>
<template>
  <div class="guides" aria-hidden="true" :class="store.activeTab">
    <svg v-if="line" width="100%" height="100%">
      <polyline :points="line" fill="none" stroke="#123e59" stroke-width="5" opacity=".57"/>
      <polyline :points="line" fill="none" stroke="#66e9ff" stroke-width="3" stroke-dasharray="9 10" class="flow"/>
    </svg>
    <div v-for="(pin,i) in pins" :key="i" class="pin" :class="{below:pin.below}" :style="{transform:'translate3d('+pin.x+'px,'+pin.y+'px,0) translate(-50%,calc(-100% - 17px))','--tone':pin.color}">{{pin.text}}</div>
  </div>
</template>
<style scoped>
:global(body:has(.atlas) .guides){display:none}
.guides{position:absolute;inset:0;overflow:hidden;pointer-events:none}
.pin{position:absolute;left:0;top:0;will-change:transform;font:600 12px "PingFang SC","Microsoft YaHei",sans-serif;white-space:nowrap;background:rgba(255,253,249,.92);border:1.5px solid var(--tone);border-radius:999px;padding:4px 11px;color:#2e241d;box-shadow:0 4px 14px rgba(42,30,20,.16)}
.pin:after,.pin:before{content:'';position:absolute;background:var(--tone);left:50%;width:1.5px;height:14px;top:100%}
.pin:after{border-radius:50%;width:7px;height:7px;margin-left:-3.5px;top:calc(100% + 12px);box-shadow:0 0 0 3px rgba(255,253,249,.8)}
.pin.below {translate:0 calc(100% + 34px)}
.pin.below:before {top:auto;bottom:100%}
.pin.below:after {top:-19px}
.comfort .pin {background:rgba(255,253,249,.9)}
.comfort .pin:after{box-shadow:0 0 0 5px color-mix(in srgb,var(--tone) 26%,transparent)}
.flow{animation:run .72s linear infinite}
@keyframes run{to{stroke-dashoffset:-38}}
</style>
