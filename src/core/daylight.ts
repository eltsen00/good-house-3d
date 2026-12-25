/**
 * Map the store's solar hour onto presentation parameters for the Three.js lights.
 *
 * The physics (solar altitude/azimuth, irradiance) lives in the shared simulation
 * engine owned by Member C; this module only turns it into light intensity, sun
 * colour, sky/ambient tint and tone-mapping exposure. Keeping it a pure function
 * makes it testable in Node and keeps the renderer free of business formulas.
 */
import { computeSunGeometry } from '../store/simulationEngine';
import { kelvinToSrgb } from '../store/colorPhysics';

export interface DaylightDirection {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface DaylightState {
  readonly sunHour: number;
  readonly altitudeDeg: number;
  /** Unit vector pointing from the house toward the sun (Y-up, +Z south, +X east). */
  readonly direction: DaylightDirection;
  readonly sunColor: string;
  readonly sunIntensity: number;
  readonly ambientIntensity: number;
  readonly hemisphereSky: string;
  readonly hemisphereGround: string;
  readonly background: string;
  readonly exposure: number;
  readonly isNight: boolean;
}

const NIGHT_SKY = '#0a1624';
const DAY_SKY = '#9dc4e3';
const NIGHT_HEMISPHERE_SKY = '#839ac1';
const DAY_HEMISPHERE_SKY = '#c2dfff';
const NIGHT_HEMISPHERE_GROUND = '#646276';
const DAY_HEMISPHERE_GROUND = '#958773';

const NIGHT_EXPOSURE = 1.24;
const DAY_EXPOSURE = 1;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** Hermite interpolation between two edges; returns 0 below edge0 and 1 above edge1. */
function smoothstep(edge0: number, edge1: number, value: number): number {
  if (edge1 <= edge0) return value >= edge1 ? 1 : 0;
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function readHex(hex: string): readonly [number, number, number] {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

function toHex(channel: number): string {
  return Math.round(clamp(channel, 0, 255)).toString(16).padStart(2, '0');
}

/** Linear blend of two `#rrggbb` colours; used for the sky and hemisphere tints. */
export function mixHex(from: string, to: string, t: number): string {
  const ratio = clamp(t, 0, 1);
  const [r1, g1, b1] = readHex(from);
  const [r2, g2, b2] = readHex(to);
  return `#${toHex(r1 + (r2 - r1) * ratio)}${toHex(g1 + (g2 - g1) * ratio)}${toHex(b1 + (b2 - b1) * ratio)}`;
}

export function computeDaylight(sunHour: number): DaylightState {
  const geometry = computeSunGeometry(sunHour);
  const altitude = geometry.altitudeDeg;
  const sunSin = Math.max(0, Math.min(1, geometry.direction.y));
  const isNight = altitude <= 0;

  const skyT = smoothstep(-9, 23, altitude);
  const twilight = 1 - smoothstep(0, 19, Math.abs(altitude-2));
  const warmth = smoothstep(0, 45, altitude);
  const kelvin = 2400 + 4100 * warmth;

  return {
    sunHour: geometry.hour,
    altitudeDeg: altitude,
    direction: geometry.direction,
    sunColor: kelvinToSrgb(kelvin).hex,
    sunIntensity: isNight ? 0 : 0.18 + 3.42 * Math.pow(sunSin, 0.55),
    ambientIntensity: 0.72 + 0.84 * smoothstep(-7, 26, altitude),
    hemisphereSky: mixHex(mixHex(NIGHT_HEMISPHERE_SKY, DAY_HEMISPHERE_SKY, skyT), '#ffd1b0', twilight * .58),
    hemisphereGround: mixHex(NIGHT_HEMISPHERE_GROUND, DAY_HEMISPHERE_GROUND, skyT),
    background: mixHex(NIGHT_SKY, DAY_SKY, skyT),
    exposure: NIGHT_EXPOSURE - (NIGHT_EXPOSURE - DAY_EXPOSURE) * skyT,
    isNight,
  };
}
