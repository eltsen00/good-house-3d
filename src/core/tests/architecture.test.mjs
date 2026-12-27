import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import {
  Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Texture,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const server = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { FacadeGlass } = await server.ssrLoadModule('/src/core/environment/FacadeGlass.ts');
const { indexedBox } = await server.ssrLoadModule('/src/core/environment/IndexedBox.ts');

const { joinery } = await server.ssrLoadModule('/src/core/environment/Joinery.ts');
const { drivewayCar } = await server.ssrLoadModule('/src/core/environment/DrivewayCar.ts');
const { detailSurfaces } = await server.ssrLoadModule('/src/core/environment/SurfaceDetail.ts');

test('batched rounded boxes preserve every triangle, normal and UV across seams', () => {
  for (const segments of [1,2]) {
    const args = [.34,.51,.09,segments,.008];
    const original = new RoundedBoxGeometry(...args).translate(1,2,3);
    const packed = indexedBox(...args).translate(1,2,3);
    assert.ok(packed.attributes.position.count < original.attributes.position.count / 3);
    const expanded = packed.toNonIndexed();
    for (const name of ['position','normal','uv']) {
      assert.deepEqual(expanded.attributes[name].array,original.attributes[name].array);
    }
  }
});

test('south glazing reuses a view across floors, skips interior views and restores the sash', ()=>{
  const scene = new Scene(), root=new Group(), camera=new PerspectiveCamera(55,1.6,.05,250);
  const mat = new MeshStandardMaterial({name:'Smoked Blue Glass',transparent:true});
  const pane = new Mesh(new BoxGeometry(),mat);
  pane.name='Window_FamilyRoom_Glass';
  root.add(pane);
  const hook=mat.onBeforeCompile;
  const glass=new FacadeGlass(root);
  const sash=pane.clone();
  sash.name='Window_LivingRoom_Sliding';
  sash.material=mat.clone();
  root.add(sash);
  let renders=0;
  glass.probe.onBeforeRender=()=>{
    assert.equal(mat.visible,false);
    assert.equal(sash.material.visible,false);
    renders++;
  };
  const draw=(hour=10)=>glass.render(null,scene,camera,hour,'home');
  camera.position.set(0,2,4);
  draw();
  assert.equal(renders,0);
  camera.position.z=11;
  draw(); draw();
  assert.equal(renders,1);
  draw(16);
  assert.equal(renders,2);
  camera.position.x+=.2;
  draw(16);
  assert.equal(renders,3);
  camera.rotation.y=Math.PI;
  draw(16);
  assert.equal(renders,3);
  assert.equal(mat.visible,true);
  assert.equal(mat.depthWrite,false);
  glass.dispose();
  assert.equal(mat.depthWrite,true);
  assert.equal(mat.onBeforeCompile,hook);
  assert.equal(sash.material.visible,true);
});

test('cabinet lacquer and driveway joints do not alter the upholstery or other paving', ()=>{
  const house=new Group(), kitchen=new Group(), lines=new Group();
  kitchen.name='Kitchen_Millwork';
  lines.name='Driveway_Joints';
  const fabric=new MeshStandardMaterial({name:'Sage Upholstery',normalMap:new Texture()});
  const cabinet=new Mesh(undefined,fabric), chair=cabinet.clone();
  const concrete=new MeshStandardMaterial({name:'Warm Concrete',map:new Texture()});
  const drive=new Mesh(undefined,concrete);
  drive.name='Driveway_Main';
  kitchen.add(cabinet);
  house.add(kitchen,chair,drive,lines);
  const restore=detailSurfaces(house);
  assert.equal(cabinet.material.normalMap,null);
  assert.ok(chair.material.normalMap);
  assert.equal(drive.material.map,concrete.map);
  assert.notEqual(drive.material,concrete);
  assert.equal(lines.visible,false);
  restore();
  assert.equal(cabinet.material,fabric);
  assert.equal(drive.material,concrete);
  assert.equal(lines.visible,true);
});

test('smoothing exported chamfers preserves UVs and restores original vertex normals', ()=>{
  const house=new Group(), parent=new Group();
  const geometry=new RoundedBoxGeometry(1,1,1,2,.03);
  geometry.setIndex(Array.from({length:geometry.attributes.position.count},(_,i)=>i));
  geometry.computeVertexNormals();
  const {normal,uv}=geometry.attributes;
  const table=new Mesh(geometry);
  table.name='Dining_Table_Top';
  house.add(table);
  const restore=joinery(house,parent);
  assert.notDeepEqual(geometry.attributes.normal.array,normal.array);
  assert.ok(geometry.attributes.normal.array.every(Number.isFinite));
  assert.equal(geometry.attributes.uv,uv);
  restore();
  assert.equal(geometry.attributes.normal,normal);
  assert.equal(parent.children.length,0);
});

test('garage car shares geometry and clears rear storage and closed garage door', ()=>{
  const house=new Group(), parent=new Group(), source=new Group(), garage=new Group(), stock=new Group();
  source.name='Driveway_Car_02';
  stock.name='Garage_Car_Body';
  garage.position.set(-5.526,.087,3.175);
  garage.add(stock);
  house.add(garage,source);
  const restore=drivewayCar(house,parent);
  const sedan=garage.getObjectByName('Garage_Car_Body_Curated');
  assert.equal(stock.visible,false);
  const bounds=new Box3().setFromObject(sedan,true);
  assert.ok(Math.abs(bounds.min.y-.087)<.002);
  assert.ok(bounds.min.z>1.065 && bounds.max.z<5.61);
  assert.ok(bounds.min.x>-7 && bounds.max.x<-4.3);
  assert.equal(sedan.children[0].geometry,parent.children[0].children[0].geometry);
  assert.notEqual(sedan.children[0].material,parent.children[0].children[0].material);
  restore();
  assert.equal(garage.children.length,1);
  assert.equal(stock.visible,true);
});

test('car stays inside the parking area, touches the paving and leaves original mesh intact', ()=>{
  const house=new Group(), parent=new Group(), source=new Group();
  source.name='Driveway_Car_02';
  house.add(source);
  const restore=drivewayCar(house,parent);
  assert.equal(source.visible,false);
  const bounds=new Box3().setFromObject(parent);
  assert.ok(Math.abs(bounds.min.y-.09)<.002);
  assert.ok(bounds.min.x>=-8.4 && bounds.max.x<=-5.5);
  assert.ok(bounds.min.z>=8.4 && bounds.max.z<=13.36);
  assert.equal(parent.children[0].rotation.y,-Math.PI/2);
  parent.traverse(m=>{
    if (!m.isMesh) return;
    assert.ok(m.geometry.attributes.normal.array.every(Number.isFinite));
    assert.ok(m.castShadow && m.receiveShadow);
  });
  restore();
  assert.equal(source.visible,true);
  assert.equal(parent.children.length,0);
});
