import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Group, Object3D, PointLight, Scene } from 'three';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('../../../../', import.meta.url)),
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
});
after(() => server.close());

const { SafetyModule } = await server.ssrLoadModule('/src/modules/safety/SafetyModule.ts');
const { createInitialHouseState } = await server.ssrLoadModule('/src/store/simulationEngine.ts');

function buildMockHouse() {
  const scene = new Scene();
  const root = new Group();
  root.name = 'House';

  const stove = new Object3D();
  stove.name = 'Kitchen_Stove';
  stove.position.set(-3.35, 1.0, -5.18);

  const table = new Object3D();
  table.name = 'Living_CoffeeTable_Curated';
  table.position.set(4.15, 0.56, 1.75);

  const resident = new Object3D();
  resident.name = 'Character_Resident';
  resident.position.set(1.65, 0.054, 2.2);

  root.add(stove, table, resident);
  scene.add(root);
  return { scene, root, resident };
}

test('SafetyModule adds no scene PointLights, drives kitchen/living fire + escape route, and cleans up on reset/dispose', () => {
  const { scene, root } = buildMockHouse();
  const state = createInitialHouseState();
  const safety = new SafetyModule();

  safety.init(scene, root);
  assert.equal(
    scene.children.filter((child) => child instanceof PointLight).length,
    0,
    'SafetyModule must not add PointLights that disturb VillaLighting shader slots',
  );
  assert.equal(safety.isFireVisible, false);
  assert.equal(safety.isEscapePathVisible, false);
  assert.equal(safety.isFallMarkerVisible, false);

  // 1. Trigger kitchen fire
  state.safety.fireAlarmActive = true;
  state.safety.fireLocation = 'kitchen';
  for (let i = 0; i < 8; i += 1) safety.update(0.05, state);
  assert.equal(safety.isFireVisible, true);
  assert.equal(safety.isEscapePathVisible, true);
  assert.equal(safety.currentFireZone, 'kitchen');
  assert.equal(root.getObjectByName('Safety_EscapeRoute_Kitchen')?.visible, true);
  assert.equal(root.getObjectByName('Safety_EscapeRoute_Living')?.visible, false);

  // 2. Switch to living room fire
  state.safety.fireLocation = 'living';
  for (let i = 0; i < 4; i += 1) safety.update(0.05, state);
  assert.equal(safety.currentFireZone, 'living');
  assert.equal(root.getObjectByName('Safety_EscapeRoute_Kitchen')?.visible, false);
  assert.equal(root.getObjectByName('Safety_EscapeRoute_Living')?.visible, true);

  // 3. Reset clears all visuals immediately and allows re-triggering
  safety.reset();
  assert.equal(safety.isFireVisible, false);
  assert.equal(safety.isEscapePathVisible, false);
  assert.equal(root.getObjectByName('Safety_AlarmBeacons')?.visible, false);

  safety.update(0.05, state);
  assert.equal(safety.isFireVisible, true);

  // 4. Dispose leaves zero overlay children attached to rootModel
  safety.dispose();
  assert.equal(root.getObjectByName('Safety_Overlay'), undefined);
});

test('SafetyModule tracks resident fall position and shifts SOS beacon color across rescue call states', () => {
  const { scene, root, resident } = buildMockHouse();
  const state = createInitialHouseState();
  const safety = new SafetyModule();
  safety.init(scene, root);

  state.safety.fallDetected = true;
  state.safety.emergencyCallStatus = 'idle';
  resident.position.set(1.82, 0.054, 2.74);
  for (let i = 0; i < 6; i += 1) safety.update(0.05, state);

  assert.equal(safety.isFallMarkerVisible, true);
  const ring = root.getObjectByName('Safety_FallSosRings');
  assert.ok(ring, 'fall SOS ring mesh should exist');
  assert.ok(Math.abs(ring.position.x - 1.82) < 0.001);
  assert.ok(Math.abs(ring.position.z - 2.74) < 0.001);

  // Verify call status transitions (calling -> dispatched) update shader tint cleanly
  state.safety.emergencyCallStatus = 'calling';
  safety.update(0.05, state);
  const callingHex = ring.material.uniforms.uColor.value.getHex();
  assert.equal(callingHex, 0xf59e0b);

  state.safety.emergencyCallStatus = 'dispatched';
  safety.update(0.05, state);
  const dispatchedHex = ring.material.uniforms.uColor.value.getHex();
  assert.equal(dispatchedHex, 0x10b981);

  safety.dispose();
});

test('SafetyModule escape chevrons point forward, ceiling beacons stay warning-tinted during active fire, and sprinkler extinguishes cleanly', () => {
  const { scene, root } = buildMockHouse();
  const state = createInitialHouseState();
  const safety = new SafetyModule();
  safety.init(scene, root);

  const ribbon = root.getObjectByName('Safety_EscapeRoute_Kitchen');
  assert.ok(
    ribbon.material.fragmentShader.includes('+ edgeDist * 0.42'),
    'escape chevron shader must lead forward at center (+edgeDist)',
  );

  // Active fire with rescue dispatched must keep ceiling alarm warning amber/red (not green)
  state.safety.fireAlarmActive = true;
  state.safety.fireLocation = 'living';
  state.safety.emergencyCallStatus = 'dispatched';
  for (let i = 0; i < 6; i += 1) safety.update(0.05, state);
  const beacons = root.getObjectByName('Safety_AlarmBeacons');
  const firstDome = beacons.children[0];
  assert.equal(firstDome.material.color.getHex(), 0xf97316);

  // Trigger ceiling sprinkler extinguish sequence
  let finished = false;
  safety.startSprinklerExtinguish(() => {
    finished = true;
    state.safety.fireAlarmActive = false;
  });
  assert.equal(safety.isSprinklerActive, true);
  safety.update(0.1, state);
  assert.equal(root.getObjectByName('Safety_SprinklerMist')?.visible, true);

  for (let i = 0; i < 24; i += 1) safety.update(0.1, state);
  assert.equal(finished, true);
  assert.equal(safety.isSprinklerActive, false);
  assert.equal(root.getObjectByName('Safety_SprinklerMist')?.visible, false);

  safety.dispose();
});
