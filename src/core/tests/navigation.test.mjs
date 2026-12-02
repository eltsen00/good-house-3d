import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Vector3 } from 'three';

const server = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
});
after(async () => { await server.close(); });
const { WalkController } = await server.ssrLoadModule('/src/core/navigation/WalkController.ts');

// Explicit technical collision fixtures, NOT a replacement house/model or business Store.
const resources = [];
after(() => { for (const resource of resources) resource.dispose(); });
function block(root, dimensions, position) {
  const geometry = new BoxGeometry(...dimensions), material = new MeshBasicMaterial();
  resources.push(geometry, material);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'NavigationTest_TechnicalWall';
  mesh.position.set(...position);
  root.add(mesh);
  return mesh;
}
function fixture({ wall = false, door = false, floorSize = 40 } = {}) {
  const root = new Group();
  block(root, [floorSize, 0.2, floorSize], [0, -0.1, 0]);
  if (wall) block(root, [0.08, 4, 30], [0, 2, 0]);
  if (door) {
    // A 1m wide x 2.1m high opening in a thin technical barrier along Z=0.
    block(root, [4.5, 3, 0.08], [-2.75, 1.5, 0]);
    block(root, [4.5, 3, 0.08], [2.75, 1.5, 0]);
    block(root, [1, 0.9, 0.08], [0, 2.55, 0]);
  }
  return root;
}

