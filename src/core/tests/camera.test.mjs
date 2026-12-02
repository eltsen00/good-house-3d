import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import ts from 'typescript';
import { PerspectiveCamera, Vector3 } from 'three';

// Existing Vite transpiles TS in memory; no HTTP server, DOM or new dependencies.
const root = fileURLToPath(new URL('../../../', import.meta.url));
const server = await createServer({
  root, configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
});
after(async () => { await server.close(); });
const { OrbitTransition } = await server.ssrLoadModule('/src/core/camera/OrbitTransition.ts');
const { CameraRig, DEFAULT_CAMERA_PRESETS: presets } = await server.ssrLoadModule('/src/core/camera/CameraRig.ts');
const limits = { minDistance: 0.5, maxDistance: 80, minPolarAngle: 0, maxPolarAngle: Math.PI / 2 - 0.025 };
const vector = (tuple) => new Vector3(...tuple);
const close = (a, b, epsilon = 1e-10) => assert.ok(Math.abs(a - b) < epsilon, `${a} != ${b}`);
const closeVector = (a, b) => assert.ok(a.distanceTo(b) < 1e-10, `${a.toArray()} != ${b.toArray()}`);
const pose = (theta, radius = 8, phi = 1) => ({
  position: [radius * Math.sin(phi) * Math.sin(theta), radius * Math.cos(phi), radius * Math.sin(phi) * Math.cos(theta)], target: [0, 0, 0],
});
const thetaOf = (position, target) => Math.atan2(position.x - target.x, position.z - target.z);
const angularDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

for (const [from, to] of [['kitchen', 'bedroom'], ['bedroom', 'kitchen']]) {
  test(`${from} -> ${to}: entire path keeps radius, smooth target, exact endpoints`, () => {
    const transition = new OrbitTransition();
    const position = vector(presets[from].position);
    const target = vector(presets[from].target);
    const startRadius = position.distanceTo(target);
    const endRadius = vector(presets[to].position).distanceTo(vector(presets[to].target));
    transition.begin(position, target, presets[to], 1, limits);
    transition.update(0, position, target);
    assert.deepEqual(position.toArray(), presets[from].position);
    let previousTheta = thetaOf(position, target);
    for (let i = 1; i <= 1000; i += 1) {
      transition.update(0.001, position, target);
      const radius = position.distanceTo(target);
      assert.ok(radius >= Math.min(startRadius, endRadius) - 1e-11);
      assert.ok(radius <= Math.max(startRadius, endRadius) + 1e-11);
      assert.ok(radius >= limits.minDistance && radius <= limits.maxDistance);
      const currentTheta = thetaOf(position, target);
      assert.ok(Math.abs(angularDelta(previousTheta, currentTheta)) < 0.005);
      previousTheta = currentTheta;
      const t = i / 1000;
      const eased = t * t * (3 - 2 * t);
      close(target.x, presets[from].target[0] + (presets[to].target[0] - presets[from].target[0]) * eased);
    }
    assert.equal(transition.isTransitioning, false);
    assert.deepEqual(position.toArray(), presets[to].position);
    assert.deepEqual(target.toArray(), presets[to].target);
  });
}

test('theta crosses ±π by the short arc in either direction; π ties have stable direction', () => {
  for (const sign of [-1, 1]) {
    const from = pose(sign * (Math.PI - 0.05));
    const to = pose(-sign * (Math.PI - 0.05));
    const position = vector(from.position), target = vector(from.target);
    const transition = new OrbitTransition();
    transition.begin(position, target, to, 1, limits);
    let accumulated = 0, previous = thetaOf(position, target);
    for (let i = 0; i < 100; i += 1) {
      transition.update(0.01, position, target);
      const theta = thetaOf(position, target);
      accumulated += angularDelta(previous, theta);
      previous = theta;
    }
    close(accumulated, sign * 0.1);
    assert.deepEqual(position.toArray(), to.position);
  }
  for (const endAngle of [Math.PI, -Math.PI, Math.PI + 1e-14, -Math.PI - 1e-14]) {
    const from = pose(0), position = vector(from.position), target = vector(from.target);
    const transition = new OrbitTransition();
    transition.begin(position, target, pose(endAngle), 1, limits);
    transition.update(0.5, position, target);
    close(thetaOf(position, target), Math.PI / 2);
  }
});

test('different radii and constrained poles remain smooth and within controls limits', () => {
  const bounds = { ...limits, minDistance: 2, maxDistance: 12, minPolarAngle: 0.1, maxPolarAngle: 1.4 };
  const from = pose(0, 4, 0.3), to = pose(2, 10, 1.3);
  const position = vector(from.position), target = vector(from.target);
  const transition = new OrbitTransition();
  transition.begin(position, target, to, 1, bounds);
  let previousRadius = 4, previousPhi = 0.3;
  for (let i = 0; i < 1000; i += 1) {
    transition.update(0.001, position, target);
    const radius = position.distanceTo(target);
    const phi = Math.acos((position.y - target.y) / radius);
    assert.ok(radius >= previousRadius - 1e-10 && radius >= 4 - 1e-10 && radius <= 10 + 1e-10);
    assert.ok(phi >= previousPhi - 1e-10 && Math.abs(phi - previousPhi) < 0.002);
    previousRadius = radius; previousPhi = phi;
  }
  for (const endpoint of [pose(0, 100, 0), pose(0, 0.01, Math.PI)]) {
    transition.begin(position, target, endpoint, 1, bounds);
    for (let i = 0; i < 100; i += 1) {
      transition.update(0.01, position, target);
      const radius = position.distanceTo(target), phi = Math.acos((position.y - target.y) / radius);
      assert.ok(radius >= bounds.minDistance - 1e-10 && radius <= bounds.maxDistance + 1e-10);
      assert.ok(phi >= bounds.minPolarAngle - 1e-10 && phi <= bounds.maxPolarAngle + 1e-10);
    }
  }
});

