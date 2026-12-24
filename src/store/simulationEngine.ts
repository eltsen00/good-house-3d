import type {
  CharacterAction,
  HouseState,
  SmartSceneMode,
} from '@/types/houseState';
import { kelvinToLinearRgb } from './colorPhysics';

export const SUN_HOUR_MIN = 0;
export const SUN_HOUR_MAX = 24;
export const LIGHT_COLOR_TEMP_MIN = 2700;
export const LIGHT_COLOR_TEMP_MAX = 6500;
export const CURTAIN_RATIO_MIN = 0;
export const CURTAIN_RATIO_MAX = 1;
export const SCORE_MIN = 0;
export const SCORE_MAX = 100;

export const DEFAULT_SUN_HOUR = 10;
export const DEFAULT_LIGHT_COLOR_TEMP = 4000;
export const DEFAULT_CURTAIN_OPEN_RATIO = 0.75;

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface SunGeometryState {
  readonly hour: number;
  readonly altitudeDeg: number;
  readonly azimuthDeg: number;
  /** Unit light direction vector pointing from house toward sun (Y-up, +Z South, +X East). */
  readonly direction: Vec3;
  readonly roofCosTheta: number;
  readonly windowCosTheta: number;
  readonly irradianceWm2: number;
}

export interface HourlyEnergySeries {
  hours: string[];
  baselineLoadKw: number[];
  currentGridKw: number[];
  solarGenerationKw: number[];
}

export type ComfortMetrics = Pick<
  HouseState['comfort'],
  'indoorTemp' | 'humidity' | 'noiseDb' | 'daylightLux'
>;

export type GreenMetrics = Pick<
  HouseState['green'],
  'solarPowerKw' | 'gridPowerUsageKw' | 'dailySavedKwh' | 'waterSavedLiters'
>;

export interface EcoWindowComparison {
  ordinaryTemp: number;
  ecoTemp: number;
  ordinaryNoise: number;
  ecoNoise: number;
  noiseReductionDb: number;
  tempDiffC: number;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
// Guangzhou / SYSU latitude (23.1 deg N) and early-summer solar declination (+12 deg)
const LATITUDE_RAD = 23.1 * DEG_TO_RAD;
const DECLINATION_RAD = 12.0 * DEG_TO_RAD;

// Roof PV normal: south-facing (+Z) tilted 22 degrees from horizontal
const ROOF_TILT_RAD = 22 * DEG_TO_RAD;
const NORMAL_ROOF: Vec3 = {
  x: 0,
  y: Math.cos(ROOF_TILT_RAD),
  z: Math.sin(ROOF_TILT_RAD),
};

const NORMAL_SOUTH: Vec3 = { x: 0, y: 0, z: 1 };
const NORMAL_EAST: Vec3 = { x: 1, y: 0, z: 0 };
const NORMAL_WEST: Vec3 = { x: -1, y: 0, z: 0 };

const HOURS_LABELS: readonly string[] = Array.from({ length: 24 }, (_, hour) =>
  `${String(hour).padStart(2, '0')}:00`,
);

// 24h residential appliance + occupancy baseline (kW), peaking in morning and evening
const BASE_APPLIANCE_PROFILE_KW: readonly number[] = [
  0.55, 0.48, 0.45, 0.44, 0.46, 0.54,
  0.82, 1.24, 1.35, 1.12, 0.98, 1.08,
  1.22, 1.10, 1.02, 1.06, 1.18, 1.48,
  1.92, 2.25, 2.18, 1.78, 1.24, 0.78,
];

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

export function roundTo(value: number, digits: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function sanitizeSunHour(hour: number): number {
  if (!Number.isFinite(hour)) {
    return DEFAULT_SUN_HOUR;
  }
  return Math.round(clamp(hour, SUN_HOUR_MIN, SUN_HOUR_MAX) * 60) / 60;
}

export function sanitizeColorTemp(kelvin: number): number {
  if (!Number.isFinite(kelvin)) {
    return DEFAULT_LIGHT_COLOR_TEMP;
  }
  return Math.round(clamp(kelvin, LIGHT_COLOR_TEMP_MIN, LIGHT_COLOR_TEMP_MAX));
}

export function sanitizeCurtainRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) {
    return DEFAULT_CURTAIN_OPEN_RATIO;
  }
  return roundTo(clamp(ratio, CURTAIN_RATIO_MIN, CURTAIN_RATIO_MAX), 2);
}

