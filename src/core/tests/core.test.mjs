import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import * as THREE from 'three';

// 使用现有 Vite 转译 TS / ?url，无需新增测试依赖；不启动 HTTP 服务。
const root = fileURLToPath(new URL('../../../', import.meta.url));
const server = await createServer({
  root,
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) } },
});
after(async () => { await server.close(); });
const { ModelLoader } = await server.ssrLoadModule('/src/core/assets/ModelLoader.ts');
const { createFixtureGlb } = await server.ssrLoadModule('/src/core/debug/createFixtureGlb.ts');
const { disposeModelResources } = await server.ssrLoadModule('/src/core/assets/disposeModelResources.ts');
const { ObjectPicker } = await server.ssrLoadModule('/src/modules/interaction/ObjectPicker.ts');
const { installCanvasInputPolicy } = await server.ssrLoadModule('/src/core/CanvasInputPolicy.ts');

// 模拟指针事件仅用于确定性手势测试；浏览器交互/WebGL仍须另行实际验收。
class FakeCanvas extends EventTarget {
  ownerDocument = new EventTarget();
  getBoundingClientRect() { return { left: 0, top: 0, width: 200, height: 200, right: 200, bottom: 200 }; }
}
function pointer(target, type, x, y, extra = {}) {
  const event = new Event(type);
  Object.assign(event, { pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: y, ...extra });
  target.dispatchEvent(event);
}

test('GLB fixture: named nodes, shared assets, metre scale, ground alignment', async () => {
  const loader = new ModelLoader();
  const model = await loader.parseGlb(createFixtureGlb());
  try {
    const names = ['Debug_Block_Left', 'Debug_Block_Centre', 'Debug_Block_Right'];
    const nodes = names.map((name) => model.root.getObjectByName(name));
    assert.ok(nodes.every(Boolean));
    assert.equal(nodes[0].geometry, nodes[1].geometry);
    assert.equal(nodes[1].material, nodes[2].material);
    for (const node of nodes) assert.ok(Math.abs(new THREE.Box3().setFromObject(node).min.y) < 1e-6);
    const geometry = nodes[0].geometry;
    assert.equal(geometry.getAttribute('position').count, 24);
    assert.equal(geometry.index.count, 36);
    let geometryDisposes = 0;
    let materialDisposes = 0;
    geometry.addEventListener('dispose', () => { geometryDisposes += 1; });
    nodes[0].material.addEventListener('dispose', () => { materialDisposes += 1; });
    model.dispose();
    model.dispose();
    assert.equal(geometryDisposes, 1);
    assert.equal(materialDisposes, 1);
  } finally { model.dispose(); loader.dispose(); }
});

test('GLB validation: bad magic, version and truncated length reject', async () => {
  const loader = new ModelLoader();
  try {
    await assert.rejects(loader.parseGlb(new ArrayBuffer(0)), /GLB/);
    await assert.rejects(loader.parseGlb(new ArrayBuffer(4)), /GLB/);
    const badMagic = createFixtureGlb();
    new DataView(badMagic).setUint32(0, 0, true);
    await assert.rejects(loader.parseGlb(badMagic), /Only binary/);
    const badVersion = createFixtureGlb();
    new DataView(badVersion).setUint32(4, 1, true);
    await assert.rejects(loader.parseGlb(badVersion), /version 2/);
    const fixture = createFixtureGlb();
    await assert.rejects(loader.parseGlb(fixture.slice(0, fixture.byteLength - 4)), /length/);
  } finally { loader.dispose(); }
});

test('HTTP failure and AbortSignal reject without converting them into valid models', async () => {
  const loader = new ModelLoader();
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('not found', { status: 404 });
    await assert.rejects(loader.loadUrl('https://example.invalid/missing.glb'), /HTTP 404/);
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(loader.loadUrl('https://example.invalid/aborted.glb', controller.signal), { name: 'AbortError' });
    globalThis.fetch = async () => new Response(createFixtureGlb(), { status: 200 });
    const model = await loader.loadUrl('https://example.invalid/fixture.glb');
    assert.ok(model.root.getObjectByName('Debug_Block_Centre'));
    model.dispose();
  } finally { globalThis.fetch = originalFetch; loader.dispose(); }
});

