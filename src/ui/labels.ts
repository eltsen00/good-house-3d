import type {
  CharacterAction,
  DemoTab,
  HouseState,
  PresetCameraId,
  SmartSceneMode,
} from '@/types/houseState';

export const DEMO_TABS: ReadonlyArray<{ id: DemoTab; label: string }> = [
  { id: 'overview', label: '概览' },
  { id: 'safety', label: '安全' },
  { id: 'comfort', label: '舒适' },
  { id: 'green', label: '绿色' },
  { id: 'smart', label: '智慧' },
];

export const PRESET_CAMERAS: ReadonlyArray<{
  id: PresetCameraId;
  label: string;
}> = [
  { id: 'overview', label: '全景' },
  { id: 'living', label: '客厅' },
  { id: 'kitchen', label: '厨房' },
  { id: 'bedroom', label: '主卧' },
  { id: 'roof', label: '屋顶光伏' },
];

export const SCENE_MODES: ReadonlyArray<{
  id: SmartSceneMode;
  label: string;
}> = [
  { id: 'home', label: '回家模式' },
  { id: 'sleep', label: '睡眠模式' },
  { id: 'away', label: '离家节能' },
  { id: 'emergency', label: '应急模式' },
];

export const CHARACTER_ACTION_LABELS: Record<CharacterAction | 'Run' | 'Jump', string> = {
  Run: '跑步 (Run)',
  Jump: '跳跃 (Jump)',
  Idle: '站立待机 (Idle)',
  Walk: '室内巡游 (Walk)',
  Wave: '挥手致意 (Wave)',
  Fall: '异常跌倒 (Fall)',
};

export const SCENE_MODE_LABELS: Record<SmartSceneMode, string> = {
  home: '回家模式',
  sleep: '睡眠模式',
  away: '离家节能',
  emergency: '应急模式',
};

export const EMERGENCY_CALL_STATUS_LABELS: Record<
  HouseState['safety']['emergencyCallStatus'],
  string
> = {
  idle: '待命',
  calling: '呼叫中',
  dispatched: '已派发',
};

export const FIRE_LOCATION_LABELS: Record<'kitchen' | 'living', string> = {
  kitchen: '厨房',
  living: '客厅',
};

export type ScoreBadgeClass = 'is-ok' | 'is-warn' | 'is-danger';

export function getScoreBadgeClass(score: number): ScoreBadgeClass {
  if (score >= 80) {
    return 'is-ok';
  }
  if (score >= 60) {
    return 'is-warn';
  }
  return 'is-danger';
}

const ROOM_SUFFIX_LABELS: Record<string, string> = {
  LivingRoom: '客厅',
  Living: '客厅',
  Bedroom: '主卧',
  MasterBedroom: '主卧',
  SecondBedroom: '次卧',
  GuestRoom: '次卧',
  Kitchen: '厨房',
  Bathroom: '卫生间',
  Balcony: '阳台',
  Hall: '大厅',
  Entrance: '入户玄关',
  Roof: '屋顶',
  East: '东侧',
  West: '西侧',
  Yard: '庭院',
  Storage: '储能区',
};

export function resolveRoomLabel(nodeName: string): string {
  const parts = nodeName.split('_');
  const suffix = parts.length > 1 ? parts[parts.length - 1] ?? '' : '';
  return ROOM_SUFFIX_LABELS[suffix] ?? (suffix || '室内');
}

export function formatSunHour(hour: number): string {
  const clamped = Math.max(0, Math.min(24, hour));
  const wholeHours = Math.floor(clamped);
  const minutes = Math.round((clamped - wholeHours) * 60);
  const adjustedHours = minutes === 60 ? wholeHours + 1 : wholeHours;
  const adjustedMinutes = minutes === 60 ? 0 : minutes;
  return `${String(adjustedHours).padStart(2, '0')}:${String(adjustedMinutes).padStart(2, '0')}`;
}
