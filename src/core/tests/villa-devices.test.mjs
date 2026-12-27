import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createPinia, setActivePinia } from 'pinia';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Ray, Raycaster, Scene, Vector3 } from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';

const server = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { KitchenFitout } = await server.ssrLoadModule('/src/core/environment/KitchenFitout.ts');
const { roofPavilion } = await server.ssrLoadModule('/src/core/environment/RoofPavilion.ts');
const { VillaDoors } = await server.ssrLoadModule('/src/core/environment/VillaDoors.ts');
const { DoorBarrier } = await server.ssrLoadModule('/src/core/navigation/DoorBarrier.ts');
const { WalkCollisionWorld } = await server.ssrLoadModule('/src/core/navigation/WalkCollisionWorld.ts');
const { useHouseStore } = await server.ssrLoadModule('/src/store/useHouseStore.ts');
const { byNode } = await server.ssrLoadModule('/src/modules/interaction/VillaCatalog.ts');
const { useVillaDevices, deviceAction } = await server.ssrLoadModule('/src/modules/interaction/VillaDevices.ts');

test('the clock keeps minute precision at night and updates solar generation at noon', () => {
  setActivePinia(createPinia());
  const store = useHouseStore();
  for (const minute of [1379, 1380, 1439, 0, 1]) {
    store.setSunHour(minute / 60);
    assert.equal(store.comfort.sunHour, minute / 60);
    assert.equal(store.green.solarPowerKw, 0);
  }
  store.setSunHour(12);
  assert.ok(store.green.solarPowerKw > 0);
});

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

test('the central glazing seam and empty doorway keep the window action within reach only',t=>{
  const root=new Group();
  const pane=new Mesh(new BoxGeometry(5.18,3.04,.07),new MeshStandardMaterial());
  pane.name='Window_LivingRoom_Glass';
  pane.position.set(4.65,1.56,5.92);
  root.add(pane);
  const doors=new VillaDoors({open:{}},{installDoors(){}});
  doors.init(new Scene(),root);
  t.after(()=>{doors.dispose();pane.material.dispose();pane.geometry.dispose();});
  const ray=new Ray(new Vector3(4.65,1.65,4.8),new Vector3(0,0,1));
  assert.equal(doors.opening(ray,2.3),'Window_LivingRoom_Frame');
  assert.equal(doors.opening(ray,.9),undefined);
  assert.equal(doors.opening(ray,2.3,new Vector3(4.65,1.65,3)),undefined);
  ray.origin.x=2.9;
  assert.equal(doors.opening(ray,2.3),undefined);
});

test('entry trim follows the solid door without reflecting the fixed facade during the swing', t=>{
  const root=new Group(), oak=new MeshStandardMaterial(), glass=new MeshStandardMaterial({transparent:true});
  const slab=new Mesh(new BoxGeometry(.12,2.55,1.34),oak);
  slab.name='Entry_Door';
  slab.position.set(-.674,1.36,5.23);
  const pane=new Mesh(new BoxGeometry(.036,1.52,.72),glass);
  pane.name='Entry_Door_Glass';
  pane.position.set(-.599,1.69,5.23);
  const trim=new Mesh(new BoxGeometry(.01,.01,.01),oak);
  trim.name='Entry_Detail';
  root.add(slab,pane,trim);
  const doors=new VillaDoors({open:{Entry_Door:false}},{installDoors(){}});
  doors.init(new Scene(),root);
  t.after(()=>{for(const mesh of [slab,pane,trim])mesh.geometry.dispose();oak.dispose();glass.dispose();});
  const pull=root.getObjectByName('Pull_Entry_Door');
  for(let i=0;i<=8;i++){
    assert.equal(pane.visible,false);
    assert.equal(glass.visible,true);
    assert.equal(pull.parent,slab.parent);
    assert.equal(slab.visible,true);
    doors.update(.1);
  }
  assert.equal(doors.leaves[0].progress,0);
  doors.dispose();
  assert.equal(pane.visible,true);
  assert.equal(pane.parent,root);
});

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

test('a bedroom switch in the hall offers to turn on its unoccupied night lamp', () => {
  setActivePinia(createPinia());
  const devices=useVillaDevices(), store=useHouseStore();
  const key='Light_Bedroom_2F_B', item=byNode.get(key);
  store.setSunHour(24);
  assert.equal(deviceAction(item,devices,store.$state),'开灯');
  devices.toggle(item);
  assert.equal(devices.lamps[key],true);
  assert.equal(deviceAction(item,devices,store.$state),'关灯');
  devices.resetRooms();
  devices.occupiedBedroom=key;
  assert.equal(deviceAction(item,devices,store.$state),'关灯');
});

