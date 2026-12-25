import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import * as THREE from 'three';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const server = await createServer({
  root, configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
});
after(async () => { await server.close(); });
const { ObjectPicker } = await server.ssrLoadModule('/src/modules/interaction/ObjectPicker.ts');
const { CameraRig, DEFAULT_CAMERA_PRESETS } = await server.ssrLoadModule('/src/core/camera/CameraRig.ts');

class TrackedTarget extends EventTarget {
  listeners = new Map();
  addEventListener(type, listener, options) {
    super.addEventListener(type, listener, options);
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
  }
  removeEventListener(type, listener, options) {
    super.removeEventListener(type, listener, options);
    this.listeners.get(type)?.delete(listener);
  }
  get listenerCount() { return [...this.listeners.values()].reduce((total, entries) => total + entries.size, 0); }
}
class FakeCanvas extends TrackedTarget {
  ownerDocument = new TrackedTarget();
  style = { cursor: 'crosshair' };
  clientWidth = 640;
  clientHeight = 360;
  getBoundingClientRect() { return { left: 20, top: 30, width: 640, height: 360, right: 660, bottom: 390 }; }
}
function dispatch(target, type, x = 0, y = 0, extra = {}) {
  const event = new Event(type, { cancelable: true });
  Object.assign(event, { clientX: x, clientY: y, pointerId: 1, isPrimary: true, button: 0, buttons: 0, ...extra });
  target.dispatchEvent(event);
  return event;
}
function screenPoint(object, camera, canvas) {
  object.updateWorldMatrix(true, false); camera.updateWorldMatrix(true, false);
  const position = object.getWorldPosition(new THREE.Vector3()).project(camera);
  const rect = canvas.getBoundingClientRect();
  return [rect.left + (position.x + 1) * rect.width / 2, rect.top + (1 - position.y) * rect.height / 2];
}
function fixture() {
  const canvas = new FakeCanvas(); const scene = new THREE.Scene(); const root = new THREE.Group();
  const camera = new THREE.PerspectiveCamera(50, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
  camera.position.set(0, 2, 10); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  const geometry = new THREE.BoxGeometry(1, 2, 1);
  const material = new THREE.MeshStandardMaterial({ color: 0x517fa1, emissive: 0x123456, opacity: 0.8 });
  const left = new THREE.Group(); left.name = 'Door_Left'; left.position.x = -1.5;
  const right = new THREE.Group(); right.name = 'Window_Right'; right.position.x = 1.5;
  left.add(new THREE.Mesh(geometry, material)); right.add(new THREE.Mesh(geometry, material));
  root.add(left, right); scene.add(root); scene.updateMatrixWorld(true);
  const selected = []; const hovered = []; const focused = [];
  const picker = new ObjectPicker(canvas, camera, (name) => selected.push(name), {
    onHover: (name) => hovered.push(name), onFocus: (object) => focused.push(object),
  });
  picker.init(scene, root);
  return {
    canvas, scene, root, camera, left, right, material, geometry, picker, selected, hovered, focused,
    point: (object) => screenPoint(object, camera, canvas),
    dispose() { picker.dispose(); geometry.dispose(); material.dispose(); },
  };
}

// Hover is sampled by refresh/update, not by every pointermove; no renderer/DOM
// screenshots or synthetic HouseState business values are needed for this API.
test('hover moves, deduplicates callbacks, clears on leave/disable, restores original cursor', () => {
  const f = fixture();
  try {
    dispatch(f.canvas, 'pointermove', ...f.point(f.left));
    assert.equal(f.picker.hoveredName, null);
    f.picker.refresh(); assert.equal(f.picker.hoveredName, 'Door_Left');
    assert.equal(f.canvas.style.cursor, 'pointer'); assert.deepEqual(f.hovered, ['Door_Left']);
    f.picker.refresh(); f.picker.refresh(); assert.equal(f.hovered.length, 1);
    dispatch(f.canvas, 'pointermove', ...f.point(f.right)); f.picker.refresh();
    assert.equal(f.picker.hoveredName, 'Window_Right');
    dispatch(f.canvas, 'pointerleave');
    assert.equal(f.picker.hoveredName, null); assert.equal(f.canvas.style.cursor, 'crosshair');
    dispatch(f.canvas, 'pointermove', ...f.point(f.left)); f.picker.refresh();
    f.picker.setEnabled(false);
    assert.equal(f.picker.hoveredName, null); assert.equal(f.canvas.style.cursor, 'crosshair');
    dispatch(f.canvas, 'pointermove', ...f.point(f.right)); f.picker.refresh();
    assert.equal(f.picker.hoveredName, null);
    f.picker.setEnabled(true);
    dispatch(f.canvas, 'pointermove', ...f.point(f.right)); f.picker.refresh();
    assert.equal(f.picker.hoveredName, 'Window_Right');
    assert.deepEqual(f.hovered, ['Door_Left', 'Window_Right', null, 'Door_Left', null, 'Window_Right']);
  } finally { f.dispose(); }
});

test('hover tracks stationary pointer after scene motion and ignores pressed-button moves', () => {
  const f = fixture();
  try {
    dispatch(f.canvas, 'pointermove', ...f.point(f.left)); f.picker.refresh();
    assert.equal(f.picker.hoveredName, 'Door_Left');
    dispatch(f.canvas, 'pointermove', ...f.point(f.right), { buttons: 1 }); f.picker.refresh();
    assert.equal(f.picker.hoveredName, 'Door_Left');
    f.left.position.x = -20; f.picker.refresh(); assert.equal(f.picker.hoveredName, null);
    f.left.position.x = -1.5; f.picker.refresh(); assert.equal(f.picker.hoveredName, 'Door_Left');
  } finally { f.dispose(); }
});

test('selected hovered object has one outline, other hover has two, shared materials untouched', () => {
  const f = fixture(); const before = f.material.toJSON(); const version = f.material.version;
  const selectionOutline = f.scene.getObjectByName('Core_SelectionOutline');
  const hoverOutline = f.scene.getObjectByName('Core_HoverOutline');
  try {
    dispatch(f.canvas, 'pointermove', ...f.point(f.left)); f.picker.refresh();
    assert.equal(hoverOutline.visible, true); assert.equal(selectionOutline.visible, false);
    f.picker.setSelectedName('Door_Left');
    assert.equal(f.picker.selectedObject, f.left);
    assert.equal(selectionOutline.visible, true); assert.equal(hoverOutline.visible, false);
    dispatch(f.canvas, 'pointermove', ...f.point(f.right)); f.picker.refresh();
    assert.equal(selectionOutline.visible, true); assert.equal(hoverOutline.visible, true);
    f.picker.setSelectedName('Window_Right');
    assert.equal(selectionOutline.visible, true); assert.equal(hoverOutline.visible, false);
    f.picker.setSelectedName(null); assert.equal(selectionOutline.visible, false); assert.equal(hoverOutline.visible, true);
    assert.equal(f.left.children[0].material, f.material); assert.equal(f.right.children[0].material, f.material);
    assert.deepEqual(f.material.toJSON(), before); assert.equal(f.material.version, version);
    f.picker.reset(); assert.equal(hoverOutline.visible, false); assert.equal(selectionOutline.visible, false);
  } finally { f.dispose(); }
});

test('double-click focus accepts named hit only, rejects modifier/right/blank/disabled, focusSelected works', () => {
  const f = fixture();
  try {
    const point = f.point(f.left);
    assert.equal(dispatch(f.canvas, 'dblclick', ...point).defaultPrevented, true);
    assert.deepEqual(f.focused, [f.left]); assert.deepEqual(f.selected, []);
    for (const flag of ['shiftKey', 'ctrlKey', 'metaKey', 'altKey']) {
      assert.equal(dispatch(f.canvas, 'dblclick', ...point, { [flag]: true }).defaultPrevented, false);
    }
    assert.equal(dispatch(f.canvas, 'dblclick', ...point, { button: 2 }).defaultPrevented, false);
    assert.equal(dispatch(f.canvas, 'dblclick', 21, 31).defaultPrevented, false);
    assert.equal(dispatch(f.canvas, 'dblclick', -50, -50).defaultPrevented, false);
    assert.equal(f.focused.length, 1); assert.equal(f.picker.focusSelected(), false);
    f.picker.setSelectedName('Window_Right'); assert.equal(f.picker.focusSelected(), true);
    assert.deepEqual(f.focused, [f.left, f.right]);
    f.picker.setEnabled(false); assert.equal(f.picker.focusSelected(), false);
    dispatch(f.canvas, 'dblclick', ...point); assert.equal(f.focused.length, 2);
    f.picker.setEnabled(true); f.left.visible = false;
    dispatch(f.canvas, 'dblclick', ...point); assert.equal(f.focused.length, 2);
  } finally { f.dispose(); }
});

test('pointer filtering keeps selection separate from drag, cancel and all modifiers', () => {
  const f = fixture(); const point = f.point(f.left);
  try {
    for (const flag of ['shiftKey', 'ctrlKey', 'metaKey', 'altKey']) {
      dispatch(f.canvas, 'pointerdown', ...point, { [flag]: true }); dispatch(f.canvas, 'pointerup', ...point);
      dispatch(f.canvas, 'pointerdown', ...point); dispatch(f.canvas, 'pointerup', ...point, { [flag]: true });
    }
    dispatch(f.canvas, 'pointerdown', ...point);
    dispatch(f.canvas.ownerDocument, 'pointermove', point[0] + 10, point[1]);
    dispatch(f.canvas.ownerDocument, 'pointermove', ...point);
    dispatch(f.canvas, 'pointerup', ...point); assert.equal(f.selected.length, 0);
    dispatch(f.canvas, 'pointerdown', ...point); dispatch(f.canvas, 'pointercancel', ...point);
    dispatch(f.canvas, 'pointerup', ...point); assert.equal(f.selected.length, 0);
    dispatch(f.canvas, 'pointerdown', ...point); dispatch(f.canvas, 'pointerup', ...point);
    assert.deepEqual(f.selected, ['Door_Left']);
  } finally { f.dispose(); }
});

test('picker repeated dispose detaches all events/outlines exactly once and never owns model resources', () => {
  const f = fixture();
  let geometries = 0; let materials = 0; let modelDisposals = 0;
  for (const name of ['Core_SelectionOutline', 'Core_HoverOutline']) {
    const outline = f.scene.getObjectByName(name);
    outline.geometry.addEventListener('dispose', () => geometries++);
    outline.material.addEventListener('dispose', () => materials++);
  }
  f.geometry.addEventListener('dispose', () => modelDisposals++);
  f.material.addEventListener('dispose', () => modelDisposals++);
  assert.ok(f.canvas.listenerCount > 0); assert.ok(f.canvas.ownerDocument.listenerCount > 0);
  dispatch(f.canvas, 'pointermove', ...f.point(f.left)); f.picker.refresh();
  f.picker.dispose(); f.picker.dispose();
  assert.equal(f.canvas.listenerCount, 0); assert.equal(f.canvas.ownerDocument.listenerCount, 0);
  assert.equal(f.scene.getObjectByName('Core_SelectionOutline'), undefined);
  assert.equal(f.scene.getObjectByName('Core_HoverOutline'), undefined);
  assert.equal(geometries, 2); assert.equal(materials, 2); assert.equal(modelDisposals, 0);
  assert.equal(f.canvas.style.cursor, 'crosshair');
  const counts = [f.hovered.length, f.selected.length, f.focused.length];
  dispatch(f.canvas, 'pointermove', ...f.point(f.left));
  dispatch(f.canvas, 'pointerdown', ...f.point(f.left)); dispatch(f.canvas, 'pointerup', ...f.point(f.left));
  dispatch(f.canvas, 'dblclick', ...f.point(f.left)); dispatch(f.canvas, 'pointerleave');
  dispatch(f.canvas.ownerDocument, 'pointermove', ...f.point(f.right));
  f.picker.refresh(); f.picker.setSelectedName('Door_Left');
  assert.equal(f.picker.focusSelected(), false);
  assert.deepEqual([f.hovered.length, f.selected.length, f.focused.length], counts);
  assert.throws(() => f.picker.init(f.scene, f.root), /销毁/);
  f.geometry.dispose(); f.material.dispose();
});

test('double click aims at the visible surface and moves only along the picked ray', () => {
  const f = fixture();
  const rig = new CameraRig(f.camera, f.canvas);
  try {
    rig.goToPose({ position: [0, 2, 8], target: [0, 1, 1] }, 0);
    const start = f.camera.position.clone();
    const target = new THREE.Vector3(2, .9, 1);
    const line = new THREE.Line3(start, target);
    assert.ok(rig.focus(f.left, .6, target));
    for (let i = 0; i < 36; i++) {
      rig.update(1 / 60);
      const eye = f.camera.position;
      assert.ok(line.closestPointToPoint(eye, true, new THREE.Vector3()).distanceTo(eye) < 1e-6);
      assert.ok(eye.distanceTo(target) >= .75);
    }
    assert.ok(rig.controls.target.distanceTo(target) < 1e-6);
    assert.ok(f.camera.position.distanceTo(start) > 1);
    const before = f.camera.position.clone();
    const merged = new THREE.Group();
    merged.add(f.left, f.right);
    f.left.position.x = -32;
    assert.ok(rig.focus(merged, 0, target));
    assert.ok(before.distanceTo(f.camera.position) < 1e-6);
  } finally { rig.dispose(); f.dispose(); }
});

test('overhead focus tilts up along the clear ray and a room change restores orbit limits', () => {
  const f = fixture();
  const rig = new CameraRig(f.camera, f.canvas);
  try {
    rig.goToPose({ position: [0, 1.6, 4], target: [0, 1.2, 0] }, 0);
    const limit = rig.controls.maxPolarAngle;
    const target = new THREE.Vector3(2, 3.1, 1);
    const line = new THREE.Line3(f.camera.position.clone(), target);
    assert.ok(rig.focus(f.left, .5, target));
    for (let i = 0; i < 32; i++) {
      rig.update(1/60);
      const eye = f.camera.position;
      assert.ok(eye.y < target.y);
      assert.ok(line.closestPointToPoint(eye, true, new THREE.Vector3()).distanceTo(eye) < 1e-6);
    }
    assert.ok(rig.controls.target.distanceTo(target) < 1e-6);
    rig.goTo('overview', 0);
    rig.update(1/60);
    assert.equal(rig.controls.maxPolarAngle, limit);
  } finally { rig.dispose(); f.dispose(); }
});

function assertSphereFits(camera, box) {
  camera.updateMatrixWorld(true); camera.updateProjectionMatrix();
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const matrix = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(matrix);
  for (const [index, plane] of frustum.planes.entries()) {
    assert.ok(plane.distanceToPoint(sphere.center) >= sphere.radius - 1e-8,
      `sphere clips frustum plane ${index}: ${plane.distanceToPoint(sphere.center)} < ${sphere.radius}`);
  }
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const projected = new THREE.Vector3(x, y, z).project(camera);
    assert.ok(Math.abs(projected.x) <= 1 + 1e-8 && Math.abs(projected.y) <= 1 + 1e-8 && Math.abs(projected.z) <= 1 + 1e-8);
  }
}

