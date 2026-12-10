import type { HouseState, PresetCameraId } from '@/types/houseState';
import {
  clamp,
  computeSunGeometry,
  getOutdoorTemp,
} from '@/store/simulationEngine';

export type MinimapMode = 'temperature' | 'daylight' | 'plan';

export interface WorldBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface MinimapRoom {
  readonly id: string;
  readonly label: string;
  readonly cameraId: PresetCameraId;
  readonly x: number;
  readonly z: number;
  readonly w: number;
  readonly h: number;
  readonly isIndoor: boolean;
}

export interface CameraFrustum2D {
  readonly x: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirZ: number;
  readonly fovRad: number;
  readonly range: number;
  readonly isOverhead: boolean;
}

export interface ScalarGrid {
  readonly cols: number;
  readonly rows: number;
  readonly minVal: number;
  readonly maxVal: number;
  readonly values: Float32Array;
}

export interface ContourSegment {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export const MINIMAP_WORLD_BOUNDS: WorldBounds = {
  minX: -8.5,
  maxX: 8.5,
  minZ: -7.0,
  maxZ: 7.0,
};

// Orthogonal floorplan (1 unit = 1 meter, centered near world origin)
export const MINIMAP_ROOMS: readonly MinimapRoom[] = [
  {
    id: 'secondBedroom',
    label: '次卧',
    cameraId: 'bedroom',
    x: -6.6,
    z: -5.8,
    w: 4.5,
    h: 4.4,
    isIndoor: true,
  },
  {
    id: 'bath',
    label: '卫',
    cameraId: 'overview',
    x: -2.1,
    z: -5.8,
    w: 3.3,
    h: 4.4,
    isIndoor: true,
  },
  {
    id: 'bedroom',
    label: '主卧',
    cameraId: 'bedroom',
    x: 1.2,
    z: -5.8,
    w: 5.4,
    h: 4.4,
    isIndoor: true,
  },
  {
    id: 'kitchen',
    label: '厨房',
    cameraId: 'kitchen',
    x: -6.6,
    z: -1.4,
    w: 4.8,
    h: 4.2,
    isIndoor: true,
  },
  {
    id: 'living',
    label: '客厅',
    cameraId: 'living',
    x: -1.8,
    z: -1.4,
    w: 5.4,
    h: 4.2,
    isIndoor: true,
  },
  {
    id: 'roof',
    label: '光伏区',
    cameraId: 'roof',
    x: 3.6,
    z: -1.4,
    w: 3.0,
    h: 4.2,
    isIndoor: true,
  },
  {
    id: 'yard',
    label: '南向庭院',
    cameraId: 'overview',
    x: -7.2,
    z: 2.8,
    w: 14.4,
    h: 3.4,
    isIndoor: false,
  },
];

const CAMERA_POSES_XZ: Record<
  PresetCameraId,
  { readonly pos: readonly [number, number]; readonly target: readonly [number, number] }
> = {
  overview: { pos: [7.6, 6.2], target: [0, 0] },
  living: { pos: [4.8, 5.4], target: [0, 0.4] },
  kitchen: { pos: [-5.6, 4.8], target: [-3.2, 0.5] },
  bedroom: { pos: [5.6, -4.8], target: [2.2, -3.2] },
  roof: { pos: [0, 0.1], target: [0, 0] },
};

export function getCameraFrustum2D(cameraId: PresetCameraId): CameraFrustum2D {
  if (cameraId === 'roof') {
    return {
      x: 0,
      z: -0.6,
      dirX: 0,
      dirZ: 1,
      fovRad: Math.PI / 3,
      range: 5.0,
      isOverhead: true,
    };
  }
  const pose = CAMERA_POSES_XZ[cameraId];
  const dx = pose.target[0] - pose.pos[0];
  const dz = pose.target[1] - pose.pos[1];
  const len = Math.hypot(dx, dz) || 1;
  return {
    x: pose.pos[0],
    z: pose.pos[1],
    dirX: dx / len,
    dirZ: dz / len,
    fovRad: (58 * Math.PI) / 180,
    range: 5.8,
    isOverhead: false,
  };
}

interface ScalarProbe {
  readonly x: number;
  readonly z: number;
  readonly value: number;
}

function buildProbes(state: HouseState, mode: Exclude<MinimapMode, 'plan'>): readonly ScalarProbe[] {
  const sun = computeSunGeometry(state.comfort.sunHour);
  const baseTemp = state.comfort.indoorTemp;
  const outdoorTemp = getOutdoorTemp(state.comfort.sunHour);
  const baseLux = state.comfort.daylightLux;
  const isFireKitchen = state.safety.fireAlarmActive && state.safety.fireLocation !== 'living';
  const isFireLiving = state.safety.fireAlarmActive && state.safety.fireLocation === 'living';

  if (mode === 'temperature') {
    const southWindowGain =
      sun.altitudeDeg > 0 && !state.comfort.ecoWindowEnabled ? 1.8 : 0.4;
    const acOffset = state.smart.acRunning ? -2.4 : 0.3;
    const ventOffset = state.comfort.windowOpen ? (outdoorTemp - baseTemp) * 0.45 : 0;

    return [
      { x: 0.5, z: 2.6, value: baseTemp + southWindowGain + ventOffset },
      { x: 0.8, z: 0.6, value: baseTemp + (isFireLiving ? 7.5 : 0) },
      { x: 2.8, z: -0.9, value: baseTemp + acOffset },
      { x: -4.2, z: 0.5, value: baseTemp + 0.6 + (isFireKitchen ? 8.5 : 0) },
      { x: 3.9, z: -3.6, value: baseTemp - 0.5 + (state.smart.acRunning ? -1.0 : 0) },
      { x: -4.4, z: -3.6, value: baseTemp - 0.4 },
      { x: 0.0, z: 4.9, value: outdoorTemp },
    ];
  }

  // Daylight scalar probes (lux) reacting to solar direction vector L, curtains, and living light
  const southDirect = sun.altitudeDeg > 0 ? Math.max(0, sun.direction.z) : 0;
  const eastDirect = sun.altitudeDeg > 0 ? Math.max(0, sun.direction.x) : 0;
  const westDirect = sun.altitudeDeg > 0 ? Math.max(0, -sun.direction.x) : 0;
  const curtainFactor = 0.25 + 0.75 * state.smart.curtainOpenRatio;
  const lampLux = state.smart.livingLightOn ? 280 : 0;

  return [
    { x: 0.8, z: 2.5, value: baseLux * (1.1 + 0.35 * southDirect) * curtainFactor },
    { x: 0.8, z: 0.6, value: baseLux * 0.92 + lampLux },
    { x: 4.8, z: 0.6, value: baseLux * (0.8 + 0.55 * eastDirect) },
    { x: -4.4, z: 0.6, value: baseLux * (0.7 + 0.6 * westDirect) },
    { x: 3.9, z: -3.6, value: baseLux * (0.45 + 0.4 * eastDirect) },
    { x: -4.4, z: -3.6, value: baseLux * (0.42 + 0.35 * westDirect) },
    { x: 0.0, z: 4.9, value: sun.altitudeDeg > 0 ? Math.min(950, sun.irradianceWm2) : 25 },
  ];
}

/**
 * Inverse Distance Weighting (IDW, p = 2) spatial interpolation on a 2D regular grid.
 */
export function computeIdwScalarGrid(
  state: HouseState,
  mode: Exclude<MinimapMode, 'plan'>,
  cols = 44,
  rows = 34,
): ScalarGrid {
  const probes = buildProbes(state, mode);
  const values = new Float32Array(cols * rows);
  const { minX, maxX, minZ, maxZ } = MINIMAP_WORLD_BOUNDS;
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const epsilon = 0.45;

  for (let r = 0; r < rows; r += 1) {
    const worldZ = minZ + ((r + 0.5) / rows) * spanZ;
    for (let c = 0; c < cols; c += 1) {
      const worldX = minX + ((c + 0.5) / cols) * spanX;
      let weightSum = 0;
      let weightedValSum = 0;

      for (let i = 0; i < probes.length; i += 1) {
        const probe = probes[i]!;
        const dx = worldX - probe.x;
        const dz = worldZ - probe.z;
        const w = 1 / (dx * dx + dz * dz + epsilon);
        weightSum += w;
        weightedValSum += w * probe.value;
      }

      values[r * cols + c] = weightSum > 0 ? weightedValSum / weightSum : 0;
    }
  }

  return {
    cols,
    rows,
    minVal: mode === 'temperature' ? 16 : 0,
    maxVal: mode === 'temperature' ? 34 : 900,
    values,
  };
}

function interpolateIso(t0: number, t1: number, v0: number, v1: number, iso: number): number {
  const denom = v1 - v0;
  if (Math.abs(denom) < 1e-6) {
    return (t0 + t1) * 0.5;
  }
  return t0 + clamp((iso - v0) / denom, 0, 1) * (t1 - t0);
}

/**
 * Standard 16-case Marching Squares isoline extraction in normalized [0, 1] grid coordinates.
 * Edges: 0 = top, 1 = right, 2 = bottom, 3 = left.
 */
export function extractMarchingSquaresSegments(
  grid: ScalarGrid,
  isoValue: number,
): ContourSegment[] {
  const { cols, rows, values } = grid;
  const segments: ContourSegment[] = [];
  const invCols = 1 / Math.max(1, cols - 1);
  const invRows = 1 / Math.max(1, rows - 1);

  for (let r = 0; r < rows - 1; r += 1) {
    for (let c = 0; c < cols - 1; c += 1) {
      const v00 = values[r * cols + c] ?? 0;
      const v10 = values[r * cols + c + 1] ?? 0;
      const v11 = values[(r + 1) * cols + c + 1] ?? 0;
      const v01 = values[(r + 1) * cols + c] ?? 0;

      const caseIndex =
        (v00 >= isoValue ? 8 : 0) |
        (v10 >= isoValue ? 4 : 0) |
        (v11 >= isoValue ? 2 : 0) |
        (v01 >= isoValue ? 1 : 0);

      if (caseIndex === 0 || caseIndex === 15) {
        continue;
      }

      const x0 = c * invCols;
      const x1 = (c + 1) * invCols;
      const y0 = r * invRows;
      const y1 = (r + 1) * invRows;

      const edgePoint = (edge: number): readonly [number, number] => {
        switch (edge) {
          case 0:
            return [interpolateIso(x0, x1, v00, v10, isoValue), y0];
          case 1:
            return [x1, interpolateIso(y0, y1, v10, v11, isoValue)];
          case 2:
            return [interpolateIso(x0, x1, v01, v11, isoValue), y1];
          default:
            return [x0, interpolateIso(y0, y1, v00, v01, isoValue)];
        }
      };

      const pushPair = (eA: number, eB: number): void => {
        const pA = edgePoint(eA);
        const pB = edgePoint(eB);
        segments.push({ x1: pA[0], y1: pA[1], x2: pB[0], y2: pB[1] });
      };

      switch (caseIndex) {
        case 1:
        case 14:
          pushPair(3, 2);
          break;
        case 2:
        case 13:
          pushPair(2, 1);
          break;
        case 3:
        case 12:
          pushPair(3, 1);
          break;
        case 4:
        case 11:
          pushPair(0, 1);
          break;
        case 5: {
          const centerAvg = (v00 + v10 + v11 + v01) * 0.25;
          if (centerAvg >= isoValue) {
            pushPair(3, 0);
            pushPair(2, 1);
          } else {
            pushPair(3, 2);
            pushPair(0, 1);
          }
          break;
        }
        case 6:
        case 9:
          pushPair(0, 2);
          break;
        case 7:
        case 8:
          pushPair(3, 0);
          break;
        case 10: {
          const centerAvg = (v00 + v10 + v11 + v01) * 0.25;
          if (centerAvg >= isoValue) {
            pushPair(0, 1);
            pushPair(3, 2);
          } else {
            pushPair(3, 0);
            pushPair(2, 1);
          }
          break;
        }
      }
    }
  }

  return segments;
}

export function hitTestMinimapRoom(worldX: number, worldZ: number): MinimapRoom | null {
  for (let i = 0; i < MINIMAP_ROOMS.length; i += 1) {
    const room = MINIMAP_ROOMS[i]!;
    if (
      worldX >= room.x &&
      worldX <= room.x + room.w &&
      worldZ >= room.z &&
      worldZ <= room.z + room.h
    ) {
      return room;
    }
  }
  return null;
}
