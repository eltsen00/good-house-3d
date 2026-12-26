import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  BoxGeometry, BufferGeometry, Frustum, DirectionalLight, Float32BufferAttribute, Group, Mesh,
  PerspectiveCamera, Scene, WebGLRenderTarget,
} from 'three';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('../../../../', import.meta.url)),
  configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { partitionTrees } = await server.ssrLoadModule('/src/modules/character/TreeLod.ts');
const { VillaPerformance } = await server.ssrLoadModule('/src/modules/character/VillaPerformance.ts');

test('frustum culling follows a replaced geometry when laundry moves after init',()=>{
  const scene=new Scene(),perf=new VillaPerformance();
  const original=new BoxGeometry().translate(30,0,-4);
  const item=new Mesh(original);
  scene.add(item);
  const previous=item.intersectsFrustum;
  perf.init(scene,scene);
  const camera=new PerspectiveCamera(55,1,.1,100);
  const frustum=new Frustum().setFromProjectionMatrix(camera.projectionMatrix);
  assert.equal(item.intersectsFrustum(frustum),false);
  item.geometry=new BoxGeometry().translate(0,0,-4);
  assert.equal(item.intersectsFrustum(frustum),true);
  perf.dispose();
  assert.equal(item.intersectsFrustum,previous);
  original.dispose();item.geometry.dispose();item.material.dispose();
});

test('smooth mode ignores one slow window and recovers resolution after sustained headroom',()=>{
  const scene=new Scene(),perf=new VillaPerformance();
  let ratio=1.25;
  const renderer={getPixelRatio:()=>ratio,setPixelRatio:n=>{ratio=n},
    get domElement(){return {width:1465*ratio,height:944*ratio}}};
  perf.setSmooth(true);
  perf.init(scene,new Group());
  const run=(fps,seconds)=>{
    for(let i=0;i<fps*seconds;i++){scene.onBeforeRender(renderer);perf.update(1/fps);scene.onAfterRender();}
  };
  run(20,2);
  assert.equal(ratio,1.25);
  run(20,3);
  assert.ok(ratio<1.25);
  const reduced=ratio;
  run(55,4);
  assert.equal(ratio,reduced);
  run(55,15);
  assert.equal(ratio,1.25);
  perf.dispose();
});

test('night reuses the shadow sampler only during a draw and never requests an extra pass', () => {
  const scene = new Scene();
  const sun = new DirectionalLight(0xffffff, 0);
  sun.name = 'Core_Sun';
  sun.shadow.autoUpdate = false;
  scene.add(sun);
  const before = scene.onBeforeRender;
  const afterRender = scene.onAfterRender;
  const perf = new VillaPerformance();
  perf.init(scene, new Group());
  const render = () => scene.onBeforeRender({ getPixelRatio: () => 1 });

  render();
  assert.equal(sun.castShadow, false, 'no sampler before the first shadow map');
  scene.onAfterRender();
  sun.shadow.map = new WebGLRenderTarget(4, 4);
  sun.shadow.needsUpdate = true;
  render();
  assert.equal(sun.castShadow, true);
  assert.equal(sun.intensity, 0);
  assert.equal(sun.shadow.needsUpdate, false);
  scene.onAfterRender();
  assert.equal(sun.castShadow, false);

  sun.intensity = 1;
  sun.castShadow = true;
  sun.shadow.needsUpdate = true;
  render();
  scene.onAfterRender();
  assert.equal(sun.castShadow, true);
  assert.equal(sun.shadow.needsUpdate, true);

  sun.intensity = 0;
  sun.castShadow = false;
  render();
  perf.dispose();
  assert.equal(sun.castShadow, false);
  assert.equal(scene.onBeforeRender, before);
  assert.equal(scene.onAfterRender, afterRender);
  sun.dispose();
});

test('tree detail follows distance, isolates the shadow pass and restores the source', () => {
  const source = new BufferGeometry();
  const points = [], tags = [];
  for (const x of [0, 50]) {
    for (let kind = 0; kind < 6; kind++) {
      points.push(x - 1, 0, 0, x + 1, 0, 0, x, 1, 0);
      // Draco quantization can move the packed integer slightly.
      tags.push(...Array(3).fill((x ? 8 : 0) + kind + 0.01));
    }
  }
  source.setIndex(tags.map((_, i) => i));
  source.setAttribute('position', new Float32BufferAttribute(points, 3));
  source.setAttribute('color', new Float32BufferAttribute(points.map(() => 0.5), 3));
  source.setAttribute('normal', new Float32BufferAttribute(points.map((_, i) => +(i % 3 === 2)), 3));
  source.setAttribute('_crown', new Float32BufferAttribute(tags, 1));
  const mesh = new Mesh(source);
  mesh.userData.crownCount = 2;
  const originalRender = mesh.onBeforeRender;
  const restore = partitionTrees(mesh);
  const camera = new PerspectiveCamera();
  function draw(tree, distance) {
    camera.position.set(0, 0.5, distance);
    camera.updateMatrixWorld();
    tree.onBeforeRender(null, null, camera, tree.geometry, tree.material, null);
    return tree.geometry.drawRange.count;
  }
  assert.equal(draw(mesh, 5), 18);
  assert.equal(draw(mesh.children[0], 5), 6);
  assert.equal(draw(mesh, 12), 12);
  assert.equal(draw(mesh, 10), 12);
  mesh.onBeforeShadow();
  assert.equal(mesh.geometry.drawRange.count, 6);
  mesh.onAfterShadow();
  assert.equal(mesh.geometry.drawRange.count, 12);
  assert.equal(draw(mesh, 8), 18);
  assert.equal(draw(mesh, 31), 6);
  assert.equal(draw(mesh, 28), 6);
  assert.equal(draw(mesh, 25), 12);
  restore();
  assert.equal(mesh.geometry, source);
  assert.equal(mesh.onBeforeRender, originalRender);
  assert.equal(mesh.children.length, 0);
  source.dispose();
  mesh.material.dispose();
});
