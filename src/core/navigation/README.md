# Walk navigation infrastructure

`WalkController` is independent of Pinia/HouseState and does not own OrbitControls,
selection, renderer, model assets, or room presets. Units are world-space metres, Y up.

```ts
import { Vector3 } from 'three';
import { WalkController } from './navigation/WalkController';

const walk = new WalkController(camera, canvas, {
  onMessage: message => showStatus(message),
  onExitRequested: () => setNavigationMode('orbit'),
  isCollidable: mesh => mesh.type !== 'SkinnedMesh', // application decides exclusions
});
walk.setModel(root);
walk.setSpawn(new Vector3(x, floorY, z)); // FOOT position, not camera eye!
// Viewer: cancel Orbit transition, save pose, disable Orbit+picker, skip rig.update.
walk.enter(); // validates floor support and capsule clearance; throws on failure
walk.update(deltaSeconds);
// Viewer: walk.exit(), restore saved Orbit pose and enable Orbit+picker.
walk.clearModel(); // before unloading source assets
walk.dispose(); // idempotent, does not dispose any shared geometry/material
```

Animated characters should be excluded or marked
`userData.collidable = false` on their root.

## API

- `constructor(camera: PerspectiveCamera, canvas: HTMLCanvasElement, options?: WalkControllerOptions)`
- `setModel(root: Object3D): void`: exits, resets configured spawn, rebuilds a static
  Octree snapshot of world-space mesh triangles. Empty worlds are legal for Orbit;
  `enter` rejects them. InstancedMesh transforms are applied. Parent/mesh
  `userData.collidable === false` excludes the entire subtree. Optional
  `isCollidable(mesh)` excludes additional meshes. Source nodes are never retained.
- `clearModel(): void`: exits, releases the snapshot, forgets configured spawn.
- `setSpawn(feetWorld: Vector3): void`: copies a calibrated navigation point for
  the next entry, then validates it at entry time. Call **after** `setModel`.
- `enter(spawnFeet?: Vector3): void`: explicit point overrides configuration for this
  entry. Failed validation leaves `active === false`, reports through `onMessage`
  and throws a useful Error. Feet can snap up at most 0.15m / down 0.35m to the real
  supporting surface; this is not teleportation through walls. Camera eye is 1.6m.
  Without configuration a bounded model-relative search tests actual floors,
  footprint support and standing clearance. It is a fallback, not room semantics.
- `exit(): void`: clears input/drag/velocity, leaves camera pose to the owner.
- `get active(): boolean`
- `setEnabled(enabled: boolean): void`: pause/resume without changing mode; disabling
  clears all held input. Viewer should disable for pause, zero-size, context loss.
- `update(deltaSeconds: number): void`: frame delta capped to 0.1s; adaptive substeps
  limit movement to radius/4. Capsule radius 0.25m, height 1.7m; gravity, terminal
  velocity and per-contact sliding. Non-finite/non-positive deltas do nothing.
- `reset(): void`: clears input; when active returns to validated entry spawn.
- `dispose(): void`: safe repeatedly; removes every listener and restores tabindex
  if the controller changed it. Calls after disposal that require a world throw.

Options: `onMessage`, `onExitRequested`, `isCollidable`, `speed` (default 2.8 m/s,
0.1–100), `gravity` (20 m/s², 0.1–100), `lookSensitivity` (0.003 radians/pixel),
`boundsPadding` (1m). Escape only requests exit through the callback; it cannot
silently desynchronise the viewer's navigation mode.

## Interaction/lifecycle

Click the canvas to focus; only then WASD is consumed. No pointer lock or browser
permission required. Left-drag looks around; pitch is clamped short of the poles,
yaw wraps and roll stays zero. Pointer capture is released on blur/cancel/exit.
Input/textarea/select/contenteditable and modifier shortcuts are not captured.
Window/canvas blur, focus moving away, document hiding, disable, mode exit,
model replacement, reset and disposal clear held keys. Hiding is detected by the
controller even if the viewer is temporarily not rendering.

The owner must call `exit` at **load start** (including failed/cancelled loads), on
preset changes and mode switches; `setModel` also exits on successful replacement.
Do not call `CameraRig.update` while walking: OrbitControls may update the camera
even when its `enabled` flag is false. HouseState preset coordination stays in the
viewer, not this infrastructure.

The snapshot treats collision triangles as two-sided regardless of material.side
or winding. It does not create a synthetic infinite floor. Horizontal escape or
falling below the finite world returns to entry spawn, clears input and reports a
message; an invalid recovery point throws and exits instead of allowing flight.
Dynamic doors/animated/deformed geometry require a rebuild or a future dynamic
collider implementation. This is walking, not a stair-climbing/jumping system;
opening clearance must fit the capsule. Surface-based collision requires valid
architectural collision surfaces; do not choose spawn points buried deeply inside
closed solid volumes or use decorative/noisy assets as collision proxies.

## Deterministic regression

```sh
node --test src/core/tests/navigation.test.mjs
```

Uses installed Vite to transpile TS in-memory, Node event-target canvas doubles,
and explicitly named technical plane/box fixtures (not a substitute residence).
Covers thin walls from both sides at 100m/s, large deltas, diagonal sliding/speed,
real door openings/low lintels, gravity/floor landing, bounds and internal holes,
focus/typing and lifecycle clearing, drag limits, spawn failures, transforms,
filters/two-sided triangles, Escape ownership, model clearing and repeat disposal.
No packages, business state or browser automation dependencies are added.
