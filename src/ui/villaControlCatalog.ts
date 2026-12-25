import {
  lampOn,
  startsOpen,
  type VillaDevices,
} from '@/modules/interaction/VillaDevices';
import type { VillaEnergyContext } from '@/store/simulationEngine';
import type { HouseState } from '@/types/houseState';

export type VillaFloorId = '1F' | '2F' | '3F';

export interface VillaLightControlItem {
  readonly key: string;
  readonly floor: VillaFloorId;
  readonly label: string;
  readonly kind: 'living' | 'roomLight' | 'mirror';
}

export interface VillaVentDeviceItem {
  readonly key: string;
  readonly floor: string;
  readonly label: string;
  readonly kind: 'door' | 'hood' | 'fan';
}

export const VILLA_FLOOR_TABS: ReadonlyArray<{
  id: VillaFloorId;
  label: string;
}> = [
  { id: '1F', label: '一楼 1F' },
  { id: '2F', label: '二楼 2F' },
  { id: '3F', label: '三楼 3F' },
];

export const VILLA_LIGHT_CONTROLS: readonly VillaLightControlItem[] = [
  // 1F
  { key: 'Light_LivingRoom', floor: '1F', label: '客厅吊灯', kind: 'living' },
  { key: 'Light_Kitchen', floor: '1F', label: '厨房灯', kind: 'roomLight' },
  { key: 'Light_Dining', floor: '1F', label: '餐厅吊灯', kind: 'roomLight' },
  {
    key: 'Light_Bedroom_1F_Senior',
    floor: '1F',
    label: '老人房灯',
    kind: 'roomLight',
  },
  { key: 'Light_Bath_Senior', floor: '1F', label: '1F 公卫顶灯', kind: 'roomLight' },
  { key: 'Bath_Mirror_Senior', floor: '1F', label: '1F 镜前灯', kind: 'mirror' },

  // 2F
  {
    key: 'Core_Family_Ceiling',
    floor: '2F',
    label: '家庭厅顶灯',
    kind: 'roomLight',
  },
  { key: 'Light_StudyDesk', floor: '2F', label: '学习区台灯', kind: 'roomLight' },
  { key: 'Light_Bedroom_2F_A', floor: '2F', label: '西卧灯', kind: 'roomLight' },
  { key: 'Light_Bedroom_2F_B', floor: '2F', label: '中卧灯', kind: 'roomLight' },
  { key: 'Light_Bedroom_2F_C', floor: '2F', label: '东卧灯', kind: 'roomLight' },
  { key: 'Light_Bath_East', floor: '2F', label: '2F 浴室顶灯', kind: 'roomLight' },
  { key: 'Bath_Mirror_East', floor: '2F', label: '2F 镜前灯', kind: 'mirror' },

  // 3F
  {
    key: 'Light_MultiFunction',
    floor: '3F',
    label: '休闲厅顶灯',
    kind: 'roomLight',
  },
  { key: 'Light_Reading', floor: '3F', label: '书房灯', kind: 'roomLight' },
  { key: 'Light_Master_Suite', floor: '3F', label: '主卧灯', kind: 'roomLight' },
  {
    key: 'Light_Bedroom_3F_Guest',
    floor: '3F',
    label: '客卧灯',
    kind: 'roomLight',
  },
  { key: 'Light_Bath_Main', floor: '3F', label: '3F 卫浴顶灯', kind: 'roomLight' },
  { key: 'Bath_Mirror_Main', floor: '3F', label: '3F 镜前灯', kind: 'mirror' },
];

export const VILLA_MIRROR_LIGHTS: readonly VillaLightControlItem[] =
  VILLA_LIGHT_CONTROLS.filter((item) => item.kind === 'mirror');

export const VILLA_EXTERIOR_VENT_DOORS: readonly VillaVentDeviceItem[] = [
  {
    key: 'Door_Balcony_FamilyRoom',
    floor: '2F',
    label: '2F 阳台门',
    kind: 'door',
  },
  {
    key: 'Door_Balcony_MasterSuite',
    floor: '3F',
    label: '3F 主卧阳台',
    kind: 'door',
  },
  { key: 'Door_SkyLounge', floor: '3F', label: '3F 露台门', kind: 'door' },
  { key: 'Door_Roof', floor: '屋顶', label: '屋顶推拉门', kind: 'door' },
];

export const VILLA_MECHANICAL_VENT_DEVICES: readonly VillaVentDeviceItem[] = [
  { key: 'Kitchen_Hood', floor: '1F', label: '厨房油烟机', kind: 'hood' },
  { key: 'Fan_Senior', floor: '1F', label: '1F 卫浴换气', kind: 'fan' },
  { key: 'Fan_East', floor: '2F', label: '2F 卫浴换气', kind: 'fan' },
  { key: 'Fan_Main', floor: '3F', label: '3F 卫浴换气', kind: 'fan' },
];

export function isVillaLightOn(
  item: VillaLightControlItem,
  devices: Pick<VillaDevices, 'lamps' | 'occupiedBedroom' | 'zone' | 'running'>,
  state: HouseState,
): boolean {
  if (item.kind === 'living') {
    return state.smart.livingLightOn;
  }
  if (item.kind === 'mirror') {
    return Boolean(devices.running[item.key]);
  }
  return lampOn(item.key, devices, state);
}

export function isVillaDoorOpen(
  key: string,
  devices: Pick<VillaDevices, 'open'>,
): boolean {
  return devices.open[key] ?? startsOpen(key);
}

export function collectVillaEnergyContext(
  devices: Pick<VillaDevices, 'lamps' | 'occupiedBedroom' | 'zone' | 'running'>,
  state: HouseState,
): VillaEnergyContext {
  let activeRoomLightCount = 0;
  let activeMirrorLightCount = 0;

  for (const item of VILLA_LIGHT_CONTROLS) {
    if (item.kind === 'roomLight' && lampOn(item.key, devices, state)) {
      activeRoomLightCount += 1;
    } else if (item.kind === 'mirror' && devices.running[item.key]) {
      activeMirrorLightCount += 1;
    }
  }

  let activeExhaustFanCount = 0;
  for (const device of VILLA_MECHANICAL_VENT_DEVICES) {
    if (device.kind === 'fan' && devices.running[device.key]) {
      activeExhaustFanCount += 1;
    }
  }

  return {
    activeRoomLightCount,
    activeMirrorLightCount,
    activeExhaustFanCount,
    kitchenHoodRunning: Boolean(devices.running.Kitchen_Hood),
  };
}