test('disposal cancels pending parse and refuses reuse', async () => {
  const loader = new ModelLoader();
  const pending = loader.parseGlb(createFixtureGlb());
  loader.dispose();
  loader.dispose();
  await assert.rejects(pending, /disposed/);
  await assert.rejects(loader.parseGlb(createFixtureGlb()), /disposed/);
  // 允许底层不可取消的 parse 完成，检验没有未处理拒绝。
  await new Promise((resolve) => setTimeout(resolve, 30));
});

test('resource disposal deduplicates textures and resources shared across scenes', () => {
  const geometry = new THREE.BoxGeometry();
  const texture = new THREE.Texture();
  const material = new THREE.MeshStandardMaterial({ map: texture, roughnessMap: texture });
  const sceneA = new THREE.Group();
  const sceneB = new THREE.Group();
  sceneA.add(new THREE.Mesh(geometry, material));
  sceneB.add(new THREE.Mesh(geometry, material));
  const counts = { geometry: 0, material: 0, texture: 0 };
  geometry.addEventListener('dispose', () => { counts.geometry += 1; });
  material.addEventListener('dispose', () => { counts.material += 1; });
  texture.addEventListener('dispose', () => { counts.texture += 1; });
  disposeModelResources([sceneA, sceneB]);
  assert.deepEqual(counts, { geometry: 1, material: 1, texture: 1 });
});

test('picking: click selects, drag returning to origin does not; no shared-material mutation', () => {
  const canvas = new FakeCanvas();
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshStandardMaterial({ color: 0x357ba0 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Debug_Test';
  root.add(mesh);
  scene.add(root);
  const camera = new THREE.PerspectiveCamera(45, 1, .1, 100);
  camera.position.set(0, 0, 5);
  camera.lookAt(0, 0, 0);
  const selections = [];
  const picker = new ObjectPicker(canvas, camera, (name) => selections.push(name));
  picker.init(scene, root);
  pointer(canvas, 'pointerdown', 100, 100);
  pointer(canvas, 'pointerup', 100, 100);
  assert.deepEqual(selections, ['Debug_Test']);
  const originalColor = material.color.getHex();
  picker.setSelectedName('Debug_Test');
  assert.equal(mesh.material, material);
  assert.equal(material.color.getHex(), originalColor);
  pointer(canvas, 'pointerdown', 100, 100);
  pointer(canvas.ownerDocument, 'pointermove', 180, 100);
  pointer(canvas.ownerDocument, 'pointermove', 100, 100);
  pointer(canvas, 'pointerup', 100, 100);
  assert.deepEqual(selections, ['Debug_Test']);
  pointer(canvas, 'pointerdown', 100, 100, { shiftKey: true });
  pointer(canvas, 'pointerup', 100, 100, { shiftKey: true });
  assert.equal(selections.length, 1, 'Shift + left is pan, not selection');
  picker.dispose();
  picker.dispose();
  pointer(canvas, 'pointerdown', 100, 100);
  pointer(canvas, 'pointerup', 100, 100);
  assert.equal(selections.length, 1);
  geometry.dispose(); material.dispose();
});

test('canvas input policy cancels secondary defaults, preserves middle pan and cleans up', () => {
  const canvas = new FakeCanvas();
  const remove = installCanvasInputPolicy(canvas);
  function dispatch(type, props = {}) {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, { button: 0, buttons: 0, ...props });
    canvas.dispatchEvent(event);
    return event.defaultPrevented;
  }
  assert.equal(dispatch('pointerdown', { button: 2, buttons: 2 }), true);
  assert.equal(dispatch('contextmenu', { button: 2 }), true);
  assert.equal(dispatch('pointerdown', { button: 1, buttons: 4 }), false, 'middle pointer must reach OrbitControls');
  assert.equal(dispatch('mousedown', { button: 1, buttons: 4 }), true, 'disable browser autoscroll');
  assert.equal(dispatch('pointerdown', { button: 0, buttons: 1 }), false);
  remove(); remove();
  assert.equal(dispatch('contextmenu', { button: 2 }), false, 'cleanup restores canvas events');
});
