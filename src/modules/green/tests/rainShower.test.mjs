import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Group, Mesh, PlaneGeometry } from 'three';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('../../../../', import.meta.url)),
  configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { RainShower } = await server.ssrLoadModule('/src/modules/green/RainShower.ts');

test('rain stops on tilted glass and falls through gaps in a transformed villa', t => {
  const root = new Group();
  root.position.set(2, -3, 5);
  root.rotation.y = 0.6;
  root.scale.setScalar(1.5);
  const panels = new Group();
  panels.name = 'PV_Modules';
  root.add(panels);
  const tilt = 22 * Math.PI / 180;
  const geometry = new PlaneGeometry(2, 2);
  for (const x of [-4, -1]) {
    const panel = new Mesh(geometry);
    panel.position.set(x, 11, 3);
    panel.rotation.x = tilt - Math.PI / 2;
    panels.add(panel);
  }
  let seed = 19;
  t.mock.method(Math, 'random', () => (seed = seed * 16807 % 2147483647) / 2147483647);
  const rain = new RainShower(root);
  t.after(() => {
    rain.dispose();
    geometry.dispose();
    panels.children.forEach(panel => panel.material.dispose());
  });
  let covered = 0, gaps = 0;
  for (let i = 0; i < rain.drops.length; i += 5) {
    const [x, z, stop] = rain.drops.slice(i, i + 3);
    if (x >= 7.9) continue;
    const inRow = Math.abs(z - 3) < Math.cos(tilt);
    if (inRow && (Math.abs(x + 4) < 1 || Math.abs(x + 1) < 1)) {
      const glass = 11 - (z - 3) * Math.tan(tilt);
      assert.ok(stop >= glass && stop < glass + 0.02);
      covered++;
    } else {
      assert.equal(stop, 10.4);
      if (inRow && x > -3 && x < -2) gaps++;
    }
  }
  assert.ok(covered && gaps);
  for (const panel of panels.children) panel.raycast = () => assert.fail('unexpected per-frame raycast');
  rain.render(12, true);
  rain.render(14, true);
});

test('a villa without panels keeps the original roof height', () => {
  const root = new Group();
  const rain = new RainShower(root);
  assert.equal(rain.drops[2], 10.4);
  rain.dispose();
  assert.equal(root.children.length, 0);
});