export function sanitizeFps(fps: number): number {
  if (!Number.isFinite(fps) || fps < 0) {
    return 0;
  }
  return roundTo(fps, 1);
}

export function createDefaultSafety(): HouseState['safety'] {
  return {
    fireAlarmActive: false,
    fireLocation: null,
    fallDetected: false,
    emergencyCallStatus: 'idle',
  };
}

export function createDefaultComfortControls(): Pick<
  HouseState['comfort'],
  'sunHour' | 'windowOpen' | 'ecoWindowEnabled'
> {
  return {
    sunHour: DEFAULT_SUN_HOUR,
    windowOpen: false,
    ecoWindowEnabled: false,
  };
}

export function createDefaultGreenControls(): Pick<
  HouseState['green'],
  'solarEnabled' | 'rainwaterRecycleActive' | 'energySavingMode' | 'raining' | 'fastIrrigation' | 'tankLitres' | 'tankCapacity' | 'irrigationRate' | 'collectionRate' | 'overflowRate'
> {
  return {
    solarEnabled: true,
    rainwaterRecycleActive: false,
    raining:false,fastIrrigation:false,tankLitres:315,tankCapacity:400,irrigationRate:0,collectionRate:0,overflowRate:0,
    energySavingMode: false,
  };
}

export function createDefaultSmart(): HouseState['smart'] {
  return {
    sceneMode: 'home',period:'day',livingManual:false,
    livingLightOn: false,
    lightColorTemp: DEFAULT_LIGHT_COLOR_TEMP,
    curtainOpenRatio: DEFAULT_CURTAIN_OPEN_RATIO,
    acRunning: false,
  };
}

export function createDefaultCharacter(): HouseState['character'] {
  return {
    currentAction: 'Idle',
    patrolEnabled: true,
  };
}

/** Normalize hour onto [0, 24) so 0 and 24 behave identically as midnight. */
function normalizeHour(hour: number): number {
  const safe = Number.isFinite(hour) ? hour : DEFAULT_SUN_HOUR;
  const mod = safe % 24;
  return mod < 0 ? mod + 24 : mod;
}

function dotVec3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/**
 * Compute solar position, unit light vector L (Y-up, +Z South, +X East),
 * and Lambertian cosine terms max(0, N·L) for roof PV and building facades.
 */
