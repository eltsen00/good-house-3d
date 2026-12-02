/**
 * TECHNICAL DEBUG FIXTURE ONLY — not a house, character or production model.
 * Produces a self-contained GLB 2.0; does not create any Three.js scene objects.
 * Three independently pickable Debug_* nodes deliberately share mesh/material:
 * selection code must clone a material before modifying an individual object.
 * Y-up, one unit = one metre, each block rests on y=0. The host enables shadows.
 */
export function createFixtureGlb(): ArrayBuffer {
  // Four CCW vertices per face, viewed from outside. Separate vertices preserve
  // hard cube normals while all three nodes reuse the same indexed geometry.
  const faces = [
    { normal: [0, 0, 1], vertices: [-.5, -.5, .5, .5, -.5, .5, .5, .5, .5, -.5, .5, .5] },
    { normal: [0, 0, -1], vertices: [.5, -.5, -.5, -.5, -.5, -.5, -.5, .5, -.5, .5, .5, -.5] },
    { normal: [1, 0, 0], vertices: [.5, -.5, .5, .5, -.5, -.5, .5, .5, -.5, .5, .5, .5] },
    { normal: [-1, 0, 0], vertices: [-.5, -.5, -.5, -.5, -.5, .5, -.5, .5, .5, -.5, .5, -.5] },
    { normal: [0, 1, 0], vertices: [-.5, .5, .5, .5, .5, .5, .5, .5, -.5, -.5, .5, -.5] },
    { normal: [0, -1, 0], vertices: [-.5, -.5, -.5, .5, -.5, -.5, .5, -.5, .5, -.5, -.5, .5] },
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const face of faces) {
    const base = positions.length / 3;
    positions.push(...face.vertices);
    for (let vertex = 0; vertex < 4; vertex++) normals.push(...face.normal);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const positionBytes = positions.length * 4;
  const normalBytes = normals.length * 4;
  const indexBytes = indices.length * 2;
  const binLength = positionBytes + normalBytes + indexBytes;
  const bin = new ArrayBuffer(binLength);
  const binary = new DataView(bin);
  // Explicit little-endian encoding, independent of the host's typed-array order.
  positions.forEach((value, index) => binary.setFloat32(index * 4, value, true));
  normals.forEach((value, index) => binary.setFloat32(positionBytes + index * 4, value, true));
  indices.forEach((value, index) => binary.setUint16(positionBytes + normalBytes + index * 2, value, true));

  const json = {
    asset: {
      version: '2.0',
      generator: 'good-house-3d technical debug fixture (NOT a production model)',
      extras: { purpose: 'Picking / shared-material isolation / GLB loading / shadow diagnostics', units: 'metres' },
    },
    scene: 0,
    scenes: [{ name: 'Debug_TechnicalFixture_NotProduction', nodes: [0, 1, 2] }],
    nodes: [
      { name: 'Debug_Block_Left', mesh: 0, translation: [-1.6, .5, 0] },
      { name: 'Debug_Block_Centre', mesh: 0, translation: [0, .75, -.4], scale: [.8, 1.5, .8] },
      { name: 'Debug_Block_Right', mesh: 0, translation: [1.6, .35, .4], scale: [1.2, .7, 1.2] },
    ],
    meshes: [{ name: 'Debug_SharedCube', primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0, mode: 4 }] }],
    materials: [{
      name: 'Debug_SharedMaterial_CloneBeforeHighlight',
      pbrMetallicRoughness: { baseColorFactor: [.22, .52, .72, 1], metallicFactor: 0, roughnessFactor: .75 },
    }],
    buffers: [{ byteLength: binLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positionBytes, target: 34962 },
      { buffer: 0, byteOffset: positionBytes, byteLength: normalBytes, target: 34962 },
      { buffer: 0, byteOffset: positionBytes + normalBytes, byteLength: indexBytes, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-.5, -.5, -.5], max: [.5, .5, .5] },
      { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR', min: [0], max: [23] },
    ],
  };
  const encoded = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = Math.ceil(encoded.byteLength / 4) * 4;
  const paddedBinLength = Math.ceil(binLength / 4) * 4;
  const result = new ArrayBuffer(12 + 8 + jsonLength + 8 + paddedBinLength);
  const header = new DataView(result);
  header.setUint32(0, 0x46546c67, true); // glTF
  header.setUint32(4, 2, true);
  header.setUint32(8, result.byteLength, true);
  header.setUint32(12, jsonLength, true);
  header.setUint32(16, 0x4e4f534a, true); // JSON
  const output = new Uint8Array(result);
  output.fill(0x20, 20, 20 + jsonLength); // JSON padding must be spaces.
  output.set(encoded, 20);
  const binHeader = 20 + jsonLength;
  header.setUint32(binHeader, paddedBinLength, true);
  header.setUint32(binHeader + 4, 0x004e4942, true); // BIN + zero padding.
  output.set(new Uint8Array(bin), binHeader + 8);
  return result;
}
