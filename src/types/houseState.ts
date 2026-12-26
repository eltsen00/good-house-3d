/**
 * 全组公共契约 v1.0.0（Phase 0 冻结，2026-12-01）。
 * 字段、联合类型与生命周期签名以本文件为准；Three.js 类型仅在编译期导入。
 * 变更须由成员 A 评审、全组同步，并同时更新 AI_CONTEXT.md 中的契约版本。
 * 数值范围由成员 C 的 Store 在写入时校验；本文件不提供第二份运行时状态。
 */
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
    sunHour: number;              // 0 ~ 24 时，支持全天采光；24 与 0 同为午夜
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
    raining: boolean;
    fastIrrigation: boolean;
    tankLitres: number;
    tankCapacity: number;
    irrigationRate: number;
    collectionRate: number;
    overflowRate: number;
    energySavingMode: boolean;
    solarPowerKw: number;         // 实时光伏功率 kW
    gridPowerUsageKw: number;     // 实时电网消耗 kW
    dailySavedKwh: number;        // 今日节电 kWh
    waterSavedLiters: number;     // 雨水回用节水量 L
  };

  smart: {
    sceneMode: SmartSceneMode;
    period?: import('../store/lightingPolicy').Period;
    livingManual?: boolean;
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