export function computeSunGeometry(sunHour: number): SunGeometryState {
  const h = normalizeHour(sunHour);
  const hourAngleRad = (h - 12) * 15 * DEG_TO_RAD;

  const sinPhi = Math.sin(LATITUDE_RAD);
  const cosPhi = Math.cos(LATITUDE_RAD);
  const sinDelta = Math.sin(DECLINATION_RAD);
  const cosDelta = Math.cos(DECLINATION_RAD);
  const sinOmega = Math.sin(hourAngleRad);
  const cosOmega = Math.cos(hourAngleRad);

  // Spherical solar coordinates mapped directly to orthonormal (East +X, Up +Y, South +Z)
  const rawX = -cosDelta * sinOmega;
  const rawY = sinPhi * sinDelta + cosPhi * cosDelta * cosOmega;
  const rawZ = sinPhi * cosDelta * cosOmega - cosPhi * sinDelta;
  const norm = Math.hypot(rawX, rawY, rawZ) || 1;

  const direction: Vec3 = {
    x: rawX / norm,
    y: rawY / norm,
    z: rawZ / norm,
  };

  const altitudeDeg = Math.asin(clamp(direction.y, -1, 1)) * RAD_TO_DEG;
  // Azimuth clockwise from North: 90 deg = East, 180 deg = South, 270 deg = West
  const rawAzimuth = Math.atan2(direction.x, -direction.z) * RAD_TO_DEG;
  const azimuthDeg = (rawAzimuth + 360) % 360;

  if (altitudeDeg <= 0) {
    return {
      hour: roundTo(h, 1),
      altitudeDeg: roundTo(altitudeDeg, 1),
      azimuthDeg: roundTo(azimuthDeg, 1),
      direction,
      roofCosTheta: 0,
      windowCosTheta: 0,
      irradianceWm2: 0,
    };
  }

  // Kasten-Young air mass & clear-sky direct normal irradiance (W/m^2)
  const sinAlt = Math.max(0.02, direction.y);
  const airMass = 1 / (sinAlt + 0.50572 * Math.pow(altitudeDeg + 6.07995, -1.6364));
  const dni = 1040 * Math.pow(0.71, Math.pow(airMass, 0.678));

  const roofCosTheta = Math.max(0, dotVec3(NORMAL_ROOF, direction));
  const windowCosTheta =
    0.62 * Math.max(0, dotVec3(NORMAL_SOUTH, direction)) +
    0.2 * Math.max(0, dotVec3(NORMAL_EAST, direction)) +
    0.18 * Math.max(0, dotVec3(NORMAL_WEST, direction));

  const irradianceWm2 = dni * (0.85 * roofCosTheta + 0.15 * sinAlt);

  return {
    hour: roundTo(h, 1),
    altitudeDeg: roundTo(altitudeDeg, 1),
    azimuthDeg: roundTo(azimuthDeg, 1),
    direction,
    roofCosTheta: roundTo(roofCosTheta, 3),
    windowCosTheta: roundTo(windowCosTheta, 3),
    irradianceWm2: Math.round(irradianceWm2),
  };
}

/** Normalized solar irradiance factor in [0, 1] derived from geometric optics. */
export function getSolarFactor(hour: number): number {
  const geom = computeSunGeometry(hour);
  if (geom.altitudeDeg <= 0) {
    return 0;
  }
  return clamp(geom.irradianceWm2 / 820, 0, 1);
}

/** Smooth diurnal outdoor ambient temperature (°C), ~19°C at 03:00 to ~31°C at 15:00. */
export function getOutdoorTemp(hour: number): number {
  const h = normalizeHour(hour);
  return 25 - 6 * Math.cos((Math.PI * (h - 3)) / 12);
}

function getOutdoorNoiseDb(hour: number): number {
  const h = normalizeHour(hour);
  if (h >= 7 && h <= 21) {
    const activityWave = Math.sin((Math.PI * (h - 7)) / 14);
    return 56 + 9 * activityWave;
  }
  return 44;
}

