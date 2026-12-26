import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';

const server = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { byNode, villaItems } = await server.ssrLoadModule('/src/modules/interaction/VillaCatalog.ts');
const { VillaPicking } = await server.ssrLoadModule('/src/modules/interaction/VillaPicking.ts');
const { LivingCurtains,roomDrapes } = await server.ssrLoadModule('/src/core/environment/LivingCurtains.ts');

function fixture(t) {
  const root = new Group();
  const picker = new VillaPicking(root);
  const geometry = new BoxGeometry();
  function hit(name, x = 0, y = 0, z = 0) {
    const object = new Mesh(geometry, new MeshStandardMaterial());
    object.name = name;
    root.add(object);
    return { object, point: new Vector3(x, y, z) };
  }
  t.after(() => {
    picker.dispose();
    geometry.dispose();
    root.traverse(node => node.material?.dispose());
  });
  return { root, hit, picker, pick: (...hits) => picker.resolve(hits)?.target };
}

test('looking up at a kitchen light skips the floor above and still picks through glass', t => {
  const { picker, root, hit } = fixture(t);
  const upstairs = hit('Bedroom_2F_A_Suite').object;
  upstairs.position.y = 3.7;
  upstairs.raycast = () => assert.fail('unreachable or occluded room was raycast');
  const lamp = hit('Light_Kitchen').object;
  lamp.position.y = 2.5;
  const pane = hit('Window_LivingRoom_Glass').object;
  pane.position.y = 1.2;
  Object.assign(pane.material, { name: 'Glass', transparent: true });
  const ray = new Raycaster(new Vector3(),new Vector3(0,1,0));
  function aim() {
    root.updateMatrixWorld(true);
    const hits = [];
    picker.intersect(ray, hits);
    return picker.resolve(hits)?.target.name;
  }
  assert.equal(aim(), 'villa:Light_Kitchen');
  pane.material.transparent = false;
  assert.equal(aim(), 'villa:Window_LivingRoom_Frame');
  lamp.position.x = 2;
  pane.position.x = 1;
  ray.far = 3;
  assert.equal(aim(), undefined);
});

test('stacks, cushions and seat share one identity without selecting unrelated furniture', t => {
  const { hit, pick } = fixture(t);
  const sofa = pick(hit('Living_Sofa_Main_1_Curated'));
  assert.equal(sofa.name, 'villa:Living_Sofa_Main_1_Curated');
  assert.equal(pick(hit('Core_Living_Cushions')), sofa);
  assert.equal(pick(hit('Living_Sofa_Main_1')), sofa);
  assert.notEqual(pick(hit('Living_CoffeeTable_Curated')), sofa);
  assert.equal(pick(hit('Living_Joinery', 4.4, 1.3, -.4)).name, 'villa:Living_TV');
  assert.equal(pick(hit('Living_Joinery', 6.7, .5, 1.6)).name, 'villa:Sideboard');
  assert.equal(sofa.parent, null);
});

test('one material batch resolves to distinct kitchen items at the actual hit point', t => {
  const { hit, pick } = fixture(t);
  for (const [x, y, id] of [[-5.1,1.1,'Tap'],[-5.1,.9,'Sink'],[-3.4,1,'Kitchen_Stove']]) {
    assert.equal(pick(hit('Core_KitchenDetail', x, y, -5.2)).name, 'villa:' + id);
  }
  hit('Kitchen_Fridge');
  assert.equal(pick(hit('Kitchen_Millwork', -6.5, 1, -5)).name, 'villa:Kitchen_Fridge');
});

test('opaque walls block picks, glass passes to visible items and frames take priority', t => {
  const { hit, pick, picker } = fixture(t);
  const glass = hit('Window_LivingRoom_Glass');
  Object.assign(glass.object.material, { name: 'Smoked Blue Glass', transparent: true, opacity: .2 });
  const tv = hit('Living_TV'), wall = hit('Wall'), frame = hit('Window_LivingRoom_Sliding');
  assert.equal(pick(wall, tv), undefined);
  assert.equal(pick(glass, tv), pick(tv));
  assert.equal(pick(glass, wall, tv), pick(frame));
  assert.equal(pick(frame, tv), pick(frame));
  assert.equal(pick(hit('Core_LivingCurtain'), frame).name, 'villa:Curtain_LivingRoom');
  const hidden = hit('Furniture');
  hidden.object.visible = false;
  const airflow = hit('Comfort_Airflow'), collider = hit('WalkObstacles');
  for (const h of [hidden, airflow, collider]) assert.ok(!picker.candidates().includes(h.object));
});