for (const aspect of [0.35, 0.6, 16 / 9, 3.4]) {
  test(`focus fits bounding sphere + all box corners in aspect ${aspect}`, () => {
    const camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 1000);
    const rig = new CameraRig(camera, new FakeCanvas());
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 6), new THREE.MeshBasicMaterial());
    mesh.position.set(8, 2, -5); mesh.rotation.y = 0.4;
    const box = new THREE.Box3().setFromObject(mesh); const center = box.getCenter(new THREE.Vector3());
    try {
      assert.equal(rig.focus(mesh, 0.6), true); assert.equal(rig.isTransitioning, true);
      rig.update(0.6); assert.equal(rig.isTransitioning, false);
      assert.ok(rig.controls.target.distanceTo(center) < 1e-10);
      assertSphereFits(camera, box);
      assert.equal(rig.focus(new THREE.Group(), 0), false);
      rig.dispose(); assert.equal(rig.focus(mesh, 0), false);
    } finally { rig.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); }
  });
}

test('focus respects zoom and rejects oversized/narrow-view fits without changing actual pose', () => {
  const camera = new THREE.PerspectiveCamera(50, 0.5, 0.1, 1000); camera.zoom = 2.5; camera.updateProjectionMatrix();
  const rig = new CameraRig(camera, new FakeCanvas());
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 2), new THREE.MeshBasicMaterial());
  const huge = new THREE.Mesh(new THREE.BoxGeometry(1000, 1000, 1000), mesh.material);
  try {
    assert.equal(rig.focus(mesh, 0), true);
    assertSphereFits(camera, new THREE.Box3().setFromObject(mesh));
    const pose = rig.getPose();
    assert.throws(() => rig.focus(huge, 0), /范围|尺度|视口/);
    assert.deepEqual(rig.getPose(), pose);
    camera.aspect = 0.001; camera.updateProjectionMatrix();
    assert.throws(() => rig.focus(mesh, 0), /范围|尺度|视口/);
    assert.deepEqual(rig.getPose(), pose);
  } finally { rig.dispose(); mesh.geometry.dispose(); huge.geometry.dispose(); mesh.material.dispose(); }
});