export function computeComfortMetrics(state: HouseState, {passive=false,naturalOnly=false,referenceGlass=false}:{passive?:boolean;naturalOnly?:boolean;referenceGlass?:boolean}={}): ComfortMetrics {
  const sunGeom = computeSunGeometry(state.comfort.sunHour);
  const solarFactor = clamp(sunGeom.irradianceWm2 / 820, 0, 1);
  const outdoorTemp = getOutdoorTemp(sunGeom.hour);
  const { ecoWindowEnabled } = state.comfort;
  const { curtainOpenRatio, livingLightOn, lightColorTemp } = state.smart;
  // Passive reference for rooms outside the living-room AC and window.
  const windowOpen=!passive && state.comfort.windowOpen;
  const acRunning=!passive && state.smart.acRunning;
  const { energySavingMode } = state.green;
  const { fireAlarmActive } = state.safety;

  // Eco soundproof/insulated window performance only takes effect when windows are closed
  const effectiveEcoWindow = ecoWindowEnabled && !windowOpen;

  // Steady-state thermal balance: envelope U-value coupling + SHGC * Lambert facade irradiance
  const envelopeCoupling = effectiveEcoWindow ? 0.24 : 0.58;
  const baseIndoor = 23.5;
  let indoorTemp = baseIndoor + (outdoorTemp - baseIndoor) * envelopeCoupling;

  const facadeIrradiance =
    sunGeom.altitudeDeg > 0
      ? 0.65 * sunGeom.windowCosTheta + 0.35 * solarFactor
      : 0;
  const solarHeatGain =
    facadeIrradiance *
    (0.35 + 0.65 * curtainOpenRatio) *
    (effectiveEcoWindow ? 1.05 : 3.2);
  indoorTemp += solarHeatGain;

  if (windowOpen) {
    indoorTemp += (outdoorTemp - indoorTemp) * 0.52;
  }

  if (acRunning) {
    const acTarget = energySavingMode ? 25.5 : 24.0;
    const acEfficiency = windowOpen ? 0.35 : 0.85;
    indoorTemp += (acTarget - indoorTemp) * acEfficiency;
  }

  if (fireAlarmActive) {
    indoorTemp += 1.8;
  }

  const diurnalHumidity = 56 - 7 * solarFactor;
  let humidity = diurnalHumidity;
  if (effectiveEcoWindow) {
    humidity -= 3;
  }
  if (windowOpen) {
    humidity += solarFactor > 0.3 ? -4 : 5;
  }
  if (acRunning) {
    humidity -= windowOpen ? 3 : 9;
  }

  const outdoorNoise = getOutdoorNoiseDb(sunGeom.hour);
  const windowAttenuation = windowOpen ? 3 : effectiveEcoWindow ? 25 : 12;
  let noiseDb = outdoorNoise - windowAttenuation;
  if (acRunning) {
    noiseDb += 3.5;
  }
  if (fireAlarmActive) {
    noiseDb += 10;
  }

  // Geometric optics illuminance: diffuse sky + Lambert direct N·L * curtain & glass transmittance
  const naturalTransmission =
    (referenceGlass ? 1 : 0.22 + 0.78 * curtainOpenRatio) *
    (windowOpen ? 1.08 : 0.96) *
    (effectiveEcoWindow ? 0.95 : 1.0);
  const diffuseSkyLux =
    sunGeom.altitudeDeg > 0
      ? 240 * Math.sin(clamp(sunGeom.altitudeDeg, 0, 90) * DEG_TO_RAD)
      : 0;
  const directSunLux =
    sunGeom.altitudeDeg > 0
      ? 720 * sunGeom.windowCosTheta * (sunGeom.irradianceWm2 / 820)
      : 0;
  const naturalLux = (diffuseSkyLux + directSunLux) * naturalTransmission;

  // Physical blackbody luminance weighting for artificial light
  const lightLinear = kelvinToLinearRgb(sanitizeColorTemp(lightColorTemp));
  const relativeLuminance =
    0.2126 * lightLinear.r + 0.7152 * lightLinear.g + 0.0722 * lightLinear.b;
  const artificialLux = livingLightOn && !naturalOnly ? 235 * (0.72 + 0.28 * relativeLuminance) : 0;

  return {
    indoorTemp: roundTo(clamp(indoorTemp, 14, 45), 1),
    humidity: Math.round(clamp(humidity, 25, 85)),
    noiseDb: Math.round(clamp(noiseDb, 22, 95)),
    daylightLux: Math.round(clamp(naturalLux + artificialLux, 0, 1500)),
  };
}

/**
 * Compare closed ordinary window vs closed eco soundproof window under current
 * time-of-day and smart device settings so the UI shows accurate live deltas.
 */
export function computeEcoWindowComparison(state: HouseState): EcoWindowComparison {
  const ordinary = computeComfortMetrics({
    ...state,
    comfort: {
      ...state.comfort,
      windowOpen: false,
      ecoWindowEnabled: false,
    },
  });
  const eco = computeComfortMetrics({
    ...state,
    comfort: {
      ...state.comfort,
      windowOpen: false,
      ecoWindowEnabled: true,
    },
  });

  return {
    ordinaryTemp: ordinary.indoorTemp,
    ecoTemp: eco.indoorTemp,
    ordinaryNoise: ordinary.noiseDb,
    ecoNoise: eco.noiseDb,
    noiseReductionDb: Math.max(0, ordinary.noiseDb - eco.noiseDb),
    tempDiffC: roundTo(Math.abs(ordinary.indoorTemp - eco.indoorTemp), 1),
  };
}

interface HourlyDemandOptions {
  hour: number;
  ecoWindowEnabled: boolean;
  energySavingMode: boolean;
  windowOpen: boolean;
  acRunning: boolean;
  livingLightOn: boolean;
}

