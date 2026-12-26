import { periodAt } from './lightingPolicy';
const backups = new WeakMap<object,{smart:HouseState['smart']; window:boolean; saving:boolean}>();
import { defineStore } from 'pinia';
import type {
  CharacterAction,
  DemoTab,
  HouseState,
  PresetCameraId,
  SmartSceneMode,
} from '@/types/houseState';
import {
  computeEcoWindowComparison,
  computeEnergySavingsSummary,
  computeHourlyEnergySeries,
  computeOverallScore,
  computeSunGeometry,
  createDefaultComfortControls,
  createDefaultGreenControls,
  createDefaultSafety,
  createDefaultSmart,
  createInitialHouseState,
  getEstimatedDailyRainwaterLiters,
  getScenePresetPatch,
  recomputeDerivedHouseState,
  sanitizeColorTemp,
  sanitizeCurtainRatio,
  sanitizeFps,
  sanitizeSunHour,
  type EcoWindowComparison,
  type EnergySavingsSummary,
  type HourlyEnergySeries,
  type SunGeometryState,
} from './simulationEngine';

let emergencyDispatchTimer: ReturnType<typeof setTimeout> | null = null;
let prevWindowOpenBeforeScene: boolean | null = null;
let prevEnergySavingBeforeScene: boolean | null = null;
let prevCharacterActionBeforeScene: CharacterAction | null = null;

function clearEmergencyTimer(): void {
  if (emergencyDispatchTimer !== null) {
    clearTimeout(emergencyDispatchTimer);
    emergencyDispatchTimer = null;
  }
}

function clearSceneSnapshots(): void {
  prevWindowOpenBeforeScene = null;
  prevEnergySavingBeforeScene = null;
  prevCharacterActionBeforeScene = null;
}