test('east elevations and planter batches resolve local frames instead of spanning rooms', t => {
  const { pick, hit } = fixture(t);
  const bedroom = pick(hit('Window_East_1', 7.25, 1.3, -2));
  assert.equal(bedroom.name, 'villa:Window_Bedroom_1F_Senior');
  assert.ok(bedroom.scale.z < 2.5);
  assert.equal(pick(hit('Window_East_2', 7.25, 5, .8)).name, 'villa:Window_Narrow_2');
  assert.equal(pick(hit('Window_East_2', 7.25, 5, 3)).name, 'villa:Window_East_2');
  assert.equal(pick(hit('FlowerBoxes_Site_Root', 6, .6, 6.3)).name, 'villa:Planter_Window');
  assert.equal(pick(hit('Bath_Vanity_Senior', .36, 1.61, -3.2)).name, 'villa:Bath_Mirror_Senior');
  assert.equal(pick(hit('Bath_Vanity_Senior', .8, .9, -3.2)).name, 'villa:Bath_Vanity_Senior');
});

test('only the living devices expose the shared comfort and smart controls', () => {
  for (const [control, source] of [['window','Window_LivingRoom_Frame'],['lamp','Light_LivingRoom'],['curtain','Curtain_LivingRoom']]) {
    assert.deepEqual([...villaItems.values()].filter(item => item.control === control).map(item => item.source), [source]);
  }
  assert.equal(byNode.get('Core_Family_Ceiling').control, 'roomLight');
  assert.equal(byNode.get('Curtain_Floor_03').control, 'drape');
  for (const key of ['Window_FamilyRoom_Glass','Window_MasterSuite_Frame']) {
    assert.ok(byNode.has(key));
    assert.equal(byNode.get(key).control, undefined);
  }
});

test('cloth closes across the centre, opens symmetrically, retains the rail and restores the GLB', t => {
  const { root, hit } = fixture(t);
  const group = new Group(), parent = new Group(), undo = [];
  group.name = 'Curtain_LivingRoom';
  const cloth = hit('fabric').object, rail = hit('track').object;
  cloth.material.name = 'Ivory Linen';
  group.add(cloth, rail);
  root.add(group, parent);
  const curtains = new LivingCurtains(root, parent, undo);
  const [left, right] = parent.children;
  const gap = () => right.geometry.boundingBox.min.x - left.geometry.boundingBox.max.x;
  const initial = gap();
  assert.equal(cloth.visible, false);
  assert.ok(rail.visible && initial > 3);
  curtains.update(.1, 0);
  assert.ok(gap() < initial && gap() > 0);
  curtains.update(1, 0);
  assert.ok(gap() <= 0);
  curtains.update(1, 1);
  assert.ok(gap() > initial);
  const version = left.geometry.attributes.position.version;
  curtains.update(.1, 1);
  assert.equal(left.geometry.attributes.position.version, version);
  curtains.update(1, .75);
  assert.equal(gap(), initial);
  undo.forEach(restore => restore());
  assert.ok(cloth.visible && rail.visible);
  parent.children.forEach(sheet => sheet.geometry.dispose());
});

test('all three balcony curtains clear the highest sill throughout travel', t=>{
  const {root,hit}=fixture(t);
  const parent=new Group(),undo=[];
  for(const floor of [2,3]){
    const cloth=hit('Curtain_Floor_0'+floor).object;
    cloth.scale.set(10,2.92,.06);
    cloth.position.set(-1.98,floor===2?5.1:8.4,5.42);
  }
  const tracks=[['Study_Drape','Bedroom_2F_West',3.75],['Curtain_Floor_02','FamilyRoom',3.77],
    ['Curtain_Floor_03','MasterSuite',7.06]];
  for(const [,name,top] of tracks){
    const sill=hit('Sill_Window_'+name).object;
    sill.scale.set(1.29,.116,.657);
    sill.position.set(0,top-.058,5.13);
  }
  const drapes=roomDrapes(root,parent,undo);
  for(const [key,,top] of tracks){
    const track=parent.getObjectByName('Track_'+key);
    for(let i=0;i<=20;i++){
      drapes.get(key).update(1,i/20);
      assert.ok(new Box3().setFromObject(track,true).min.y>top+.01);
    }
  }
  parent.traverse(o=>o.geometry?.dispose());
  undo.reverse().forEach(fn=>fn());
});

test('dining globe bases and support rail both select the pendant, not the table', t=>{
  const {hit,pick}=fixture(t);
  for(const x of [-5.453,-4.752,-4.051]){
    const target=pick(hit('Dining_Joinery',x,1.946,-1.391));
    assert.equal(target.name,'villa:Light_Dining');
    assert.equal(target,pick(hit('Light_Dining',x,2.23,-1.391)));
    assert.ok(target.position.y-target.scale.y/2<1.946);
  }
  assert.equal(pick(hit('Dining_Joinery',-4.75,.9,-1.39)).name,'villa:Dining_Table_Top');
});