function computeHourlyDemandKw(options: HourlyDemandOptions): number {
  const {
    hour,
    ecoWindowEnabled,
    energySavingMode,
    windowOpen,
    acRunning,
    livingLightOn,
  } = options;
  const hIndex = Math.floor(normalizeHour(hour)) % 24;
  const baseProfile = BASE_APPLIANCE_PROFILE_KW[hIndex] ?? 1.0;
  const outdoorTemp = getOutdoorTemp(hour);
  const solarFactor = getSolarFactor(hour);
  const effectiveEcoWindow = ecoWindowEnabled && !windowOpen;

  const thermalDelta = Math.abs(outdoorTemp - 24);
  let thermalLoad = 0.25 + thermalDelta * (effectiveEcoWindow ? 0.045 : 0.11);
  if (acRunning) {
    thermalLoad += windowOpen ? 1.55 : 0.95;
  }

  const isEveningOrNight = solarFactor < 0.2;
  let lightingLoad = isEveningOrNight ? 0.35 : 0.08;
  if (livingLightOn) {
    lightingLoad += 0.22;
  }

  let totalDemand = baseProfile + thermalLoad + lightingLoad;

  if (effectiveEcoWindow) {
    totalDemand *= 0.88;
  }
  if (energySavingMode) {
    totalDemand *= 0.74;
  }

  return Math.max(0.15, totalDemand);
}

function computeSolarKwAtHour(hour: number, solarEnabled: boolean): number {
  if (!solarEnabled) {
    return 0;
  }
  const geom = computeSunGeometry(hour);
  if (geom.altitudeDeg <= 0 || geom.irradianceWm2 <= 0) {
    return 0;
  }
  // 2.6 kW peak residential single-story rooftop PV array driven by Lambert max(0, N·L)
  return clamp(2.6 * (geom.irradianceWm2 / 860), 0, 2.75);
}

export function computeHourlyEnergySeries(state: HouseState): HourlyEnergySeries {
  const { ecoWindowEnabled, windowOpen } = state.comfort;
  const { solarEnabled, energySavingMode } = state.green;
  const { acRunning, livingLightOn } = state.smart;

  const baselineLoadKw: number[] = [];
  const currentGridKw: number[] = [];
  const solarGenerationKw: number[] = [];

  for (let hour = 0; hour < 24; hour += 1) {
    // Fixed reference baseline: ordinary house with afternoon/evening HVAC and evening lights
    const baseline = computeHourlyDemandKw({
      hour,
      ecoWindowEnabled: false,
      energySavingMode: false,
      windowOpen: false,
      acRunning: hour >= 12 && hour <= 21,
      livingLightOn: hour >= 18 && hour <= 22,
    });
    const currentDemand = computeHourlyDemandKw({
      hour,
      ecoWindowEnabled,
      energySavingMode,
      windowOpen,
      acRunning,
      livingLightOn,
    });
    const solar = computeSolarKwAtHour(hour, solarEnabled);
    const gridDraw = Math.max(0, currentDemand - solar);

    baselineLoadKw.push(roundTo(baseline, 2));
    solarGenerationKw.push(roundTo(solar, 2));
    currentGridKw.push(roundTo(gridDraw, 2));
  }

  return {
    hours: [...HOURS_LABELS],
    baselineLoadKw,
    currentGridKw,
    solarGenerationKw,
  };
}

export function computeGreenMetrics(
  state: HouseState,
  hourlySeries?: HourlyEnergySeries,
): GreenMetrics {
  const series = hourlySeries ?? computeHourlyEnergySeries(state);
  const solarPowerKw = computeSolarKwAtHour(
    state.comfort.sunHour,
    state.green.solarEnabled,
  );
  const currentDemandKw = computeHourlyDemandKw({
    hour: state.comfort.sunHour,
    ecoWindowEnabled: state.comfort.ecoWindowEnabled,
    energySavingMode: state.green.energySavingMode,
    windowOpen: state.comfort.windowOpen,
    acRunning: state.smart.acRunning,
    livingLightOn: state.smart.livingLightOn,
  });
  const gridPowerUsageKw = Math.max(0, currentDemandKw - solarPowerKw);

  let netSavedKwh = 0;
  for (let i = 0; i < 24; i += 1) {
    const baseline = series.baselineLoadKw[i] ?? 0;
    const currentGrid = series.currentGridKw[i] ?? 0;
    netSavedKwh += baseline - currentGrid;
  }

  const waterSavedLiters = state.green.waterSavedLiters;

  return {
    solarPowerKw: roundTo(solarPowerKw, 2),
    gridPowerUsageKw: roundTo(gridPowerUsageKw, 2),
    dailySavedKwh: Math.max(0, roundTo(netSavedKwh, 1)),
    waterSavedLiters,
  };
}

