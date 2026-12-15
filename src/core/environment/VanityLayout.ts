// World-space mirror centres, 2 mm toward the basin inside the opal rim.
// Shared by the reflector and the object inspector, without loading WebGL in the HUD.
export const vanityLayout = [
  { name: 'Senior', x: .3655, y: 1.612, z: -3.195, facing: 1 },
  { name: 'West', x: -4.9565, y: 5.211, z: 1.286, facing: -1 },
  { name: 'East', x: -2.5415, y: 5.211, z: 1.286, facing: -1 },
  { name: 'Main', x: -4.3925, y: 8.511, z: 1.878, facing: -1 },
] as const;
