export interface LinearRgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export interface SrgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly hex: string;
  readonly css: string;
}

export type ScalarLutKind = 'temperature' | 'daylight' | 'noise';

const LUT_LEVELS = 256;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

function toHexByte(channel255: number): string {
  return Math.round(Math.min(255, Math.max(0, channel255)))
    .toString(16)
    .padStart(2, '0');
}

function formatSrgb(r255: number, g255: number, b255: number): SrgbColor {
  const r = Math.round(Math.min(255, Math.max(0, r255)));
  const g = Math.round(Math.min(255, Math.max(0, g255)));
  const b = Math.round(Math.min(255, Math.max(0, b255)));
  return {
    r,
    g,
    b,
    hex: `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`,
    css: `rgb(${r}, ${g}, ${b})`,
  };
}

/** IEC 61966-2-1 linear light [0,1] -> gamma-encoded sRGB channel [0,1]. */
export function linearToSrgbChannel(linear: number): number {
  const c = clamp01(linear);
  if (c <= 0.0031308) {
    return 12.92 * c;
  }
  return 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/** IEC 61966-2-1 sRGB channel [0,1] -> linear light [0,1]. */
export function srgbToLinearChannel(srgb: number): number {
  const c = clamp01(srgb);
  if (c <= 0.04045) {
    return c / 12.92;
  }
  return Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * Compute CIE 1931 chromaticity (xc, yc) on the Planckian locus
 * using Kang et al. (2002) rational polynomial approximation (1667K - 25000K).
 */
export function kelvinToCieXy(kelvin: number): { readonly x: number; readonly y: number } {
  const t = Number.isFinite(kelvin)
    ? Math.min(25000, Math.max(1667, kelvin))
    : 4000;
  const invT = 1 / t;
  const invT2 = invT * invT;
  const invT3 = invT2 * invT;

  const xc =
    t <= 4000
      ? -0.2661239e9 * invT3 - 0.2343589e6 * invT2 + 0.8776956e3 * invT + 0.17991
      : -3.0258469e9 * invT3 + 2.1070379e6 * invT2 + 0.2226347e3 * invT + 0.24039;

  const xc2 = xc * xc;
  const xc3 = xc2 * xc;

  const yc =
    t <= 2222
      ? -1.1063814 * xc3 - 1.3481102 * xc2 + 2.18555832 * xc - 0.20219683
      : t <= 4000
        ? -0.9549476 * xc3 - 1.37418593 * xc2 + 2.09137015 * xc - 0.16748867
        : 3.081758 * xc3 - 5.8733867 * xc2 + 3.75112997 * xc - 0.37001483;

  return { x: xc, y: yc };
}

/**
 * Convert color temperature (Kelvin) to normalized Linear Rec.709 RGB [0, 1]
 * via CIE 1931 XYZ and the standard D65 XYZ->LinearRGB matrix.
 */
export function kelvinToLinearRgb(kelvin: number): LinearRgb {
  const { x, y } = kelvinToCieXy(kelvin);
  const safeY = Math.max(1e-6, y);

  // Normalize luminance Y = 1.0
  const capX = x / safeY;
  const capY = 1.0;
  const capZ = (1 - x - safeY) / safeY;

  // CIE XYZ -> Linear Rec.709 / sRGB gamut matrix
  const rawR = 3.2404542 * capX - 1.5371385 * capY - 0.4985314 * capZ;
  const rawG = -0.969266 * capX + 1.8760108 * capY + 0.041556 * capZ;
  const rawB = 0.0556434 * capX - 0.2040259 * capY + 1.0572252 * capZ;

  const r = Math.max(0, rawR);
  const g = Math.max(0, rawG);
  const b = Math.max(0, rawB);
  const peak = Math.max(r, g, b, 1e-6);

  return {
    r: clamp01(r / peak),
    g: clamp01(g / peak),
    b: clamp01(b / peak),
  };
}

/** Convert color temperature (Kelvin) to gamma-corrected sRGB color. */
export function kelvinToSrgb(kelvin: number): SrgbColor {
  const linear = kelvinToLinearRgb(kelvin);
  return formatSrgb(
    linearToSrgbChannel(linear.r) * 255,
    linearToSrgbChannel(linear.g) * 255,
    linearToSrgbChannel(linear.b) * 255,
  );
}

/** Generate a physically accurate CSS linear-gradient across 2700K - 6500K. */
export function getColorTempGradientCss(steps = 9): string {
  const count = Math.max(2, Math.round(steps));
  const stops: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const ratio = i / (count - 1);
    const kelvin = 2700 + ratio * (6500 - 2700);
    const pct = Math.round(ratio * 100);
    stops.push(`${kelvinToSrgb(kelvin).hex} ${pct}%`);
  }
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

interface LutStop {
  readonly t: number;
  readonly linear: LinearRgb;
}

function srgbStop(t: number, r255: number, g255: number, b255: number): LutStop {
  return {
    t,
    linear: {
      r: srgbToLinearChannel(r255 / 255),
      g: srgbToLinearChannel(g255 / 255),
      b: srgbToLinearChannel(b255 / 255),
    },
  };
}

const LUT_DEFINITIONS: Record<ScalarLutKind, readonly LutStop[]> = {
  // Cool cyan -> comfort green -> warm amber -> alert coral
  temperature: [
    srgbStop(0.0, 56, 189, 248),
    srgbStop(0.42, 34, 197, 94),
    srgbStop(0.74, 245, 158, 11),
    srgbStop(1.0, 239, 68, 68),
  ],
  // Night indigo -> ambient sky -> warm daylight gold -> high solar cream
  daylight: [
    srgbStop(0.0, 23, 37, 68),
    srgbStop(0.32, 14, 165, 233),
    srgbStop(0.72, 250, 204, 21),
    srgbStop(1.0, 254, 249, 195),
  ],
  // Quiet emerald -> moderate amber -> loud red
  noise: [
    srgbStop(0.0, 16, 185, 129),
    srgbStop(0.5, 234, 179, 8),
    srgbStop(1.0, 239, 68, 68),
  ],
};

function buildLutTable(stops: readonly LutStop[]): Uint8ClampedArray {
  const table = new Uint8ClampedArray(LUT_LEVELS * 4);
  for (let i = 0; i < LUT_LEVELS; i += 1) {
    const t = i / (LUT_LEVELS - 1);
    let left = stops[0]!;
    let right = stops[stops.length - 1]!;

    for (let s = 0; s < stops.length - 1; s += 1) {
      const curr = stops[s]!;
      const next = stops[s + 1]!;
      if (t >= curr.t && t <= next.t) {
        left = curr;
        right = next;
        break;
      }
    }

    const span = Math.max(1e-6, right.t - left.t);
    const alpha = clamp01((t - left.t) / span);
    const linR = left.linear.r + (right.linear.r - left.linear.r) * alpha;
    const linG = left.linear.g + (right.linear.g - left.linear.g) * alpha;
    const linB = left.linear.b + (right.linear.b - left.linear.b) * alpha;

    const offset = i * 4;
    table[offset] = Math.round(linearToSrgbChannel(linR) * 255);
    table[offset + 1] = Math.round(linearToSrgbChannel(linG) * 255);
    table[offset + 2] = Math.round(linearToSrgbChannel(linB) * 255);
    table[offset + 3] = 255;
  }
  return table;
}

const lutCache: Partial<Record<ScalarLutKind, Uint8ClampedArray>> = {};

/** Retrieve cached 256x4 RGBA scientific lookup table for zero-GC ImageData rasterization. */
export function getLutTable(kind: ScalarLutKind): Uint8ClampedArray {
  const cached = lutCache[kind];
  if (cached) {
    return cached;
  }
  const built = buildLutTable(LUT_DEFINITIONS[kind]);
  lutCache[kind] = built;
  return built;
}

/** Sample cached LUT at normalized scalar t in [0, 1]. */
export function sampleLut(kind: ScalarLutKind, t: number): SrgbColor {
  const table = getLutTable(kind);
  const index = Math.round(clamp01(t) * (LUT_LEVELS - 1));
  const offset = index * 4;
  return formatSrgb(
    table[offset] ?? 0,
    table[offset + 1] ?? 0,
    table[offset + 2] ?? 0,
  );
}

export function sampleTemperatureColor(tempC: number): SrgbColor {
  return sampleLut('temperature', clamp01((tempC - 16) / (34 - 16)));
}

export function sampleDaylightColor(lux: number): SrgbColor {
  return sampleLut('daylight', clamp01(lux / 900));
}

export function sampleNoiseColor(noiseDb: number): SrgbColor {
  return sampleLut('noise', clamp01((noiseDb - 28) / (75 - 28)));
}
