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
const { WhiteboxAppearance } = await server.ssrLoadModule('/src/core/assets/WhiteboxAppearance.ts');
const { disposeModelResources } = await server.ssrLoadModule('/src/core/assets/disposeModelResources.ts');

function fixture() {
  const geometry = new THREE.BoxGeometry(); const texture = new THREE.Texture();
  const first = new THREE.MeshStandardMaterial({ map: texture, roughnessMap: texture, color: 0x234567 });
  const second = new THREE.MeshStandardMaterial({ map: texture, color: 0x987654 });
  const pair = [first, second]; const root = new THREE.Group();
  const a = new THREE.Mesh(geometry, first); const b = new THREE.Mesh(geometry, pair);
  root.add(a, b);
  const counts = { geometry: 0, first: 0, second: 0, texture: 0 };
  for (const [key, resource] of Object.entries({ geometry, first, second, texture })) resource.addEventListener('dispose', () => counts[key]++);
  return { root, a, b, geometry, texture, first, second, pair, counts };
}

test('whitebox toggles reversibly, preserves shared material arrays and texture ownership', () => {
  const f = fixture(); const whitebox = new WhiteboxAppearance(f.root);
  const firstState = f.first.toJSON(); const secondState = f.second.toJSON();
  try {
    whitebox.setEnabled(true);
    const white = f.a.material;
    assert.ok(white instanceof THREE.MeshStandardMaterial); assert.notEqual(white, f.first);
    assert.equal(f.b.material, white);
    let whiteDisposals = 0; white.addEventListener('dispose', () => whiteDisposals++);
    whitebox.setEnabled(true); assert.equal(f.a.material, white);
    whitebox.setEnabled(false); assert.equal(f.a.material, f.first); assert.equal(f.b.material, f.pair);
    assert.equal(f.b.material[0], f.first); assert.equal(f.b.material[1], f.second);
    assert.deepEqual(f.first.toJSON(), firstState); assert.deepEqual(f.second.toJSON(), secondState);
    assert.deepEqual(f.counts, { geometry: 0, first: 0, second: 0, texture: 0 });
    whitebox.setEnabled(true); whitebox.dispose(); whitebox.dispose();
    assert.equal(whiteDisposals, 1); assert.equal(f.a.material, f.first); assert.equal(f.b.material, f.pair);
    whitebox.setEnabled(true); assert.equal(f.a.material, f.first);
    assert.deepEqual(f.counts, { geometry: 0, first: 0, second: 0, texture: 0 });
    disposeModelResources([f.root]);
    assert.deepEqual(f.counts, { geometry: 1, first: 1, second: 1, texture: 1 });
  } finally { whitebox.dispose(); }
});

test('disposing whitebox before it is enabled does not dispose original model resources', () => {
  const f = fixture(); const whitebox = new WhiteboxAppearance(f.root);
  whitebox.dispose(); whitebox.dispose();
  assert.equal(f.a.material, f.first); assert.equal(f.b.material, f.pair);
  assert.deepEqual(f.counts, { geometry: 0, first: 0, second: 0, texture: 0 });
  disposeModelResources([f.root]);
  assert.deepEqual(f.counts, { geometry: 1, first: 1, second: 1, texture: 1 });
});