test('focus moves bounding sphere beyond a large near plane and keeps all six frustum planes clear', () => {
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 10, 1000);
  const rig = new CameraRig(camera, new FakeCanvas());
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
  mesh.position.set(3, 4, -2);
  try {
    const box = new THREE.Box3().setFromObject(mesh); const sphere = box.getBoundingSphere(new THREE.Sphere());
    assert.equal(rig.focus(mesh, 0), true);
    assert.ok(camera.position.distanceTo(sphere.center) >= sphere.radius + camera.near * 1.05 - 1e-10);
    assertSphereFits(camera, box);
  } finally { rig.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); }
});

test('focus rejects far-plane clipping and near-plane/maxDistance conflicts atomically', () => {
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 4);
  const rig = new CameraRig(camera, new FakeCanvas());
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
  try {
    const pose = rig.getPose();
    assert.throws(() => rig.focus(mesh, 0), /范围|尺度|视口|裁切|裁剪/);
    assert.deepEqual(rig.getPose(), pose); assert.equal(rig.isTransitioning, false);
    camera.near = 79; camera.far = 1000; camera.updateProjectionMatrix();
    assert.throws(() => rig.focus(mesh, 0), /范围|尺度|视口|裁切|裁剪/);
    assert.deepEqual(rig.getPose(), pose); assert.equal(rig.isTransitioning, false);
  } finally { rig.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); }
});