class FakeTarget extends EventTarget {
  listeners = new Map();
  addEventListener(type, fn, options) { super.addEventListener(type, fn, options); this.listeners.set(type, (this.listeners.get(type) ?? 0) + 1); }
  removeEventListener(type, fn, options) { super.removeEventListener(type, fn, options); this.listeners.set(type, (this.listeners.get(type) ?? 0) - 1); }
  count() { return [...this.listeners.values()].reduce((a, b) => a + b, 0); }
}
class FakeCanvas extends FakeTarget {
  tabIndex = -1;
  attributes = new Map();
  capture = null;
  isContentEditable = false;
  constructor(document) { super(); this.ownerDocument = document; }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  setAttribute(name, value) { this.attributes.set(name, value); if (name === 'tabindex') this.tabIndex = +value; }
  removeAttribute(name) { this.attributes.delete(name); if (name === 'tabindex') this.tabIndex = -1; }
  closest() { return null; }
  focus() { this.ownerDocument.activeElement = this; this.ownerDocument.dispatchEvent(new Event('focusin')); }
  setPointerCapture(id) { this.capture = id; }
  hasPointerCapture(id) { return this.capture === id; }
  releasePointerCapture() { this.capture = null; }
}
function event(target, type, values = {}) {
  const e = new Event(type, { cancelable: true });
  for (const [key, value] of Object.entries(values)) Object.defineProperty(e, key, { value });
  target.dispatchEvent(e);
  return e;
}
function harness(model = fixture(), options = {}) {
  const window = new FakeTarget(), document = new FakeTarget();
  document.defaultView = window; document.hidden = false; document.activeElement = null;
  const canvas = new FakeCanvas(document), camera = new PerspectiveCamera(45, 1, 0.05, 250);
  const messages = [];
  const walk = new WalkController(camera, canvas, { onMessage: text => messages.push(text), ...options });
  walk.setModel(model);
  const enter = (feet = new Vector3(-3, 0, 3)) => { walk.enter(feet); canvas.focus(); };
  const key = (code, type = 'keydown', values = {}) => event(canvas, type, { code, ...values });
  const advance = (seconds, dt = 1 / 60) => { for (let i = 0; i < Math.round(seconds / dt); i += 1) walk.update(dt); };
  return { walk, camera, canvas, document, window, messages, enter, key, advance };
}
function near(actual, expected, epsilon = 0.003) { assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`); }

test('high speed and huge delta cannot tunnel through a thin wall (either side)', () => {
  for (const side of [-1, 1]) {
    const h = harness(fixture({ wall: true }), { speed: 100 });
    h.enter(new Vector3(side * 3, 0, 0));
    h.key(side === -1 ? 'KeyD' : 'KeyA');
    for (let frame = 0; frame < 20; frame += 1) h.walk.update(5);
    assert.ok(side * h.camera.position.x >= 0.289, h.camera.position.toArray().join(','));
    assert.ok(side * h.camera.position.x < 0.3);
    near(h.camera.position.y, 1.6);
    h.walk.dispose();
  }
});

test('diagonal movement slides along wall without crossing or vertical climbing', () => {
  const h = harness(fixture({ wall: true }), { speed: 8 });
  h.enter(new Vector3(-2, 0, 5)); h.key('KeyD'); h.key('KeyW'); h.advance(1.5);
  assert.ok(h.camera.position.x <= -0.289 && h.camera.position.x >= -0.3);
  assert.ok(h.camera.position.z < -2);
  near(h.camera.position.y, 1.6);
  h.walk.dispose();
});

test('standing capsule passes a 1m door but barrier and low lintel block it', () => {
  const h = harness(fixture({ door: true }));
  h.enter(new Vector3(0, 0, 3)); h.key('KeyW'); h.advance(2);
  assert.ok(h.camera.position.z < -2);
  h.enter(new Vector3(1, 0, 3)); h.key('KeyW'); h.advance(2);
  assert.ok(h.camera.position.z >= 0.289);
  h.walk.dispose();
  const root = fixture();
  block(root, [1, 1.5, 0.1], [0, 2.05, 0]); // opening only 1.3m high
  const low = harness(root);
  low.enter(new Vector3(0, 0, 2)); low.key('KeyW'); low.advance(2);
  assert.ok(low.camera.position.z >= 0.29);
  low.walk.dispose();
});

test('diagonal speed is normalized, delta splitting preserves distance, pitch does not change walking speed', () => {
  const straight = harness(), diagonal = harness();
  for (const h of [straight, diagonal]) h.enter(new Vector3(0, 0, 0));
  straight.key('KeyW'); diagonal.key('KeyW'); diagonal.key('KeyD');
  straight.advance(1, 1 / 30); diagonal.advance(1, 1 / 120);
  near(Math.hypot(straight.camera.position.x, straight.camera.position.z), 2.8, 1e-6);
  near(Math.hypot(diagonal.camera.position.x, diagonal.camera.position.z), 2.8, 1e-6);
  for (const h of [straight, diagonal]) h.walk.dispose();
});

test('gravity drops onto lower real floor and stabilizes at 1.6m eye height', () => {
  const root = fixture();
  block(root, [2, 1, 2], [0, 0.5, 0]);
  const h = harness(root);
  h.enter(new Vector3(0, 1, 0)); near(h.camera.position.y, 2.602);
  h.key('KeyD'); h.advance(1); h.key('KeyD', 'keyup'); h.advance(2);
  near(h.camera.position.y, 1.6);
  for (let i = 0; i < 30; i += 1) h.walk.update(0.1);
  near(h.camera.position.y, 1.6);
  h.walk.dispose();
});

test('out-of-bounds and falling over an internal hole return to entry rather than falling forever', () => {
  const h = harness(fixture({ floorSize: 6 }), { speed: 20 });
  h.enter(new Vector3(0, 0, 0)); h.key('KeyD'); h.advance(2);
  near(h.camera.position.x, 0); near(h.camera.position.z, 0);
  assert.ok(h.messages.some(text => text.includes('返回出生点')));
  h.walk.dispose();
  const root = new Group();
  block(root, [4, 0.2, 8], [-4, -0.1, 0]);
  block(root, [4, 0.2, 8], [4, -0.1, 0]);
  const hole = harness(root);
  hole.enter(new Vector3(-3, 0, 0)); hole.key('KeyD'); hole.advance(3);
  near(hole.camera.position.x, -3); near(hole.camera.position.y, 1.6);
  assert.ok(hole.messages.some(text => text.includes('返回出生点')));
  hole.walk.dispose();
});

test('focus/typing rules: only focused canvas captures WASD; controls, modifiers and hidden state do not', () => {
  const h = harness(); h.walk.enter(new Vector3(0, 0, 0));
  assert.equal(h.key('KeyW').defaultPrevented, false); h.advance(0.5); near(h.camera.position.z, 0);
  h.canvas.focus();
  for (const values of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) assert.equal(h.key('KeyW', 'keydown', values).defaultPrevented, false);
  h.advance(0.5); near(h.camera.position.z, 0);
  assert.equal(h.key('KeyW').defaultPrevented, true); h.advance(0.5); assert.ok(h.camera.position.z < -1);
  const z = h.camera.position.z;
  h.document.activeElement = { isContentEditable: true }; event(h.document, 'focusin');
  assert.equal(h.key('KeyW').defaultPrevented, false); h.advance(0.5); near(h.camera.position.z, z);
  h.canvas.focus(); h.key('KeyW'); h.document.hidden = true; event(h.document, 'visibilitychange');
  h.document.hidden = false; h.advance(0.5); near(h.camera.position.z, z);
  for (const target of [{ isContentEditable: true }, { closest: () => ({ tagName: 'INPUT' }) }, { closest: () => ({ tagName: 'TEXTAREA' }) }]) {
    assert.equal(h.key('KeyW', 'keydown', { target }).defaultPrevented, false);
  }
  h.walk.dispose();
});

test('blur, disable, mode exit, reset and model replacement clear held inputs', () => {
  for (const clear of [h => event(h.window, 'blur'), h => { h.walk.setEnabled(false); h.walk.setEnabled(true); }, h => { h.walk.exit(); h.walk.enter(new Vector3(0, 0, 0)); }, h => h.walk.reset(), h => { h.walk.setModel(fixture()); h.walk.enter(new Vector3(0, 0, 0)); }]) {
    const h = harness(); h.enter(new Vector3(0, 0, 0)); h.key('KeyW'); clear(h);
    const z = h.camera.position.z; h.advance(0.5); near(h.camera.position.z, z);
    h.key('KeyW'); h.walk.exit(); const position = h.camera.position.clone(); h.advance(1);
    assert.equal(h.walk.active, false); assert.ok(h.camera.position.equals(position)); h.walk.dispose();
  }
});

test('left drag works without pointer lock, yaw wraps, pitch clamps and roll stays zero', () => {
  const h = harness(); h.enter(new Vector3(0, 0, 0));
  event(h.canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: 20, clientY: 20 });
  event(h.window, 'pointermove', { pointerId: 1, buttons: 1, clientX: 50000, clientY: -50000 });
  const direction = h.camera.getWorldDirection(new Vector3());
  assert.ok(direction.y > 0.99 && direction.y < 1);
  assert.ok(h.camera.up.equals(new Vector3(0, 1, 0)));
  h.key('KeyW'); h.advance(0.5); near(Math.hypot(h.camera.position.x, h.camera.position.z), 1.4, 1e-6);
  event(h.window, 'pointerup', { pointerId: 1 });
  const quaternion = h.camera.quaternion.clone();
  event(h.window, 'pointermove', { pointerId: 1, buttons: 1, clientX: 0, clientY: 0 });
  assert.ok(h.camera.quaternion.equals(quaternion)); assert.equal(h.canvas.capture, null);
  h.walk.dispose();
});

test('invalid spawn/empty model fail explicitly; configured spawn is copied; automatic search respects transformed model', () => {
  const h = harness(fixture({ wall: true }));
  assert.throws(() => h.walk.enter(new Vector3(0, 0, 0)), /净空/); assert.equal(h.walk.active, false);
  assert.throws(() => h.walk.enter(new Vector3(200, 0, 0)), /可靠地面/);
  assert.throws(() => h.walk.enter(new Vector3(NaN, 0, 0)), /有限/);
  const spawn = new Vector3(-2, 0, 0); h.walk.setSpawn(spawn); spawn.x = 100;
  h.walk.enter(); near(h.camera.position.x, -2); h.walk.dispose();
  const root = fixture(); root.position.set(100, 8, -70);
  const moved = harness(root); moved.walk.enter();
  assert.ok(moved.camera.position.x > 80); assert.ok(moved.camera.position.z < -50); near(moved.camera.position.y, 9.602);
  moved.walk.dispose();
  const empty = harness(); empty.walk.setModel(new Group()); assert.throws(() => empty.walk.enter(), /碰撞面/); empty.walk.dispose();
});

test('two-sided open triangle walls work regardless of winding; exclusion respects parent userData and predicate', () => {
  const root = fixture();
  const geometry = new PlaneGeometry(10, 4), material = new MeshBasicMaterial(); resources.push(geometry, material);
  const wall = new Mesh(geometry, material); wall.position.y = 2; root.add(wall);
  for (const side of [-1, 1]) {
    const h = harness(root, { speed: 30 }); h.enter(new Vector3(0, 0, side * 3)); h.key(side > 0 ? 'KeyW' : 'KeyS'); h.advance(0.5);
    assert.ok(side * h.camera.position.z >= 0.249); h.walk.dispose();
  }
  const group = new Group(); group.userData.collidable = false; root.remove(wall); group.add(wall); root.add(group);
  const excluded = harness(root); excluded.enter(new Vector3(0, 0, 1)); excluded.key('KeyW'); excluded.advance(1); assert.ok(excluded.camera.position.z < -1); excluded.walk.dispose();
  group.userData.collidable = true;
  const filtered = harness(root, { isCollidable: mesh => mesh !== wall }); filtered.enter(new Vector3(0, 0, 1)); filtered.key('KeyW'); filtered.advance(1); assert.ok(filtered.camera.position.z < -1); filtered.walk.dispose();
});

test('Escape only requests mode exit through viewer callback and clears movement', () => {
  let requests = 0;
  const h = harness(fixture(), { onExitRequested: () => { requests += 1; } });
  h.enter(new Vector3(0, 0, 0)); h.key('KeyW');
  assert.equal(h.key('Escape').defaultPrevented, true); assert.equal(requests, 1);
  assert.equal(h.walk.active, true); h.advance(0.5); near(h.camera.position.z, 0);
  h.walk.exit(); h.key('Escape'); assert.equal(requests, 1); h.walk.dispose();
});

test('clearModel exits and releases collision snapshot/configured spawn; empty models remain legal for Orbit', () => {
  const h = harness(); h.walk.setSpawn(new Vector3(0, 0, 0)); h.walk.enter();
  h.walk.clearModel(); assert.equal(h.walk.active, false); assert.throws(() => h.walk.enter(), /碰撞面/);
  h.walk.setModel(new Group()); assert.throws(() => h.walk.enter(), /碰撞面/);
  const root = fixture(); root.position.set(100, 8, -70); h.walk.setModel(root);
  h.walk.enter(); assert.ok(h.camera.position.x > 80); h.walk.dispose();
});

test('perpendicular wall contacts stay stable at a corner under diagonal high-speed input', () => {
  const root = fixture({ wall: true }); block(root, [30, 4, 0.08], [0, 2, 0]);
  const h = harness(root, { speed: 100 }); h.enter(new Vector3(-3, 0, 3)); h.key('KeyD'); h.key('KeyW');
  for (let i = 0; i < 100; i += 1) h.walk.update(0.1);
  assert.ok(h.camera.position.x <= -0.289 && h.camera.position.x > -0.31);
  assert.ok(h.camera.position.z >= 0.289 && h.camera.position.z < 0.31);
  near(h.camera.position.y, 1.6); h.walk.dispose();
});

test('repeat dispose removes every listener, releases capture and restores tabindex without touching shared model', () => {
  const h = harness(); h.enter(); h.key('KeyW'); event(h.canvas, 'pointerdown', { button: 0, pointerId: 4, clientX: 0, clientY: 0 });
  assert.ok(h.canvas.count() > 0 && h.window.count() > 0 && h.document.count() > 0);
  h.walk.dispose(); h.walk.dispose();
  assert.equal(h.canvas.count(), 0); assert.equal(h.window.count(), 0); assert.equal(h.document.count(), 0);
  assert.equal(h.canvas.capture, null); assert.equal(h.canvas.tabIndex, -1); assert.equal(h.walk.active, false);
  const position = h.camera.position.clone(); h.key('KeyW'); h.walk.update(1); assert.ok(h.camera.position.equals(position));
  assert.throws(() => h.walk.enter(), /已销毁/);
});
