import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createPinia, setActivePinia } from 'pinia';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Ray, Scene, Vector3 } from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';

const server = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { VillaDoors } = await server.ssrLoadModule('/src/core/environment/VillaDoors.ts');
const { DoorBarrier } = await server.ssrLoadModule('/src/core/navigation/DoorBarrier.ts');
const { WalkCollisionWorld } = await server.ssrLoadModule('/src/core/navigation/WalkCollisionWorld.ts');
const { useHouseStore } = await server.ssrLoadModule('/src/store/useHouseStore.ts');
const { byNode } = await server.ssrLoadModule('/src/modules/interaction/VillaCatalog.ts');
const { useVillaDevices, deviceAction } = await server.ssrLoadModule('/src/modules/interaction/VillaDevices.ts');

function fixture(t) {
  setActivePinia(createPinia());
  const devices = useVillaDevices();
  const root = new Group();
  const scene = new Scene();
  scene.add(root);
  const material = new MeshStandardMaterial();
  const panel = (key,x,y,z,w,h,d) => {
    const mesh = new Mesh(new BoxGeometry(w,h,d),material);
    mesh.name = key;
    mesh.position.set(x,y,z);
    root.add(mesh);
    t.after(()=>mesh.geometry.dispose());
    return mesh;
  };
  const bedroom = panel('Door_Bedroom_2F_A',-4.176,4.799,-.41,.96,2.28,.044);
  panel('Entry_Door',-.674,1.36,5.23,.12,2.55,1.34);
  panel('Garage_Door_Main',-4.05,1.48,5.88,5.63,2.86,.12);
  const floor = panel('Floor',-4,3.6,0,6,.1,6);
  const world = new WalkCollisionWorld();
  world.setModel(root);
  const walker = { body:null, installDoors(boxes,doors) {
    world.replaceObstacles(boxes.map(original=>({ original })));
    world.doors = doors;
  }};
  const doors = new VillaDoors(devices,walker);
  doors.init(scene,root);
  const run = () => { for(let i=0;i<120;i++)doors.update(1/60); };
  t.after(()=>{doors.dispose();world.clear();material.dispose();});
  return { devices, doors, run, walker, root, world, bedroom, floor };
}
function body(x,y,z) {
  return new Capsule(new Vector3(x,y+.25,z),new Vector3(x,y+1.45,z),.25);
}

test('sliding leaves replace their baked obstacle, retain floor and block both sides after closing', t=>{
  const { devices, run, world, bedroom } = fixture(t);
  const opening = body(-3.15,3.652,-.41);
  const parked = body(-4.176,3.652,-.41);
  assert.equal(world.overlaps(opening),false);
  assert.ok(world.overlaps(parked));
  devices.toggle(byNode.get(bedroom.name));
  run();
  assert.ok(world.overlaps(opening));
  assert.equal(world.overlaps(parked),false);
  for (const from of [-1,1]) {
    const p = body(-3.15,3.652,-.41+.23*from);
    const velocity = new Vector3(.6,0,-from);
    world.resolve(p,velocity);
    assert.ok((p.start.z+.41)*from >= .27);
    assert.equal(velocity.z,0);
    assert.equal(velocity.x,.6);
  }
  assert.ok(Math.abs(world.floorAt(-3.15,-.41,3.5,3.7)-3.65)<.001);
});

test('swing and lift barriers reverse on occupied thresholds and cannot close through a standing player', t=>{
  const { devices, doors, run, walker } = fixture(t);
  const entry = doors.leaves.find(l=>l.key==='Entry_Door');
  const garage = doors.leaves.find(l=>l.key==='Garage_Door_Main');
  const ray = new Ray(new Vector3(0,1.6,7.8),new Vector3(0,0,-1));
  assert.equal(doors.opening(ray,2.3),'Entry_Door');
  assert.equal(doors.opening(ray,1),undefined);
  walker.body = body(-.16,.054,5.45);
  devices.toggle(byNode.get(entry.key));
  run();
  assert.equal(devices.blocked.Entry_Door,true);
  assert.equal(entry.progress,1);
  assert.equal(entry.barrier.contact(walker.body),false);
  devices.toggle(byNode.get(garage.key));
  run();
  walker.body = body(-3,.06,5.88);
  devices.toggle(byNode.get(garage.key));
  run();
  assert.equal(garage.progress,1);
  assert.equal(devices.blocked.Garage_Door_Main,true);
  walker.body = null;
  devices.toggle(byNode.get(garage.key));
  run();
  assert.equal(garage.progress,0);
  assert.equal(devices.blocked.Garage_Door_Main,false);
});

test('rotated barriers project onto the moving segment instead of its entire bounding box', ()=>{
  const panel = new DoorBarrier();
  Object.assign(panel,{ ax:0,az:0,bx:1,bz:1,top:2.3 });
  assert.equal(panel.contact(body(0,0,1)),false);
  assert.equal(panel.contact(body(.4,0,.5)),true);
  assert.equal(panel.contact(body(.4,3.6,.5)),false);
});

test('local controls share existing Pinia actions and reset without crossing floors', t=>{
  const { devices } = fixture(t);
  const store = useHouseStore();
  const toggle = key=>devices.toggle(byNode.get(key));
  toggle('Core_Family_Ceiling');
  assert.equal(devices.lamps.Core_Family_Ceiling,true);
  assert.equal(store.smart.livingLightOn,false);
  toggle('Curtain_Floor_02');
  assert.equal(devices.curtains.Curtain_Floor_02,0);
  assert.equal(store.smart.curtainOpenRatio,.75);
  toggle('Living_TV');
  assert.ok(devices.running.Living_TV && !devices.running.Family_Lounge_TV);
  toggle('Core_LivingAC');
  assert.ok(store.smart.acRunning);
  toggle('Window_LivingRoom_Frame');
  assert.ok(store.comfort.windowOpen);
  store.applySceneMode('emergency');
  assert.equal(deviceAction(byNode.get('Core_Family_Ceiling'),devices,store.$state),'');
  toggle('Core_Family_Ceiling');
  assert.ok(devices.lamps.Core_Family_Ceiling);
  toggle('Entry_Door');
  devices.resetRooms();
  assert.equal(devices.open.Entry_Door,false);
  devices.resetVilla();
  for(const map of [devices.open,devices.blocked,devices.running,devices.lamps,devices.curtains])assert.deepEqual(map,{});
});

test('teardown restores original GLB transforms and leaves no animated groups behind', t=>{
  const { devices, doors, run, bedroom, root } = fixture(t);
  devices.toggle(byNode.get(bedroom.name));
  run();
  doors.dispose();
  assert.equal(bedroom.parent,root);
  assert.ok(bedroom.position.distanceTo(new Vector3(-4.176,4.799,-.41))<1e-6);
  assert.equal(root.children.length,4);
});