function distanceFromRange(value: number, min: number, max: number): number {
  if (value < min) {
    return min - value;
  }
  if (value > max) {
    return value - max;
  }
  return 0;
}

export function computeScores(state: HouseState): HouseState['scores'] {
  const hasAlert = state.safety.fireAlarmActive || state.safety.fallDetected;

  // 1. Safety score
  let safety = 96;
  if (state.safety.fireAlarmActive) {
    safety -= 58;
  }
  if (state.safety.fallDetected) {
    safety -= 42;
  }
  if (hasAlert) {
    if (state.safety.emergencyCallStatus === 'calling') {
      safety += 10;
    } else if (state.safety.emergencyCallStatus === 'dispatched') {
      safety += 22;
    }
    if (state.smart.sceneMode === 'emergency') {
      safety += 8;
    }
  }

  // 2. Comfort score
  const {
    indoorTemp,
    humidity,
    noiseDb,
    daylightLux,
    ecoWindowEnabled,
    windowOpen,
    sunHour,
  } = state.comfort;
  const solarFactor = getSolarFactor(sunHour);
  const effectiveEcoWindow = ecoWindowEnabled && !windowOpen;

  const tempPenalty =
    distanceFromRange(indoorTemp, 22, 26) * 7 +
    Math.abs(indoorTemp - 24) * 1.1;
  const humidityPenalty = distanceFromRange(humidity, 40, 60) * 0.9;
  const noisePenalty = Math.max(0, noiseDb - 38) * 1.1;
  const luxRange: readonly [number, number] =
    solarFactor > 0.15 ? [250, 950] : [80, 420];
  const luxPenalty = distanceFromRange(daylightLux, luxRange[0], luxRange[1]) * 0.04;

  let comfort = 96 - tempPenalty - humidityPenalty - noisePenalty - luxPenalty;
  if (effectiveEcoWindow) {
    comfort += 5;
  }

  // 3. Green score
  let green = 42;
  if (state.green.solarEnabled) {
    green += 24;
  }
  if (state.green.rainwaterRecycleActive) {
    green += 14;
  }
  if (state.green.energySavingMode) {
    green += 12;
  }
  if (effectiveEcoWindow) {
    green += 8;
  }
  if (state.smart.acRunning && state.comfort.windowOpen) {
    green -= 14;
  }

  // 4. Smart score
  const sceneBonuses: Record<SmartSceneMode, number> = {
    home: 8,
    away: 10,
    sleep: 10,
    emergency: hasAlert ? 18 : 2,
  };
  let smart = 72 + sceneBonuses[state.smart.sceneMode];

  if (
    hasAlert &&
    (state.smart.sceneMode === 'emergency' ||
      state.safety.emergencyCallStatus !== 'idle')
  ) {
    smart += 10;
  }
  if (
    solarFactor > 0.45 &&
    state.smart.curtainOpenRatio > 0.4 &&
    state.smart.livingLightOn &&
    !hasAlert
  ) {
    smart -= 10;
  } else if (solarFactor <= 0.1 && state.smart.livingLightOn) {
    smart += 6;
  }
  if (state.smart.acRunning && state.comfort.windowOpen && !hasAlert) {
    smart -= 12;
  }
  if (
    (solarFactor <= 0.1 && state.smart.lightColorTemp <= 3600) ||
    (solarFactor > 0.1 && state.smart.lightColorTemp >= 4000)
  ) {
    smart += 4;
  }
  if (state.character.patrolEnabled && !state.safety.fallDetected) {
    smart += 4;
  }

  return {
    safety: Math.round(clamp(safety, SCORE_MIN, SCORE_MAX)),
    comfort: Math.round(clamp(comfort, SCORE_MIN, SCORE_MAX)),
    green: Math.round(clamp(green, SCORE_MIN, SCORE_MAX)),
    smart: Math.round(clamp(smart, SCORE_MIN, SCORE_MAX)),
  };
}

