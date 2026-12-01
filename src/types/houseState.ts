import type * as THREE from 'three';

export type DemoTab = 'overview' | 'safety' | 'comfort' | 'green' | 'smart';
export type SmartSceneMode = 'home' | 'away' | 'sleep' | 'emergency';
export type CharacterAction = 'Idle' | 'Walk' | 'Wave' | 'Fall';
export type PresetCameraId = 'overview' | 'living' | 'kitchen' | 'bedroom' | 'roof';

export interface HouseState {
  activeTab: DemoTab;
  selectedObjectName: string | null;
  activePresetCamera: PresetCameraId;
  fps: number;

  safety: {
    fireAlarmActive: boolean;
    fireLocation: 'kitchen' | 'living' | null;
    fallDetected: boolean;
    emergencyCallStatus: 'idle' | 'calling' | 'dispatched';
  };

  comfort: {
    sunHour: number;              // 6 ~ 20 时，控制太阳方向光角度
    windowOpen: boolean;          // 控制开窗动画与通风气流
    ecoWindowEnabled: boolean;    // 方案对比：false=普通窗，true=隔音节能窗
    indoorTemp: number;           // °C
    humidity: number;             // %
    noiseDb: number;              // dB
    daylightLux: number;          // lux
  };

  green: {
    solarEnabled: boolean;
    rainwaterRecycleActive: boolean;
    energySavingMode: boolean;
    solarPowerKw: number;         // 实时光伏功率 kW
    gridPowerUsageKw: number;     // 实时电网消耗 kW
    dailySavedKwh: number;        // 今日节电 kWh
    waterSavedLiters: number;     // 雨水回用节水量 L
  };

  smart: {
    sceneMode: SmartSceneMode;
    livingLightOn: boolean;
    lightColorTemp: number;       // 2700K ~ 6500K
    curtainOpenRatio: number;     // 0 ~ 1
    acRunning: boolean;
  };

  character: {
    currentAction: CharacterAction;
    patrolEnabled: boolean;
  };

  scores: {
    safety: number;
    comfort: number;
    green: number;
    smart: number;
  };
}

/** 所有 3D 功能模块必须实现统一生命周期接口 */
export interface FeatureModule {
  readonly id: string;
  init(scene: THREE.Scene, rootModel: THREE.Object3D): void;
  update(deltaSeconds: number, state: HouseState): void;
  reset(): void;
  dispose(): void;
}
