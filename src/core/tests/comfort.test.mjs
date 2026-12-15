import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { BoxGeometry, Mesh, MeshStandardMaterial, Object3D, Scene, Vector3 } from 'three';

// Same in-memory TS loader as the other core suites: no HTTP server, no DOM.
const root = fileURLToPath(new URL('../../../', import.meta.url));
const server = await createServer({
  root, configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
});
after(async () => { await server.close(); });

const { computeDaylight, mixHex } = await server.ssrLoadModule('/src/core/daylight.ts');
const { ComfortModule } = await server.ssrLoadModule('/src/modules/comfort/ComfortModule.ts');
const { AirflowField } = await server.ssrLoadModule('/src/modules/comfort/AirflowField.ts');
const { SlidingWindow } = await server.ssrLoadModule('/src/modules/comfort/SlidingWindow.ts');

test('villa window uses the four frame bays, reverses in place and restores shared assets', () => {
  const root = new Object3D();
  const frame = new Object3D();
  frame.name = 'Window_LivingRoom_Frame';
  const pane = new Mesh(new BoxGeometry(5.18,2.92,.07), new MeshStandardMaterial());
  pane.name = 'Window_LivingRoom_Glass';
  pane.position.set(4.65,1.62,5.92);
  root.add(frame,pane);
  let disposed = 0;
  pane.geometry.addEventListener('dispose', () => disposed++);
  const rig = SlidingWindow.mount(root);
  const group = root.getObjectByName('Window_LivingRoom_Sliding');
  assert.equal(pane.visible,false);
  assert.deepEqual(group.position.toArray(),pane.position.toArray());
  assert.equal(group.children.length,4);
  const [left,fixed,right] = group.children;
  const x = left.position.x;
  const edge = fixed.position.x;
  assert.equal(rig.update(.4,true,false),.5);
  assert.ok(left.position.x < x && left.position.x > edge);
  assert.equal(left.position.x,-right.position.x);
  assert.ok(rig.update(.1,false,false)<.5);
  assert.equal(rig.update(1,true,true),1);
  assert.equal(fixed.position.x,edge);
  assert.ok(group.children.every(leaf => leaf.children[1].visible));
  rig.reset();
  assert.equal(left.position.x,x);
  assert.ok(group.children.every(leaf => !leaf.children[1].visible));
  rig.dispose();
  assert.equal(pane.visible,true);
  assert.equal(group.parent,null);
  assert.equal(disposed,0);
  pane.geometry.dispose();
  pane.material.dispose();
});

test('airflow follows the opening, fades and leaves no extra objects on teardown', () => {
  const root = new Object3D();
  const anchor = new Object3D();
  anchor.name = 'Window_LivingRoom_Glass';
  root.add(anchor);
  const field = new AirflowField();
  field.init(new Scene(),root);
  const lines = root.getObjectByName('Comfort_Streamlines');
  assert.equal(lines.visible,false);
  field.setTarget(1);
  field.update(.1);
  assert.equal(lines.visible,true);
  field.setTarget(0);
  for (let i=0; i<90; i++) field.update(1/60);
  assert.equal(lines.visible,false);
  field.dispose();
  assert.deepEqual(root.children,[anchor]);
});

const stateOf = (sunHour, windowOpen) => ({ comfort: { sunHour, windowOpen } });
const length = (direction) => Math.hypot(direction.x, direction.y, direction.z);

test('daylight: night has no sun light and stays unit-normalised', () => {
  const night = computeDaylight(1);
  assert.equal(night.isNight, true);
  assert.equal(night.sunIntensity, 0);
  assert.ok(night.ambientIntensity > 0, '夜晚仍需环境光才能看清室内');
  assert.ok(Math.abs(length(night.direction) - 1) < 1e-6);
  assert.ok(night.direction.y < 0, '午夜太阳位于地平线以下');
});

