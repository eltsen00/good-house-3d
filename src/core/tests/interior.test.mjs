import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { BoxGeometry, Group, Mesh, Raycaster, Scene, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const server = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { omitParts } = await server.ssrLoadModule('/src/core/environment/InteriorParts.ts');
const { recess } = await server.ssrLoadModule('/src/core/environment/KitchenDetail.ts');
const { LightingTime } = await server.ssrLoadModule('/src/core/environment/LightingTime.ts');
const { InteriorDetail } = await server.ssrLoadModule('/src/core/environment/InteriorDetail.ts');

test('Removing one object in a shared GLB mesh preserves adjacent objects across UV seams', () => {
  const original = mergeGeometries([new BoxGeometry(), new BoxGeometry().translate(2,0,0)]);
  const mesh = new Mesh(original);
  mesh.position.x = 4;
  mesh.updateMatrixWorld();
  const undo = [];
  assert.equal(omitParts(mesh, undo, box => box.min.x > 5), 1);
  assert.equal(mesh.geometry.index.count, 36);
  assert.equal(original.index.count, 72);
  undo.pop()();
  assert.equal(mesh.geometry, original);
});

test('Counter cutout lets rays through the sink while preserving the worktop', () => {
  const original = new BoxGeometry(3.6,.058,.69);
  const mesh = new Mesh(original);
  mesh.position.set(-4.285,.917,-5.213);
  mesh.updateMatrixWorld();
  const undo = [];
  const hits = x => new Raycaster(new Vector3(x,2,-5.196), new Vector3(0,-1,0)).intersectObject(mesh);
  assert.ok(recess(mesh, undo));
  assert.equal(hits(-5.119).length, 0);
  assert.ok(hits(-4.119).length);
  undo.pop()();
  assert.equal(mesh.geometry, original);
  assert.ok(hits(-5.119).length);
});

test('Lounge seats use finite geometry and restore the original model on disposal', () => {
  const root = new Group(), sofa = new Group();
  sofa.name = 'Family_Lounge_Sofa';
  root.add(sofa);
  const detail = new InteriorDetail();
  detail.init(new Scene(), root);
  assert.equal(sofa.visible, false);
  const seats = root.getObjectByName('Core_Family_Seating');
  assert.ok(seats.children.length > 1);
  for (const mesh of seats.children) {
    for (const attr of Object.values(mesh.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite));
    mesh.geometry.computeBoundingSphere();
    assert.ok(mesh.geometry.boundingSphere.radius > 0);
  }
  detail.dispose();
  assert.equal(root.children.length, 1);
  assert.equal(sofa.visible, true);
});

test('Presentation time eases without changing simulation time and crosses midnight by the short path', () => {
  const clock = new LightingTime();
  const state = (sunHour, sceneMode = 'home') => ({ smart: {sceneMode}, comfort: {sunHour} });
  clock.sample(state(10), 0, false);
  const night = state(21);
  assert.equal(clock.sample(night, .31, false).comfort.sunHour, 15.5);
  assert.equal(night.comfort.sunHour, 21);
  assert.equal(clock.sample(night, .31, false), night);
  clock.reset();
  clock.sample(state(23), 0, false);
  assert.equal(clock.sample(state(1), .085, false).comfort.sunHour, 0);
  const away = state(11, 'away');
  assert.equal(clock.sample(away, 0, false), away);
  assert.equal(clock.sample(night, 0, true), night);
});
