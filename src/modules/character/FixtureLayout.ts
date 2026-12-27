// Metres in the shipped villa. Origins sit just outside the diffuser so
// the fitting doesn't block its own shadow pass. X/Z follow the mesh centres.
export const fixedEmitters = {
  living: [4.337, 3.052, 1.967],
  entry: [-.026, 3.074, 3.31],
  dining: [-4.752, 1.916, -1.391],
  kitchen: [-4.463, 3.114, -3.762],
} as const;

// Z-aligned diffuser under the three doors of the kitchen prep cabinet.
export const prepStrip = { centre: [-6.698, 1.624, -2.53], length: 1.52 } as const;

// The bath ceiling lights are separate from the switchable vanity strip.
// Keep room selection bounds independent of the two measured disc centres.
export const bathCeilings = [
  { name: 'Senior', room: [1.13, .054, -3.96], x: 1.2315, y: 3.0575, z: [-4.685, -3.408] },
  { name: 'East', room: [-4.69, 3.654, 2.19], x: -3.691, secondX: -5.82, y: 6.4275, z: [1.72, 2.38] },
  { name: 'Main', room: [-5.59, 6.954, 2.71], x: -5.750, y: 9.7275, z: [2.091, 3.505] },
] as const;

// Ceiling disc underside and bedside shade centres. Horizontal placement
// already matches the embedded coordinates in each Bedroom_* group.
const bedroomHeights: Record<string, [number,number]> = {
  Bedroom_1F_Senior: [3.1035, 1.122],
  Bedroom_2F_A: [6.4315, 5.075],
  Bedroom_2F_B: [6.4315, 4.722],
  Bedroom_2F_C: [6.4315, 4.722],
  Bedroom_3F_Guest: [9.7315, 8.452],
  Bedroom_3F_Master: [9.7315, 8.375],
};

export function bedroomLightKey(room: string) {
  return room === 'Bedroom_3F_Master' ? 'Light_Master_Suite' : 'Light_'+room;
}

export function bedroomEmitters(name: string, source: number[]) {
  const values = source.slice();
  const heights = bedroomHeights[name];
  if (heights) {
    values[1] = heights[0] - .075;
    values[4] = values[7] = heights[1];
  }
  return values;
}
