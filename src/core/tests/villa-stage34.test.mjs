import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createPinia, setActivePinia } from 'pinia';
import { Group, Object3D, Scene } from 'three';

const server = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)), configFile:false,appType:'custom',
  server:{middlewareMode:true,watch:null,hmr:false,ws:false},optimizeDeps:{noDiscovery:true},
});
after(()=>server.close());
const {useHouseStore}=await server.ssrLoadModule('/src/store/useHouseStore.ts');
const {useVillaDevices}=await server.ssrLoadModule('/src/modules/interaction/VillaDevices.ts');
const {byNode}=await server.ssrLoadModule('/src/modules/interaction/VillaCatalog.ts');
const {lightLevel,periodAt,bedrooms}=await server.ssrLoadModule('/src/store/lightingPolicy.ts');
const {field,dwell}=await server.ssrLoadModule('/src/modules/interaction/roomFields.ts');
const {sensorZone}=await server.ssrLoadModule('/src/modules/interaction/villaFloors.ts');
const {privateFixture,baths}=await server.ssrLoadModule('/src/store/lightingPolicy.ts');
const {GardenRainwater}=await server.ssrLoadModule('/src/modules/green/GardenRainwater.ts');
function setup(){
  setActivePinia(createPinia());
  const store=useHouseStore(),d=useVillaDevices();
  return {store,d,power:key=>lightLevel(key,d,store.$state)};
}

test('dusk has a dead band, evening switches to guidance at 23:00 and stays dim over midnight',()=>{
  const {store,power,d}=setup();
  assert.equal(periodAt(18.4,'day'),'day');
  assert.equal(periodAt(18.4,'evening'),'evening');
  store.setSunHour(22+59/60);
  assert.equal(store.smart.livingLightOn,true);
  assert.equal(power('Light_Kitchen'),1);
  assert.equal(power(bedrooms.senior),0);
  d.occupiedBedroom=bedrooms.senior;
  d.zone='senior';
  assert.equal(power(bedrooms.senior),1);
  for(const hour of [23,23+59/60,0,5]){
    store.setSunHour(hour);
    assert.equal(store.smart.livingLightOn,false);
    assert.equal(power('hall1'),.27);
    assert.equal(power('hall2'),0);
    assert.equal(power(bedrooms.senior),.18);
    assert.equal(power('Bath_Vanity_Senior'),0);
  }
  d.zone='lobby'; d.occupiedBedroom=undefined;
  assert.equal(power('Bath_Vanity_Senior'),.18);
  assert.equal(power(bedrooms.senior),0);
  d.zone='bath1';
  assert.equal(power('Bath_Vanity_Senior'),.36);
  store.setSunHour(8);
  assert.equal(power('Bath_Vanity_Senior'),0);
  assert.equal(power('hall1'),0);
});

test('combined safety response keeps the other alert active and clears sprinkler progress on reset',()=>{
  const {store,d}=setup();
  store.triggerFire('kitchen');
  store.triggerFallDetection();
  store.triggerEmergencyCall(0);
  d.linkEmergency();
  assert.equal(d.emergencyLinked,true);
  assert.equal(d.open.Entry_Door,true);
  assert.equal(store.character.currentAction,'Fall');
  d.sprinkling=true;
  store.setActiveTab('overview');
  store.setActiveTab('safety');
  assert.equal(d.sprinkling,true);
  store.clearFireAlarm();
  assert.equal(d.sprinkling,false);
  assert.equal(store.safety.emergencyCallStatus,'dispatched');
  assert.equal(store.safety.fallDetected,true);
  assert.equal(d.emergencyLinked,true);
  store.clearFallDetection();
  assert.equal(store.hasActiveAlert,false);
  assert.equal(d.emergencyLinked,false);
  store.triggerFire('living');
  d.sprinkling=true;
  store.resetSafety();
  assert.equal(d.sprinkling,false);
  assert.equal(store.hasActiveAlert,false);
});

test('wall control, room overrides, emergency restore, independent scenario reset',()=>{
  const {store,power,d}=setup();
  const wall=byNode.get('Living_Wall_Switch');
  d.toggle(wall);
  assert.equal(store.smart.livingLightOn,true);
  store.setSunHour(22);
  d.toggle(wall);
  d.toggle(byNode.get('Light_Kitchen'));
  assert.equal(power('Light_Kitchen'),0);
  assert.equal(power('Light_Dining'),1);
  const prior=store.green.gridPowerUsageKw;
  store.triggerFire('living');store.applySceneMode('emergency');
  d.toggle(wall);store.applySceneMode('away');
  assert.equal(store.smart.sceneMode,'emergency');
  assert.equal(power('Light_Kitchen'),1);
  assert.equal(store.smart.livingLightOn,true);
  store.clearFireAlarm();
  assert.equal(store.smart.sceneMode,'home');
  assert.equal(power('Light_Kitchen'),0);
  assert.equal(store.smart.livingLightOn,false);
  assert.equal(store.green.gridPowerUsageKw,prior);
  store.restoreAutomatic();
  assert.equal(store.smart.livingLightOn,true);
  assert.ok(store.green.gridPowerUsageKw>prior);
  d.toggle(byNode.get('Light_Kitchen'));
  store.applySceneMode('sleep');
  assert.deepEqual(d.lamps,{});
  d.zone='hall2';
  assert.equal(power('hall2'),.27);
  store.applySceneMode('away');
  assert.equal(power('hall2'),0);
  store.resetAll();
  assert.equal(store.smart.livingManual,false);
  assert.equal(d.zone,undefined);
});