test('runtime malformed pose tuple lengths reject instead of generating NaN cameras', () => {
  const camera = new THREE.PerspectiveCamera(); const rig = new CameraRig(camera, new FakeCanvas());
  const original = rig.getPose();
  try {
    for (const bad of [[], [1], [1, 2], [1, 2, 3, 4], '123', null]) {
      assert.throws(() => rig.goToPose({ position: bad, target: [0, 0, 0] }, 0), /有限|无效/);
      assert.throws(() => rig.goToPose({ position: [0, 2, 4], target: bad }, 0), /有限|无效/);
      assert.throws(() => rig.setPresets({ ...DEFAULT_CAMERA_PRESETS, roof: { position: bad, target: [0, 0, 0] } }), /无效/);
      assert.deepEqual(rig.getPose(), original);
    }
  } finally { rig.dispose(); }
});

test('presets are replaceable, bad/missing/non-finite poses reject atomically', () => {
  const camera = new THREE.PerspectiveCamera(); const rig = new CameraRig(camera, new FakeCanvas());
  const replacement = Object.fromEntries(Object.keys(DEFAULT_CAMERA_PRESETS).map((id, i) => [id, {
    position: [6 + i, 4 + i, 8 + i], target: [i, 1, -i],
  }]));
  try {
    rig.setPresets(replacement);
    for (const id of Object.keys(replacement)) {
      rig.goTo(id, 0); assert.ok(camera.position.distanceTo(new THREE.Vector3(...replacement[id].position)) < 1e-10);
      assert.ok(rig.controls.target.distanceTo(new THREE.Vector3(...replacement[id].target)) < 1e-10);
    }
    for (const invalid of [
      { ...replacement, kitchen: undefined },
      { ...replacement, roof: { position: [1, NaN, 2], target: [0, 0, 0] } },
      { ...replacement, living: { position: [1, 2, 3], target: [0, Infinity, 0] } },
    ]) assert.throws(() => rig.setPresets(invalid), /无效/);
    rig.reset(); assert.ok(camera.position.distanceTo(new THREE.Vector3(...replacement.overview.position)) < 1e-10);
    assert.throws(() => rig.goTo('nonexistent', 0), /未知/);
    assert.throws(() => rig.goToPose({ position: [0, 2, NaN], target: [0, 0, 0] }), /有限/);
    assert.throws(() => rig.goToPose({ position: [0, 2, 4], target: [0, 0, 0] }, -1), /非负有限/);
    const pose = rig.getPose(); assert.notEqual(pose.position, replacement.overview.position);
    pose.position[0] = 500; assert.notEqual(camera.position.x, 500);
  } finally { rig.dispose(); }
});
