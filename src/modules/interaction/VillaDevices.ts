import { ref } from 'vue';
import { defineStore } from 'pinia';
import { daylightAt } from '../character/VillaDaylight';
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
  curtains: Record<string, number>;
  running: Record<string, boolean>;
  walking: boolean;
  manualAction?: 'Walk' | 'Idle' | 'Run' | 'Jump';
  hint: string;
  toggle(item: VillaItem): void;
  resetRooms(): void;
  resetVilla(): void;
}
export const startsOpen = (key: string) => key !== 'Garage_Door_Main' && !key.startsWith('Door_Balcony_') && key !== 'Door_SkyLounge';
export function deviceAction(item: VillaItem, d: VillaDevices, s: HouseState): string {
  const key = item.source;
  switch (item.control) {
    case 'fridge': case 'cupboard': return d.open[key] ? '关门' : '开门';
    case 'drawer': return d.open[key] ? '推回' : '拉开';
    case 'hood': return d.running[key] ? '关闭油烟机' : '启动油烟机';
    case 'fan': return d.running[key] ? '停止换气' : '开始换气';
    case 'mirror': return d.running[key] ? '关镜前灯' : '开镜前灯';
    case 'door': return (d.open[key] ?? startsOpen(key)) ? '关门' : '开门';
    case 'window': return s.comfort.windowOpen ? '关窗' : '开窗';
    case 'lamp': return s.smart.livingLightOn ? '关灯' : '开灯';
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
export function lampOn(key: string, devices: Pick<VillaDevices,'lamps'|'occupiedBedroom'>, state: HouseState) {
  if (state.smart.sceneMode === 'emergency') return true;
  if (devices.lamps[key] == null && (key.startsWith('Light_Bedroom_') || key === 'Light_Master_Suite')
    && devices.occupiedBedroom !== key) return false;
  const upper = key === 'Core_Family_Ceiling' || key === 'Light_MultiFunction';
  return devices.lamps[key] ?? (state.smart.sceneMode === 'home' && daylightAt(state.comfort.sunHour) < (upper ? .34 : .52));
}

export const useVillaDevices = defineStore('villa-devices', () => {
  const house = useHouseStore();
  const open = ref<Record<string,boolean>>({});
  const blocked = ref<Record<string,boolean>>({});
  const occupiedBedroom = ref<string>();
  const lamps = ref<Record<string,boolean>>({});
  const curtains = ref<Record<string,number>>({});
  const running = ref<Record<string,boolean>>({});
  const manualAction = ref<'Walk' | 'Idle' | 'Run' | 'Jump'>();
  const walking = ref(false);
  const hint = ref('');
  function resetRooms() {
    lamps.value = {};
    curtains.value = {};
    running.value = {};
  }
  function resetVilla() {
    resetRooms();
    blocked.value = {};
    open.value = {};
    hint.value = '';
  }
  function toggle(item: VillaItem) {
    const key = item.source;
    switch (item.control) {
      case 'fridge': case 'cupboard': case 'drawer':
        blocked.value[key] = false;
        open.value[key] = !open.value[key];
        break;
      case 'door':
        blocked.value[key] = false;
        open.value[key] = !(open.value[key] ?? startsOpen(key));
        break;
      case 'roomLight':
        if (house.smart.sceneMode !== 'emergency') {
          lamps.value[key] = !lampOn(key,{ lamps:lamps.value, occupiedBedroom:occupiedBedroom.value },house.$state);
        }
        break;
      case 'drape': curtains.value[key] = (curtains.value[key] ?? .8) >= .5 ? 0 : 1; break;
      case 'hood': case 'fan': case 'mirror': case 'tv': case 'tap': running.value[key] = !running.value[key]; break;
      case 'ac': house.toggleAcRunning(); break;
      case 'curtain': house.setCurtainOpenRatio(house.smart.curtainOpenRatio >= .5 ? 0 : 1); break;
      case 'lamp': house.toggleLivingLight(); break;
      case 'window': house.toggleWindowOpen(); break;
      case 'rain': house.toggleRainwaterRecycleActive(); break;
      case 'solar': house.toggleSolarEnabled(); break;
    }
  }
  return { open, blocked, occupiedBedroom, lamps, curtains, running, walking, manualAction, hint, toggle, resetRooms, resetVilla };
});
