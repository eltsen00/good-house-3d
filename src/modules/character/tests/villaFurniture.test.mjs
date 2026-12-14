import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  BufferGeometry, DirectionalLight, Float32BufferAttribute, Group, Mesh,
  MeshPhysicalMaterial, MeshStandardMaterial, Scene,
} from 'three';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('../../../../', import.meta.url)),
  configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { VillaFurniture } = await server.ssrLoadModule('/src/modules/character/VillaFurniture.ts');

function indexedGeometry(triangles) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.setIndex(Array.from({ length: triangles * 3 }, () => 0));
  return geometry;
}

function fakeModel(mesh) {
  const root = new Group();
  root.add(mesh);
  let disposed = 0;
  return {
    root,
    animations: [],
    dispose() { disposed += 1; },
    get disposeCount() { return disposed; },
  };
}

test('curated furniture replaces only its target nodes and restores everything on dispose', () => {
  const root = new Group();
  root.name = 'VillaRoot';
  const house = new Group();
  house.name = 'House';
  root.add(house);
  const oldSofa = new Group();
  oldSofa.name = 'Living_Sofa_Main_1';
  const oldTable = new Group();
  oldTable.name = 'Living_CoffeeTable';
  const joinery = new Group();
  joinery.name = 'Living_Joinery';
  house.add(oldSofa, oldTable, joinery);

  const pedestal = new Mesh(indexedGeometry(560), new MeshStandardMaterial());
  pedestal.name = 'Cube4226';
  const decor = new Mesh(indexedGeometry(4036), new MeshStandardMaterial());
  decor.name = 'Cube4226_9';
  const book = new Mesh(indexedGeometry(44), new MeshStandardMaterial());
  book.name = 'Cube4226_5';
  const pages = new Mesh(indexedGeometry(44), new MeshStandardMaterial());
  pages.name = 'Cube4226_6';
  joinery.add(pedestal, decor, book, pages);

  const fabric = new MeshPhysicalMaterial({ name: 'GlamVelvetSofa_fabric_navy' });
  const sofaMesh = new Mesh(indexedGeometry(1), fabric);
  sofaMesh.name = 'GlamVelvetSofa_fabric';
  const keyLight = new DirectionalLight();
  keyLight.name = 'Key Light';
  const sofaModel = fakeModel(sofaMesh);
  sofaModel.root.add(keyLight);
  const tableModel = fakeModel(new Mesh(indexedGeometry(1), new MeshStandardMaterial()));

  const module = new VillaFurniture([
    {
      model: sofaModel,
      placement: {
        name: 'Living_Sofa_Main_1_Curated',
        url: 'models/villa/furniture/seating/GlamVelvetSofa.glb',
        replaceNode: 'Living_Sofa_Main_1',
        position: [4.35, 0.105, 3.3],
        rotationY: Math.PI,
        castShadow: true,
        champagneFabric: true,
      },
    },
    {
      model: tableModel,
      placement: {
        name: 'Living_CoffeeTable_Curated',
        url: 'models/villa/furniture/tables/modern_coffee_table_01.glb',
        replaceNode: 'Living_CoffeeTable',
        position: [4.35, 0.105, 1.58],
        rotationY: Math.PI / 2,
        castShadow: false,
      },
    },
  ]);
  module.init(new Scene(), root);

  assert.equal(oldSofa.visible, false);
  assert.equal(oldTable.visible, false);
  assert.deepEqual(fabric.color.toArray().map(v => +v.toFixed(3)), [0.34, 0.275, 0.2]);
  assert.equal(fabric.sheen, 0.28);
  assert.equal(fabric.roughness, 0.82);
  assert.equal(fabric.userData.skipVillaInterior, true);
  assert.equal(keyLight.parent, null);
  assert.equal(sofaMesh.receiveShadow, true);
  assert.equal(sofaMesh.castShadow, true);

  const placedSofa = house.getObjectByName('Living_Sofa_Main_1_Curated');
  const placedTable = house.getObjectByName('Living_CoffeeTable_Curated');
  assert.equal(placedSofa?.parent, house);
  assert.equal(placedTable?.parent, house);
  assert.deepEqual(placedSofa.position.toArray(), [4.35, 0.105, 3.3]);
  assert.deepEqual(pedestal.geometry.drawRange, { start: 472 * 3, count: 88 * 3 });
  assert.deepEqual(decor.geometry.drawRange, { start: 0, count: 1864 * 3 });
  assert.equal(book.visible, false);
  assert.equal(pages.visible, false);

  module.dispose();
  assert.equal(oldSofa.visible, true);
  assert.equal(oldTable.visible, true);
  assert.equal(house.getObjectByName('Living_Sofa_Main_1_Curated'), undefined);
  assert.equal(pedestal.geometry.drawRange.start, 0);
  assert.equal(pedestal.geometry.drawRange.count, Number.POSITIVE_INFINITY);
  assert.equal(decor.geometry.drawRange.count, Number.POSITIVE_INFINITY);
  assert.equal(book.visible, true);
  assert.equal(pages.visible, true);
  assert.equal(sofaModel.disposeCount, 1);
  assert.equal(tableModel.disposeCount, 1);

  module.dispose();
  assert.equal(sofaModel.disposeCount, 1);
});
