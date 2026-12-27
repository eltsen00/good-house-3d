import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { lightLevel } from '../../store/lightingPolicy';
import { useHouseStore } from '../../store/useHouseStore';
import type { HouseState } from '../../types/houseState';
import type { VillaItem } from './VillaCatalog';

// Local Pinia extension for villa-only devices. The four shared systems
// remain in HouseState, including the one instrumented window and AC.
export interface VillaDevices {
  open: Record<string, boolean>;
  blocked: Record<string, boolean>;
  lamps: Record<string, boolean>;
  occupiedBedroom?: string;
  zone?: string;
  curtains: Record<string, number>;
  running: Record<string, boolean>;
  meal?: boolean;
  muted?: boolean;
  walking: boolean;
  manualAction?: 'Walk' | 'Idle' | 'Run' | 'Jump';
  hint: string;
  toggle(item: VillaItem): void;
  resetRooms(): void;
  resetVilla(): void;
}
export const startsOpen = (key: string) => key !== 'Garage_Door_Main' && !key.startsWith('Door_Balcony_') && key !== 'Door_SkyLounge' && key !== 'Door_GardenRoom';
export function deviceAction(item: VillaItem, d: VillaDevices, s: HouseState): string {
  const key = item.source;
  switch (item.control) {
    case 'meal': return d.meal ? '已通知全屋' : '通知开饭';
    case 'rack': return d.open[key] ? '收起' : '展开';
    case 'fridge': case 'cupboard': return d.open[key] ? '关门' : '开门';
    case 'drawer': return d.open[key] ? '推回' : '拉开';
    case 'treadmill': return d.running[key] ? '停止跑步机' : '启动跑步机';
    case 'hood': return d.running[key] ? '关闭油烟机' : '启动油烟机';
    case 'fan': return d.running[key] ? '停止换气' : '开始换气';
    case 'mirror': return d.running[key] ? '关镜前灯' : '开镜前灯';
    case 'door': return (d.open[key] ?? startsOpen(key)) ? '关门' : '开门';
    case 'window': return s.comfort.windowOpen ? '关窗' : '开窗';
    case 'wallSwitch': case 'lamp': return s.smart.sceneMode==='emergency'?'':s.smart.livingLightOn ? '关灯' : '开灯';
    case 'roomLight': return s.smart.sceneMode === 'emergency' ? '' : lampOn(key,d,s) ? '关灯' : '开灯';
    case 'curtain': return s.smart.curtainOpenRatio >= .5 ? '合上' : '拉开';
    case 'drape': return (d.curtains[key] ?? .8) >= .5 ? '合上' : '拉开';
    case 'ac': return s.smart.acRunning ? '关闭空调' : '启动空调';
    case 'tv': return d.running[key] ? '关闭电视' : '打开电视';
    case 'tap': return d.running[key] ? '关闭水龙头' : '打开水龙头';
    case 'solar': return s.green.solarEnabled ? '关闭光伏' : '开启光伏';
    case 'rain': return s.green.rainwaterRecycleActive ? '停止回用' : '启动回用';
    default: return '';
  }
}
export function lampOn(key: string, devices: Pick<VillaDevices,'lamps'|'occupiedBedroom'|'zone'>, state: HouseState) {
  return lightLevel(key,devices,state)>0;
}

export const useVillaDevices = defineStore('villa-devices', () => {
  const house = useHouseStore();
  const open = ref<Record<string,boolean>>({});
  const blocked = ref<Record<string,boolean>>({});
  const zone=ref<string>();
  const occupiedBedroom = ref<string>();
  const lamps = ref<Record<string,boolean>>({});
  const curtains = ref<Record<string,number>>({});
  const running = ref<Record<string,boolean>>({});
  const manualAction = ref<'Walk' | 'Idle' | 'Run' | 'Jump'>();
  const meal=ref(false), muted=ref(false);
  const walking = ref(false);
  const sprinkling = ref(false);
  const hint = ref('');
  house.$onAction(({name,args,after})=>{
    if (name==='clearFireAlarm' || name==='resetSafety' || name==='resetAll') sprinkling.value=false;
    if(name==='restoreAutomatic') after(()=>{if(house.smart.sceneMode!=='emergency')lamps.value={};});
    if(name==='resetSmart'||(name==='applySceneMode'&&args[0]!=='emergency'))after(()=>{if(house.smart.sceneMode!=='emergency')resetRooms();});
    if(name==='resetAll')after(resetVilla);
  },true);
  function resetRooms() {
    lamps.value = {};
    curtains.value = {};
    running.value = {};
  }
  function resetVilla() {
    meal.value=false;
    zone.value=occupiedBedroom.value=undefined;
    resetRooms();
    blocked.value = {};
    open.value = {};
    hint.value = '';
  }
  const emergencyLinked = computed(() => house.smart.sceneMode === 'emergency' &&
    !!open.value.Entry_Door && !blocked.value.Entry_Door);
  function linkEmergency() {
    blocked.value.Entry_Door = false;
    open.value.Entry_Door = true;
    house.applySceneMode('emergency');
  }
  function toggle(item: VillaItem) {
    const key = item.source;
    switch (item.control) {
      case 'meal': meal.value=true; break;
      case 'rack': case 'fridge': case 'cupboard': case 'drawer':
        blocked.value[key] = false;
        open.value[key] = !open.value[key];
        break;
      case 'door':
        blocked.value[key] = false;
        open.value[key] = !(open.value[key] ?? startsOpen(key));
        break;
      case 'roomLight':
        if (house.smart.sceneMode !== 'emergency') {
          lamps.value[key] = !lampOn(key,{ lamps:lamps.value, occupiedBedroom:occupiedBedroom.value, zone:zone.value },house.$state);
        }
        break;
      case 'drape': curtains.value[key] = (curtains.value[key] ?? .8) >= .5 ? 0 : 1; break;
      case 'treadmill': case 'hood': case 'fan': case 'mirror': case 'tv': case 'tap': running.value[key] = !running.value[key]; break;
      case 'ac': house.toggleAcRunning(); break;
      case 'curtain': house.setCurtainOpenRatio(house.smart.curtainOpenRatio >= .5 ? 0 : 1); break;
      case 'wallSwitch': case 'lamp': house.toggleLivingLight(); break;
      case 'window': house.toggleWindowOpen(); break;
      case 'rain': house.toggleRainwaterRecycleActive(); break;
      case 'solar': house.toggleSolarEnabled(); break;
    }
  }
  return { meal, muted, open, blocked, zone, occupiedBedroom, lamps, curtains, running, walking, manualAction, hint, toggle, resetRooms, resetVilla, emergencyLinked, linkEmergency, sprinkling };
});
