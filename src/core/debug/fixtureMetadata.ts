/** Navigation-only fixture, not the project's house or real room layout.
 * Coordinates use the original GLB scene transform unchanged (Y up).
 * Provenance and geometric verification: ./fixtures/README.md.
 * Asset URL/material replacement intentionally belong to the integrating caller.
 */
export const collisionWorldFixtureMetadata = {
  id: 'three-r187-collision-world',
  label: '导航技术测试场（非正式住宅）',
  isResidentialModel: false,
  sourceUrl: 'https://raw.githubusercontent.com/mrdoob/three.js/r187/examples/models/gltf/collision-world.glb',
  author: 'Paul Brunt (supereggbert), three.js authors',
  license: 'MIT',
  byteLength: 94556,
  sha256: '07524c7fd5829c6dc354d0b129f78943c47a8737d141496c6d611f5ee2d00864',
  bounds: {
    min: [-15.203739166259766, -2.9039840698242188, -14.126470565795898],
    max: [19.15411376953125, 5.696079254150391, 20.23138427734375],
  },
  /** Feet have 0.02 clearance; camera eye is 1.65 above measured floor. */
  recommendedSpawn: {
    feet: [-4, 0.7979, 4],
    cameraPosition: [-4, 2.4279, 4],
    lookAt: [-4, 2.4279, -2],
    floorY: 0.7779,
  },
  /** Actual WalkController defaults: hold W for 10s, stable against wall, no reset.
   * Set camera lookAt BEFORE enter(), which preserves yaw and recalibrates eye Y.
   */
  wallAcceptance: {
    feet: [16, 0.2898, 0],
    cameraPosition: [16, 1.8718, 0],
    lookAt: [20, 1.8718, 0],
    wallPlaneX: 17.02608871459961,
    wallNormal: [-1, 0, 0],
    wallYRange: [0.26976919174194336, 1.9897570610046387],
    wallZRange: [-4.886232376098633, 1.54937744140625],
    expectedFinalFeet: [16.77608771459961, 0.2697701917419435, 0.0000239762696097],
    expectedFinalCamera: [16.77608771459961, 1.8697701917419436, 0.0000239762696097],
    tolerance: 0.003,
    heldSeconds: 10,
  },
  /** Each point is independently clear. NOT a promise of inter-preset walkability. */
  viewpoints: [
    { id: 'test-west-platform', label: '测试视点：西侧平台', position: [-10, 2.132, 12], lookAt: [-10, 2.132, 16], floorY: 0.482 },
    { id: 'test-central-walkway', label: '测试视点：中央高台', position: [-4, 2.4279, 4], lookAt: [-4, 2.4279, -2], floorY: 0.7779 },
    { id: 'test-lower-basin', label: '测试视点：下层平地', position: [0, -0.0948, 0], lookAt: [4, -0.0948, 0], floorY: -1.7448 },
    { id: 'test-east-lane', label: '测试视点：东侧通道', position: [16, 1.9198, 0], lookAt: [16, 1.9198, -6], floorY: 0.2698 },
    { id: 'test-east-lane-end', label: '测试视点：东侧通道端部', position: [16, 1.9198, -10], lookAt: [16, 1.9198, -4], floorY: 0.2698 },
  ],
  /** Centerline samples every <=0.1 units, capsule radius .35 and height 1.8. */
  verifiedWalkingSegments: [
    { from: [-10, 0.482, 12], to: [-10, 0.482, 16], samples: 41 },
    { from: [-4, 0.7779, 4], to: [-4, 0.7779, -8], samples: 121 },
    { from: [0, -1.7448, 0], to: [4, -1.7448, 0], samples: 41 },
    { from: [16, 0.2698, 16], to: [16, 0.2698, -10], samples: 261 },
  ],
} as const