test('simulated fields respond to ventilation and time, person-minutes are independent',()=>{
  const {store}=setup();
  const read=m=>field(store.$state,0,m);
  store.setSunHour(7.5);
  const early=read('pm');
  store.setWindowOpen(true);
  assert.ok(early.living.value>read('pm').living.value);
  assert.ok(read('humidity').bath1.value>read('humidity').living.value);
  assert.notEqual(read('temp').kitchen.value,read('temp').living.value);
  store.setSunHour(14);
  assert.ok(read('pm').kitchen.value<early.kitchen.value);
  assert.equal(dwell('kitchen',6,9),180);
  assert.equal(dwell('living',17,22),540);
  assert.equal(dwell('master',22,24),240);
  assert.equal(dwell('master',22,23)+dwell('master',23,24),240);
});

test('bathroom light uses the same pair over the threshold, with independent manual and emergency states',()=>{
  const {store,d,power}=setup();
  store.setSunHour(23.5);
  for(const [i,[x,y,z,direction,hall]] of [[1.4,.05,-2.48,-1,'lobby'],[-4,3.65,.57,1,'hall2'],[-6.2,6.95,1.16,1,'hall3']].entries()){
    const sense=(depth,mode='third')=>sensorZone({x,y,z:z+depth*direction,mode},d.zone);
    const key=baths[i], button=byNode.get(key.replace('Bath_Vanity_','Light_Bath_'));
    d.zone=sense(-.3);
    assert.equal(d.zone,hall);
    assert.equal(privateFixture(d.zone),key);
    assert.equal(power(key),.18);
    d.zone=sense(.05);
    assert.equal(d.zone,'bath'+(i+1));
    assert.equal(privateFixture(d.zone),key);
    assert.equal(sense(-.06),'bath'+(i+1));
    assert.equal(sense(-.32),hall);
    assert.equal(sense(.15,'orbit'),undefined);
    assert.equal(power(key),.36);
    d.toggle(button);
    assert.equal(power(key),0);
    assert.equal(power(button.source),0);
    store.applySceneMode('emergency');
    assert.equal(power(key),1);
    store.exitEmergencySceneIfActive();
    assert.equal(power(key),0);
    store.restoreAutomatic();
    assert.equal(power(key),.36);
  }
});

test('indoor fields distinguish local cooling, ventilation and daylight from electric light',()=>{
  const {store}=setup();
  store.setSunHour(12);
  const read=(level,key)=>field(store.$state,level,key);
  const t=read(0,'temp'), upper=read(1,'temp'),pm=read(0,'pm');
  store.setAcRunning(true);
  assert.ok(t.living.value-read(0,'temp').living.value>upper.family.value-read(1,'temp').family.value);
  assert.deepEqual(pm,read(0,'pm'));
  const lux=read(0,'light').living.value;
  store.setCurtainOpenRatio(0);
  assert.ok(lux>read(0,'light').living.value);
  store.setSunHour(23);
  store.setLivingLightOn(true);
  assert.equal(read(0,'light').living.value,0);
  store.setWindowOpen(true);
  assert.ok(pm.living.value>read(0,'pm').living.value);
});

test('collection, overflow, dry irrigation, empty tank and reset conserve water',()=>{
  const {store}=setup();
  const root=new Group(), rain=new GardenRainwater();
  const nodes=['Garden_Drip','Rainwater_Outlet','Rainwater_Collector_Wall','Rainwater_Collector_End','Rainwater_Filter_Inlet','Rainwater_FirstFlush_Tee','Rainwater_Tank_Inlet','Gutter_South','Rainwater_Level','RainGarden_Pool'];
  nodes.forEach((name,i)=>{const n=new Object3D();n.name=name;n.position.x=i;root.add(n)});
  const path=[[0,0,0],[1,0,0]];
  root.children[0].userData={headerWaypoints:path,bedWaypoints:[path,path],overflowWaypoints:path,
    designLitresPerMinute:.5,capacityLitres:400,initialWaterLitres:315,demoCollectionLitresPerMinute:255.5};
  rain.init(new Scene(),root);
  const tick=seconds=>rain.update(seconds,store.$state);
  const g=store.green;
  g.raining=true;tick(30);
  assert.equal(g.tankLitres,400);assert.ok(g.overflowRate>0);
  assert.equal(g.waterSavedLiters,0);
  g.raining=false;g.rainwaterRecycleActive=true;g.fastIrrigation=true;
  tick(10);assert.equal(g.tankLitres,395);assert.equal(g.waterSavedLiters,5);
  store.setSunHour(9);assert.equal(g.waterSavedLiters,5);
  tick(900);tick(1);assert.equal(g.tankLitres,0);assert.equal(g.irrigationRate,0);
  assert.equal(g.waterSavedLiters,400);
  store.resetGreen();rain.reset();tick(1);
  assert.equal(g.waterSavedLiters,0);assert.equal(g.tankLitres,315);
  rain.dispose();
});
