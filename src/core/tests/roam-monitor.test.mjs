import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';
import { PerspectiveCamera, Scene, Object3D } from 'three';

const server = await createServer({
  configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { RoamMonitor } = await server.ssrLoadModule('/src/core/RoamMonitor.ts');
const { BathroomMirrors } = await server.ssrLoadModule('/src/core/environment/BathroomMirrors.ts');

test('monitor records a raw 1.43 s interruption, its neighbours and no background pause', t => {
  const dom = Object.assign(new EventTarget(), { querySelector: () => null });
  Object.assign(globalThis, { document: dom, window: dom, location: { protocol: 'file:' } });
  t.after(() => { delete globalThis.document; delete globalThis.window; delete globalThis.location; });
  const camera = new PerspectiveCamera();
  const monitor = new RoamMonitor({
    getContext: () => ({ getExtension: () => assert.fail('GPU timing must be opt-in') }),
    domElement: { width: 1200, height: 800 },
    info: { render: { calls: 1, triangles: 2 }, memory: { geometries: 1, textures: 1 } },
  }, new Scene());
  t.after(() => monitor.dispose());
  let raf = 1;
  const render = dt => {
    const frame = monitor.start(raf += dt, performance.now());
    monitor.beginDraw(frame);
    monitor.endDraw(frame);
    monitor.finish(frame, camera, 'walk', 22, true);
  };
  for (let i=0;i<24;i++) render(18);
  monitor.resume();
  render(9000);
  camera.position.set(-2.06,5.25,.6);
  render(1430);
  for (let i=0;i<8;i++) render(18);
  const stalls = monitor.reports.filter(row => row.reason === 'stall');
  assert.equal(stalls.length, 1);
  const [row] = stalls;
  assert.equal(row.worstMs,1430);
  assert.deepEqual(row.peak.xyz,[-2.06,5.25,.6]);
  assert.equal(row.peak.gpu,null);
  assert.equal(row.gpuTiming,false);
  assert.equal(row.peak.loopDelay,0);
  assert.equal(row.frames.at(-10).loopDelay,0);
  assert.equal(row.frames.length,30);
  assert.equal(row.frames.at(-9).raf,1430);
  monitor.dispose();
});

test('offscreen mirror warmup restores the visitor view even if the draw fails', () => {
  const scene = new Scene(), root = new Object3D(), cabinet = new Object3D();
  cabinet.name = 'Bath_Vanity_Senior';
  root.add(cabinet);
  const camera = new PerspectiveCamera();
  camera.position.set(15,13,24);
  const mirrors = new BathroomMirrors(camera);
  mirrors.init(scene,root);
  const mirror = scene.getObjectByName('Core_VanityMirror');
  assert.throws(() => mirrors.warmup(camera.clone(), () => {
    assert.equal(mirror.visible,true);
    throw new Error('draw failed');
  }), /draw failed/);
  assert.equal(mirror.visible,false);
  assert.deepEqual(camera.position.toArray(),[15,13,24]);
  mirrors.dispose();
});