export function computeOverallScore(scores: HouseState['scores']): number {
  const average = (scores.safety + scores.comfort + scores.green + scores.smart) / 4;
  return Math.round(clamp(average, SCORE_MIN, SCORE_MAX));
}

export function recomputeDerivedHouseState(state: HouseState): void {
  const comfortMetrics = computeComfortMetrics(state);
  state.comfort.indoorTemp = comfortMetrics.indoorTemp;
  state.comfort.humidity = comfortMetrics.humidity;
  state.comfort.noiseDb = comfortMetrics.noiseDb;
  state.comfort.daylightLux = comfortMetrics.daylightLux;

  const greenMetrics = computeGreenMetrics(state);
  state.green.solarPowerKw = greenMetrics.solarPowerKw;
  state.green.gridPowerUsageKw = greenMetrics.gridPowerUsageKw;
  state.green.dailySavedKwh = greenMetrics.dailySavedKwh;
  state.green.waterSavedLiters = greenMetrics.waterSavedLiters;

  state.scores = computeScores(state);
}

export function createInitialHouseState(): HouseState {
  const comfortControls = createDefaultComfortControls();
  const greenControls = createDefaultGreenControls();

  const initialState: HouseState = {
    activeTab: 'overview',
    selectedObjectName: null,
    activePresetCamera: 'overview',
    fps: 0,
    safety: createDefaultSafety(),
    comfort: {
      ...comfortControls,
      indoorTemp: 24,
      humidity: 50,
      noiseDb: 40,
      daylightLux: 500,
    },
    green: {
      ...greenControls,
      solarPowerKw: 0,
      gridPowerUsageKw: 0,
      dailySavedKwh: 0,
      waterSavedLiters: 0,
    },
    smart: createDefaultSmart(),
    character: createDefaultCharacter(),
    scores: {
      safety: 96,
      comfort: 85,
      green: 78,
      smart: 88,
    },
  };

  recomputeDerivedHouseState(initialState);
  return initialState;
}

export function getScenePresetPatch(
  mode: SmartSceneMode,
  sunHour: number = DEFAULT_SUN_HOUR,
): {
  smart: HouseState['smart'];
  windowOpen?: boolean;
  energySavingMode?: boolean;
  characterAction?: CharacterAction;
} {
  const isDaylightAbundant = getSolarFactor(sunHour) > 0.35;

  switch (mode) {
    case 'home':
      return {
        smart: {
          sceneMode: 'home',
          livingLightOn: !isDaylightAbundant,
          lightColorTemp: isDaylightAbundant ? 4000 : 3400,
          curtainOpenRatio: isDaylightAbundant ? 0.8 : 0.3,
          acRunning: true,
        },
        energySavingMode: false,
        characterAction: 'Wave',
      };
    case 'sleep':
      return {
        smart: {
          sceneMode: 'sleep',
          livingLightOn: false,
          lightColorTemp: 2800,
          curtainOpenRatio: 0.05,
          acRunning: true,
        },
        windowOpen: false,
        energySavingMode: true,
        characterAction: 'Idle',
      };
    case 'away':
      return {
        smart: {
          sceneMode: 'away',
          livingLightOn: false,
          lightColorTemp: 4000,
          curtainOpenRatio: 0.2,
          acRunning: false,
        },
        windowOpen: false,
        energySavingMode: true,
        characterAction: 'Idle',
      };
    case 'emergency':
      return {
        smart: {
          sceneMode: 'emergency',
          livingLightOn: true,
          lightColorTemp: 6200,
          curtainOpenRatio: 1,
          acRunning: false,
        },
        windowOpen: true,
        energySavingMode: false,
      };
  }
}
