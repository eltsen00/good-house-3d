import { defineStore } from 'pinia';
import type {
  CharacterAction,
  DemoTab,
  HouseState,
  PresetCameraId,
  SmartSceneMode,
} from '@/types/houseState';
import {
  computeHourlyEnergySeries,
  computeOverallScore,
  createDefaultComfortControls,
  createDefaultGreenControls,
  createDefaultSafety,
  createDefaultSmart,
  createInitialHouseState,
  getScenePresetPatch,
  recomputeDerivedHouseState,
  sanitizeColorTemp,
  sanitizeCurtainRatio,
  sanitizeFps,
  sanitizeSunHour,
  type HourlyEnergySeries,
} from './houseSimulation';

let emergencyDispatchTimer: ReturnType<typeof setTimeout> | null = null;

function clearEmergencyTimer(): void {
  if (emergencyDispatchTimer !== null) {
    clearTimeout(emergencyDispatchTimer);
    emergencyDispatchTimer = null;
  }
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

    hasActiveAlert(state): boolean {
      return state.safety.fireAlarmActive || state.safety.fallDetected;
    },
  },

  actions: {
    recalculateDerivedState(): void {
      recomputeDerivedHouseState(this.$state);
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
      this.recalculateDerivedState();
    },

    clearFireAlarm(): void {
      this.safety.fireAlarmActive = false;
      this.safety.fireLocation = null;
      if (!this.safety.fallDetected) {
        clearEmergencyTimer();
        this.safety.emergencyCallStatus = 'idle';
      }
      this.recalculateDerivedState();
    },

    triggerFallDetection(): void {
      this.safety.fallDetected = true;
      this.character.currentAction = 'Fall';
      this.character.patrolEnabled = false;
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
      }
      this.recalculateDerivedState();
    },

    triggerEmergencyCall(autoDispatchMs = 2500): void {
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
      this.green.energySavingMode = enabled;
      this.recalculateDerivedState();
    },

    toggleEnergySavingMode(): void {
      this.setEnergySavingMode(!this.green.energySavingMode);
    },

    // --- Smart module ---
    applySceneMode(mode: SmartSceneMode): void {
      const patch = getScenePresetPatch(mode);
      this.smart = { ...patch.smart };

      if (patch.windowOpen !== undefined) {
        this.comfort.windowOpen = patch.windowOpen;
      }
      if (patch.energySavingMode !== undefined) {
        this.green.energySavingMode = patch.energySavingMode;
      }
      if (patch.characterAction !== undefined && !this.safety.fallDetected) {
        this.character.currentAction = patch.characterAction;
      }

      this.recalculateDerivedState();
    },

    setLivingLightOn(on: boolean): void {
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
      if (this.smart.sceneMode === 'emergency') {
        this.smart = createDefaultSmart();
      }
      this.recalculateDerivedState();
    },

    resetComfort(): void {
      Object.assign(this.comfort, createDefaultComfortControls());
      this.recalculateDerivedState();
    },

    resetGreen(): void {
      Object.assign(this.green, createDefaultGreenControls());
      this.recalculateDerivedState();
    },

    resetSmart(): void {
      this.smart = createDefaultSmart();
      this.recalculateDerivedState();
    },

    resetAll(): void {
      clearEmergencyTimer();
      const preservedFps = sanitizeFps(this.fps);
      this.$patch(createInitialHouseState());
      this.fps = preservedFps;
    },
  },
});
