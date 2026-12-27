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
  const fire = root.getObjectByName('Safety_FireCore');
  assert.equal(fire.position.x,-3.586);
  assert.equal(fire.position.z,-5.215);
  assert.ok(fire.position.y + fire.scale.y < 1.795, 'fire must clear the hood filters');
  assert.equal(fire.material.depthTest,true);
  assert.equal(fire.material.depthWrite,false);
  assert.equal(root.getObjectByName('Safety_FireBounce').visible,true);
  let noiseFreed = false;
  fire.material.uniforms.uNoise.value.addEventListener('dispose',()=>{noiseFreed = true;});
  assert.equal(root.getObjectByName('Safety_EscapeRoute_Kitchen')?.visible, true);
  assert.equal(root.getObjectByName('Safety_EscapeRoute_Living')?.visible, false);

  // 2. Switch to living room fire
  state.safety.fireLocation = 'living';
  for (let i = 0; i < 4; i += 1) safety.update(0.05, state);
  assert.equal(safety.currentFireZone, 'living');
  assert.equal(root.getObjectByName('Safety_FireBounce').visible,false);
  assert.ok(Math.abs(fire.position.y-fire.scale.y-.495)<1e-6);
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
  assert.equal(noiseFreed,true);
});

test('wall alarm lenses pulse with a depth-tested wash behind their housing and reset to unlit', () => {
  const {scene,root} = buildMockHouse();
  const state = createInitialHouseState();
  const safety = new SafetyModule();
  safety.init(scene,root);
  const signals = root.getObjectByName('Safety_WallSignals');
  assert.equal(signals.visible,false);
  for (const room of ['Living','Kitchen']) {
    const lens = signals.getObjectByName('Safety_Flash_'+room);
    const wash = signals.getObjectByName('Safety_Wash_'+room);
    const housing = root.getObjectByName('Safety_Sounder_'+room);
    assert.equal(housing.visible,true);
    assert.equal(wash.material.depthTest,true);
    assert.equal(lens.material.depthTest,true);
    assert.equal(lens.geometry.type,'SphereGeometry');
    assert.ok(lens.position.distanceTo(housing.position)<.02);
    assert.ok(wash.position.distanceTo(housing.position)<.02);
    assert.equal(wash.material.uniforms.uLevel,lens.material.uniforms.uLevel);
  }
  state.safety.fireAlarmActive=true;
  state.safety.emergencyCallStatus='dispatched';
  safety.update(.05,state);
  const uniforms=signals.getObjectByName('Safety_Flash_Living').material.uniforms;
  assert.equal(signals.visible,true);
  assert.equal(uniforms.uTint.value.getHex(),0xff1809);
  assert.ok(uniforms.uLevel.value>.9);
  for(let i=0;i<9;i++) safety.update(.05,state);
  assert.ok(uniforms.uLevel.value<.35);
  safety.reset();
  assert.equal(signals.visible,false);
  safety.dispose();
  assert.equal(root.getObjectByName('Safety_WallSignals'),undefined);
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

test('fall locator follows the hips with no pillar or alarm cones over the resident', () => {
  const { scene, root, resident } = buildMockHouse();
  const state = createInitialHouseState();
  const safety = new SafetyModule();
  const hips = new Object3D();
  hips.name = 'mixamorigHips';
  resident.add(hips);
  safety.init(scene, root);
  state.safety.fallDetected = true;
  hips.position.set(.1, .12, -.8);
  safety.update(.05, state);
  const ring = root.getObjectByName('Safety_FallSosRings');
  assert.ok(Math.abs(ring.position.z - (resident.position.z - .8)) < .001);
  assert.equal(root.getObjectByName('Safety_FallSosPillar'), undefined);
  const indicators = root.getObjectByName('Safety_AlarmBeacons').children;
  assert.deepEqual(indicators.map(led => led.name), ['Safety_HallIndicator']);
  assert.ok(indicators.every(led => led.geometry.parameters.radius < .03));
  assert.equal(root.getObjectByName('Safety_LivingDetector'), undefined);
  const living = root.getObjectByName('Safety_Sounder_Living');
  assert.equal(living.position.x, 2.32);
  assert.ok(living.position.y > 1.38 && living.position.y < 1.55);
  assert.ok(Math.abs(living.position.z + .521) < .015);
  assert.ok(living.geometry.parameters.radiusBottom * 2 * living.scale.x < .139);
  safety.dispose();
});

test('kitchen sensor moves to the wall and the ceiling spray clears the extractor', () => {
  const { scene, root } = buildMockHouse();
  const sensor = new Object3D();
  sensor.name = 'Sensor_Fire_Kitchen';
  sensor.position.set(-3.58, 3.245, -4.369);
  const original = sensor.position.clone();
  root.add(sensor);
  const safety = new SafetyModule();
  safety.init(scene, root);
  const wall = root.getObjectByName('Safety_Sounder_Kitchen');
  assert.ok(sensor.position.y < 2 && sensor.position.distanceTo(wall.position) < .02);
  const nozzle = root.getObjectByName('Safety_Sprinkler_Kitchen');
  assert.ok(nozzle.position.y > 3.3 && nozzle.position.y < 3.32);
  const state = createInitialHouseState();
  state.safety.fireLocation = 'kitchen';
  state.safety.fireAlarmActive = true;
  safety.update(.05, state);
  safety.startSprinklerExtinguish();
  const { position, aVelocity } = root.getObjectByName('Safety_SprinklerMist').geometry.attributes;
  assert.ok(Math.abs(position.getY(0) - nozzle.position.y) < .001);
  assert.ok(Math.hypot(position.getX(0) - nozzle.position.x, position.getZ(0) - nozzle.position.z) < .02);
  for (let i = 0; i < position.count; i++) {
    const zAt = y => position.getZ(i) + (y - position.getY(i)) * aVelocity.getZ(i) / aVelocity.getY(i);
    assert.ok(zAt(1.8) > -4.91, 'spray clipped the hood');
    assert.ok(Math.abs(zAt(1.015) + 5.215) < .33, 'spray missed the stove');
  }
  safety.reset();
  assert.ok(sensor.position.distanceTo(wall.position) < .02);
  safety.dispose();
  assert.ok(sensor.position.equals(original));
  assert.deepEqual(sensor.scale.toArray(), [1,1,1]);
});

test('SafetyModule escape chevrons point forward, hall indicator stays warning-tinted during active fire, and sprinkler extinguishes cleanly', () => {
  const { scene, root } = buildMockHouse();
  const state = createInitialHouseState();
  const safety = new SafetyModule();
  safety.init(scene, root);

  const ribbon = root.getObjectByName('Safety_EscapeRoute_Kitchen');
  assert.ok(
    ribbon.material.fragmentShader.includes('+ edgeDist * 0.42'),
    'escape chevron shader must lead forward at center (+edgeDist)',
  );

  // Active fire with rescue dispatched must keep the hall indicator amber/red.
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
  const nozzle = root.getObjectByName('Safety_Sprinkler_Living');
  const spray = root.getObjectByName('Safety_SprinklerMist').geometry.attributes.position;
  assert.ok(nozzle.position.y > 3.3 && nozzle.position.y < 3.32);
  assert.ok(nozzle.position.z < 1.967 - .65);
  assert.ok(Math.abs(spray.getY(0) - nozzle.position.y) < .001);
  assert.ok(Math.hypot(spray.getX(0) - nozzle.position.x, spray.getZ(0) - nozzle.position.z) < .02);
  safety.update(0.1, state);
  assert.equal(root.getObjectByName('Safety_SprinklerMist')?.visible, true);

  const fire = root.getObjectByName('Safety_FireCore');
  for (let i = 0; i < 24; i += 1) {
    safety.update(0.1, state);
    if (finished) assert.equal(fire.visible,false,'do not flash back on when sprinklers stop');
  }
  assert.equal(finished, true);
  assert.equal(safety.isSprinklerActive, false);
  assert.equal(root.getObjectByName('Safety_SprinklerMist')?.visible, false);

  safety.dispose();
});