test('the kitchen return closes the gap from the stair enclosure to the rear wall', t=>{
  setActivePinia(createPinia());
  const root=new Group(), parts=new Group(), mill=new Group(), stair=new Group(), undo=[];
  stair.name='Stair_Enclosure_1';
  mill.name='Kitchen_Millwork';
  const wall=new MeshStandardMaterial({name:'Warm Off White'}), tile=new MeshStandardMaterial({name:'Warm Ceramic Tile'});
  const g=new BoxGeometry(.1,.1,.1);
  stair.add(new Mesh(g,wall));
  mill.add(new Mesh(g,tile));
  root.add(stair,mill,parts);
  new KitchenFitout(parts,useVillaDevices(),root,undo);
  t.after(()=>{
    parts.traverse(o=>o.geometry?.dispose());
    for(const f of undo.reverse()) f();
    wall.dispose(); tile.dispose(); g.dispose();
  });
  parts.updateMatrixWorld(true);
  const patch=parts.getObjectByName('Core_KitchenReturn');
  for (const y of [.25,1.3,1.67,2.15,2.7,3.2]) for (const z of [-5.56,-5.485,-5.29,-5.11,-5.033]) {
    const ray=new Raycaster(new Vector3(-2.81,y,z),new Vector3(1,0,0),0,.5);
    assert.ok(ray.intersectObject(patch).some(hit=>hit.object.material===wall));
  }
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

function fitout(t) {
  setActivePinia(createPinia());
  const devices=useVillaDevices(), root=new Group(), parts=new Group(), undo=[];
  const mill=new Group();
  mill.name='Kitchen_Millwork';
  root.add(mill,parts);
  const unit=new KitchenFitout(parts,devices,root,undo);
  const walker={body:null,installFurniture(changes,barriers){
    this.changes=changes;
    this.barriers=barriers;
  }};
  unit.connect(walker);
  const run=()=>{for(let i=0;i<45;i++)unit.update(1/30)};
  const toggle=key=>devices.toggle(byNode.get(key));
  t.after(()=>{
    parts.traverse(o=>o.geometry?.dispose());
    for(const f of undo.reverse())f();
  });
  return {unit,walker,devices,parts,run,toggle};
}

test('all three upper doors move independently and reset to their closed stops', t=>{
  const {unit,toggle,run,devices}=fitout(t);
  const panels=unit.motions.filter(o=>o.key.startsWith('SideCupboard'));
  assert.equal(panels.length,3);
  for(const door of panels){
    toggle(door.key);run();
    for(const other of panels)assert.equal(other.t,Number(door===other));
    assert.ok(door.barrier.bx-door.barrier.ax>.52);
    toggle(door.key);run();
  }
  panels.forEach(o=>toggle(o.key));run();
  assert.ok(panels.every(o=>o.t===1));
  devices.resetVilla();unit.reset();
  assert.ok(panels.every(o=>o.t===0));
});

test('family bath connects both halves, seals the old entrance and blocks the tub', async t=>{
  const {bathZone,bathObstacles}=await server.ssrLoadModule('/src/core/environment/FamilyBath.ts');
  const old=new Mesh(new BoxGeometry(.20,2.9,2.9),new MeshStandardMaterial());
  old.position.set(-4.765,5.11,2.19);
  const world=new WalkCollisionWorld();
  world.setModel(old);
  t.after(()=>{old.geometry.dispose();old.material.dispose();world.clear()});
  assert.ok(world.overlaps(body(-4.76,3.686,1.55)));
  world.replaceObstacles(bathObstacles().map(replacement=>({original:bathZone,replacement})));
  for(let x=-4.1;x>=-6;x-=.05){
    assert.equal(world.overlaps(body(x,3.686,1.55)),false);
    assert.ok(Math.abs(world.floorAt(x,1.55,3.55,3.72)-3.684)<.001);
  }
  assert.ok(world.overlaps(body(-6.24,3.686,.6)));
  assert.ok(!world.overlaps(body(-4.1,3.686,.6)));
  assert.ok(world.overlaps(body(-5.68,3.686,2.52)));
  assert.ok(!byNode.has('Door_Bath_West') && !byNode.has('Fan_West'));
  assert.ok(byNode.has('Family_Bathtub'));
});

test('relocated prep run clears the full fridge swing and the freezer slides independently', t=>{
  const {unit,walker,toggle,run}=fitout(t);
  const fridge=unit.motions.find(m=>m.key==='Kitchen_Fridge');
  const cold=unit.motions.find(m=>m.key==='ColdDrawer');
  assert.equal(unit.motions.length,22);
  assert.equal(walker.barriers.length,22);
  assert.ok(walker.changes[0].replacement.min.z-fridge.barrier.az>1.1);
  toggle(fridge.key);run();
  assert.equal(fridge.t,1);
  assert.equal(cold.t,0);
  assert.ok(fridge.barrier.bz+.25<walker.changes[0].replacement.min.z);
  toggle(cold.key);run();
  assert.equal(cold.t,1);
  assert.ok(cold.barrier.top<fridge.barrier.bottom);
});

test('fridge reverses if its swept path reaches a person, then retries and resets', t=>{
  const {unit,walker,devices,toggle,run}=fitout(t);
  const fridge=unit.motions.find(m=>m.key==='Kitchen_Fridge');
  walker.body=body(-6.51,.054,-4.1);
  toggle(fridge.key);run();
  assert.equal(fridge.t,0);
  assert.equal(devices.blocked[fridge.key],true);
  walker.body=null;
  toggle(fridge.key);run();
  assert.equal(fridge.t,1);
  assert.equal(devices.blocked[fridge.key],false);
  devices.resetVilla();unit.reset();
  assert.equal(fridge.t,0);
  assert.equal(fridge.barrier.bz,fridge.barrier.az);
});

test('the sink stays clear of the cabinet divider, drawers and their contents throughout travel', t=>{
  const {unit,parts}=fitout(t);
  const point=new Vector3();
  const groups=['Fit_Kitchen_BackCabinets','Moving_Drawer_0_0','Moving_UnderSink'];
  for(const fraction of [0,.25,.5,.75,1]){
    for(const motion of unit.motions) motion.place(fraction);
    parts.updateMatrixWorld(true);
    for(const name of groups) parts.getObjectByName(name).traverse(node=>{
      if(!node.isMesh)return;
      const vertices=node.geometry.attributes.position;
      for(let i=0;i<vertices.count;i++){
        const {x,y,z}=point.fromBufferAttribute(vertices,i).applyMatrix4(node.matrixWorld);
        if(y>Math.fround(.773) && y<.954 && z> -5.433 && z< -4.959 && x> -5.626 && x< -4.612)
          assert.fail(name+' inside basin at '+fraction+' '+point.toArray());
      }
    });
  }
});

test('all drawers and doors have unique pick targets and independent animation', t=>{
  const {unit,parts,devices,toggle,run}=fitout(t);
  for(const m of unit.motions) {
    assert.equal(parts.getObjectByName('Moving_'+m.key).userData.deviceKey,m.key);
    toggle(m.key);run();
    assert.deepEqual(unit.motions.filter(n=>n.t>0).map(n=>n.key),[m.key]);
    toggle(m.key);run();
  }
  devices.resetVilla();unit.reset();
  assert.ok(unit.motions.every(m=>m.t===0));
});

test('hood, bathroom fan and mirror switches stay local and clear with the scene', t=>{
  const {devices}=fixture(t);
  for(const key of ['Kitchen_Hood','Fan_Main','Bath_Mirror_East']) {
    const item=byNode.get(key);
    const before=deviceAction(item,devices,useHouseStore().$state);
    devices.toggle(item);
    assert.notEqual(deviceAction(item,devices,useHouseStore().$state),before);
    assert.ok(devices.running[key]);
  }
  assert.equal(devices.running.Fan_East,undefined);
  assert.equal(devices.running.Bath_Mirror_Main,undefined);
  devices.resetRooms();
  assert.deepEqual(devices.running,{});
});

test('roof slider opens by default, blocks both sides, reverses on contact and resets open', t=>{
  setActivePinia(createPinia());
  const devices=useVillaDevices(),root=new Group(),parent=new Group(),pavilion=new Group();
  pavilion.name='Stair_Pavilion';
  root.add(parent,pavilion);
  const undo=[];
  roofPavilion(root,parent,undo);
  const walker={body:null,installDoors(){}};
  const doors=new VillaDoors(devices,walker);
  doors.init(new Scene(),root);
  const leaf=doors.leaves.find(d=>d.key==='Door_Roof');
  const item=byNode.get(leaf.key);
  const run=()=>{for(let i=0;i<120;i++)doors.update(1/60);};
  t.after(()=>{
    doors.dispose();
    parent.traverse(o=>{if(o.isMesh)o.geometry.dispose();});
    for(const f of undo.reverse())f();
  });
  assert.equal(leaf.progress,1);
  const threshold=body(-.64,10.20,.04);
  assert.ok(!leaf.barrier.contact(threshold));
  assert.equal(doors.opening(new Ray(new Vector3(-.64,11.8,-1),new Vector3(0,0,1)),2),'Door_Roof');
  walker.body=threshold;
  devices.toggle(item);run();
  assert.equal(devices.blocked.Door_Roof,true);
  assert.equal(leaf.progress,1);
  walker.body=null;
  devices.toggle(item);run();
  assert.equal(leaf.progress,0);
  for(const sign of [-1,1])assert.ok(leaf.barrier.contact(body(-.64,10.2,.04+sign*.21)));
  devices.resetVilla();doors.reset();
  assert.equal(leaf.progress,1);
  assert.ok(!leaf.barrier.contact(threshold));
});

test('glazed door controls start closed and return to the same state on reset', t=>{
  const {devices}=fixture(t);
  for(const key of ['Door_Balcony_FamilyRoom','Door_Balcony_Bedroom_2F_West','Door_Balcony_MasterSuite','Door_SkyLounge']){
    const item=byNode.get(key);
    const action=()=>deviceAction(item,devices,useHouseStore().$state);
    assert.equal(action(),'开门');
    devices.toggle(item);
    assert.equal(action(),'关门');
    devices.resetVilla();
    assert.equal(action(),'开门');
  }
});

test('meal notification is idempotent, clears with house reset and respects mute preference',()=>{
  setActivePinia(createPinia());
  const devices=useVillaDevices(),store=useHouseStore(),call=byNode.get('DinnerBell');
  assert.equal(deviceAction(call,devices,store.$state),'通知开饭');
  devices.muted=true;
  devices.toggle(call);
  devices.toggle(call);
  assert.equal(devices.meal,true);
  assert.equal(deviceAction(call,devices,store.$state),'已通知全屋');
  store.resetAll();
  assert.equal(devices.meal,false);
  assert.equal(devices.muted,true);
  devices.toggle(call);
  assert.equal(devices.meal,true);
});

test('independent drying racks and east garden door have predictable reset states',()=>{
  setActivePinia(createPinia());
  const devices=useVillaDevices(),store=useHouseStore(),door=byNode.get('Door_GardenRoom');
  assert.equal(deviceAction(door,devices,store.$state),'开门');
  devices.toggle(door);
  for(let i=1;i<=4;i++)devices.toggle(byNode.get('Drying_'+i));
  devices.toggle(byNode.get('Drying_1'));
  assert.deepEqual([1,2,3,4].map(i=>devices.open['Drying_'+i]),[false,true,true,true]);
  assert.equal(deviceAction(door,devices,store.$state),'关门');
  store.resetAll();
  assert.equal(deviceAction(door,devices,store.$state),'开门');
  for(let i=1;i<=4;i++)assert.equal(deviceAction(byNode.get('Drying_'+i),devices,store.$state),'展开');
});

test('dining switch never notifies other floors and the adjacent bell leaves power unchanged',()=>{
  setActivePinia(createPinia());
  const devices=useVillaDevices(),store=useHouseStore();
  store.setSunHour(12);
  devices.toggle(byNode.get('Light_Dining'));
  assert.equal(devices.meal,false);
  assert.equal(devices.lamps.Light_Dining,true);
  devices.toggle(byNode.get('DinnerBell'));
  assert.equal(devices.lamps.Light_Dining,true);
  assert.equal(devices.meal,true);
  devices.toggle(byNode.get('Light_Dining'));
  assert.equal(devices.meal,true);
  assert.equal(devices.lamps.Light_Dining,false);
});

test('reading circuit respects manual override, late arrival, daylight and emergency',async()=>{
  const { lightLevel }=await server.ssrLoadModule('/src/store/lightingPolicy.ts');
  setActivePinia(createPinia());
  const devices=useVillaDevices(),store=useHouseStore(),key='Light_Reading';
  const read=()=>lightLevel(key,devices,store.$state);
  store.setSunHour(20);
  assert.equal(read(),1);
  devices.toggle(byNode.get(key));
  assert.equal(read(),0);
  store.setSunHour(23.5);
  devices.zone='study3';
  assert.equal(read(),0);
  store.restoreAutomatic();
  assert.equal(read(),.32);
  devices.zone='terrace';
  assert.equal(read(),0);
  store.setSunHour(12);
  assert.equal(read(),0);
  store.applySceneMode('emergency');
  assert.equal(read(),1);
});