test('daylight: noon is brighter than morning and both are valid sRGB hex', () => {
  const morning = computeDaylight(8);
  const noon = computeDaylight(12);
  assert.equal(noon.isNight, false);
  assert.ok(noon.sunIntensity > 2, `正午主光应足够强，实得 ${noon.sunIntensity}`);
  assert.ok(noon.sunIntensity > morning.sunIntensity);
  assert.ok(noon.direction.y > 0.8, '正午太阳应接近天顶');
  for (const value of [morning, noon]) {
    assert.match(value.sunColor, /^#[0-9a-f]{6}$/);
    assert.match(value.background, /^#[0-9a-f]{6}$/);
    assert.match(value.hemisphereSky, /^#[0-9a-f]{6}$/);
    assert.ok(value.exposure > 0.2 && value.exposure < 2);
  }
});

test('daylight: sky colour is dark at night and light at noon', () => {
  const parse = (hex) => Number.parseInt(hex.slice(1), 16);
  const night = parse(computeDaylight(1).background);
  const day = parse(computeDaylight(12).background);
  const channelSum = (value) => ((value >> 16) & 0xff) + ((value >> 8) & 0xff) + (value & 0xff);
  assert.ok(channelSum(day) > channelSum(night));
});

test('mixHex interpolates and clamps', () => {
  assert.equal(mixHex('#000000', '#ffffff', 0), '#000000');
  assert.equal(mixHex('#000000', '#ffffff', 1), '#ffffff');
  assert.equal(mixHex('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(mixHex('#000000', '#ffffff', 5), '#ffffff');
  assert.equal(mixHex('#000000', '#ffffff', Number.NaN), '#000000');
});

test('airflow: window anchor enables particles only while the window is open', () => {
  const scene = new Scene();
  const rootModel = new Object3D();
  rootModel.name = 'House';
  const windowNode = new Object3D();
  windowNode.name = 'Window_LivingRoom';
  windowNode.position.set(0, 1.5, 3);
  rootModel.add(windowNode);
  scene.add(rootModel);

  const field = new AirflowField();
  field.init(scene, rootModel);
  assert.equal(field.hasAnchor, true);

  field.setTarget(1);
  for (let frame = 0; frame < 40; frame += 1) field.update(1 / 60);
  assert.equal(field.isEmitted, true);

  field.setTarget(0);
  for (let frame = 0; frame < 180; frame += 1) field.update(1 / 60);
  assert.equal(field.isEmitted, false);

  field.dispose();
  field.update(1 / 60);
  assert.equal(field.isEmitted, false);
});

test('airflow: a model without window nodes degrades quietly', () => {
  const scene = new Scene();
  const rootModel = new Object3D();
  rootModel.name = 'House_NoWindows';
  scene.add(rootModel);

  const field = new AirflowField();
  field.init(scene, rootModel);
  assert.equal(field.hasAnchor, false);
  field.setTarget(1);
  for (let frame = 0; frame < 30; frame += 1) field.update(1 / 60);
  assert.equal(field.isEmitted, false);
  field.dispose();
});

test('comfort module: pushes daylight only when sunHour changes and tracks window state', () => {
  const scene = new Scene();
  const rootModel = new Object3D();
  rootModel.name = 'House';
  const windowNode = new Object3D();
  windowNode.name = 'Window_LivingRoom';
  windowNode.position.set(0.5, 1.4, 2.6);
  rootModel.add(windowNode);
  scene.add(rootModel);

  const calls = [];
  const module = new ComfortModule({ setDaylight: (value) => calls.push(value) });
  module.init(scene, rootModel);

  module.update(1 / 60, stateOf(10, true));
  module.update(1 / 60, stateOf(10, true));
  assert.equal(calls.length, 1, '同一 sunHour 不应重复重建光照');
  assert.equal(calls[0].sunHour, 10);

  module.update(1 / 60, stateOf(12.5, false));
  assert.equal(calls.length, 2);
  assert.equal(calls[1].sunHour, 12.5);

  module.reset();
  module.update(1 / 60, stateOf(12.5, false));
  assert.equal(calls.length, 3, 'reset 后应重新下发一次光照');

  module.dispose();
});

test('comfort module: airflow anchor is local to the model root, not world space', () => {
  // Guards the root.worldToLocal() conversion: if the root is translated, the
  // stream must still start at the window node's world position.
  const scene = new Scene();
  const rootModel = new Object3D();
  rootModel.name = 'House';
  rootModel.position.set(5, 0, -2);
  const windowNode = new Object3D();
  windowNode.name = 'Window_LivingRoom';
  windowNode.position.set(0, 1.2, 0);
  rootModel.add(windowNode);
  scene.add(rootModel);

  const field = new AirflowField();
  field.init(scene, rootModel);
  assert.equal(field.hasAnchor, true);

  const points = rootModel.getObjectByName('Comfort_Airflow');
  assert.ok(points, '粒子应作为模型根的子节点');
  const attribute = points.geometry.getAttribute('position');
  const nearWindow = Math.abs(attribute.getX(0)) < 1.6
    && Math.abs(attribute.getY(0) - 1.2) < 0.6
    && Math.abs(attribute.getZ(0)) < 1.6;
  assert.ok(nearWindow, `首颗粒子应位于根部局部坐标的窗口附近，实得 ${attribute.getX(0)},${attribute.getY(0)},${attribute.getZ(0)}`);
  worldCheck(rootModel);
  field.dispose();
});

function worldCheck(rootModel) {
  const world = rootModel.localToWorld(new Vector3(0, 1.2, 0));
  assert.ok(world.x > 4.9 && world.z < -1.9, '窗口世界坐标应随根节点平移');
}
