import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import {
  BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3,
} from 'three';

const server = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { growTree, treeGeometry } = await server.ssrLoadModule('/src/core/environment/TreeGrowth.ts');
const { curvedFoliage } = await server.ssrLoadModule('/src/core/environment/Planting.ts');
const { detailSurfaces } = await server.ssrLoadModule('/src/core/environment/SurfaceDetail.ts');

test('growth is repeatable and all forks taper towards connected tips', () => {
  const tree = growTree(451,.36);
  assert.deepEqual(tree,growTree(451,.36));
  assert.notDeepEqual(tree[8].p,growTree(452,.36)[8].p);
  assert.equal(tree[0].parent,-1);
  assert.ok(tree.filter(node => !node.children.length).length>20);
  for (let i=1;i<tree.length;i++) {
    const { parent, radius, p } = tree[i];
    assert.ok(parent>=0 && parent<i);
    assert.ok(tree[parent].children.includes(i));
    assert.ok(radius>0 && radius<tree[parent].radius);
    assert.ok(p.distanceTo(tree[parent].p)>0);
  }
});

test('distant trees use simpler geometry and blossom UVs stay within their atlas quadrant', () => {
  const near = treeGeometry(451,.36,0xffb3c4,false,true);
  const far = treeGeometry(451,.36,0x638354,true);
  for (const part of ['leaves','branches']) {
    assert.ok(near[part].index.count>far[part].index.count);
    for (const g of [near[part],far[part]]) {
      assert.ok(g.boundingSphere.radius>0);
      for (const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite));
      assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
    }
  }
  assert.ok(near.leaves.attributes.uv.array.every(x=>x>=.5 && x<=1));
});

test('planter refinement keeps the root, tip and neighbouring flower triangle', () => {
  const g = new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute([0,1,0, -.2,.6,0, 0,0,0, .2,.6,0, 1,0,1],3));
  g.setAttribute('color',new Float32BufferAttribute(Array(15).fill(.7),3));
  g.setIndex([0,1,2,2,3,0, 1,3,4]);
  const curved = curvedFoliage(g);
  const pos = curved.attributes.position;
  assert.equal(g.index.count,9);
  assert.ok(curved.index.count>g.index.count);
  assert.deepEqual(new Vector3().fromBufferAttribute(pos,1).toArray(),[0,0,0]);
  assert.deepEqual(new Vector3().fromBufferAttribute(pos,pos.count-5).toArray(),[0,1,0]);
  assert.deepEqual(pos.array.slice(-3),new Float32Array([1,0,1]));
  assert.ok(curved.attributes.normal.array.every(Number.isFinite));
});

test('the shared detail texture preserves lighting hooks and isolates the rug from other linen', () => {
  const root = new Group(), linen = new MeshStandardMaterial();
  const rug = new Mesh(undefined,linen), pillow = new Mesh(undefined,linen);
  rug.name = 'Living_Rug';
  const wood = new MeshStandardMaterial({name:'Cedar Screen'});
  const hook = shader => { shader.called = true; };
  wood.onBeforeCompile = hook;
  root.add(rug,pillow,new Mesh(undefined,wood));
  const dispose = detailSurfaces(root);
  assert.equal(pillow.material.map,null);
  assert.notEqual(rug.material,linen);
  assert.equal(rug.material.map,wood.map);
  assert.equal(wood.map.image.width,2048);
  const shader = {fragmentShader:'#include <map_fragment>'};
  wood.onBeforeCompile(shader);
  assert.ok(shader.called);
  assert.match(shader.fragmentShader,/uvGrain/);
  dispose();
  assert.equal(wood.map,null);
  assert.equal(wood.onBeforeCompile,hook);
  assert.equal(rug.material,linen);
});