export const useHouseStore = defineStore('house', {
  state: (): HouseState => createInitialHouseState(),

  getters: {
    overallScore(state): number {
      return computeOverallScore(state.scores);
    },

    hourlyEnergySeries(state): HourlyEnergySeries {
      return computeHourlyEnergySeries(state);
    },

    energySavingsSummary(state): EnergySavingsSummary {
      return computeEnergySavingsSummary(state);
    },

    estimatedDailyRainwaterLiters(state): number {
      return getEstimatedDailyRainwaterLiters(state);
    },

    ecoWindowComparison(state): EcoWindowComparison {
      return computeEcoWindowComparison(state);
    },

    sunGeometry(state): SunGeometryState {
      return computeSunGeometry(state.comfort.sunHour);
    },

    hasActiveAlert(state): boolean {
      return state.safety.fireAlarmActive || state.safety.fallDetected;
    },
  },

  actions: {
    recalculateDerivedState(): void {
      const smart=this.smart;
      smart.period=periodAt(this.comfort.sunHour,smart.period);
      if(smart.sceneMode==='emergency') smart.livingLightOn=true;
      else if(!smart.livingManual) smart.livingLightOn=smart.sceneMode==='home' && smart.period==='evening';
      recomputeDerivedHouseState(this.$state);
    },

    exitEmergencySceneIfActive(): void {
      if (this.smart.sceneMode !== 'emergency'||this.hasActiveAlert) {
        return;
      }
      const backup=backups.get(this);
      this.smart=backup?.smart ?? createDefaultSmart();
      if(backup){
        this.comfort.windowOpen=backup.window;
        this.green.energySavingMode=backup.saving;
        backups.delete(this);
      }
      this.recalculateDerivedState();
    },

    restoreAutomatic():void {
      if(this.smart.sceneMode==='emergency')return;
      this.smart.livingManual=false;
      this.recalculateDerivedState();
    },

    // --- Common HUD & viewport state ---
    setActiveTab(tab: DemoTab): void {
      this.activeTab = tab;
    },

    setSelectedObject(name: string | null): void {
      this.selectedObjectName = name;
    },

    setActivePresetCamera(cameraId: PresetCameraId): void {
      this.activePresetCamera = cameraId;
    },

    setFps(fps: number): void {
      // High-frequency renderer updates skip full score recomputation
      this.fps = sanitizeFps(fps);
    },

    // --- Safety module ---
    triggerFire(location: 'kitchen' | 'living' = 'kitchen'): void {
      this.safety.fireAlarmActive = true;
      this.safety.fireLocation = location;
      if (this.safety.emergencyCallStatus === 'dispatched') {
        this.safety.emergencyCallStatus = 'idle';
      }
      this.recalculateDerivedState();
    },

    clearFireAlarm(): void {
      this.safety.fireAlarmActive = false;
      this.safety.fireLocation = null;
      if (!this.safety.fallDetected) {
        clearEmergencyTimer();
        this.safety.emergencyCallStatus = 'idle';
        this.exitEmergencySceneIfActive();
      }
      this.recalculateDerivedState();
    },

    triggerFallDetection(): void {
      this.safety.fallDetected = true;
      this.character.currentAction = 'Fall';
      this.character.patrolEnabled = false;
      prevCharacterActionBeforeScene = null;
      if (this.safety.emergencyCallStatus === 'dispatched') {
        this.safety.emergencyCallStatus = 'idle';
      }
      this.recalculateDerivedState();
    },

    clearFallDetection(): void {
      this.safety.fallDetected = false;
      if (this.character.currentAction === 'Fall') {
        this.character.currentAction = 'Idle';
        this.character.patrolEnabled = true;
      }
      if (!this.safety.fireAlarmActive) {
        clearEmergencyTimer();
        this.safety.emergencyCallStatus = 'idle';
        this.exitEmergencySceneIfActive();
      }
      this.recalculateDerivedState();
    },

    triggerEmergencyCall(autoDispatchMs = 2500): void {
      const hasAlert = this.safety.fireAlarmActive || this.safety.fallDetected;
      if (!hasAlert || this.safety.emergencyCallStatus === 'dispatched') {
        return;
      }

      clearEmergencyTimer();
      if (autoDispatchMs <= 0) {
        this.safety.emergencyCallStatus = 'dispatched';
        this.recalculateDerivedState();
        return;
      }

      this.safety.emergencyCallStatus = 'calling';
      this.recalculateDerivedState();

      emergencyDispatchTimer = setTimeout(() => {
        emergencyDispatchTimer = null;
        this.completeEmergencyDispatch();
      }, autoDispatchMs);
    },

    completeEmergencyDispatch(): void {
      clearEmergencyTimer();
      this.safety.emergencyCallStatus = 'dispatched';
      this.recalculateDerivedState();
    },

    // --- Comfort module ---
    setSunHour(hour: number): void {
      this.comfort.sunHour = sanitizeSunHour(hour);
      this.recalculateDerivedState();
    },

    setWindowOpen(open: boolean): void {
      prevWindowOpenBeforeScene = null;
      this.comfort.windowOpen = open;
      this.recalculateDerivedState();
    },

    toggleWindowOpen(): void {
      this.setWindowOpen(!this.comfort.windowOpen);
    },

    setEcoWindowEnabled(enabled: boolean): void {
      this.comfort.ecoWindowEnabled = enabled;
      this.recalculateDerivedState();
    },

    toggleEcoWindowEnabled(): void {
      this.setEcoWindowEnabled(!this.comfort.ecoWindowEnabled);
    },

    // --- Green module ---
    setSolarEnabled(enabled: boolean): void {
      this.green.solarEnabled = enabled;
      this.recalculateDerivedState();
    },

    toggleSolarEnabled(): void {
      this.setSolarEnabled(!this.green.solarEnabled);
    },

    setRainwaterRecycleActive(active: boolean): void {
      this.green.rainwaterRecycleActive = active;
      this.recalculateDerivedState();
    },

    toggleRainwaterRecycleActive(): void {
      this.setRainwaterRecycleActive(!this.green.rainwaterRecycleActive);
    },

    setEnergySavingMode(enabled: boolean): void {
      prevEnergySavingBeforeScene = null;
      this.green.energySavingMode = enabled;
      this.recalculateDerivedState();
    },

    toggleEnergySavingMode(): void {
      this.setEnergySavingMode(!this.green.energySavingMode);
    },

    // --- Smart module ---
    applySceneMode(mode: SmartSceneMode): void {
      if(this.smart.sceneMode==='emergency') {
        if(mode==='emergency'||this.hasActiveAlert)return;
        this.exitEmergencySceneIfActive();
      }
      if(mode==='emergency') backups.set(this,{smart:{...this.smart},window:this.comfort.windowOpen,saving:this.green.energySavingMode});
      const patch = getScenePresetPatch(mode, this.comfort.sunHour);
      this.smart = { ...patch.smart };

      if (patch.windowOpen !== undefined) {
        if (mode!=='emergency' && prevWindowOpenBeforeScene === null) {
          prevWindowOpenBeforeScene = this.comfort.windowOpen;
        }
        this.comfort.windowOpen = patch.windowOpen;
      }
      if (patch.energySavingMode !== undefined) {
        if (mode!=='emergency' && prevEnergySavingBeforeScene === null) {
          prevEnergySavingBeforeScene = this.green.energySavingMode;
        }
        this.green.energySavingMode = patch.energySavingMode;
      }
      if (patch.characterAction !== undefined && !this.safety.fallDetected) {
        if (prevCharacterActionBeforeScene === null) {
          prevCharacterActionBeforeScene = this.character.currentAction;
        }
        this.character.currentAction = patch.characterAction;
      }

      this.recalculateDerivedState();
    },

    setLivingLightOn(on: boolean): void {
      if(this.smart.sceneMode==='emergency')return;
      this.smart.livingManual=true;
      this.smart.livingLightOn = on;
      this.recalculateDerivedState();
    },

    toggleLivingLight(): void {
      this.setLivingLightOn(!this.smart.livingLightOn);
    },

    setLightColorTemp(kelvin: number): void {
      this.smart.lightColorTemp = sanitizeColorTemp(kelvin);
      this.recalculateDerivedState();
    },

    setCurtainOpenRatio(ratio: number): void {
      this.smart.curtainOpenRatio = sanitizeCurtainRatio(ratio);
      this.recalculateDerivedState();
    },

    setAcRunning(running: boolean): void {
      this.smart.acRunning = running;
      this.recalculateDerivedState();
    },

    toggleAcRunning(): void {
      this.setAcRunning(!this.smart.acRunning);
    },

    // --- Character state ---
    setCharacterAction(action: CharacterAction): void {
      prevCharacterActionBeforeScene = null;
      this.character.currentAction = action;
      this.recalculateDerivedState();
    },

    setPatrolEnabled(enabled: boolean): void {
      this.character.patrolEnabled = enabled;
      this.recalculateDerivedState();
    },

    // --- Module-level & global resets ---
    resetSafety(): void {
      clearEmergencyTimer();
      this.safety = createDefaultSafety();
      if (this.character.currentAction === 'Fall') {
        this.character.currentAction = 'Idle';
        this.character.patrolEnabled = true;
      }
      this.exitEmergencySceneIfActive();
      this.recalculateDerivedState();
    },

    resetComfort(): void {
      prevWindowOpenBeforeScene = null;
      Object.assign(this.comfort, createDefaultComfortControls());
      this.recalculateDerivedState();
    },

    resetGreen(): void {
      prevEnergySavingBeforeScene = null;
      Object.assign(this.green, createDefaultGreenControls(), {
        waterSavedLiters: 0,
      });
      this.recalculateDerivedState();
    },

    resetSmart(): void {
      if(this.smart.sceneMode==='emergency' && this.hasActiveAlert)return;
      this.exitEmergencySceneIfActive();
      this.smart = createDefaultSmart();
      if (prevEnergySavingBeforeScene !== null) {
        this.green.energySavingMode = prevEnergySavingBeforeScene;
        prevEnergySavingBeforeScene = null;
      }
      if (prevWindowOpenBeforeScene !== null) {
        this.comfort.windowOpen = prevWindowOpenBeforeScene;
        prevWindowOpenBeforeScene = null;
      }
      if (prevCharacterActionBeforeScene !== null) {
        if (!this.safety.fallDetected) {
          this.character.currentAction = prevCharacterActionBeforeScene;
        }
        prevCharacterActionBeforeScene = null;
      }
      this.recalculateDerivedState();
    },

    resetAll(): void {
      backups.delete(this);
      clearEmergencyTimer();
      clearSceneSnapshots();
      const preservedFps = sanitizeFps(this.fps);
      this.$patch(createInitialHouseState());
      this.fps = preservedFps;
    },
  },
});