test('instant initialization from coincident camera/target and zero-radius animated recovery are finite', () => {
  const transition = new OrbitTransition(), position = new Vector3(), target = new Vector3();
  transition.begin(position, target, presets.overview, 0, limits);
  assert.deepEqual(position.toArray(), presets.overview.position);
  assert.deepEqual(target.toArray(), presets.overview.target);
  assert.equal(transition.isTransitioning, false);
  position.set(0, 0, 0); target.set(0, 0, 0);
  transition.begin(position, target, presets.kitchen, 1, limits);
  for (let i = 0; i < 100; i += 1) {
    transition.update(0.01, position, target);
    assert.ok(position.toArray().every(Number.isFinite));
    assert.ok(position.distanceTo(target) >= limits.minDistance - 1e-10);
  }
});

class FakeCanvas extends EventTarget {
  ownerDocument = new EventTarget();
  style = {};
}

test('CameraRig: rapid interruptions use actual pose, Orbit start cancels, instant/reset/dispose remain valid', () => {
  const camera = new PerspectiveCamera();
  const rig = new CameraRig(camera, new FakeCanvas());
  try {
    closeVector(camera.position, vector(presets.overview.position));
    rig.goTo('kitchen', 0);
    rig.goTo('bedroom', 1);
    for (const id of ['kitchen', 'bedroom', 'roof', 'living']) {
      rig.update(0.17);
      const actualPosition = camera.position.clone(), actualTarget = rig.controls.target.clone();
      rig.goTo(id, 1);
      closeVector(camera.position, actualPosition);
      closeVector(rig.controls.target, actualTarget);
      rig.update(0);
      closeVector(camera.position, actualPosition);
      closeVector(rig.controls.target, actualTarget);
    }
    rig.update(1);
    closeVector(camera.position, vector(presets.living.position));
    rig.goTo('bedroom', 1);
    rig.update(0.2);
    const interrupted = camera.position.clone();
    rig.controls.dispatchEvent({ type: 'start' });
    assert.equal(rig.isTransitioning, false);
    rig.update(0.5);
    closeVector(camera.position, interrupted);
    rig.reset();
    closeVector(camera.position, vector(presets.overview.position));
    assert.throws(() => rig.goTo('overview', -1), /非负有限/);
    assert.throws(() => rig.goTo('overview', Infinity), /非负有限/);
    rig.dispose(); rig.dispose();
    rig.goTo('kitchen', 0); rig.update(1);
    closeVector(camera.position, vector(presets.overview.position));
  } finally { rig.dispose(); }
});

test('starting a preset drains pending OrbitControls damping without changing the actual pose', () => {
  const camera = new PerspectiveCamera(), rig = new CameraRig(camera, new FakeCanvas());
  try {
    // Auto-rotation with damping leaves the same pending angular delta as a user drag.
    rig.controls.autoRotate = true;
    rig.update(1 / 60);
    rig.controls.autoRotate = false;
    const position = camera.position.clone(), target = rig.controls.target.clone();
    rig.goTo('kitchen', 1);
    closeVector(camera.position, position);
    closeVector(rig.controls.target, target);
    rig.update(0);
    closeVector(camera.position, position);
    closeVector(rig.controls.target, target);
    rig.update(1);
    closeVector(camera.position, vector(presets.kitchen.position));
  } finally { rig.dispose(); }
});

test('CameraRig controls preserve radius across the real kitchen/bedroom animation', () => {
  const camera = new PerspectiveCamera(), rig = new CameraRig(camera, new FakeCanvas());
  try {
    for (const [from, to] of [['kitchen', 'bedroom'], ['bedroom', 'kitchen']]) {
      rig.goTo(from, 0);
      const radius = camera.position.distanceTo(rig.controls.target);
      rig.goTo(to, 1);
      for (let i = 0; i < 1000; i += 1) {
        rig.update(0.001);
        assert.ok(camera.position.distanceTo(rig.controls.target) >= radius - 1e-10);
      }
      closeVector(camera.position, vector(presets[to].position));
      closeVector(rig.controls.target, vector(presets[to].target));
    }
  } finally { rig.dispose(); }
});

test('no per-frame vector allocations: all owned Vector3 construction is field initialization', async () => {
  for (const filename of ['CameraRig.ts', 'OrbitTransition.ts']) {
    const source = await readFile(new URL(`../camera/${filename}`, import.meta.url), 'utf8');
    const tree = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    let vectors = 0;
    const visit = (node) => {
      if (ts.isNewExpression(node) && node.expression.getText(tree) === 'Vector3') {
        vectors += 1;
        assert.ok(ts.isPropertyDeclaration(node.parent), `${filename}: Vector3 allocated outside an instance field`);
      }
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        assert.notEqual(node.expression.name.text, 'clone', `${filename}: clone allocates a vector`);
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
    assert.ok(vectors > 0);
  }
});
